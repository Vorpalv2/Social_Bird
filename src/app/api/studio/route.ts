import { desc, eq } from "drizzle-orm";
import { auth } from "@/lib/auth/server";
import { ensureWorkspace } from "@/lib/workspace";
import { db, mediaAssets, posts, postTargets, socialAccounts } from "@/db";
import { mediaBucket } from "@/lib/storage";
import { getDateKeyInTz } from "@/lib/types";
import { refreshSocialAccountToken } from "@/app/api/accounts/[id]/refresh/route";
import { decryptToken } from "@/lib/crypto";

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export async function GET() {
  const { data: session } = await auth.getSession();
  if (!session?.user) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  const workspace = await ensureWorkspace(session.user);

  const [accounts, assets, targetRows] = await Promise.all([
    db
      .select({
        id: socialAccounts.id,
        platform: socialAccounts.platform,
        externalAccountId: socialAccounts.externalAccountId,
        displayName: socialAccounts.displayName,
        handle: socialAccounts.handle,
        accountType: socialAccounts.accountType,
        avatarInitials: socialAccounts.avatarInitials,
        avatarUrl: socialAccounts.avatarUrl,
        weeklySlots: socialAccounts.weeklySlots,
        followers: socialAccounts.followers,
        status: socialAccounts.status,
        tokenExpiresAt: socialAccounts.tokenExpiresAt,
        accessTokenEnc: socialAccounts.accessTokenEnc,
        hasRefreshToken: socialAccounts.refreshTokenEnc,
      })
      .from(socialAccounts)
      .where(eq(socialAccounts.workspaceId, workspace.id)),
    db
      .select()
      .from(mediaAssets)
      .where(eq(mediaAssets.workspaceId, workspace.id))
      .orderBy(desc(mediaAssets.createdAt)),
    db
      .select({
        targetId: postTargets.id,
        postId: posts.id,
        dayKey: posts.dayKey,
        timeSlot: posts.timeSlot,
        exactTime: posts.exactTime,
        scheduledAt: posts.scheduledAt,
        title: posts.title,
        platform: postTargets.platform,
        accountId: postTargets.socialAccountId,
        format: postTargets.format,
        caption: postTargets.caption,
        status: postTargets.status,
        mediaId: postTargets.mediaAssetId,
        workflowNote: postTargets.workflowNote,
        source: posts.source,
        externalPostUrl: postTargets.externalPostUrl,
        payloadJson: postTargets.payloadJson,
      })
      .from(postTargets)
      .innerJoin(posts, eq(postTargets.postId, posts.id))
      .where(eq(posts.workspaceId, workspace.id))
      .orderBy(desc(posts.createdAt)),
  ]);

  const mediaWithUrls = await Promise.all(
    assets.map(async (asset) => {
      let previewUrl: string | undefined;
      try {
        previewUrl = await mediaBucket.url(asset.storageKey, {
          expiresIn: 3600,
        });
      } catch {
        previewUrl = undefined;
      }
      return {
        id: asset.id,
        name: asset.name,
        type: asset.mediaType as "video" | "image" | "pdf",
        aspect: asset.aspect as "16:9" | "9:16" | "4:5" | "PDF",
        duration: asset.duration ?? undefined,
        size: formatBytes(asset.sizeBytes),
        sizeBytes: asset.sizeBytes,
        uploadedAt: asset.createdAt.toISOString(),
        accentFrom: asset.accentFrom,
        accentTo: asset.accentTo,
        tag: asset.tag,
        slides: asset.slides ?? undefined,
        previewUrl,
      };
    })
  );

  // Silently roll forward any expiring tokens (Google refresh token or Meta within 14d)
  const fourteenDaysMs = 14 * 24 * 60 * 60 * 1000;
  for (const a of accounts) {
    if (a.status !== "connected") continue;
    const msLeft = a.tokenExpiresAt
      ? a.tokenExpiresAt.getTime() - Date.now()
      : Infinity;
    const shouldAutoRefresh =
      (a.platform === "youtube" && Boolean(a.hasRefreshToken) && msLeft < 10 * 60 * 1000) ||
      (a.platform === "instagram" && msLeft < fourteenDaysMs) ||
      (a.platform === "linkedin" && Boolean(a.hasRefreshToken) && msLeft < fourteenDaysMs);

    if (shouldAutoRefresh) {
      try {
        const res = await refreshSocialAccountToken(a.id);
        if (res.expiresAt) a.tokenExpiresAt = res.expiresAt;
      } catch {
        // If revoked (e.g. Google 7-day Testing token), leave status update from refreshSocialAccountToken
      }
    }

    // Backfill channel profile icon once for existing connected channels missing avatarUrl
    if (!a.avatarUrl && a.accessTokenEnc) {
      try {
        const token = decryptToken(a.accessTokenEnc);
        let fetchedAvatar: string | null = null;
        if (a.platform === "youtube") {
          const r = await fetch(
            `https://www.googleapis.com/youtube/v3/channels?part=snippet&id=${encodeURIComponent(a.externalAccountId)}`,
            { headers: { Authorization: `Bearer ${token}` } }
          );
          const j = r.ok ? await r.json() : null;
          fetchedAvatar =
            j?.items?.[0]?.snippet?.thumbnails?.medium?.url ||
            j?.items?.[0]?.snippet?.thumbnails?.default?.url ||
            null;
        } else if (a.platform === "instagram") {
          const r = await fetch(
            `https://graph.facebook.com/v21.0/${encodeURIComponent(a.externalAccountId)}?fields=profile_picture_url&access_token=${encodeURIComponent(token)}`
          );
          const j = r.ok ? await r.json() : null;
          fetchedAvatar = j?.profile_picture_url || null;
        } else if (a.platform === "linkedin") {
          const r = await fetch("https://api.linkedin.com/v2/userinfo", {
            headers: { Authorization: `Bearer ${token}` },
          });
          const j = r.ok ? await r.json() : null;
          fetchedAvatar = typeof j?.picture === "string" ? j.picture : null;
        }
        if (fetchedAvatar) {
          a.avatarUrl = fetchedAvatar;
          await db
            .update(socialAccounts)
            .set({ avatarUrl: fetchedAvatar })
            .where(eq(socialAccounts.id, a.id));
        }
      } catch {
        // Non-fatal: keep initials fallback
      }
    }
  }

  const formattedAccounts = accounts.map((a) => {
    const daysLeft = a.tokenExpiresAt
      ? Math.max(
          0,
          Math.ceil(
            (a.tokenExpiresAt.getTime() - Date.now()) / (1000 * 60 * 60 * 24)
          )
        )
      : 60;
    const autoRefresh = Boolean(
      a.hasRefreshToken || a.platform === "instagram"
    );
    return {
      id: a.id,
      platform: a.platform as "youtube" | "instagram" | "linkedin" | "blog",
      name: a.displayName,
      handle: a.handle,
      accountType: a.accountType,
      connected: a.status !== "expired",
      autoRefresh,
      tokenDaysLeft: daysLeft,
      weeklySlots: a.weeklySlots,
      followers: a.followers,
      avatarInitials: a.avatarInitials,
      avatarUrl: a.avatarUrl ?? undefined,
    };
  });

  const formattedPosts = targetRows.map((row) => {
    const payload = (row.payloadJson ?? {}) as Record<string, unknown>;
    return {
      id: row.targetId,
      postId: row.postId,
      dayKey: row.dayKey,
      timeSlot: row.timeSlot,
      exactTime: row.exactTime,
      scheduledAt: row.scheduledAt ? row.scheduledAt.toISOString() : undefined,
      dateKey: row.scheduledAt
        ? getDateKeyInTz(row.scheduledAt, workspace.timezone)
        : undefined,
      platform: row.platform as "youtube" | "instagram" | "linkedin" | "blog",
      accountId: row.accountId,
      format: row.format,
      title: row.title,
      caption: row.caption,
      status: row.status as
        | "scheduled"
        | "processing"
        | "published"
        | "draft"
        | "failed",
      mediaId: row.mediaId ?? undefined,
      carouselMediaIds: Array.isArray(payload.carouselMediaIds)
        ? (payload.carouselMediaIds.filter(
            (x): x is string => typeof x === "string"
          ))
        : undefined,
      workflowNote: row.workflowNote ?? undefined,
      source: (row.source as "social_bird" | "external_sync") ?? "social_bird",
      externalPostUrl: row.externalPostUrl ?? undefined,
      firstComment:
        typeof payload.firstComment === "string"
          ? payload.firstComment
          : undefined,
      firstCommentPosted: Boolean(payload.firstCommentPostedAt),
      articleUrl:
        typeof payload.articleUrl === "string" ? payload.articleUrl : undefined,
      articleDescription:
        typeof payload.articleDescription === "string"
          ? payload.articleDescription
          : undefined,
      blogSlug:
        typeof payload.blogSlug === "string" ? payload.blogSlug : undefined,
      blogExcerpt:
        typeof payload.blogExcerpt === "string"
          ? payload.blogExcerpt
          : undefined,
      blogTags: Array.isArray(payload.blogTags)
        ? payload.blogTags.filter((t): t is string => typeof t === "string")
        : undefined,
    };
  });

  return Response.json({
    user: {
      id: session.user.id,
      name: session.user.name,
      email: session.user.email,
    },
    workspace: {
      id: workspace.id,
      name: workspace.name,
      timezone: workspace.timezone,
    },
    accounts: formattedAccounts,
    media: mediaWithUrls,
    posts: formattedPosts,
  });
}
