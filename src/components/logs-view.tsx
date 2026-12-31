"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowUpDown,
  CheckCircle2,
  Clock,
  Cloud,
  Database,
  ExternalLink,
  Filter,
  Loader2,
  Play,
  Plus,
  RefreshCw,
  ScrollText,
  Search,
  Terminal,
  XCircle,
} from "lucide-react";
import type { PostLogItem } from "@/app/api/logs/route";
import type { Platform } from "@/lib/types";
import { ChannelAvatar, PLATFORM_META, PlatformIcon } from "./platform-badge";

type LogSortOption =
  | "newest_schedule"
  | "oldest_schedule"
  | "recently_created"
  | "recently_published"
  | "failed_first"
  | "platform"
  | "title";

type LogConditionFilter =
  | "all"
  | "errors_only"
  | "workflows_only"
  | "first_comment_issues";

function effectiveTimestamp(item: PostLogItem): number {
  const iso = item.scheduledAt ?? item.publishedAt ?? item.createdAt;
  return iso ? new Date(iso).getTime() : 0;
}

interface LogsApiResponse {
  sources: {
    neon: { connected: boolean; branch: string; totalRows: number };
    cloudflare: {
      mode: "api" | "binding" | "unconfigured";
      workflowName: string;
    };
  };
  items: PostLogItem[];
}

interface LogsViewProps {
  onNotify?: (message: string) => void;
  onPostRetried?: () => void;
}

const STATUS_STYLES: Record<string, string> = {
  published: "bg-status-live/15 text-status-live border-status-live/30",
  scheduled: "bg-accent-soft text-accent-hover border-accent/35",
  processing: "bg-li/15 text-li border-li/35",
  failed: "bg-yt-soft text-yt border-yt/40",
  draft: "bg-surface-elevated text-ink-muted border-border",
};

function fmtTime(iso?: string | null): string {
  if (!iso) return "—";
  try {
    return new Date(iso).toLocaleString(undefined, {
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });
  } catch {
    return iso;
  }
}

