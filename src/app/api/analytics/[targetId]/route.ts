import { and, desc, eq } from "drizzle-orm";
import {
  analyticsSnapshots,
  db,
  posts,
  postTargets,
  socialAccounts,
} from "@/db";
import { auth } from "@/lib/auth/server";
import { ensureWorkspace } from "@/lib/workspace";
import { getDecryptedAccessToken } from "@/lib/publish-runner";
import { refreshSocialAccountToken } from "@/app/api/accounts/[id]/refresh/route";

export interface RetentionPoint {
  ratio: number; // 0.01 .. 1.00 (percentage of video duration)
  watchRatio: number; // 0 .. 1+ (audience watch ratio, e.g. 0.65 = 65%)
  relativePerformance?: number | null; // 0 .. 1 (percentile vs similar-length videos)
}

export interface PostAnalyticsResponse {
  targetId: string;
  platform: "youtube" | "instagram" | "linkedin" | "blog";
  format: string;
  title: string;
  caption: string;
  externalPostId: string | null;
  externalPostUrl: string | null;
  publishedAt: string | null;
  thumbnailUrl: string | null;
  durationSeconds: number | null;
  metrics: {
    views: number;
    engagedViews: number | null;
    uniqueViewers: number | null;
    stayedToWatchPct: number | null;
    swipedAwayPct: number | null;
    likes: number;
    comments: number;
    shares: number;
    saves: number | null;
    reach: number | null;
    impressions: number | null;
    estimatedMinutesWatched: number | null;
    averageViewDurationSeconds: number | null;
    averageViewPercentage: number | null;
    relativeRetentionAvg: number | null;
    subscribersGained: number | null;
    subscribersLost: number | null;
    engagementRate: number | null;
  };
  retentionCurve: RetentionPoint[];
  history: {
    capturedAt: string;
    views: number;
    likes: number;
    comments: number;
    shares: number;
  }[];
  sourceStatus: {
    live: boolean;
    needsAnalyticsReconnect?: boolean;
    note?: string;
  };
}

function parseIsoDurationSeconds(iso?: string | null): number | null {
  if (!iso) return null;
  const m = iso.match(/^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/);
  if (!m) return null;
  const h = Number(m[1] || 0);
  const min = Number(m[2] || 0);
  const s = Number(m[3] || 0);
  return h * 3600 + min * 60 + s;
}

