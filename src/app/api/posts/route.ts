import { eq } from "drizzle-orm";
import { auth } from "@/lib/auth/server";
import { ensureWorkspace } from "@/lib/workspace";
import { db, posts, postTargets, socialAccounts } from "@/db";
import {
  scheduleWorkflowForTarget,
  triggerImmediatePublish,
} from "@/lib/scheduler";
import { getDateKeyInTz, TIME_ROWS } from "@/lib/types";

function snapToCalendarRow(exactTime: string): string {
  const hour = Number(exactTime.split(":")[0] || "15");
  let best = TIME_ROWS[0];
  let bestDiff = Infinity;
  for (const row of TIME_ROWS) {
    const rowHour = Number(row.split(":")[0]);
    const diff = Math.abs(hour - rowHour);
    if (diff < bestDiff) {
      bestDiff = diff;
      best = row;
    }
  }
  return best;
}

interface CreatePostBody {
  dateKey?: string; // "YYYY-MM-DD"
  dayKey?: string;
  timeSlot: string;
  accountIds?: string[];
  platforms: ("youtube" | "instagram" | "linkedin" | "blog")[];
  formatByPlatform: Record<string, string>;
  title: string;
  captionByPlatform: Record<string, string>;
  mediaByPlatform?: Record<string, string>;
  carouselMediaIds?: string[];
  firstCommentByPlatform?: Record<string, string>;
  articleUrl?: string;
  articleDescription?: string;
  blogSlug?: string;
  blogExcerpt?: string;
  blogTags?: string[];
  mode: "schedule" | "now" | "draft";
}

