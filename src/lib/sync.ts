import { and, eq } from "drizzle-orm";
import { db, posts, postTargets, socialAccounts } from "@/db";
import { decryptToken } from "@/lib/crypto";
import { refreshSocialAccountToken } from "@/app/api/accounts/[id]/refresh/route";
import { TIME_ROWS, type PostFormat, type PostStatus } from "@/lib/types";

interface SyncItem {
  externalPostId: string;
  externalPostUrl: string;
  title: string;
  caption: string;
  format: PostFormat;
  status: PostStatus;
  scheduledAt: Date;
  workflowNote: string;
}

export interface SyncSummary {
  imported: number;
  updated: number;
  channelsChecked: number;
  notes: string[];
}

const DAY_INDEX_TO_KEY = ["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"];

function mapDateToCalendarSlot(date: Date, timezone: string) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: timezone || "Asia/Kolkata",
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(date);

  const weekdayStr = (
    parts.find((p) => p.type === "weekday")?.value || "Mon"
  ).toUpperCase();
  const hourNum = Number(parts.find((p) => p.type === "hour")?.value || "12");
  const minStr = parts.find((p) => p.type === "minute")?.value || "00";

  const dayKey = DAY_INDEX_TO_KEY.includes(weekdayStr)
    ? weekdayStr
    : DAY_INDEX_TO_KEY[date.getDay()];

  const exactTime = `${String(hourNum % 24).padStart(2, "0")}:${minStr}`;

  // Snap to closest calendar time row ("09:00", "12:00", "15:00", "18:00", "21:00")
  let bestSlot = TIME_ROWS[0];
  let bestDiff = Infinity;
  for (const row of TIME_ROWS) {
    const rowHour = Number(row.split(":")[0]);
    const diff = Math.abs(hourNum - rowHour);
    if (diff < bestDiff) {
      bestDiff = diff;
      bestSlot = row;
    }
  }

  return { dayKey, timeSlot: bestSlot, exactTime };
}

function parseIsoDurationSeconds(iso?: string): number {
  if (!iso) return 999;
  const match = iso.match(/PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/);
  if (!match) return 999;
  const h = Number(match[1] || 0);
  const m = Number(match[2] || 0);
  const s = Number(match[3] || 0);
  return h * 3600 + m * 60 + s;
}

async function fetchYouTubeItems(accessToken: string): Promise<SyncItem[]> {
  const chRes = await fetch(
    "https://www.googleapis.com/youtube/v3/channels?part=contentDetails&mine=true",
    { headers: { Authorization: `Bearer ${accessToken}` } }
  );
  const chJson = await chRes.json();
  if (!chRes.ok) {
    throw new Error(chJson.error?.message || "YouTube channels fetch failed");
  }

  const uploadsId: string | undefined =
    chJson.items?.[0]?.contentDetails?.relatedPlaylists?.uploads;
  if (!uploadsId) return [];

  const plRes = await fetch(
    `https://www.googleapis.com/youtube/v3/playlistItems?part=contentDetails&playlistId=${encodeURIComponent(uploadsId)}&maxResults=25`,
    { headers: { Authorization: `Bearer ${accessToken}` } }
  );
  const plJson = await plRes.json();
  if (!plRes.ok) {
    throw new Error(plJson.error?.message || "YouTube playlistItems fetch failed");
  }

  const videoIds: string[] = (plJson.items || [])
    .map((item: { contentDetails?: { videoId?: string } }) => item.contentDetails?.videoId)
    .filter(Boolean);

  if (videoIds.length === 0) return [];

  const vidRes = await fetch(
    `https://www.googleapis.com/youtube/v3/videos?part=snippet,status,contentDetails&id=${encodeURIComponent(videoIds.join(","))}`,
    { headers: { Authorization: `Bearer ${accessToken}` } }
  );
  const vidJson = await vidRes.json();
  if (!vidRes.ok) {
    throw new Error(vidJson.error?.message || "YouTube videos fetch failed");
  }

  const items: SyncItem[] = [];
  for (const video of vidJson.items || []) {
    const privacy = video.status?.privacyStatus;
    const publishAt: string | undefined = video.status?.publishAt;
    const publishedAt: string | undefined = video.snippet?.publishedAt;

    const isScheduled = privacy === "private" && Boolean(publishAt);
    const isPublished = privacy === "public" && Boolean(publishedAt);

    if (!isScheduled && !isPublished) continue;

    const durationSec = parseIsoDurationSeconds(video.contentDetails?.duration);
    const title: string = video.snippet?.title || "Untitled YouTube video";
    const description: string = video.snippet?.description || "";
    const isShort =
      durationSec <= 61 ||
      /#shorts\b/i.test(title) ||
      /#shorts\b/i.test(description);

    const timestamp = new Date(isScheduled ? publishAt! : publishedAt!);

    items.push({
      externalPostId: video.id,
      externalPostUrl: isScheduled
        ? `https://studio.youtube.com/video/${video.id}/edit`
        : isShort
          ? `https://youtube.com/shorts/${video.id}`
          : `https://youtube.com/watch?v=${video.id}`,
      title,
      caption: description,
      format: isShort ? "YT Short" : "YT Video",
      status: isScheduled ? "scheduled" : "published",
      scheduledAt: timestamp,
      workflowNote: isScheduled
        ? "Scheduled natively in YouTube Studio"
        : "Published on YouTube",
    });
  }

  return items;
}