export async function GET(
  _request: Request,
  context: { params: Promise<{ targetId: string }> }
) {
  const { data: session } = await auth.getSession();
  if (!session?.user) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  const workspace = await ensureWorkspace(session.user);
  const { targetId } = await context.params;

  const rows = await db
    .select({
      targetId: postTargets.id,
      platform: postTargets.platform,
      format: postTargets.format,
      caption: postTargets.caption,
      status: postTargets.status,
      externalPostId: postTargets.externalPostId,
      externalPostUrl: postTargets.externalPostUrl,
      publishedAt: postTargets.publishedAt,
      title: posts.title,
      scheduledAt: posts.scheduledAt,
      accountId: socialAccounts.id,
      tokenExpiresAt: socialAccounts.tokenExpiresAt,
    })
    .from(postTargets)
    .innerJoin(posts, eq(postTargets.postId, posts.id))
    .innerJoin(
      socialAccounts,
      eq(postTargets.socialAccountId, socialAccounts.id)
    )
    .where(
      and(
        eq(postTargets.id, targetId),
        eq(posts.workspaceId, workspace.id)
      )
    )
    .limit(1);

  const row = rows[0];
  if (!row) {
    return Response.json({ error: "Post target not found" }, { status: 404 });
  }

  const historyRows = await db
    .select()
    .from(analyticsSnapshots)
    .where(eq(analyticsSnapshots.postTargetId, targetId))
    .orderBy(desc(analyticsSnapshots.capturedAt))
    .limit(14);

  const latestSnap = historyRows[0] ?? null;

  const metrics: PostAnalyticsResponse["metrics"] = {
    views: latestSnap?.views ?? 0,
    engagedViews: null,
    uniqueViewers: null,
    stayedToWatchPct: null,
    swipedAwayPct: null,
    likes: latestSnap?.likes ?? 0,
    comments: latestSnap?.comments ?? 0,
    shares: latestSnap?.shares ?? 0,
    saves: null,
    reach: null,
    impressions: null,
    estimatedMinutesWatched: null,
    averageViewDurationSeconds: null,
    averageViewPercentage: null,
    relativeRetentionAvg: null,
    subscribersGained: null,
    subscribersLost: null,
    engagementRate: null,
  };

  let thumbnailUrl: string | null = null;
  let durationSeconds: number | null = null;
  let retentionCurve: RetentionPoint[] = [];
  let live = false;
  let needsAnalyticsReconnect = false;
  let note: string | undefined;

  const platform = row.platform as
    | "youtube"
    | "instagram"
    | "linkedin"
    | "blog";

  if (!row.externalPostId) {
    note = "This post has not been published to the platform yet.";
  } else {
    try {
      if (
        row.tokenExpiresAt &&
        row.tokenExpiresAt.getTime() < Date.now() + 5 * 60 * 1000
      ) {
        await refreshSocialAccountToken(row.accountId).catch(() => null);
      }
      const accessToken = await getDecryptedAccessToken(row.accountId);

      if (platform === "youtube") {
        // 1. YouTube Data API v3 (statistics, snippet, contentDetails)
        const dataRes = await fetch(
          `https://www.googleapis.com/youtube/v3/videos?part=statistics,contentDetails,snippet&id=${encodeURIComponent(row.externalPostId)}`,
          {
            headers: { Authorization: `Bearer ${accessToken}` },
          }
        );

        if (dataRes.ok) {
          const dataJson = (await dataRes.json()) as {
            items?: Array<{
              snippet?: {
                thumbnails?: {
                  maxres?: { url?: string };
                  high?: { url?: string };
                  medium?: { url?: string };
                };
              };
              contentDetails?: { duration?: string };
              statistics?: {
                viewCount?: string;
                likeCount?: string;
                commentCount?: string;
              };
            }>;
          };
          const item = dataJson.items?.[0];
          if (item) {
            live = true;
            metrics.views = Number(item.statistics?.viewCount ?? 0);
            metrics.likes = Number(item.statistics?.likeCount ?? 0);
            metrics.comments = Number(item.statistics?.commentCount ?? 0);
            durationSeconds = parseIsoDurationSeconds(
              item.contentDetails?.duration
            );
            thumbnailUrl =
              item.snippet?.thumbnails?.maxres?.url ??
              item.snippet?.thumbnails?.high?.url ??
              item.snippet?.thumbnails?.medium?.url ??
              null;
          }
        } else {
          note = `YouTube Data API returned ${dataRes.status}. Reconnect your YouTube channel if expired.`;
        }

        // 2. YouTube Analytics API v2 (watch time, avg view duration, retention %, subs, shares)
        const today = new Date().toISOString().slice(0, 10);
        const rawStart = row.publishedAt
          ? new Date(row.publishedAt.getTime() - 2 * 24 * 3600 * 1000)
              .toISOString()
              .slice(0, 10)
          : "2020-01-01";
        const startDate = rawStart > today ? "2020-01-01" : rawStart;
        const endDate = today;

        const ytAnalyticsUrl = new URL(
          "https://youtubeanalytics.googleapis.com/v2/reports"
        );
        ytAnalyticsUrl.searchParams.set("ids", "channel==MINE");
        ytAnalyticsUrl.searchParams.set("startDate", startDate);
        ytAnalyticsUrl.searchParams.set("endDate", endDate);
        ytAnalyticsUrl.searchParams.set(
          "metrics",
          "views,engagedViews,estimatedMinutesWatched,averageViewDuration,averageViewPercentage,subscribersGained,subscribersLost,shares,likes,comments"
        );
        ytAnalyticsUrl.searchParams.set("filters", `video==${row.externalPostId}`);

        const analyticsRes = await fetch(ytAnalyticsUrl.toString(), {
          headers: { Authorization: `Bearer ${accessToken}` },
        });

        if (analyticsRes.ok) {
          const analyticsJson = (await analyticsRes.json()) as {
            rows?: Array<Array<number | string>>;
          };
          const r = analyticsJson.rows?.[0];
          if (r) {
            live = true;
            const aViews = Number(r[0] ?? 0);
            const aEngaged = Number(r[1] ?? 0);
            const aMins = Number(r[2] ?? 0);
            const aAvgDur = Number(r[3] ?? 0);
            const aAvgPct = Number(r[4] ?? 0);

            // YouTube Analytics returns a row of all 0s for videos published within the last 24-48h
            const isAnalyticsStillProcessing =
              aViews === 0 &&
              aEngaged === 0 &&
              aMins === 0 &&
              aAvgDur === 0 &&
              aAvgPct === 0;

            if (isAnalyticsStillProcessing && metrics.views > 0) {
              note =
                "Showing real-time YouTube views, likes & comments. Watch Time, Engaged Views, Avg Watch Duration & Audience Retention are still processing (YouTube Analytics has a 24–48 hour delay for newly published videos).";
            } else if (isAnalyticsStillProcessing && row.status === "scheduled") {
              note =
                "This video is still scheduled in YouTube Studio — metrics will populate once it goes live.";
            } else {
              if (aViews > metrics.views) metrics.views = aViews;
              metrics.engagedViews = aEngaged;
              metrics.estimatedMinutesWatched = aMins;
              metrics.averageViewDurationSeconds = aAvgDur;
              metrics.averageViewPercentage = aAvgPct;
              metrics.subscribersGained = Number(r[5] ?? 0);
              metrics.subscribersLost = Number(r[6] ?? 0);
              metrics.shares = Number(r[7] ?? 0);

              if (aViews > 0 && aEngaged >= 0) {
                const stayed = Math.min(100, Math.max(0, (aEngaged / aViews) * 100));
                metrics.stayedToWatchPct = Number(stayed.toFixed(1));
                metrics.swipedAwayPct = Number((100 - stayed).toFixed(1));
              }
            }
          } else if (row.status === "scheduled") {
            note =
              "This video is still scheduled in YouTube Studio — metrics will populate once it goes live.";
          } else {
            note =
              "Showing real-time YouTube views, likes & comments. Watch Time, Engaged Views, Avg Watch Duration & Audience Retention take 24–48 hours to appear in YouTube Analytics after publishing.";
          }

          // 3. Audience Retention Curve (elapsedVideoTimeRatio -> audienceWatchRatio, relativeRetentionPerformance)
          const retentionUrl = new URL(
            "https://youtubeanalytics.googleapis.com/v2/reports"
          );
          retentionUrl.searchParams.set("ids", "channel==MINE");
          retentionUrl.searchParams.set("startDate", startDate);
          retentionUrl.searchParams.set("endDate", endDate);
          retentionUrl.searchParams.set(
            "metrics",
            "audienceWatchRatio,relativeRetentionPerformance"
          );
          retentionUrl.searchParams.set("dimensions", "elapsedVideoTimeRatio");
          retentionUrl.searchParams.set(
            "filters",
            `video==${row.externalPostId};audienceType==ORGANIC`
          );

          const retRes = await fetch(retentionUrl.toString(), {
            headers: { Authorization: `Bearer ${accessToken}` },
          });

          if (retRes.ok) {
            const retJson = (await retRes.json()) as {
              rows?: Array<[number, number, number?]>;
            };
            if (Array.isArray(retJson.rows) && retJson.rows.length > 0) {
              retentionCurve = retJson.rows.map(
                ([ratio, watchRatio, relPerf]) => ({
                  ratio: Number(ratio),
                  watchRatio: Number(watchRatio),
                  relativePerformance:
                    relPerf != null ? Number(relPerf) : null,
                })
              );
              const relVals = retentionCurve
                .map((p) => p.relativePerformance)
                .filter((v): v is number => v != null && !Number.isNaN(v));
              if (relVals.length > 0) {
                const avg =
                  relVals.reduce((sum, v) => sum + v, 0) / relVals.length;
                metrics.relativeRetentionAvg = Number((avg * 100).toFixed(1));
              }
            }
          }
        } else if (analyticsRes.status === 401 || analyticsRes.status === 403) {
          needsAnalyticsReconnect = true;
          note =
            "Showing live YouTube Data stats. Reconnect your YouTube channel once in Channels to grant YouTube Analytics permission for Watch Time & Audience Retention curve.";
        }
      } else if (platform === "instagram") {
        // 1. Basic media metrics
        const mediaRes = await fetch(
          `https://graph.facebook.com/v21.0/${encodeURIComponent(row.externalPostId)}?fields=id,like_count,comments_count,media_type,media_product_type,permalink,thumbnail_url,media_url&access_token=${encodeURIComponent(accessToken)}`
        );

        if (mediaRes.ok) {
          const mediaJson = (await mediaRes.json()) as {
            like_count?: number;
            comments_count?: number;
            thumbnail_url?: string;
            media_url?: string;
          };
          live = true;
          metrics.likes = Number(mediaJson.like_count ?? 0);
          metrics.comments = Number(mediaJson.comments_count ?? 0);
          thumbnailUrl = mediaJson.thumbnail_url ?? mediaJson.media_url ?? null;
        }

        // 2. Instagram Insights (views, reach, saved, shares, total_interactions + Reel watch time)
        let insightsRes = await fetch(
          `https://graph.facebook.com/v22.0/${encodeURIComponent(row.externalPostId)}/insights?metric=views,reach,saved,shares,total_interactions,ig_reels_avg_watch_time,ig_reels_video_view_total_time&access_token=${encodeURIComponent(accessToken)}`
        );

        // Non-Reel media types reject Reel watch-time metrics; fall back gracefully
        if (!insightsRes.ok && insightsRes.status === 400) {
          const retryViews = await fetch(
            `https://graph.facebook.com/v22.0/${encodeURIComponent(row.externalPostId)}/insights?metric=views,reach,saved,shares,total_interactions&access_token=${encodeURIComponent(accessToken)}`
          );
          if (retryViews.ok) {
            insightsRes = retryViews;
          } else {
            const retryCore = await fetch(
              `https://graph.facebook.com/v22.0/${encodeURIComponent(row.externalPostId)}/insights?metric=reach,saved,shares,total_interactions&access_token=${encodeURIComponent(accessToken)}`
            );
            if (retryCore.ok) {
              insightsRes = retryCore;
            }
          }
        }

        if (insightsRes.ok) {
          const insJson = (await insJsonSafe(insightsRes)) as {
            data?: Array<{
              name?: string;
              values?: Array<{ value?: number }>;
            }>;
          };
          for (const item of insJson.data ?? []) {
            const val = Number(item.values?.[0]?.value ?? 0);
            if (item.name === "views") metrics.views = val;
            if (item.name === "reach") {
              metrics.reach = val;
              metrics.uniqueViewers = val;
            }
            if (item.name === "saved") metrics.saves = val;
            if (item.name === "shares") metrics.shares = val;
            if (item.name === "ig_reels_avg_watch_time") {
              metrics.averageViewDurationSeconds = Math.round(val / 1000);
            }
            if (item.name === "ig_reels_video_view_total_time") {
              metrics.estimatedMinutesWatched = Number(
                (val / 60000).toFixed(1)
              );
            }
          }
        } else {
          needsAnalyticsReconnect = true;
          note =
            "Showing live Instagram likes & comments. Insights (views, reach, saves, shares) require instagram_manage_insights — reconnect Instagram once after enabling it in Meta Login.";
        }
      } else if (platform === "linkedin") {
        const urn = encodeURIComponent(row.externalPostId);
        const socialRes = await fetch(
          `https://api.linkedin.com/rest/socialMetadata/${urn}`,
          {
            headers: {
              Authorization: `Bearer ${accessToken}`,
              "Linkedin-Version": "202611",
              "X-Restli-Protocol-Version": "2.0.0",
            },
          }
        );

        if (socialRes.ok) {
          const socialJson = (await socialRes.json()) as {
            reactionSummaries?: Record<string, { count?: number }>;
            commentSummary?: { count?: number; aggregatedTotalComments?: number };
          };
          live = true;
          const totalReactions = Object.values(
            socialJson.reactionSummaries ?? {}
          ).reduce((sum, r) => sum + Number(r.count ?? 0), 0);
          metrics.likes = totalReactions;
          metrics.comments = Number(
            socialJson.commentSummary?.aggregatedTotalComments ??
              socialJson.commentSummary?.count ??
              0
          );
        } else {
          note =
            "LinkedIn restricts impressions & click analytics on standard personal-profile API tokens. You can still run AI Coaching on your post copy, hook, and structure below.";
        }
      } else if (platform === "blog") {
        note =
          "Custom website / blog endpoints do not expose unified view analytics here — use Ask AI how to improve to audit your headline, SEO hook, and article structure.";
      }

      // Compute engagement rate if we have views or reach
      const denominator = metrics.views || metrics.reach || 0;
      if (denominator > 0) {
        const engagements =
          metrics.likes +
          metrics.comments +
          metrics.shares +
          (metrics.saves ?? 0);
        metrics.engagementRate = Number(
          ((engagements / denominator) * 100).toFixed(2)
        );
      }

      // Persist a fresh snapshot if we got live stats and last snapshot was > 15m ago (or none)
      if (live) {
        const shouldSave =
          !latestSnap ||
          Date.now() - latestSnap.capturedAt.getTime() > 15 * 60 * 1000 ||
          latestSnap.views !== metrics.views ||
          latestSnap.likes !== metrics.likes ||
          latestSnap.comments !== metrics.comments;

        if (shouldSave) {
          await db.insert(analyticsSnapshots).values({
            postTargetId: targetId,
            views: metrics.views,
            likes: metrics.likes,
            comments: metrics.comments,
            shares: metrics.shares,
          });
        }
      }
    } catch (err) {
      note =
        err instanceof Error
          ? err.message
          : "Could not fetch live analytics from platform.";
    }
  }

  const response: PostAnalyticsResponse = {
    targetId: row.targetId,
    platform,
    format: row.format,
    title: row.title,
    caption: row.caption,
    externalPostId: row.externalPostId,
    externalPostUrl: row.externalPostUrl,
    publishedAt:
      row.publishedAt?.toISOString() ?? row.scheduledAt?.toISOString() ?? null,
    thumbnailUrl,
    durationSeconds,
    metrics,
    retentionCurve,
    history: historyRows
      .slice()
      .reverse()
      .map((h) => ({
        capturedAt: h.capturedAt.toISOString(),
        views: h.views,
        likes: h.likes,
        comments: h.comments,
        shares: h.shares,
      })),
    sourceStatus: {
      live,
      needsAnalyticsReconnect,
      note,
    },
  };

  return Response.json(response);
}

async function insJsonSafe(res: Response) {
  try {
    return await res.json();
  } catch {
    return {};
  }
}