export async function POST(request: Request) {
  const { data: session } = await auth.getSession();
  if (!session?.user) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  const workspace = await ensureWorkspace(session.user);
  const body = (await request.json()) as CreatePostBody;

  if (!body.accountIds?.length && !body.platforms?.length) {
    return Response.json(
      { error: "At least one channel is required" },
      { status: 400 }
    );
  }

  const accounts = await db
    .select()
    .from(socialAccounts)
    .where(eq(socialAccounts.workspaceId, workspace.id));

  const targetAccounts = body.accountIds?.length
    ? accounts.filter((a) => body.accountIds!.includes(a.id))
    : body.platforms
        .map((p) => accounts.find((a) => a.platform === p))
        .filter((a): a is NonNullable<typeof a> => Boolean(a));

  if (targetAccounts.length === 0) {
    return Response.json(
      { error: "No matching connected channels found" },
      { status: 400 }
    );
  }

  const status =
    body.mode === "now"
      ? "processing"
      : body.mode === "draft"
        ? "draft"
        : "scheduled";

  const now = new Date();
  const dateKey =
    body.mode === "now"
      ? getDateKeyInTz(now, workspace.timezone)
      : body.dateKey || getDateKeyInTz(now, workspace.timezone);
  const rawTime =
    body.mode === "now"
      ? `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`
      : body.timeSlot || "15:00";
  const exactTime = body.mode === "now" ? "NOW" : rawTime;
  const timeSlot = snapToCalendarRow(rawTime);
  const scheduledAt =
    body.mode === "now"
      ? now
      : new Date(`${dateKey}T${rawTime}:00+05:30`);
  const dayKey =
    body.dayKey ||
    scheduledAt
      .toLocaleDateString("en-US", { weekday: "short" })
      .toUpperCase();
  const masterCaption =
    body.captionByPlatform[body.platforms[0]] ?? "";

  const [createdPost] = await db
    .insert(posts)
    .values({
      workspaceId: workspace.id,
      title: body.title?.trim() || masterCaption.slice(0, 64) || "Untitled post",
      baseCaption: masterCaption,
      dayKey,
      timeSlot,
      exactTime,
      scheduledAt,
      status,
      createdBy: session.user.id,
    })
    .returning();

  const createdTargets = [];
  for (const account of targetAccounts) {
    const platform = account.platform as
      | "youtube"
      | "instagram"
      | "linkedin"
      | "blog";

    const uuidRegex =
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    const validCarouselIds =
      platform === "instagram" &&
      (body.formatByPlatform[platform] === "IG Carousel") &&
      Array.isArray(body.carouselMediaIds)
        ? body.carouselMediaIds
            .filter((id): id is string => typeof id === "string" && uuidRegex.test(id))
            .slice(0, 10)
        : [];

    const rawMediaId =
      validCarouselIds.length > 0
        ? validCarouselIds[0]
        : body.mediaByPlatform?.[platform];
    const isUuid = typeof rawMediaId === "string" && uuidRegex.test(rawMediaId);

    const firstCommentText = body.firstCommentByPlatform?.[platform]?.trim();
    const articleUrl =
      platform === "linkedin" ? body.articleUrl?.trim() : undefined;
    const articleDescription =
      platform === "linkedin" ? body.articleDescription?.trim() : undefined;
    const blogSlug = platform === "blog" ? body.blogSlug?.trim() : undefined;
    const blogExcerpt =
      platform === "blog" ? body.blogExcerpt?.trim() : undefined;
    const blogTags =
      platform === "blog" && Array.isArray(body.blogTags)
        ? body.blogTags.map((t) => t.trim()).filter(Boolean).slice(0, 10)
        : undefined;
    const payloadObj: Record<string, unknown> = {};
    if (firstCommentText) payloadObj.firstComment = firstCommentText;
    if (articleUrl) payloadObj.articleUrl = articleUrl;
    if (articleDescription) payloadObj.articleDescription = articleDescription;
    if (blogSlug) payloadObj.blogSlug = blogSlug;
    if (blogExcerpt) payloadObj.blogExcerpt = blogExcerpt;
    if (blogTags && blogTags.length > 0) payloadObj.blogTags = blogTags;
    if (validCarouselIds.length > 0) {
      payloadObj.carouselMediaIds = validCarouselIds;
    }
    const payloadJson =
      Object.keys(payloadObj).length > 0 ? payloadObj : null;

    const [target] = await db
      .insert(postTargets)
      .values({
        postId: createdPost.id,
        socialAccountId: account.id,
        platform,
        format: body.formatByPlatform[platform] || "Post",
        caption: body.captionByPlatform[platform] || masterCaption,
        mediaAssetId: isUuid ? rawMediaId : null,
        payloadJson,
        status,
        workflowNote:
          body.mode === "now"
            ? "Publishing now..."
            : body.mode === "draft"
              ? "Saved as draft"
              : `Scheduled · ${dayKey} ${exactTime}`,
      })
      .returning();

    let workflowRunId: string | null = null;
    const isNativeYouTubeSchedule =
      body.mode === "schedule" && platform === "youtube" && Boolean(isUuid);

    try {
      if (body.mode === "now" || isNativeYouTubeSchedule) {
        workflowRunId = await triggerImmediatePublish(target.id);
        if (isNativeYouTubeSchedule && scheduledAt.getTime() > Date.now()) {
          // Sleep at $0 until scheduledAt, then flip to published & auto-post first comment
          await scheduleWorkflowForTarget({
            targetId: target.id,
            scheduledAt,
            mode: "youtube_comment",
          });
        }
        if (workflowRunId) {
          await db
            .update(postTargets)
            .set({ workflowRunId })
            .where(eq(postTargets.id, target.id));
        }
      } else if (body.mode === "schedule" && scheduledAt.getTime() > Date.now()) {
        // LinkedIn / Instagram: sleep at $0 until exact scheduledAt, then publish + post first comment
        workflowRunId = await scheduleWorkflowForTarget({
          targetId: target.id,
          scheduledAt,
          mode: "publish",
        });
        if (workflowRunId) {
          await db
            .update(postTargets)
            .set({ workflowRunId })
            .where(eq(postTargets.id, target.id));
        }
      }
    } catch (wfErr) {
      const wfMsg =
        wfErr instanceof Error ? wfErr.message : "Workflow dispatch failed";
      await db
        .update(postTargets)
        .set({ lastError: wfMsg, workflowNote: `Error: ${wfMsg.slice(0, 100)}` })
        .where(eq(postTargets.id, target.id));
    }

    createdTargets.push({
      id: target.id,
      postId: createdPost.id,
      dayKey: createdPost.dayKey,
      timeSlot: createdPost.timeSlot,
      exactTime: createdPost.exactTime,
      scheduledAt: createdPost.scheduledAt?.toISOString(),
      dateKey,
      platform: target.platform,
      accountId: target.socialAccountId,
      format: target.format,
      title: createdPost.title,
      caption: target.caption,
      status: target.status,
      mediaId: target.mediaAssetId ?? undefined,
      carouselMediaIds:
        validCarouselIds.length > 0 ? validCarouselIds : undefined,
      firstComment: firstCommentText || undefined,
      firstCommentPosted: false,
      articleUrl: articleUrl || undefined,
      articleDescription: articleDescription || undefined,
      blogSlug: blogSlug || undefined,
      blogExcerpt: blogExcerpt || undefined,
      blogTags: blogTags && blogTags.length > 0 ? blogTags : undefined,
      workflowNote: workflowRunId
        ? `Cloudflare Workflow running (${workflowRunId.slice(0, 8)}...)`
        : (target.workflowNote ?? undefined),
    });
  }

  return Response.json({ posts: createdTargets }, { status: 201 });
}
