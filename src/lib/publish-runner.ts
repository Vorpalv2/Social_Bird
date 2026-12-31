import { eq, inArray } from "drizzle-orm";
import { db, mediaAssets, posts, postTargets, socialAccounts } from "@/db";
import type { CarouselMediaItem } from "@/lib/publishers/types";
import { mediaBucket } from "@/lib/storage";
import { decryptToken } from "@/lib/crypto";
import { refreshSocialAccountToken } from "@/app/api/accounts/[id]/refresh/route";
import {
  postLinkedInFirstComment,
  publishToLinkedIn,
} from "@/lib/publishers/linkedin";
import {
  postYouTubeFirstComment,
  publishToYouTube,
} from "@/lib/publishers/youtube";
import {
  checkInstagramContainerStatus,
  createInstagramContainer,
  postInstagramFirstComment,
  publishInstagramContainer,
} from "@/lib/publishers/instagram";
import { publishToBlog } from "@/lib/publishers/blog";
import type { BlogEndpointConfig } from "@/lib/blog-presets";

export interface PreparedTarget {
  targetId: string;
  postId: string;
  accountId: string;
  platform: string;
  format: string;
  title: string;
  caption: string;
  externalAccountId: string;
  mediaUrl: string | null;
  mediaMimeType: string | null;
  mediaName: string | null;
  carouselItems: CarouselMediaItem[];
  scheduledAt: Date | null;
  articleUrl: string | null;
  articleDescription: string | null;
  blogConfig: BlogEndpointConfig | null;
  blogSlug: string | null;
  blogExcerpt: string | null;
  blogTags: string[];
}

export interface TargetLogEntry {
  ts: string;
  source: "neon" | "workflow" | "user";
  level: "info" | "success" | "error";
  step: string;
  message: string;
}

export async function appendTargetLog(
  targetId: string,
  entry: Omit<TargetLogEntry, "ts"> & { ts?: string }
) {
  const [row] = await db
    .select({ payloadJson: postTargets.payloadJson })
    .from(postTargets)
    .where(eq(postTargets.id, targetId))
    .limit(1);

  if (!row) return;
  const payload = (row.payloadJson ?? {}) as Record<string, unknown>;
  const existing = Array.isArray(payload.logs)
    ? (payload.logs as TargetLogEntry[])
    : [];
  const nextLogs: TargetLogEntry[] = [
    ...existing.slice(-49),
    {
      ts: entry.ts ?? new Date().toISOString(),
      source: entry.source,
      level: entry.level,
      step: entry.step,
      message: entry.message,
    },
  ];

  await db
    .update(postTargets)
    .set({
      payloadJson: {
        ...payload,
        logs: nextLogs,
      },
    })
    .where(eq(postTargets.id, targetId));
}

