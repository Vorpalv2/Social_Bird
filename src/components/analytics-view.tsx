"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  BarChart3,
  Clock,
  Copy,
  Check,
  ExternalLink,
  Eye,
  Heart,
  Loader2,
  MessageCircle,
  RefreshCw,
  Search,
  Share2,
  Sparkles,
  TrendingUp,
  UserPlus,
  AlertCircle,
  Bookmark,
  Link2,
  Users,
  Zap,
} from "lucide-react";
import type { Platform, ScheduledPost, SocialAccount } from "@/lib/types";
import { ChannelAvatar, PLATFORM_META, PlatformIcon } from "./platform-badge";
import type { PostAnalyticsResponse } from "@/app/api/analytics/[targetId]/route";

interface AiCoachingReport {
  score: number;
  verdict: string;
  whatWorked: string[];
  bottlenecks: string[];
  actionPlan: { area: string; recommendation: string }[];
  improvedTitleOrHook: string;
  provider?: string;
}

interface AnalyticsViewProps {
  posts: ScheduledPost[];
  accounts: SocialAccount[];
  onNotify?: (message: string) => void;
}

function formatCompact(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
  return n.toLocaleString();
}

function formatDuration(seconds: number | null | undefined): string {
  if (seconds == null || Number.isNaN(seconds)) return "—";
  const total = Math.max(0, Math.round(seconds));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) {
    return `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  }
  return `${m}:${String(s).padStart(2, "0")}`;
}

export function AnalyticsView({
  posts,
  accounts,
  onNotify,
}: AnalyticsViewProps) {
  const [platformFilter, setPlatformFilter] = useState<"all" | Platform>("all");
  const [search, setSearch] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const [analytics, setAnalytics] = useState<PostAnalyticsResponse | null>(
    null
  );
  const [loadingStats, setLoadingStats] = useState(false);
  const [statsError, setStatsError] = useState<string | null>(null);

  const [aiReport, setAiReport] = useState<AiCoachingReport | null>(null);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [copiedHook, setCopiedHook] = useState(false);
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const accountById = useMemo(() => {
    const map = new Map<string, SocialAccount>();
    for (const a of accounts) map.set(a.id, a);
    return map;
  }, [accounts]);

  // Prioritize published posts (with an externalPostId), then scheduled/others
  const filteredPosts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return posts
      .filter((p) => {
        if (platformFilter !== "all" && p.platform !== platformFilter) {
          return false;
        }
        if (q) {
          const hay = `${p.title} ${p.caption} ${p.format}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => {
        const aPub = a.status === "published" ? 1 : 0;
        const bPub = b.status === "published" ? 1 : 0;
        if (aPub !== bPub) return bPub - aPub;
        return (b.dateKey ?? "").localeCompare(a.dateKey ?? "");
      });
  }, [posts, platformFilter, search]);

  const effectiveSelectedId = useMemo(() => {
    if (selectedId && filteredPosts.some((p) => p.id === selectedId)) {
      return selectedId;
    }
    return filteredPosts[0]?.id ?? null;
  }, [selectedId, filteredPosts]);

  const selectedPost = useMemo(
    () => filteredPosts.find((p) => p.id === effectiveSelectedId) ?? null,
    [filteredPosts, effectiveSelectedId]
  );

  const fetchAnalytics = useCallback(async (targetId: string) => {
    setLoadingStats(true);
    setStatsError(null);
    setAiReport(null);
    setAiError(null);
    setHoverIdx(null);
    try {
      const res = await fetch(`/api/analytics/${targetId}`, {
        cache: "no-store",
      });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.error || "Failed to load analytics");
      }
      setAnalytics(json as PostAnalyticsResponse);
    } catch (err) {
      setStatsError(
        err instanceof Error ? err.message : "Could not load analytics"
      );
      setAnalytics(null);
    } finally {
      setLoadingStats(false);
    }
  }, []);

  useEffect(() => {
    if (effectiveSelectedId) {
      fetchAnalytics(effectiveSelectedId);
    } else {
      setAnalytics(null);
    }
  }, [effectiveSelectedId, fetchAnalytics]);

  async function handleAskAi() {
    if (!analytics || aiLoading) return;
    setAiLoading(true);
    setAiError(null);

    let retentionSummary: string | undefined;
    if (analytics.retentionCurve.length >= 4) {
      const start = analytics.retentionCurve[0];
      const early =
        analytics.retentionCurve.find((p) => p.ratio >= 0.25) ??
        analytics.retentionCurve[Math.floor(analytics.retentionCurve.length * 0.25)];
      const mid =
        analytics.retentionCurve.find((p) => p.ratio >= 0.5) ??
        analytics.retentionCurve[Math.floor(analytics.retentionCurve.length * 0.5)];
      const end = analytics.retentionCurve[analytics.retentionCurve.length - 1];
      retentionSummary = `Start: ${Math.round(start.watchRatio * 100)}%, 25% mark: ${Math.round(early.watchRatio * 100)}%, 50% mark: ${Math.round(mid.watchRatio * 100)}%, End: ${Math.round(end.watchRatio * 100)}%`;
    }

    try {
      const res = await fetch("/api/ai/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          platform: analytics.platform,
          format: analytics.format,
          title: analytics.title,
          caption: analytics.caption,
          durationSeconds: analytics.durationSeconds,
          metrics: analytics.metrics,
          retentionSummary,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.error || "AI coaching failed");
      }
      setAiReport(json as AiCoachingReport);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "AI analysis failed";
      setAiError(msg);
      onNotify?.(msg);
    } finally {
      setAiLoading(false);
    }
  }

  function handleCopyHook() {
    if (!aiReport?.improvedTitleOrHook) return;
    navigator.clipboard.writeText(aiReport.improvedTitleOrHook).then(() => {
      setCopiedHook(true);
      onNotify?.("Copied improved hook to clipboard");
      setTimeout(() => setCopiedHook(false), 2000);
    });
  }

  const retentionPoints = analytics?.retentionCurve ?? [];
  const maxWatchRatio = useMemo(() => {
    if (retentionPoints.length === 0) return 1;
    return Math.max(1, ...retentionPoints.map((p) => p.watchRatio));
  }, [retentionPoints]);

  const svgWidth = 640;
  const svgHeight = 190;
  const padL = 38;
  const padR = 14;
  const padT = 14;
  const padB = 26;
  const plotW = svgWidth - padL - padR;
  const plotH = svgHeight - padT - padB;

  const linePath = useMemo(() => {
    if (retentionPoints.length === 0) return "";
    return retentionPoints
      .map((pt, i) => {
        const x = padL + pt.ratio * plotW;
        const y = padT + (1 - pt.watchRatio / maxWatchRatio) * plotH;
        return `${i === 0 ? "M" : "L"}${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(" ");
  }, [retentionPoints, maxWatchRatio, plotW, plotH]);

  const areaPath = useMemo(() => {
    if (!linePath || retentionPoints.length === 0) return "";
    const first = retentionPoints[0];
    const last = retentionPoints[retentionPoints.length - 1];
    const startX = padL + first.ratio * plotW;
    const endX = padL + last.ratio * plotW;
    const baseY = padT + plotH;
    return `${linePath} L${endX.toFixed(1)},${baseY} L${startX.toFixed(1)},${baseY} Z`;
  }, [linePath, retentionPoints, plotW, plotH]);

  const hoveredPoint =
    hoverIdx != null ? retentionPoints[hoverIdx] ?? null : null;

  return (
    <div className="studio-dot-grid flex h-full min-h-0 flex-col gap-4 overflow-hidden bg-canvas p-3.5 sm:p-4 lg:flex-row">
      {/* Section 1: Post Selector Card */}
      <aside className="flex max-h-[40vh] w-full shrink-0 flex-col overflow-hidden rounded-2xl border border-border-strong/80 bg-surface shadow-[0_10px_30px_rgba(0,0,0,0.22)] lg:h-full lg:max-h-none lg:w-[348px]">
        <div className="border-b border-border bg-surface-elevated/60 p-4">
          <div className="mb-3 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <span className="h-2 w-2 rounded-full bg-accent shadow-[0_0_8px_rgba(124,58,237,0.75)]" />
              <h2 className="font-display text-sm font-bold text-ink">
                Content Library
              </h2>
            </div>
            <span className="rounded-full border border-border bg-canvas px-2 py-0.5 font-mono text-[10px] font-semibold text-ink-muted">
              {filteredPosts.length} posts
            </span>
          </div>

          <div className="relative mb-2.5">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-ink-muted" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search videos, shorts, reels..."
              className="w-full rounded-lg border border-border bg-canvas py-1.5 pr-3 pl-8 text-xs text-ink placeholder:text-ink-muted focus:border-accent focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap gap-1">
            {(["all", "youtube", "instagram", "linkedin", "blog"] as const).map(
              (pf) => (
                <button
                  key={pf}
                  type="button"
                  onClick={() => setPlatformFilter(pf)}
                  className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-semibold transition-colors ${
                    platformFilter === pf
                      ? "bg-accent text-white"
                      : "bg-surface-elevated text-ink-muted hover:text-ink"
                  }`}
                >
                  {pf !== "all" && (
                    <PlatformIcon platform={pf} className="h-3 w-3" />
                  )}
                  {pf === "all" ? "All" : PLATFORM_META[pf].label}
                </button>
              )
            )}
          </div>
        </div>

        <div className="min-h-0 flex-1 divide-y divide-border/60 overflow-y-auto">
          {filteredPosts.length === 0 ? (
            <div className="p-6 text-center text-xs text-ink-muted">
              No posts match this filter yet.
            </div>
          ) : (
            filteredPosts.map((post) => {
              const acc = accountById.get(post.accountId);
              const isSelected = post.id === effectiveSelectedId;
              const isLive = post.status === "published";
              return (
                <button
                  key={post.id}
                  type="button"
                  onClick={() => setSelectedId(post.id)}
                  className={`flex w-full items-start gap-2.5 px-4 py-3 text-left transition-colors ${
                    isSelected
                      ? "bg-accent-soft/40 ring-1 ring-inset ring-accent/40"
                      : "hover:bg-surface-elevated/60"
                  }`}
                >
                  <div className="relative mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full ring-1 ring-border">
                    <ChannelAvatar
                      src={acc?.avatarUrl}
                      initials={
                        acc?.avatarInitials ??
                        post.platform.slice(0, 2).toUpperCase()
                      }
                      alt={acc?.name ?? post.platform}
                      className="h-8 w-8"
                      fallbackClassName="bg-canvas text-[10px] font-bold text-ink"
                    />
                    <span
                      className={`absolute -right-0.5 -bottom-0.5 flex h-3.5 w-3.5 items-center justify-center rounded-full border border-surface text-white ${PLATFORM_META[post.platform].barClass}`}
                    >
                      <PlatformIcon
                        platform={post.platform}
                        className="h-2 w-2"
                      />
                    </span>
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-semibold text-ink">
                      {post.title || post.caption.slice(0, 60) || "Untitled"}
                    </p>
                    <div className="mt-1 flex flex-wrap items-center gap-1.5">
                      <span className="rounded bg-surface-elevated px-1.5 py-0.5 font-mono text-[10px] font-semibold text-ink-secondary">
                        {post.format}
                      </span>
                      <span className="font-mono text-[10px] text-ink-muted">
                        {post.dateKey}
                      </span>
                      <span
                        className={`ml-auto rounded-full px-1.5 py-0.5 font-mono text-[9px] font-semibold ${
                          isLive
                            ? "bg-status-live/15 text-status-live"
                            : "bg-surface-elevated text-ink-muted"
                        }`}
                      >
                        {post.status}
                      </span>
                    </div>
                  </div>
                </button>
              );
            })
          )}
        </div>
      </aside>

      {/* Section 2: Analytics Inspector Card */}
      <section className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-2xl border border-border-strong/80 bg-surface/85 shadow-[0_10px_30px_rgba(0,0,0,0.22)]">
        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-border bg-surface-elevated/60 px-5 py-3">
          <div className="flex items-center gap-2">
            <BarChart3 className="h-3.5 w-3.5 text-accent-hover" />
            <span className="font-display text-xs font-bold tracking-wide text-ink uppercase">
              Performance Inspector
            </span>
          </div>
          {selectedPost && (
            <span className="truncate rounded-full border border-border bg-canvas px-2.5 py-0.5 font-mono text-[10px] text-ink-muted">
              {PLATFORM_META[selectedPost.platform].label} ·{" "}
              {selectedPost.format} · {selectedPost.dateKey}
            </span>
          )}
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto p-5 lg:p-6">
        {!selectedPost ? (
          <div className="flex h-full flex-col items-center justify-center gap-3 text-center">
            <BarChart3 className="h-10 w-10 text-ink-muted/50" />
            <p className="text-sm font-semibold text-ink">
              Select a video, reel, or post to inspect analytics
            </p>
            <p className="max-w-sm text-xs text-ink-muted">
              Click any item on the left to load live performance stats,
              audience retention, and AI improvement coaching.
            </p>
          </div>
        ) : (
          <div className="mx-auto flex max-w-[1040px] flex-col gap-5">
            {/* Hero Header */}
            <div className="flex flex-col justify-between gap-4 rounded-2xl border border-border bg-surface p-5 sm:flex-row sm:items-center">
              <div className="flex min-w-0 items-center gap-4">
                {analytics?.thumbnailUrl ? (
                  /* eslint-disable-next-line @next/next/no-img-element */
                  <img
                    src={analytics.thumbnailUrl}
                    alt={selectedPost.title}
                    className="h-16 w-28 shrink-0 rounded-xl border border-border object-cover"
                  />
                ) : (
                  <div className="flex h-16 w-24 shrink-0 items-center justify-center rounded-xl border border-border bg-surface-elevated">
                    <PlatformIcon
                      platform={selectedPost.platform}
                      className={`h-6 w-6 ${PLATFORM_META[selectedPost.platform].colorClass}`}
                    />
                  </div>
                )}

                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center gap-1 rounded-md bg-surface-elevated px-2 py-0.5 font-mono text-[10px] font-semibold text-ink-secondary">
                      <PlatformIcon
                        platform={selectedPost.platform}
                        className={`h-3 w-3 ${PLATFORM_META[selectedPost.platform].colorClass}`}
                      />
                      {selectedPost.format}
                    </span>
                    {analytics?.durationSeconds != null && (
                      <span className="rounded-md bg-surface-elevated px-2 py-0.5 font-mono text-[10px] text-ink-muted">
                        {formatDuration(analytics.durationSeconds)}
                      </span>
                    )}
                    <span className="font-mono text-[10px] text-ink-muted">
                      {selectedPost.dateKey}
                    </span>
                  </div>
                  <h1 className="mt-1.5 truncate font-display text-lg font-bold text-ink">
                    {selectedPost.title || "Untitled Post"}
                  </h1>
                  {analytics?.externalPostUrl && (
                    <a
                      href={analytics.externalPostUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="mt-1 inline-flex items-center gap-1 text-xs font-medium text-accent-hover hover:underline"
                    >
                      Open on {PLATFORM_META[selectedPost.platform].label}
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  )}
                </div>
              </div>

              <div className="flex shrink-0 flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => fetchAnalytics(selectedPost.id)}
                  disabled={loadingStats}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-border-strong bg-surface-elevated px-3 py-2 text-xs font-semibold text-ink-secondary transition-colors hover:border-accent hover:text-ink disabled:opacity-50"
                >
                  <RefreshCw
                    className={`h-3.5 w-3.5 ${loadingStats ? "animate-spin text-accent-hover" : ""}`}
                  />
                  Refresh
                </button>
                <button
                  type="button"
                  onClick={handleAskAi}
                  disabled={aiLoading || loadingStats || !analytics}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-accent px-4 py-2 text-xs font-semibold text-white shadow-[0_0_20px_rgba(124,58,237,0.35)] transition-colors hover:bg-accent-hover disabled:opacity-50"
                >
                  {aiLoading ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Sparkles className="h-3.5 w-3.5" />
                  )}
                  {aiLoading ? "Analyzing..." : "Ask AI how to improve"}
                </button>
              </div>
            </div>

            {/* Source / Reconnect Banner */}
            {analytics?.sourceStatus.note && (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-accent/35 bg-accent-soft/30 px-4 py-3 text-xs text-ink">
                <div className="flex items-start gap-2">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-accent-hover" />
                  <span>{analytics.sourceStatus.note}</span>
                </div>
                {analytics.sourceStatus.needsAnalyticsReconnect && (
                  <a
                    href={`/api/oauth/${analytics.platform}/connect`}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-accent px-3 py-1.5 text-xs font-semibold text-white hover:bg-accent-hover"
                  >
                    <Link2 className="h-3.5 w-3.5" />
                    Reconnect {PLATFORM_META[analytics.platform].label}
                  </a>
                )}
              </div>
            )}

            {statsError && (
              <div className="rounded-xl border border-yt/40 bg-yt-soft/30 px-4 py-3 text-xs font-medium text-yt">
                {statsError}
              </div>
            )}

            {loadingStats ? (
              <div className="flex items-center justify-center gap-2 rounded-2xl border border-border bg-surface py-16 text-xs text-ink-muted">
                <Loader2 className="h-4 w-4 animate-spin text-accent-hover" />
                Fetching live analytics from{" "}
                {PLATFORM_META[selectedPost.platform].label}...
              </div>
            ) : analytics ? (
              <>
                {/* KPI Cards */}
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  <MetricCard
                    icon={Eye}
                    label={
                      analytics.platform === "instagram" &&
                      analytics.metrics.views === 0 &&
                      analytics.metrics.reach != null
                        ? "Reach"
                        : "Views"
                    }
                    value={formatCompact(
                      analytics.platform === "instagram" &&
                        analytics.metrics.views === 0 &&
                        analytics.metrics.reach != null
                        ? analytics.metrics.reach
                        : analytics.metrics.views
                    )}
                    sub={
                      analytics.platform === "youtube" &&
                      analytics.metrics.engagementRate != null
                        ? `${analytics.metrics.engagementRate}% eng. rate`
                        : undefined
                    }
                  />
                  {analytics.platform === "youtube" ? (
                    <>
                      <MetricCard
                        icon={Zap}
                        label="Engaged Views"
                        value={
                          analytics.metrics.engagedViews != null
                            ? formatCompact(analytics.metrics.engagedViews)
                            : "Processing"
                        }
                        sub={
                          analytics.metrics.stayedToWatchPct != null
                            ? `${analytics.metrics.stayedToWatchPct}% stayed`
                            : "24–48h YT delay"
                        }
                        accent
                      />
                      <MetricCard
                        icon={Clock}
                        label="Avg Watch Duration"
                        value={
                          analytics.metrics.averageViewDurationSeconds != null
                            ? formatDuration(
                                analytics.metrics.averageViewDurationSeconds
                              )
                            : "Processing"
                        }
                        sub={
                          analytics.durationSeconds != null
                            ? `of ${formatDuration(analytics.durationSeconds)} video`
                            : undefined
                        }
                      />
                      <MetricCard
                        icon={TrendingUp}
                        label="Retention (Avg %)"
                        value={
                          analytics.metrics.averageViewPercentage != null
                            ? `${analytics.metrics.averageViewPercentage.toFixed(1)}%`
                            : "Processing"
                        }
                        sub={
                          analytics.metrics.estimatedMinutesWatched != null
                            ? `${
                                analytics.metrics.estimatedMinutesWatched >= 60
                                  ? `${(analytics.metrics.estimatedMinutesWatched / 60).toFixed(1)}h`
                                  : `${Math.round(analytics.metrics.estimatedMinutesWatched)}m`
                              } watch time`
                            : "24–48h YT delay"
                        }
                        accent
                      />
                    </>
                  ) : analytics.platform === "instagram" ? (
                    <>
                      <MetricCard
                        icon={Users}
                        label="Unique Views (Reach)"
                        value={
                          analytics.metrics.reach != null
                            ? formatCompact(analytics.metrics.reach)
                            : "—"
                        }
                        sub={
                          analytics.metrics.engagementRate != null
                            ? `${analytics.metrics.engagementRate}% eng.`
                            : undefined
                        }
                      />
                      <MetricCard
                        icon={Clock}
                        label="Avg Watch Duration"
                        value={
                          analytics.metrics.averageViewDurationSeconds != null
                            ? formatDuration(
                                analytics.metrics.averageViewDurationSeconds
                              )
                            : "—"
                        }
                        sub={
                          analytics.metrics.estimatedMinutesWatched != null
                            ? `${analytics.metrics.estimatedMinutesWatched}m total watch`
                            : undefined
                        }
                        accent
                      />
                      <MetricCard
                        icon={Heart}
                        label="Likes & Saves"
                        value={formatCompact(
                          analytics.metrics.likes + (analytics.metrics.saves ?? 0)
                        )}
                        sub={`${analytics.metrics.comments} comments · ${analytics.metrics.shares} shares`}
                      />
                    </>
                  ) : (
                    <>
                      <MetricCard
                        icon={Heart}
                        label="Likes / Reactions"
                        value={formatCompact(analytics.metrics.likes)}
                      />
                      <MetricCard
                        icon={MessageCircle}
                        label="Comments"
                        value={formatCompact(analytics.metrics.comments)}
                      />
                      <MetricCard
                        icon={TrendingUp}
                        label="Engagement Rate"
                        value={
                          analytics.metrics.engagementRate != null
                            ? `${analytics.metrics.engagementRate}%`
                            : "—"
                        }
                        accent
                      />
                    </>
                  )}
                </div>

                {/* YouTube Secondary Studio Metrics Row (Watch Time, Unique Views, Subs, Shares) */}
                {analytics.platform === "youtube" && (
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                    <MiniStat
                      icon={Clock}
                      label="Total Watch Time"
                      value={
                        analytics.metrics.estimatedMinutesWatched != null
                          ? analytics.metrics.estimatedMinutesWatched >= 60
                            ? `${(analytics.metrics.estimatedMinutesWatched / 60).toFixed(1)} hrs`
                            : `${Math.round(analytics.metrics.estimatedMinutesWatched)} min`
                          : "—"
                      }
                    />
                    <MiniStat
                      icon={Users}
                      label="Unique Views"
                      value={
                        analytics.metrics.uniqueViewers != null
                          ? formatCompact(analytics.metrics.uniqueViewers)
                          : "Studio only"
                      }
                      title="YouTube Analytics API v2 does not expose Unique Viewers — only available inside YouTube Studio."
                    />
                    <MiniStat
                      icon={UserPlus}
                      label="Subscribers"
                      value={
                        analytics.metrics.subscribersGained != null
                          ? `+${analytics.metrics.subscribersGained - (analytics.metrics.subscribersLost ?? 0)}`
                          : "—"
                      }
                    />
                    <MiniStat
                      icon={Share2}
                      label="Shares"
                      value={formatCompact(analytics.metrics.shares)}
                    />
                  </div>
                )}

                {/* Secondary Engagement Strip */}
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  <MiniStat
                    icon={Heart}
                    label="Likes"
                    value={formatCompact(analytics.metrics.likes)}
                  />
                  <MiniStat
                    icon={MessageCircle}
                    label="Comments"
                    value={formatCompact(analytics.metrics.comments)}
                  />
                  <MiniStat
                    icon={Share2}
                    label="Shares"
                    value={formatCompact(analytics.metrics.shares)}
                  />
                  <MiniStat
                    icon={Bookmark}
                    label={
                      analytics.platform === "instagram"
                        ? "Saves"
                        : "Engagement"
                    }
                    value={
                      analytics.platform === "instagram"
                        ? analytics.metrics.saves != null
                          ? formatCompact(analytics.metrics.saves)
                          : "—"
                        : analytics.metrics.engagementRate != null
                          ? `${analytics.metrics.engagementRate}%`
                          : "—"
                    }
                  />
                </div>

                {/* YouTube Studio-style "How viewers engaged" (Stayed to watch vs Swiped away) */}
                {analytics.platform === "youtube" && (
                  <div className="rounded-2xl border border-border bg-surface p-5">
                    <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h3 className="font-display text-sm font-bold text-ink">
                          How viewers engaged
                        </h3>
                        <p className="text-xs text-ink-muted">
                          Stayed to watch vs. Swiped away (calculated from live
                          YouTube Engaged Views ÷ Total Views)
                        </p>
                      </div>
                      {analytics.metrics.stayedToWatchPct != null && (
                        <span className="rounded-full border border-accent/35 bg-accent-soft px-2.5 py-0.5 font-mono text-[11px] font-semibold text-accent-hover">
                          {analytics.metrics.stayedToWatchPct}% stayed
                        </span>
                      )}
                    </div>

                    {analytics.metrics.stayedToWatchPct != null &&
                    analytics.metrics.swipedAwayPct != null ? (
                      <div className="space-y-3">
                        <div className="flex h-4 w-full overflow-hidden rounded-full bg-surface-elevated ring-1 ring-border">
                          <div
                            className="h-full bg-gradient-to-r from-accent to-accent-hover transition-all duration-500"
                            style={{
                              width: `${analytics.metrics.stayedToWatchPct}%`,
                            }}
                            title={`Stayed to watch: ${analytics.metrics.stayedToWatchPct}%`}
                          />
                          <div
                            className="h-full bg-ink-muted/35 transition-all duration-500"
                            style={{
                              width: `${analytics.metrics.swipedAwayPct}%`,
                            }}
                            title={`Swiped away: ${analytics.metrics.swipedAwayPct}%`}
                          />
                        </div>

                        <div className="grid grid-cols-2 gap-3">
                          <div className="flex items-center justify-between rounded-xl border border-accent/30 bg-accent-soft/15 px-3.5 py-2.5">
                            <div className="flex items-center gap-2">
                              <span className="h-2.5 w-2.5 rounded-full bg-accent" />
                              <div>
                                <p className="text-xs font-semibold text-ink">
                                  Stayed to watch
                                </p>
                                <p className="font-mono text-[10px] text-ink-muted">
                                  {(
                                    analytics.metrics.engagedViews ?? 0
                                  ).toLocaleString()}{" "}
                                  engaged views
                                </p>
                              </div>
                            </div>
                            <span className="font-display text-lg font-bold text-accent-hover">
                              {analytics.metrics.stayedToWatchPct}%
                            </span>
                          </div>

                          <div className="flex items-center justify-between rounded-xl border border-border bg-canvas px-3.5 py-2.5">
                            <div className="flex items-center gap-2">
                              <span className="h-2.5 w-2.5 rounded-full bg-ink-muted/50" />
                              <div>
                                <p className="text-xs font-semibold text-ink">
                                  Swiped away
                                </p>
                                <p className="font-mono text-[10px] text-ink-muted">
                                  {Math.max(
                                    0,
                                    analytics.metrics.views -
                                      (analytics.metrics.engagedViews ?? 0)
                                  ).toLocaleString()}{" "}
                                  swipes
                                </p>
                              </div>
                            </div>
                            <span className="font-display text-lg font-bold text-ink-secondary">
                              {analytics.metrics.swipedAwayPct}%
                            </span>
                          </div>
                        </div>
                      </div>
                    ) : (
                      <div className="rounded-xl border border-dashed border-border bg-canvas/70 px-4 py-5 text-center text-xs text-ink-muted">
                        Viewer engagement split (Stayed to watch vs. Swiped
                        away) populates once YouTube Analytics finishes
                        processing (24–48h after publish).
                      </div>
                    )}
                  </div>
                )}

                {/* Audience Retention Curve (YouTube) */}
                {analytics.platform === "youtube" && (
                  <div className="rounded-2xl border border-border bg-surface p-5">
                    <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h3 className="font-display text-sm font-bold text-ink">
                          Audience Retention Curve
                        </h3>
                        <p className="text-xs text-ink-muted">
                          {retentionPoints.length > 0
                            ? "Percentage of viewers still watching across the video duration (YouTube Studio organic retention)"
                            : "YouTube publishes the 100-point retention curve 24–48 hours after a video goes live once it has enough views."}
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        {analytics.metrics.relativeRetentionAvg != null && (
                          <span className="rounded-lg border border-status-live/35 bg-status-live/10 px-2.5 py-1 font-mono text-[11px] font-semibold text-status-live">
                            {analytics.metrics.relativeRetentionAvg >= 60
                              ? "Above average"
                              : analytics.metrics.relativeRetentionAvg >= 40
                                ? "Typical"
                                : "Below average"}{" "}
                            ({analytics.metrics.relativeRetentionAvg}th pct)
                          </span>
                        )}
                        {hoveredPoint && (
                          <div className="rounded-lg border border-accent/40 bg-accent-soft px-3 py-1 font-mono text-xs font-semibold text-accent-hover">
                            {Math.round(hoveredPoint.ratio * 100)}% elapsed ·{" "}
                            {Math.round(hoveredPoint.watchRatio * 100)}%
                            watching
                          </div>
                        )}
                      </div>
                    </div>

                    {retentionPoints.length > 0 ? (
                      <div className="w-full overflow-x-auto">
                        <svg
                          viewBox={`0 0 ${svgWidth} ${svgHeight}`}
                          className="h-52 w-full min-w-[460px]"
                          onMouseLeave={() => setHoverIdx(null)}
                        >
                          <defs>
                            <linearGradient
                              id="sbRetentionGrad"
                              x1="0"
                              y1="0"
                              x2="0"
                              y2="1"
                            >
                              <stop
                                offset="0%"
                                stopColor="#7C3AED"
                                stopOpacity="0.45"
                              />
                              <stop
                                offset="100%"
                                stopColor="#7C3AED"
                                stopOpacity="0.02"
                              />
                            </linearGradient>
                          </defs>

                          {/* Horizontal grid lines */}
                          {[0, 0.25, 0.5, 0.75, 1].map((tick) => {
                            const y = padT + (1 - tick) * plotH;
                            return (
                              <g key={tick}>
                                <line
                                  x1={padL}
                                  y1={y}
                                  x2={svgWidth - padR}
                                  y2={y}
                                  stroke="currentColor"
                                  strokeOpacity={0.1}
                                  strokeDasharray="3 3"
                                />
                                <text
                                  x={padL - 8}
                                  y={y + 3}
                                  textAnchor="end"
                                  className="fill-ink-muted font-mono text-[10px]"
                                >
                                  {Math.round(tick * maxWatchRatio * 100)}%
                                </text>
                              </g>
                            );
                          })}

                          {/* X-axis labels */}
                          {[0, 0.25, 0.5, 0.75, 1].map((tick) => (
                            <text
                              key={tick}
                              x={padL + tick * plotW}
                              y={svgHeight - 6}
                              textAnchor="middle"
                              className="fill-ink-muted font-mono text-[10px]"
                            >
                              {Math.round(tick * 100)}%
                            </text>
                          ))}

                          <path d={areaPath} fill="url(#sbRetentionGrad)" />
                          <path
                            d={linePath}
                            fill="none"
                            stroke="#8B5CF6"
                            strokeWidth="2.5"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                          />

                          {/* Hover targets */}
                          {retentionPoints.map((pt, i) => {
                            const x = padL + pt.ratio * plotW;
                            const y =
                              padT + (1 - pt.watchRatio / maxWatchRatio) * plotH;
                            return (
                              <g key={i}>
                                {hoverIdx === i && (
                                  <>
                                    <line
                                      x1={x}
                                      y1={padT}
                                      x2={x}
                                      y2={padT + plotH}
                                      stroke="#8B5CF6"
                                      strokeOpacity={0.45}
                                      strokeDasharray="3 3"
                                    />
                                    <circle
                                      cx={x}
                                      cy={y}
                                      r={4.5}
                                      fill="#8B5CF6"
                                      stroke="#fff"
                                      strokeWidth={1.5}
                                    />
                                  </>
                                )}
                                <rect
                                  x={x - plotW / retentionPoints.length / 2}
                                  y={padT}
                                  width={Math.max(
                                    6,
                                    plotW / retentionPoints.length
                                  )}
                                  height={plotH}
                                  fill="transparent"
                                  onMouseEnter={() => setHoverIdx(i)}
                                />
                              </g>
                            );
                          })}
                        </svg>
                      </div>
                    ) : (
                      <div className="rounded-xl border border-dashed border-border bg-canvas/70 px-4 py-6 text-center text-xs text-ink-muted">
                        Retention curve not ready for this video yet — try any
                        YouTube Short/Video published more than 48 hours ago to
                        inspect the live retention graph.
                      </div>
                    )}
                  </div>
                )}

                {/* Engagement Breakdown */}
                <div className="rounded-2xl border border-border bg-surface p-5">
                  <div className="mb-3">
                    <h3 className="font-display text-sm font-bold text-ink">
                      Engagement Breakdown
                    </h3>
                    <p className="text-xs text-ink-muted">
                      Relative distribution of interactions on this post
                    </p>
                  </div>

                  <div className="space-y-3 pt-1">
                    {[
                      {
                        label: "Likes / Reactions",
                        val: analytics.metrics.likes,
                        color: "bg-accent",
                      },
                      {
                        label: "Comments",
                        val: analytics.metrics.comments,
                        color: "bg-li",
                      },
                      {
                        label: "Shares",
                        val: analytics.metrics.shares,
                        color: "bg-status-live",
                      },
                      ...(analytics.metrics.saves != null
                        ? [
                            {
                              label: "Saves",
                              val: analytics.metrics.saves,
                              color: "bg-ig",
                            },
                          ]
                        : []),
                    ].map((row) => {
                      const maxVal = Math.max(
                        1,
                        analytics.metrics.likes,
                        analytics.metrics.comments,
                        analytics.metrics.shares,
                        analytics.metrics.saves ?? 0
                      );
                      const pct = Math.round((row.val / maxVal) * 100);
                      return (
                        <div key={row.label} className="space-y-1">
                          <div className="flex items-center justify-between text-xs">
                            <span className="text-ink-secondary">
                              {row.label}
                            </span>
                            <span className="font-mono font-semibold text-ink">
                              {row.val.toLocaleString()}
                            </span>
                          </div>
                          <div className="h-2 w-full overflow-hidden rounded-full bg-surface-elevated">
                            <div
                              className={`h-full rounded-full ${row.color} transition-all duration-500`}
                              style={{
                                width: `${Math.max(pct, row.val > 0 ? 4 : 0)}%`,
                              }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* AI Growth Coach Card */}
                <div className="rounded-2xl border border-accent/35 bg-surface p-5">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5">
                      <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-accent-soft text-accent-hover ring-1 ring-accent/35">
                        <Sparkles className="h-4.5 w-4.5" />
                      </div>
                      <div>
                        <h3 className="font-display text-sm font-bold text-ink">
                          AI Performance Coach
                        </h3>
                        <p className="text-xs text-ink-muted">
                          Diagnose retention drop-offs, packaging, and hook
                          strength using this post&apos;s live numbers.
                        </p>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={handleAskAi}
                      disabled={aiLoading}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-accent px-3.5 py-2 text-xs font-semibold text-white hover:bg-accent-hover disabled:opacity-50"
                    >
                      {aiLoading ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Sparkles className="h-3.5 w-3.5" />
                      )}
                      {aiReport
                        ? "Re-run AI Analysis"
                        : "Ask AI how to improve"}
                    </button>
                  </div>

                  {aiError && (
                    <p className="mt-3 rounded-lg border border-yt/35 bg-yt-soft/25 px-3.5 py-2.5 text-xs text-yt">
                      {aiError}
                    </p>
                  )}

                  {aiReport && (
                    <div className="mt-4 space-y-4 border-t border-border pt-4">
                      <div className="flex flex-wrap items-center gap-4">
                        <div className="flex h-14 w-14 shrink-0 flex-col items-center justify-center rounded-2xl border border-accent/45 bg-accent-soft">
                          <span className="font-display text-lg font-bold text-accent-hover">
                            {aiReport.score}
                          </span>
                          <span className="font-mono text-[9px] text-ink-muted">
                            / 100
                          </span>
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-semibold text-ink">
                            {aiReport.verdict}
                          </p>
                          {aiReport.provider && (
                            <p className="mt-0.5 font-mono text-[10px] text-ink-muted">
                              Powered by {aiReport.provider}
                            </p>
                          )}
                        </div>
                      </div>

                      <div className="grid gap-3 md:grid-cols-2">
                        <div className="rounded-xl border border-status-live/30 bg-status-live/5 p-3.5">
                          <p className="mb-2 font-mono text-[10px] font-semibold tracking-wider text-status-live uppercase">
                            What worked
                          </p>
                          <ul className="space-y-1.5 text-xs text-ink-secondary">
                            {aiReport.whatWorked.map((item, i) => (
                              <li key={i} className="flex gap-2">
                                <span className="text-status-live">•</span>
                                <span>{item}</span>
                              </li>
                            ))}
                          </ul>
                        </div>

                        <div className="rounded-xl border border-yt/30 bg-yt-soft/20 p-3.5">
                          <p className="mb-2 font-mono text-[10px] font-semibold tracking-wider text-yt uppercase">
                            Bottlenecks to fix
                          </p>
                          <ul className="space-y-1.5 text-xs text-ink-secondary">
                            {aiReport.bottlenecks.map((item, i) => (
                              <li key={i} className="flex gap-2">
                                <span className="text-yt">•</span>
                                <span>{item}</span>
                              </li>
                            ))}
                          </ul>
                        </div>
                      </div>

                      <div>
                        <p className="mb-2 font-mono text-[10px] font-semibold tracking-wider text-ink-muted uppercase">
                          Next-post action plan
                        </p>
                        <div className="grid gap-2.5 sm:grid-cols-3">
                          {aiReport.actionPlan.map((step, i) => (
                            <div
                              key={i}
                              className="rounded-xl border border-border bg-canvas p-3"
                            >
                              <span className="inline-block rounded bg-accent-soft px-1.5 py-0.5 font-mono text-[10px] font-semibold text-accent-hover">
                                {step.area}
                              </span>
                              <p className="mt-1.5 text-xs leading-relaxed text-ink-secondary">
                                {step.recommendation}
                              </p>
                            </div>
                          ))}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-accent/35 bg-canvas px-4 py-3">
                        <div className="min-w-0 flex-1">
                          <p className="font-mono text-[10px] font-semibold tracking-wider text-accent-hover uppercase">
                            Stronger title / opening hook
                          </p>
                          <p className="mt-0.5 text-sm font-semibold text-ink">
                            {aiReport.improvedTitleOrHook}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={handleCopyHook}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-border-strong bg-surface-elevated px-3 py-1.5 text-xs font-semibold text-ink-secondary hover:border-accent hover:text-ink"
                        >
                          {copiedHook ? (
                            <Check className="h-3.5 w-3.5 text-status-live" />
                          ) : (
                            <Copy className="h-3.5 w-3.5" />
                          )}
                          {copiedHook ? "Copied" : "Copy"}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </>
            ) : null}
          </div>
        )}
        </div>
      </section>
    </div>
  );
}

function MetricCard({
  icon: Icon,
  label,
  value,
  sub,
  accent,
}: {
  icon: typeof Eye;
  label: string;
  value: string;
  sub?: string;
  accent?: boolean;
}) {
  return (
    <div
      className={`rounded-xl border p-4 ${
        accent
          ? "border-accent/40 bg-accent-soft/20"
          : "border-border bg-surface"
      }`}
    >
      <div className="flex items-center justify-between text-ink-muted">
        <span className="text-xs font-medium">{label}</span>
        <Icon className={`h-4 w-4 ${accent ? "text-accent-hover" : ""}`} />
      </div>
      <p className="mt-2 font-display text-2xl font-bold text-ink">{value}</p>
      {sub && <p className="mt-0.5 font-mono text-[11px] text-ink-muted">{sub}</p>}
    </div>
  );
}

function MiniStat({
  icon: Icon,
  label,
  value,
  title,
}: {
  icon: typeof Eye;
  label: string;
  value: string;
  title?: string;
}) {
  return (
    <div
      title={title}
      className="flex items-center justify-between rounded-xl border border-border bg-surface px-3.5 py-2.5"
    >
      <span className="inline-flex items-center gap-1.5 text-xs text-ink-muted">
        <Icon className="h-3.5 w-3.5" />
        {label}
      </span>
      <span className="font-mono text-xs font-semibold text-ink">{value}</span>
    </div>
  );
}
