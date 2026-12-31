import { and, eq } from "drizzle-orm";
import { auth } from "@/lib/auth/server";
import { ensureWorkspace } from "@/lib/workspace";
import { db, posts, postTargets, socialAccounts } from "@/db";
import { TIME_ROWS } from "@/lib/types";
import { refreshSocialAccountToken } from "@/app/api/accounts/[id]/refresh/route";
import { getDecryptedAccessToken } from "@/lib/publish-runner";
import {
  deleteYouTubeVideo,
  updateYouTubeVideoSchedule,
} from "@/lib/publishers/youtube";
import {
  scheduleWorkflowForTarget,
  triggerImmediatePublish,
} from "@/lib/scheduler";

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

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { data: session } = await auth.getSession();
    if (!session?.user) {
      return Response.json({ error: "Unauthorized" }, { status: 401 });
    }

    const workspace = await ensureWorkspace(session.user);
    const { id } = await context.params;
    const body = (await request.json()) as {
      dateKey?: string;
      dayKey?: string;
      timeSlot?: string;
      title?: string;
      caption?: string;
      format?: string;
      mediaId?: string;
      carouselMediaIds?: string[];
      firstComment?: string;
      articleUrl?: string;
      articleDescription?: string;
      blogSlug?: string;
      blogExcerpt?: string;
      blogTags?: string[];
      mode?: "schedule" | "now" | "draft";
    };

    const existing = await db
      .select({
        targetId: postTargets.id,
        postId: posts.id,
        workspaceId: posts.workspaceId,
        platform: postTargets.platform,
        targetStatus: postTargets.status,
        externalPostId: postTargets.externalPostId,
        payloadJson: postTargets.payloadJson,
        accountId: socialAccounts.id,
        tokenExpiresAt: socialAccounts.tokenExpiresAt,
      })
      .from(postTargets)
      .innerJoin(posts, eq(postTargets.postId, posts.id))
      .innerJoin(
        socialAccounts,
        eq(postTargets.socialAccountId, socialAccounts.id)
      )
      .where(and(eq(postTargets.id, id), eq(posts.workspaceId, workspace.id)))
      .limit(1);

    if (existing.length === 0) {
      return Response.json({ error: "Post not found" }, { status: 404 });
    }

    const row = existing[0];
    const nextStatus =
      body.mode === "now"
        ? "processing"
        : body.mode === "draft"
          ? "draft"
          : "scheduled";

    let scheduledAt: Date | undefined;
    if (body.dateKey && body.timeSlot) {
      const normalizedTime =
        body.timeSlot.length === 5 ? `${body.timeSlot}:00` : body.timeSlot;
      const parsed = new Date(`${body.dateKey}T${normalizedTime}+05:30`);
      if (!Number.isNaN(parsed.getTime())) {
        scheduledAt = parsed;
      }
    }

    let remoteUpdated = false;

    // Sync schedule & metadata edits directly back to YouTube Studio for already-uploaded scheduled videos
    if (
      row.platform === "youtube" &&
      row.externalPostId &&
      row.targetStatus !== "published" &&
      scheduledAt &&
      nextStatus === "scheduled"
    ) {
      try {
        if (
          row.tokenExpiresAt &&
          row.tokenExpiresAt.getTime() < Date.now() + 5 * 60 * 1000
        ) {
          await refreshSocialAccountToken(row.accountId);
        }
        const accessToken = await getDecryptedAccessToken(row.accountId);
        await updateYouTubeVideoSchedule({
          accessToken,
          videoId: row.externalPostId,
          scheduledAt,
          title: body.title,
          caption: body.caption,
        });
        remoteUpdated = true;
      } catch (err) {
        return Response.json(
          {
            error:
              err instanceof Error
                ? err.message
                : "Could not update schedule in YouTube Studio.",
          },
          { status: 400 }
        );
      }
    }

    await db
      .update(posts)
      .set({
        ...(body.title ? { title: body.title } : {}),
        ...(body.dayKey ? { dayKey: body.dayKey } : {}),
        ...(body.timeSlot
          ? {
              timeSlot: snapToCalendarRow(body.timeSlot),
              exactTime: body.timeSlot,
            }
          : {}),
        ...(scheduledAt ? { scheduledAt } : {}),
        status: nextStatus,
        updatedAt: new Date(),
      })
      .where(eq(posts.id, row.postId));

    const uuidRegex =
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    const validCarouselIds =
      Array.isArray(body.carouselMediaIds)
        ? body.carouselMediaIds
            .filter((mid): mid is string => typeof mid === "string" && uuidRegex.test(mid))
            .slice(0, 10)
        : undefined;

    const effectiveMediaId =
      validCarouselIds && validCarouselIds.length > 0
        ? validCarouselIds[0]
        : body.mediaId;

    const isUuid =
      typeof effectiveMediaId === "string" && uuidRegex.test(effectiveMediaId);

    const hasPayloadPatch =
      body.firstComment !== undefined ||
      body.articleUrl !== undefined ||
      body.articleDescription !== undefined ||
      body.blogSlug !== undefined ||
      body.blogExcerpt !== undefined ||
      body.blogTags !== undefined ||
      validCarouselIds !== undefined;

    const nextPayloadJson = hasPayloadPatch
      ? {
          ...((row.payloadJson as Record<string, unknown> | null) ?? {}),
          ...(body.firstComment !== undefined
            ? { firstComment: body.firstComment.trim() || null }
            : {}),
          ...(body.articleUrl !== undefined
            ? { articleUrl: body.articleUrl.trim() || null }
            : {}),
          ...(body.articleDescription !== undefined
            ? { articleDescription: body.articleDescription.trim() || null }
            : {}),
          ...(body.blogSlug !== undefined
            ? { blogSlug: body.blogSlug.trim() || null }
            : {}),
          ...(body.blogExcerpt !== undefined
            ? { blogExcerpt: body.blogExcerpt.trim() || null }
            : {}),
          ...(body.blogTags !== undefined
            ? {
                blogTags: body.blogTags
                  .map((t) => t.trim())
                  .filter(Boolean)
                  .slice(0, 10),
              }
            : {}),
          ...(validCarouselIds !== undefined
            ? {
                carouselMediaIds:
                  validCarouselIds.length > 0 ? validCarouselIds : null,
              }
            : {}),
        }
      : undefined;

    const [updatedTarget] = await db
      .update(postTargets)
      .set({
        ...(body.caption !== undefined ? { caption: body.caption } : {}),
        ...(body.format ? { format: body.format } : {}),
        ...(effectiveMediaId === "" || effectiveMediaId === null
          ? { mediaAssetId: null }
          : isUuid
            ? { mediaAssetId: effectiveMediaId }
            : {}),
        ...(nextPayloadJson !== undefined
          ? { payloadJson: nextPayloadJson }
          : {}),
        ...(remoteUpdated
          ? { workflowNote: "Rescheduled natively in YouTube Studio" }
          : {}),
        status: nextStatus,
      })
      .where(eq(postTargets.id, id))
      .returning();

    // Trigger immediate publish when user clicks "Publish now" on an existing draft/scheduled/failed post
    if (body.mode === "now") {
      const runId = await triggerImmediatePublish(id);
      if (runId) {
        await db
          .update(postTargets)
          .set({ workflowRunId: runId, lastError: null })
          .where(eq(postTargets.id, id));
      }
    }

    // Re-register sleeping Cloudflare Workflow for the new scheduledAt time (stale ones exit automatically)
    if (
      nextStatus === "scheduled" &&
      scheduledAt &&
      scheduledAt.getTime() > Date.now()
    ) {
      if (row.platform === "youtube" && row.externalPostId) {
        await scheduleWorkflowForTarget({
          targetId: id,
          scheduledAt,
          mode: "youtube_comment",
        });
      } else if (
        (row.platform === "linkedin" ||
          row.platform === "instagram" ||
          row.platform === "blog") &&
        !row.externalPostId
      ) {
        await scheduleWorkflowForTarget({
          targetId: id,
          scheduledAt,
          mode: "publish",
        });
      }
    }

    return Response.json({
      target: updatedTarget,
      remoteUpdated,
      platform: row.platform,
    });
  } catch (err) {
    return Response.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Unexpected error updating post.",
      },
      { status: 500 }
    );
  }
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { data: session } = await auth.getSession();
    if (!session?.user) {
      return Response.json({ error: "Unauthorized" }, { status: 401 });
    }

    const workspace = await ensureWorkspace(session.user);
    const { id } = await context.params;

    const existing = await db
      .select({
        targetId: postTargets.id,
        postId: posts.id,
        platform: postTargets.platform,
        targetStatus: postTargets.status,
        externalPostId: postTargets.externalPostId,
        accountId: socialAccounts.id,
        tokenExpiresAt: socialAccounts.tokenExpiresAt,
      })
      .from(postTargets)
      .innerJoin(posts, eq(postTargets.postId, posts.id))
      .innerJoin(
        socialAccounts,
        eq(postTargets.socialAccountId, socialAccounts.id)
      )
      .where(and(eq(postTargets.id, id), eq(posts.workspaceId, workspace.id)))
      .limit(1);

    if (existing.length === 0) {
      return Response.json({ error: "Post not found" }, { status: 404 });
    }

    const row = existing[0];
    let remoteDeleted = false;

    // Delete scheduled/unpublished YouTube videos from YouTube Studio too
    if (
      row.platform === "youtube" &&
      row.externalPostId &&
      row.targetStatus !== "published"
    ) {
      try {
        if (
          row.tokenExpiresAt &&
          row.tokenExpiresAt.getTime() < Date.now() + 5 * 60 * 1000
        ) {
          await refreshSocialAccountToken(row.accountId);
        }
        const accessToken = await getDecryptedAccessToken(row.accountId);
        await deleteYouTubeVideo(accessToken, row.externalPostId);
        remoteDeleted = true;
      } catch (err) {
        return Response.json(
          {
            error:
              err instanceof Error
                ? err.message
                : "Could not delete scheduled video from YouTube Studio.",
          },
          { status: 400 }
        );
      }
    }

    await db.delete(postTargets).where(eq(postTargets.id, id));
    return Response.json({ deleted: true, remoteDeleted, platform: row.platform });
  } catch (err) {
    return Response.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Unexpected error deleting post.",
      },
      { status: 500 }
    );
  }
}