export async function prepareTarget(targetId: string): Promise<PreparedTarget> {
  const rows = await db
    .select({
      targetId: postTargets.id,
      postId: posts.id,
      accountId: socialAccounts.id,
      platform: postTargets.platform,
      format: postTargets.format,
      title: posts.title,
      caption: postTargets.caption,
      scheduledAt: posts.scheduledAt,
      mediaAssetId: postTargets.mediaAssetId,
      payloadJson: postTargets.payloadJson,
      externalAccountId: socialAccounts.externalAccountId,
      tokenExpiresAt: socialAccounts.tokenExpiresAt,
      refreshTokenEnc: socialAccounts.refreshTokenEnc,
    })
    .from(postTargets)
    .innerJoin(posts, eq(postTargets.postId, posts.id))
    .innerJoin(socialAccounts, eq(postTargets.socialAccountId, socialAccounts.id))
    .where(eq(postTargets.id, targetId))
    .limit(1);

  if (rows.length === 0) {
    throw new Error(`Post target not found: ${targetId}`);
  }

  const row = rows[0];

  await db
    .update(postTargets)
    .set({
      status: "processing",
      lastError: null,
      workflowNote: "Step 1/3: Preparing media & credentials...",
    })
    .where(eq(postTargets.id, targetId));

  await appendTargetLog(targetId, {
    source: "workflow",
    level: "info",
    step: "prepare-target",
    message: `Preparing ${row.platform.toUpperCase()} (${row.format}) credentials & media`,
  });

  if (
    row.tokenExpiresAt &&
    row.tokenExpiresAt.getTime() < Date.now() + 5 * 60 * 1000
  ) {
    await refreshSocialAccountToken(row.accountId);
  }

  let mediaUrl: string | null = null;
  let mediaMimeType: string | null = null;
  let mediaName: string | null = null;

  if (row.mediaAssetId) {
    const [asset] = await db
      .select()
      .from(mediaAssets)
      .where(eq(mediaAssets.id, row.mediaAssetId))
      .limit(1);
    if (asset) {
      mediaUrl = await mediaBucket.url(asset.storageKey, { expiresIn: 3600 });
      mediaMimeType = asset.mimeType;
      mediaName = asset.name;
    }
  }

  const payload = (row.payloadJson ?? {}) as Record<string, unknown>;
  const rawCarouselIds = Array.isArray(payload.carouselMediaIds)
    ? payload.carouselMediaIds.filter(
        (id): id is string => typeof id === "string"
      )
    : [];

  const carouselItems: CarouselMediaItem[] = [];
  if (rawCarouselIds.length > 0) {
    const assets = await db
      .select()
      .from(mediaAssets)
      .where(inArray(mediaAssets.id, rawCarouselIds));
    const assetById = new Map(assets.map((a) => [a.id, a]));
    for (const id of rawCarouselIds) {
      const a = assetById.get(id);
      if (!a) continue;
      const url = await mediaBucket.url(a.storageKey, { expiresIn: 3600 });
      carouselItems.push({
        url,
        mimeType: a.mimeType,
        name: a.name,
      });
    }
    if (!mediaUrl && carouselItems[0]) {
      mediaUrl = carouselItems[0].url;
      mediaMimeType = carouselItems[0].mimeType;
      mediaName = carouselItems[0].name;
    }
  }

  let blogConfig: BlogEndpointConfig | null = null;
  if (row.platform === "blog" && row.refreshTokenEnc) {
    try {
      blogConfig = JSON.parse(
        decryptToken(row.refreshTokenEnc)
      ) as BlogEndpointConfig;
    } catch {
      blogConfig = null;
    }
  }

  return {
    targetId: row.targetId,
    postId: row.postId,
    accountId: row.accountId,
    platform: row.platform,
    format: row.format,
    title: row.title,
    caption: row.caption,
    externalAccountId: row.externalAccountId,
    mediaUrl,
    mediaMimeType,
    mediaName,
    carouselItems,
    scheduledAt: row.scheduledAt ?? null,
    articleUrl:
      typeof payload.articleUrl === "string" ? payload.articleUrl : null,
    articleDescription:
      typeof payload.articleDescription === "string"
        ? payload.articleDescription
        : null,
    blogConfig,
    blogSlug: typeof payload.blogSlug === "string" ? payload.blogSlug : null,
    blogExcerpt:
      typeof payload.blogExcerpt === "string" ? payload.blogExcerpt : null,
    blogTags: Array.isArray(payload.blogTags)
      ? payload.blogTags.filter((t): t is string => typeof t === "string")
      : [],
  };
}

export async function getDecryptedAccessToken(
  accountId: string
): Promise<string> {
  const [account] = await db
    .select({
      accessTokenEnc: socialAccounts.accessTokenEnc,
      platform: socialAccounts.platform,
    })
    .from(socialAccounts)
    .where(eq(socialAccounts.id, accountId))
    .limit(1);

  if (!account?.accessTokenEnc) {
    if (account?.platform === "blog") return "";
    throw new Error("Channel has no OAuth token — connect it in Channels.");
  }
  return decryptToken(account.accessTokenEnc);
}

export async function executePlatformUpload(prepared: PreparedTarget): Promise<{
  externalPostId?: string;
  externalPostUrl?: string;
  igContainerId?: string;
  needsIgPolling?: boolean;
}> {
  const accessToken = await getDecryptedAccessToken(prepared.accountId);
  const input = {
    accessToken,
    externalAccountId: prepared.externalAccountId,
    format: prepared.format,
    title: prepared.title,
    caption: prepared.caption,
    mediaUrl: prepared.mediaUrl,
    mediaMimeType: prepared.mediaMimeType,
    mediaName: prepared.mediaName,
    carouselItems: prepared.carouselItems,
    scheduledAt: prepared.scheduledAt,
    articleUrl: prepared.articleUrl,
    articleDescription: prepared.articleDescription,
    blogConfig: prepared.blogConfig,
    blogSlug: prepared.blogSlug,
    blogExcerpt: prepared.blogExcerpt,
    blogTags: prepared.blogTags,
  };

  if (prepared.platform === "blog") {
    const out = await publishToBlog(input);
    return {
      externalPostId: out.externalPostId,
      externalPostUrl: out.externalPostUrl,
    };
  }

  if (prepared.platform === "linkedin") {
    return publishToLinkedIn(input);
  }

  if (prepared.platform === "youtube") {
    return publishToYouTube(input);
  }

  const { containerId, isVideo } = await createInstagramContainer(input);
  if (isVideo) {
    await db
      .update(postTargets)
      .set({
        workflowNote: "Step 2/3: Waiting for Meta to process video container...",
      })
      .where(eq(postTargets.id, prepared.targetId));
    return { igContainerId: containerId, needsIgPolling: true };
  }

  return publishInstagramContainer(
    prepared.externalAccountId,
    containerId,
    accessToken
  );
}