async function fetchInstagramItems(
  externalAccountId: string,
  accessToken: string
): Promise<SyncItem[]> {
  const res = await fetch(
    `https://graph.facebook.com/v21.0/${encodeURIComponent(externalAccountId)}/media?fields=id,caption,media_type,permalink,timestamp&limit=25&access_token=${encodeURIComponent(accessToken)}`
  );
  const json = await res.json();
  if (!res.ok) {
    throw new Error(json.error?.message || "Instagram media fetch failed");
  }

  const items: SyncItem[] = [];
  for (const media of json.data || []) {
    const caption: string = media.caption || "";
    const firstLine = caption.split("\n")[0]?.trim();
    const format: PostFormat =
      media.media_type === "VIDEO" ? "IG Reel" : "IG Carousel";

    items.push({
      externalPostId: media.id,
      externalPostUrl: media.permalink || `https://instagram.com/p/${media.id}`,
      title: firstLine ? firstLine.slice(0, 72) : "Instagram Post",
      caption,
      format,
      status: "published",
      scheduledAt: new Date(media.timestamp || Date.now()),
      workflowNote: "Published on Instagram",
    });
  }

  return items;
}

export async function syncWorkspaceExternalPosts(opts: {
  workspaceId: string;
  userId: string;
  timezone: string;
}): Promise<SyncSummary> {
  const accounts = await db
    .select()
    .from(socialAccounts)
    .where(
      and(
        eq(socialAccounts.workspaceId, opts.workspaceId),
        eq(socialAccounts.status, "connected")
      )
    );

  const summary: SyncSummary = {
    imported: 0,
    updated: 0,
    channelsChecked: 0,
    notes: [],
  };

  for (const account of accounts) {
    if (!account.accessTokenEnc) continue;

    if (account.platform === "linkedin") {
      summary.notes.push(
        "LinkedIn API does not expose native scheduled drafts (write-only scope)."
      );
      continue;
    }

    summary.channelsChecked++;

    try {
      // Refresh token proactively if expiring within 5 minutes
      let accessToken = decryptToken(account.accessTokenEnc);
      if (
        account.tokenExpiresAt &&
        account.tokenExpiresAt.getTime() < Date.now() + 5 * 60 * 1000
      ) {
        await refreshSocialAccountToken(account.id);
        const [refreshed] = await db
          .select({ accessTokenEnc: socialAccounts.accessTokenEnc })
          .from(socialAccounts)
          .where(eq(socialAccounts.id, account.id))
          .limit(1);
        if (refreshed?.accessTokenEnc) {
          accessToken = decryptToken(refreshed.accessTokenEnc);
        }
      }

      const items =
        account.platform === "youtube"
          ? await fetchYouTubeItems(accessToken)
          : await fetchInstagramItems(account.externalAccountId, accessToken);

      for (const item of items) {
        const slot = mapDateToCalendarSlot(item.scheduledAt, opts.timezone);

        const existing = await db
          .select({
            targetId: postTargets.id,
            postId: postTargets.postId,
          })
          .from(postTargets)
          .where(
            and(
              eq(postTargets.socialAccountId, account.id),
              eq(postTargets.externalPostId, item.externalPostId)
            )
          )
          .limit(1);

        if (existing.length > 0) {
          await db
            .update(posts)
            .set({
              title: item.title,
              baseCaption: item.caption,
              dayKey: slot.dayKey,
              timeSlot: slot.timeSlot,
              exactTime: slot.exactTime,
              scheduledAt: item.scheduledAt,
              status: item.status,
              updatedAt: new Date(),
            })
            .where(eq(posts.id, existing[0].postId));

          await db
            .update(postTargets)
            .set({
              format: item.format,
              caption: item.caption,
              status: item.status,
              externalPostUrl: item.externalPostUrl,
              workflowNote: item.workflowNote,
              ...(item.status === "published"
                ? { publishedAt: item.scheduledAt }
                : {}),
            })
            .where(eq(postTargets.id, existing[0].targetId));

          summary.updated++;
        } else {
          const [createdPost] = await db
            .insert(posts)
            .values({
              workspaceId: opts.workspaceId,
              title: item.title,
              baseCaption: item.caption,
              dayKey: slot.dayKey,
              timeSlot: slot.timeSlot,
              exactTime: slot.exactTime,
              scheduledAt: item.scheduledAt,
              source: "external_sync",
              status: item.status,
              createdBy: opts.userId,
            })
            .returning();

          await db.insert(postTargets).values({
            postId: createdPost.id,
            socialAccountId: account.id,
            platform: account.platform,
            format: item.format,
            caption: item.caption,
            status: item.status,
            externalPostId: item.externalPostId,
            externalPostUrl: item.externalPostUrl,
            workflowNote: item.workflowNote,
            ...(item.status === "published"
              ? { publishedAt: item.scheduledAt }
              : {}),
          });

          summary.imported++;
        }
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Sync failed";
      console.error(`[sync:${account.platform}]`, err);
      summary.notes.push(`${account.displayName}: ${msg}`);
    }
  }

  return summary;
}