export function LogsView({ onNotify, onPostRetried }: LogsViewProps) {
  const [data, setData] = useState<LogsApiResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshingTrace, setRefreshingTrace] = useState(false);
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [platformFilter, setPlatformFilter] = useState<"all" | Platform>("all");
  const [conditionFilter, setConditionFilter] =
    useState<LogConditionFilter>("all");
  const [sortBy, setSortBy] = useState<LogSortOption>("newest_schedule");
  const [search, setSearch] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const [noteText, setNoteText] = useState("");
  const [noteLevel, setNoteLevel] = useState<"info" | "success" | "error">(
    "info"
  );
  const [savingNote, setSavingNote] = useState(false);
  const [retrying, setRetrying] = useState(false);
  const [confirmRetry, setConfirmRetry] = useState(false);

  const fetchLogs = useCallback(async (focusTargetId?: string) => {
    if (focusTargetId) setRefreshingTrace(true);
    else setLoading(true);
    try {
      const url = focusTargetId
        ? `/api/logs?targetId=${encodeURIComponent(focusTargetId)}`
        : "/api/logs";
      const res = await fetch(url, { cache: "no-store" });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to load logs");
      setData(json as LogsApiResponse);
    } catch (err) {
      onNotify?.(
        err instanceof Error ? err.message : "Could not load execution logs"
      );
    } finally {
      setLoading(false);
      setRefreshingTrace(false);
    }
  }, [onNotify]);

  useEffect(() => {
    fetchLogs();
  }, [fetchLogs]);

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = (data?.items ?? []).filter((item) => {
      if (statusFilter !== "all" && item.status !== statusFilter) return false;
      if (platformFilter !== "all" && item.platform !== platformFilter) {
        return false;
      }
      if (
        conditionFilter === "errors_only" &&
        !item.lastError &&
        item.status !== "failed" &&
        !item.firstComment.error
      ) {
        return false;
      }
      if (conditionFilter === "workflows_only" && !item.workflowRunId) {
        return false;
      }
      if (
        conditionFilter === "first_comment_issues" &&
        !item.firstComment.error
      ) {
        return false;
      }
      if (q) {
        const hay =
          `${item.title} ${item.platform} ${item.format} ${item.accountName} ${item.workflowRunId ?? ""} ${item.lastError ?? ""} ${item.workflowNote ?? ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    return list.sort((a, b) => {
      switch (sortBy) {
        case "oldest_schedule":
          return effectiveTimestamp(a) - effectiveTimestamp(b);
        case "recently_created":
          return (
            new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
          );
        case "recently_published": {
          const aPub = a.publishedAt ? new Date(a.publishedAt).getTime() : 0;
          const bPub = b.publishedAt ? new Date(b.publishedAt).getTime() : 0;
          if (aPub !== bPub) return bPub - aPub;
          return effectiveTimestamp(b) - effectiveTimestamp(a);
        }
        case "failed_first": {
          const rank = (x: PostLogItem) =>
            x.status === "failed" || x.lastError
              ? 0
              : x.firstComment.error
                ? 1
                : x.status === "processing"
                  ? 2
                  : x.status === "scheduled"
                    ? 3
                    : 4;
          const rDiff = rank(a) - rank(b);
          if (rDiff !== 0) return rDiff;
          return effectiveTimestamp(b) - effectiveTimestamp(a);
        }
        case "platform": {
          const pDiff = a.platform.localeCompare(b.platform);
          if (pDiff !== 0) return pDiff;
          return effectiveTimestamp(b) - effectiveTimestamp(a);
        }
        case "title":
          return (a.title || a.caption || "").localeCompare(
            b.title || b.caption || ""
          );
        case "newest_schedule":
        default:
          return effectiveTimestamp(b) - effectiveTimestamp(a);
      }
    });
  }, [data, statusFilter, platformFilter, conditionFilter, sortBy, search]);

  const effectiveSelectedId = useMemo(() => {
    if (selectedId && filteredItems.some((i) => i.targetId === selectedId)) {
      return selectedId;
    }
    return filteredItems[0]?.targetId ?? null;
  }, [selectedId, filteredItems]);

  const selected = useMemo(
    () =>
      filteredItems.find((i) => i.targetId === effectiveSelectedId) ?? null,
    [filteredItems, effectiveSelectedId]
  );

  async function handleSelect(item: PostLogItem) {
    setSelectedId(item.targetId);
    if (item.workflowRunId && !item.cloudflare) {
      await fetchLogs(item.targetId);
    }
  }

  async function handleWriteLog(e: React.FormEvent) {
    e.preventDefault();
    if (!selected || !noteText.trim() || savingNote) return;
    setSavingNote(true);
    try {
      const res = await fetch("/api/logs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          targetId: selected.targetId,
          level: noteLevel,
          step: "manual-log",
          message: noteText.trim(),
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to write log");
      setNoteText("");
      onNotify?.("Saved log entry to Neon Postgres");
      await fetchLogs(selected.targetId);
    } catch (err) {
      onNotify?.(err instanceof Error ? err.message : "Could not write log");
    } finally {
      setSavingNote(false);
    }
  }

  async function handleRetryNow() {
    if (!selected || retrying) return;
    setRetrying(true);
    try {
      const res = await fetch(`/api/posts/${selected.targetId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode: "now" }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Retry failed");
      onNotify?.("Triggered immediate publish workflow");
      onPostRetried?.();
      await fetchLogs(selected.targetId);
    } catch (err) {
      onNotify?.(err instanceof Error ? err.message : "Could not retry post");
    } finally {
      setRetrying(false);
    }
  }

  const cfMode = data?.sources.cloudflare.mode ?? "unconfigured";

  return (
    <div className="studio-dot-grid flex h-full min-h-0 flex-col gap-3.5 overflow-hidden bg-canvas p-3.5 sm:p-4">
      {/* Top Dual-Source Status Bar */}
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 rounded-2xl border border-border-strong/80 bg-surface px-4 py-3 shadow-[0_6px_22px_rgba(0,0,0,0.18)]">
        <div className="flex flex-wrap items-center gap-2.5">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-status-live/35 bg-status-live/10 px-2.5 py-1 font-mono text-[11px] font-semibold text-status-live">
            <Database className="h-3.5 w-3.5" />
            Neon Postgres · {data?.sources.neon.branch ?? "main"} (
            {data?.sources.neon.totalRows ?? 0})
          </span>
          <span
            className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 font-mono text-[11px] font-semibold ${
              cfMode === "unconfigured"
                ? "border-border-strong bg-surface-elevated text-ink-muted"
                : "border-accent/40 bg-accent-soft text-accent-hover"
            }`}
          >
            <Cloud className="h-3.5 w-3.5" />
            Cloudflare Workflow ·{" "}
            {cfMode === "api"
              ? "Live REST API (full steps)"
              : cfMode === "binding"
                ? "Live Worker Binding"
                : "Local Mode (binding active on CF)"}
          </span>
        </div>

        <button
          type="button"
          onClick={() => fetchLogs(effectiveSelectedId ?? undefined)}
          disabled={loading || refreshingTrace}
          className="inline-flex items-center gap-1.5 rounded-lg border border-border-strong bg-surface-elevated px-3 py-1.5 text-xs font-semibold text-ink-secondary hover:border-accent hover:text-ink disabled:opacity-50"
        >
          <RefreshCw
            className={`h-3.5 w-3.5 ${loading || refreshingTrace ? "animate-spin text-accent-hover" : ""}`}
          />
          Refresh logs
        </button>
      </div>

      {/* Main Dual-Section Split View */}
      <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-hidden lg:flex-row">
        {/* Section 1: Posts & Runs Queue */}
        <aside className="flex max-h-[40vh] w-full shrink-0 flex-col overflow-hidden rounded-2xl border border-border-strong/80 bg-surface shadow-[0_10px_30px_rgba(0,0,0,0.22)] lg:h-full lg:max-h-none lg:w-[368px]">
          <div className="space-y-2.5 border-b border-border bg-surface-elevated/60 p-3.5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="h-2 w-2 rounded-full bg-accent shadow-[0_0_8px_rgba(124,58,237,0.75)]" />
                <h2 className="font-display text-sm font-bold text-ink">
                  Scheduled &amp; Run Logs
                </h2>
              </div>
              <span className="rounded-full border border-border bg-canvas px-2 py-0.5 font-mono text-[10px] font-semibold text-ink-muted">
                {filteredItems.length}/{data?.items.length ?? 0}
              </span>
            </div>
            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-ink-muted" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Filter by title, workflow ID, or error..."
                className="w-full rounded-lg border border-border bg-canvas py-1.5 pr-3 pl-8 text-xs text-ink placeholder:text-ink-muted focus:border-accent focus:outline-none"
              />
            </div>

            {/* Sort & Condition Selectors */}
            <div className="grid grid-cols-2 gap-1.5">
              <label className="relative flex items-center">
                <ArrowUpDown className="pointer-events-none absolute left-2 h-3 w-3 text-ink-muted" />
                <select
                  aria-label="Sort logs by"
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value as LogSortOption)}
                  className="w-full appearance-none rounded-lg border border-border bg-canvas py-1.5 pr-2 pl-6.5 text-[11px] font-medium text-ink focus:border-accent focus:outline-none"
                >
                  <option value="newest_schedule">Date: Newest</option>
                  <option value="oldest_schedule">Date: Oldest</option>
                  <option value="failed_first">Failed first</option>
                  <option value="recently_published">Recently published</option>
                  <option value="recently_created">Recently synced/added</option>
                  <option value="platform">Platform (A–Z)</option>
                  <option value="title">Title (A–Z)</option>
                </select>
              </label>

              <label className="relative flex items-center">
                <Filter className="pointer-events-none absolute left-2 h-3 w-3 text-ink-muted" />
                <select
                  aria-label="Filter log condition"
                  value={conditionFilter}
                  onChange={(e) =>
                    setConditionFilter(e.target.value as LogConditionFilter)
                  }
                  className="w-full appearance-none rounded-lg border border-border bg-canvas py-1.5 pr-2 pl-6.5 text-[11px] font-medium text-ink focus:border-accent focus:outline-none"
                >
                  <option value="all">All records</option>
                  <option value="errors_only">Errors only</option>
                  <option value="workflows_only">Cloudflare Workflows</option>
                  <option value="first_comment_issues">Comment errors</option>
                </select>
              </label>
            </div>

            {/* Platform Filter Pills */}
            <div className="flex flex-wrap gap-1">
              {(["all", "youtube", "instagram", "linkedin", "blog"] as const).map(
                (pf) => (
                  <button
                    key={pf}
                    type="button"
                    onClick={() => setPlatformFilter(pf)}
                    className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-[10px] font-semibold transition-colors ${
                      platformFilter === pf
                        ? "bg-accent text-white"
                        : "bg-surface-elevated text-ink-muted hover:text-ink"
                    }`}
                  >
                    {pf !== "all" && (
                      <PlatformIcon platform={pf} className="h-2.5 w-2.5" />
                    )}
                    {pf === "all" ? "All platforms" : PLATFORM_META[pf].label}
                  </button>
                )
              )}
            </div>

            {/* Status Filter Pills */}
            <div className="flex flex-wrap items-center gap-1">
              {["all", "failed", "scheduled", "processing", "published", "draft"].map(
                (st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setStatusFilter(st)}
                    className={`rounded-md px-2 py-1 text-[10px] font-semibold capitalize transition-colors ${
                      statusFilter === st
                        ? "bg-accent text-white"
                        : "bg-surface-elevated text-ink-muted hover:text-ink"
                    }`}
                  >
                    {st}
                  </button>
                )
              )}
              <span className="ml-auto font-mono text-[10px] text-ink-muted">
                {filteredItems.length}/{data?.items.length ?? 0}
              </span>
            </div>
          </div>

          <div className="min-h-0 flex-1 divide-y divide-border/60 overflow-y-auto">
            {loading ? (
              <div className="flex items-center justify-center gap-2 py-12 text-xs text-ink-muted">
                <Loader2 className="h-4 w-4 animate-spin text-accent-hover" />
                Loading Neon &amp; Cloudflare logs...
              </div>
            ) : filteredItems.length === 0 ? (
              <div className="p-6 text-center text-xs text-ink-muted">
                No post logs match this filter.
              </div>
            ) : (
              filteredItems.map((item) => {
                const isSelected = item.targetId === effectiveSelectedId;
                return (
                  <button
                    key={item.targetId}
                    type="button"
                    onClick={() => handleSelect(item)}
                    className={`flex w-full items-start gap-2.5 px-4 py-3 text-left transition-colors ${
                      isSelected
                        ? "bg-accent-soft/40 ring-1 ring-inset ring-accent/40"
                        : "hover:bg-surface-elevated/60"
                    }`}
                  >
                    <div className="relative mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full ring-1 ring-border">
                      <ChannelAvatar
                        src={item.accountAvatarUrl ?? undefined}
                        initials={item.accountName.slice(0, 2).toUpperCase()}
                        alt={item.accountName}
                        className="h-8 w-8"
                        fallbackClassName="bg-canvas text-[10px] font-bold text-ink"
                      />
                      <span
                        className={`absolute -right-0.5 -bottom-0.5 flex h-3.5 w-3.5 items-center justify-center rounded-full border border-surface text-white ${PLATFORM_META[item.platform].barClass}`}
                      >
                        <PlatformIcon
                          platform={item.platform}
                          className="h-2 w-2"
                        />
                      </span>
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <p className="truncate text-xs font-semibold text-ink">
                          {item.title || item.caption.slice(0, 50) || "Untitled"}
                        </p>
                        <span
                          className={`shrink-0 rounded-full border px-1.5 py-0.5 font-mono text-[9px] font-semibold uppercase ${
                            STATUS_STYLES[item.status] ?? STATUS_STYLES.draft
                          }`}
                        >
                          {item.status}
                        </span>
                      </div>
                      <p className="mt-1 truncate font-mono text-[10px] text-ink-muted">
                        {item.format} ·{" "}
                        {fmtTime(
                          item.scheduledAt ?? item.publishedAt ?? item.createdAt
                        )}
                      </p>
                      {item.lastError ? (
                        <p className="mt-1 truncate text-[11px] font-medium text-yt">
                          {item.lastError}
                        </p>
                      ) : item.workflowNote ? (
                        <p className="mt-1 truncate text-[11px] text-ink-secondary">
                          {item.workflowNote}
                        </p>
                      ) : null}
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </aside>

        {/* Section 2: Unified Execution Inspector */}
        <section className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-2xl border border-border-strong/80 bg-surface/85 shadow-[0_10px_30px_rgba(0,0,0,0.22)]">
          <div className="flex shrink-0 items-center justify-between gap-3 border-b border-border bg-surface-elevated/60 px-5 py-3">
            <div className="flex items-center gap-2">
              <Terminal className="h-3.5 w-3.5 text-accent-hover" />
              <span className="font-display text-xs font-bold tracking-wide text-ink uppercase">
                Execution Inspector
              </span>
            </div>
            {selected && (
              <span className="truncate rounded-full border border-border bg-canvas px-2.5 py-0.5 font-mono text-[10px] text-ink-muted">
                {PLATFORM_META[selected.platform].label} · {selected.format} ·{" "}
                {selected.status}
              </span>
            )}
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto p-5 lg:p-6">
          {!selected ? (
            <div className="flex h-full flex-col items-center justify-center gap-3 text-center">
              <ScrollText className="h-10 w-10 text-ink-muted/50" />
              <p className="text-sm font-semibold text-ink">
                Select a scheduled post to inspect its Neon &amp; Cloudflare logs
              </p>
            </div>
          ) : (
            <div className="mx-auto flex max-w-[980px] flex-col gap-5">
              {/* Post Inspector Header */}
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border bg-surface p-5">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`rounded-full border px-2.5 py-0.5 font-mono text-[10px] font-semibold uppercase ${
                        STATUS_STYLES[selected.status] ?? STATUS_STYLES.draft
                      }`}
                    >
                      {selected.status}
                    </span>
                    <span className="font-mono text-[11px] text-ink-muted">
                      {PLATFORM_META[selected.platform].label} ·{" "}
                      {selected.format} · {selected.accountName}
                    </span>
                  </div>
                  <h2 className="mt-1.5 truncate font-display text-lg font-bold text-ink">
                    {selected.title || "Untitled Post"}
                  </h2>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {selected.externalPostUrl && (
                    <a
                      href={selected.externalPostUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1.5 rounded-lg border border-border-strong bg-surface-elevated px-3 py-2 text-xs font-semibold text-ink-secondary hover:border-accent hover:text-ink"
                    >
                      Open Post
                      <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                  )}
                  {(selected.status === "failed" ||
                    selected.status === "draft") &&
                    (confirmRetry ? (
                      <div className="flex items-center gap-1.5 rounded-lg border border-accent/40 bg-accent-soft/25 px-2.5 py-1.5">
                        <span className="text-[11px] font-medium text-ink">
                          Publish live now?
                        </span>
                        <button
                          type="button"
                          disabled={retrying}
                          onClick={() => setConfirmRetry(false)}
                          className="rounded px-2 py-0.5 text-[11px] font-medium text-ink-muted hover:text-ink"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          disabled={retrying}
                          onClick={async () => {
                            await handleRetryNow();
                            setConfirmRetry(false);
                          }}
                          className="inline-flex items-center gap-1 rounded bg-emerald-500 px-2.5 py-0.5 text-[11px] font-semibold text-white hover:bg-emerald-600 disabled:opacity-50"
                        >
                          {retrying && (
                            <Loader2 className="h-3 w-3 animate-spin" />
                          )}
                          Confirm
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmRetry(true)}
                        disabled={retrying}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-accent px-3.5 py-2 text-xs font-semibold text-white hover:bg-accent-hover disabled:opacity-50"
                      >
                        <Play className="h-3.5 w-3.5" />
                        Publish now
                      </button>
                    ))}
                </div>
              </div>

              {/* Error Callout if failed */}
              {selected.lastError && (
                <div className="rounded-xl border border-yt/40 bg-yt-soft/25 p-4">
                  <div className="flex items-center gap-2 text-xs font-bold text-yt">
                    <XCircle className="h-4 w-4 shrink-0" />
                    Last Recorded Error (Neon post_targets.last_error)
                  </div>
                  <pre className="mt-2 overflow-x-auto whitespace-pre-wrap break-words rounded-lg bg-canvas/80 p-3 font-mono text-xs text-yt">
                    {selected.lastError}
                  </pre>
                </div>
              )}

              {/* Two-Column Source Cards: Neon Postgres + Cloudflare Workflow */}
              <div className="grid gap-4 lg:grid-cols-2">
                {/* Neon Postgres Card */}
                <div className="rounded-2xl border border-border bg-surface p-4">
                  <div className="mb-3 flex items-center justify-between">
                    <span className="inline-flex items-center gap-1.5 font-display text-xs font-bold text-ink">
                      <Database className="h-4 w-4 text-status-live" />
                      Neon Postgres Record
                    </span>
                    <span className="font-mono text-[10px] text-ink-muted">
                      post_targets
                    </span>
                  </div>

                  <dl className="space-y-2 text-xs">
                    <MetaRow label="Target ID" value={selected.targetId} mono />
                    <MetaRow
                      label="Scheduled At"
                      value={fmtTime(selected.scheduledAt)}
                    />
                    <MetaRow
                      label="Published At"
                      value={fmtTime(selected.publishedAt)}
                    />
                    <MetaRow
                      label="Workflow Run ID"
                      value={selected.workflowRunId ?? "—"}
                      mono
                    />
                    <MetaRow
                      label="Workflow Note"
                      value={selected.workflowNote ?? "—"}
                    />
                    <MetaRow
                      label="First Comment"
                      value={
                        selected.firstComment.postedAt
                          ? `Posted (${fmtTime(selected.firstComment.postedAt)})`
                          : selected.firstComment.error
                            ? `Error: ${selected.firstComment.error}`
                            : selected.firstComment.text
                              ? "Queued"
                              : "None"
                      }
                    />
                  </dl>
                </div>

                {/* Cloudflare Worker / Workflow Card */}
                <div className="rounded-2xl border border-border bg-surface p-4">
                  <div className="mb-3 flex items-center justify-between">
                    <span className="inline-flex items-center gap-1.5 font-display text-xs font-bold text-ink">
                      <Cloud className="h-4 w-4 text-accent-hover" />
                      Cloudflare Worker / Workflow
                    </span>
                    {selected.workflowRunId && (
                      <button
                        type="button"
                        onClick={() => fetchLogs(selected.targetId)}
                        disabled={refreshingTrace}
                        className="font-mono text-[10px] font-semibold text-accent-hover hover:underline"
                      >
                        {refreshingTrace ? "Checking..." : "Check live status"}
                      </button>
                    )}
                  </div>

                  {!selected.workflowRunId ? (
                    <p className="text-xs text-ink-muted">
                      No Cloudflare Workflow instance was created for this row
                      (draft, external sync, or direct local run).
                    </p>
                  ) : selected.cloudflare ? (
                    <div className="space-y-3">
                      <dl className="space-y-2 text-xs">
                        <MetaRow
                          label="Instance Status"
                          value={selected.cloudflare.status}
                          mono
                        />
                        <MetaRow
                          label="Source"
                          value={selected.cloudflare.source}
                          mono
                        />
                        {selected.cloudflare.start && (
                          <MetaRow
                            label="Started"
                            value={fmtTime(selected.cloudflare.start)}
                          />
                        )}
                        {selected.cloudflare.end && (
                          <MetaRow
                            label="Ended"
                            value={fmtTime(selected.cloudflare.end)}
                          />
                        )}
                      </dl>

                      {selected.cloudflare.error && (
                        <div className="rounded-lg border border-yt/35 bg-yt-soft/25 p-2.5 font-mono text-[11px] text-yt">
                          {selected.cloudflare.error}
                        </div>
                      )}

                      {selected.cloudflare.note && (
                        <p className="rounded-lg border border-border bg-canvas p-2.5 text-[11px] text-ink-muted">
                          {selected.cloudflare.note}
                        </p>
                      )}

                      {selected.cloudflare.steps.length > 0 && (
                        <div className="space-y-1.5 border-t border-border pt-2.5">
                          <p className="font-mono text-[10px] font-semibold text-ink-muted uppercase">
                            Cloudflare Workflow Steps
                          </p>
                          {selected.cloudflare.steps.map((st, idx) => (
                            <div
                              key={idx}
                              className="flex items-start justify-between gap-2 rounded-lg border border-border/70 bg-canvas px-2.5 py-2 text-[11px]"
                            >
                              <div className="min-w-0">
                                <p className="font-mono font-semibold text-ink">
                                  {st.name}
                                </p>
                                {st.error && (
                                  <p className="mt-0.5 text-yt">{st.error}</p>
                                )}
                              </div>
                              <span
                                className={`shrink-0 font-mono text-[10px] ${
                                  st.error
                                    ? "text-yt"
                                    : st.success === false
                                      ? "text-yt"
                                      : "text-status-live"
                                }`}
                              >
                                {st.error
                                  ? "error"
                                  : st.end
                                    ? "done"
                                    : "running"}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  ) : (
                    <p className="text-xs text-ink-muted">
                      Click &ldquo;Check live status&rdquo; above to query
                      Cloudflare for instance{" "}
                      <code className="font-mono text-ink">
                        {selected.workflowRunId}
                      </code>
                      .
                    </p>
                  )}
                </div>
              </div>

              {/* Execution Log Stream + Manual Log Writer */}
              <div className="rounded-2xl border border-border bg-surface p-5">
                <div className="mb-3 flex items-center justify-between">
                  <span className="inline-flex items-center gap-2 font-display text-sm font-bold text-ink">
                    <Terminal className="h-4 w-4 text-accent-hover" />
                    Post Log Stream
                  </span>
                  <span className="font-mono text-[10px] text-ink-muted">
                    {selected.neonLogs.length} entries
                  </span>
                </div>

                <div className="max-h-72 space-y-2 overflow-y-auto rounded-xl border border-border bg-canvas p-3 font-mono text-xs">
                  {selected.neonLogs.map((entry, idx) => (
                    <div
                      key={idx}
                      className="flex items-start gap-2.5 border-b border-border/40 pb-2 last:border-b-0 last:pb-0"
                    >
                      {entry.level === "error" ? (
                        <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-yt" />
                      ) : entry.level === "success" ? (
                        <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-status-live" />
                      ) : (
                        <Clock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-ink-muted" />
                      )}
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2 text-[10px] text-ink-muted">
                          <span>{fmtTime(entry.ts)}</span>
                          <span className="rounded bg-surface-elevated px-1.5 py-0.5 uppercase">
                            {entry.source}
                          </span>
                          <span className="text-accent-hover">{entry.step}</span>
                        </div>
                        <p
                          className={`mt-0.5 break-words ${
                            entry.level === "error"
                              ? "text-yt"
                              : entry.level === "success"
                                ? "text-status-live"
                                : "text-ink"
                          }`}
                        >
                          {entry.message}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>

                {/* Write a custom log entry */}
                <form
                  onSubmit={handleWriteLog}
                  className="mt-3 flex flex-col gap-2 sm:flex-row"
                >
                  <select
                    value={noteLevel}
                    onChange={(e) =>
                      setNoteLevel(
                        e.target.value as "info" | "success" | "error"
                      )
                    }
                    className="rounded-lg border border-border bg-canvas px-2.5 py-2 font-mono text-xs text-ink focus:border-accent focus:outline-none"
                  >
                    <option value="info">INFO</option>
                    <option value="success">SUCCESS</option>
                    <option value="error">ERROR</option>
                  </select>
                  <input
                    type="text"
                    value={noteText}
                    onChange={(e) => setNoteText(e.target.value)}
                    placeholder="Write a log note for this scheduled post..."
                    className="flex-1 rounded-lg border border-border bg-canvas px-3 py-2 text-xs text-ink placeholder:text-ink-muted focus:border-accent focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={savingNote || !noteText.trim()}
                    className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-accent px-3.5 py-2 text-xs font-semibold text-white hover:bg-accent-hover disabled:opacity-50"
                  >
                    {savingNote ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Plus className="h-3.5 w-3.5" />
                    )}
                    Write log
                  </button>
                </form>
              </div>
            </div>
          )}
          </div>
        </section>
      </div>
    </div>
  );
}

function MetaRow({
  label,
  value,
  mono,
}: {
  label: string;
  value: string;
  mono?: boolean;
}) {
  return (
    <div className="flex items-start justify-between gap-3 border-b border-border/40 pb-1.5 last:border-b-0 last:pb-0">
      <dt className="shrink-0 text-ink-muted">{label}</dt>
      <dd
        className={`text-right break-all text-ink ${
          mono ? "font-mono text-[11px]" : "font-medium"
        }`}
      >
        {value}
      </dd>
    </div>
  );
}