export async function pollInstagramContainer(
  accountId: string,
  containerId: string
) {
  const accessToken = await getDecryptedAccessToken(accountId);
  return checkInstagramContainerStatus(containerId, accessToken);
}

export async function finalizeInstagramPublish(
  accountId: string,
  externalAccountId: string,
  containerId: string
) {
  const accessToken = await getDecryptedAccessToken(accountId);
  return publishInstagramContainer(externalAccountId, containerId, accessToken);
}

export async function finalizePublish(
  targetId: string,
  postId: string,
  platform: string,
  externalPostId: string,
  externalPostUrl: string,
  scheduledForFuture = false
) {
  const now = new Date();
  const finalStatus = scheduledForFuture ? "scheduled" : "published";

  let workflowNote = scheduledForFuture
    ? `Scheduled natively on ${platform.toUpperCase()} Studio`
    : `Published to ${platform.toUpperCase()}`;

  // If the post is live right now and has a firstComment configured, post it immediately
  if (!scheduledForFuture) {
    const rows = await db
      .select({
        payloadJson: postTargets.payloadJson,
        accountId: socialAccounts.id,
        externalAccountId: socialAccounts.externalAccountId,
      })
      .from(postTargets)
      .innerJoin(
        socialAccounts,
        eq(postTargets.socialAccountId, socialAccounts.id)
      )
      .where(eq(postTargets.id, targetId))
      .limit(1);

    const payload = (rows[0]?.payloadJson ?? {}) as Record<string, unknown>;
    const firstComment =
      typeof payload.firstComment === "string"
        ? payload.firstComment.trim()
        : "";

    if (firstComment && !payload.firstCommentPostedAt && rows[0]) {
      try {
        const accessToken = await getDecryptedAccessToken(rows[0].accountId);
        let commentId = "";
        if (platform === "youtube") {
          ({ commentId } = await postYouTubeFirstComment({
            accessToken,
            videoId: externalPostId,
            text: firstComment,
          }));
        } else if (platform === "linkedin") {
          ({ commentId } = await postLinkedInFirstComment({
            accessToken,
            externalAccountId: rows[0].externalAccountId,
            postUrn: externalPostId,
            text: firstComment,
          }));
        } else if (platform === "instagram") {
          ({ commentId } = await postInstagramFirstComment({
            accessToken,
            mediaId: externalPostId,
            text: firstComment,
          }));
        }

        await db
          .update(postTargets)
          .set({
            payloadJson: {
              ...payload,
              firstCommentId: commentId,
              firstCommentPostedAt: now.toISOString(),
              firstCommentError: null,
            },
          })
          .where(eq(postTargets.id, targetId));

        workflowNote = `Published to ${platform.toUpperCase()} · First comment posted`;
      } catch (err) {
        const errMsg =
          err instanceof Error ? err.message : "First comment failed";
        await db
          .update(postTargets)
          .set({
            payloadJson: {
              ...payload,
              firstCommentError: errMsg.slice(0, 200),
            },
          })
          .where(eq(postTargets.id, targetId));
      }
    }
  }

  await db
    .update(postTargets)
    .set({
      status: finalStatus,
      externalPostId,
      externalPostUrl,
      ...(scheduledForFuture ? {} : { publishedAt: now }),
      lastError: null,
      workflowNote,
    })
    .where(eq(postTargets.id, targetId));

  await db
    .update(posts)
    .set({ status: finalStatus, updatedAt: now })
    .where(eq(posts.id, postId));

  await appendTargetLog(targetId, {
    source: "workflow",
    level: "success",
    step: "finalize-publish",
    message: `${workflowNote} (${externalPostUrl})`,
  });
}

export async function recordPublishFailure(
  targetId: string,
  errorMessage: string
) {
  await db
    .update(postTargets)
    .set({
      status: "failed",
      lastError: errorMessage,
      workflowNote: `Failed: ${errorMessage.slice(0, 120)}`,
    })
    .where(eq(postTargets.id, targetId));

  await appendTargetLog(targetId, {
    source: "workflow",
    level: "error",
    step: "publish-failed",
    message: errorMessage,
  });
}
