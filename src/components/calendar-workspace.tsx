"use client";

import { useMemo, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Plus,
  Film,
  FileText,
  Image as ImageIcon,
  CalendarDays,
  LayoutGrid,
  ListOrdered,
  Clock,
} from "lucide-react";
import {
  buildMonthCells,
  buildWeekDays,
  formatShortDate,
  getStartOfWeek,
  TIME_ROWS,
  type MediaAsset,
  type ScheduledPost,
  type SocialAccount,
} from "@/lib/types";
import {
  ChannelAvatar,
  PLATFORM_META,
  PlatformIcon,
  StatusPill,
} from "./platform-badge";

interface CalendarWorkspaceProps {
  posts: ScheduledPost[];
  accounts: SocialAccount[];
  mediaAssets: MediaAsset[];
  enabledAccountIds: string[];
  onCreateAtCell: (dateKey: string, timeSlot?: string) => void;
  onSelectPost: (post: ScheduledPost) => void;
  onMovePost: (
    post: ScheduledPost,
    targetDateKey: string,
    targetTime?: string
  ) => void;
}

export function CalendarWorkspace({
  posts,
  accounts,
  mediaAssets,
  enabledAccountIds,
  onCreateAtCell,
  onSelectPost,
  onMovePost,
}: CalendarWorkspaceProps) {
  const accountById = useMemo(
    () => new Map(accounts.map((a) => [a.id, a])),
    [accounts]
  );
  const [viewMode, setViewMode] = useState<"week" | "month" | "list">("week");
  const [draggingPostId, setDraggingPostId] = useState<string | null>(null);
  const [dropTargetKey, setDropTargetKey] = useState<string | null>(null);
  const [weekStart, setWeekStart] = useState<Date>(() =>
    getStartOfWeek(new Date())
  );
  const [monthAnchor, setMonthAnchor] = useState<Date>(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), 1);
  });

  const weekDays = useMemo(() => buildWeekDays(weekStart), [weekStart]);
  const monthCells = useMemo(() => buildMonthCells(monthAnchor), [monthAnchor]);

  const rangeLabel = useMemo(() => {
    if (viewMode === "month") {
      return monthAnchor.toLocaleDateString("en-US", {
        month: "long",
        year: "numeric",
      });
    }
    const first = weekDays[0];
    const last = weekDays[6];
    const year = last.dateKey.slice(0, 4);
    if (first.monthShort === last.monthShort) {
      return `${first.monthShort} ${first.dateNum} – ${last.dateNum}, ${year}`;
    }
    return `${first.monthShort} ${first.dateNum} – ${last.monthShort} ${last.dateNum}, ${year}`;
  }, [viewMode, monthAnchor, weekDays]);

  function handleStep(direction: -1 | 1) {
    if (viewMode === "month") {
      setMonthAnchor(
        (prev) => new Date(prev.getFullYear(), prev.getMonth() + direction, 1)
      );
      return;
    }
    setWeekStart(
      (prev) =>
        new Date(
          prev.getFullYear(),
          prev.getMonth(),
          prev.getDate() + direction * 7
        )
    );
  }

  function handleJumpToday() {
    const now = new Date();
    setWeekStart(getStartOfWeek(now));
    setMonthAnchor(new Date(now.getFullYear(), now.getMonth(), 1));
  }

  const visiblePosts = useMemo(() => {
    const filtered = posts.filter((p) =>
      enabledAccountIds.includes(p.accountId)
    );
    // Sort newest / furthest upcoming first (matches YouTube Studio order)
    return [...filtered].sort((a, b) => {
      const ta = a.scheduledAt ? new Date(a.scheduledAt).getTime() : 0;
      const tb = b.scheduledAt ? new Date(b.scheduledAt).getTime() : 0;
      return tb - ta;
    });
  }, [posts, enabledAccountIds]);

  return (
    <div className="flex h-full flex-col">
      {/* Calendar Control Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border bg-surface/60 px-5 py-3">
        <div className="flex items-center gap-2.5">
          <div className="inline-flex items-center rounded-lg border border-border bg-surface-elevated p-0.5">
            <button
              type="button"
              onClick={() => handleStep(-1)}
              aria-label={viewMode === "month" ? "Previous month" : "Previous week"}
              className="rounded-md p-1.5 text-ink-secondary hover:bg-surface hover:text-ink"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={handleJumpToday}
              className="px-2.5 py-1 text-xs font-semibold text-ink hover:text-accent-hover"
            >
              Today
            </button>
            <button
              type="button"
              onClick={() => handleStep(1)}
              aria-label={viewMode === "month" ? "Next month" : "Next week"}
              className="rounded-md p-1.5 text-ink-secondary hover:bg-surface hover:text-ink"
            >
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>

          <h2 className="font-display text-sm font-semibold tracking-tight text-ink">
            {rangeLabel}
          </h2>

          <span className="hidden rounded-md border border-border bg-surface-elevated px-2 py-0.5 font-mono text-[10px] text-ink-muted sm:inline-block">
            IST (UTC+5:30)
          </span>
        </div>

        <div className="flex items-center gap-2">
          <div className="inline-flex rounded-lg border border-border bg-surface-elevated p-0.5">
            <button
              type="button"
              onClick={() => setViewMode("week")}
              className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                viewMode === "week"
                  ? "bg-accent text-white shadow-xs"
                  : "text-ink-muted hover:text-ink"
              }`}
            >
              <CalendarDays className="h-3.5 w-3.5" />
              Week
            </button>
            <button
              type="button"
              onClick={() => setViewMode("month")}
              className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                viewMode === "month"
                  ? "bg-accent text-white shadow-xs"
                  : "text-ink-muted hover:text-ink"
              }`}
            >
              <LayoutGrid className="h-3.5 w-3.5" />
              Month
            </button>
            <button
              type="button"
              onClick={() => setViewMode("list")}
              className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                viewMode === "list"
                  ? "bg-accent text-white shadow-xs"
                  : "text-ink-muted hover:text-ink"
              }`}
            >
              <ListOrdered className="h-3.5 w-3.5" />
              List
            </button>
          </div>
        </div>
      </div>

      {/* Main Calendar Canvas */}
      {viewMode === "week" ? (
        <div className="flex-1 overflow-auto">
          <div className="min-w-[860px]">
            {/* Sticky Day Header Row */}
            <div className="sticky top-0 z-10 grid grid-cols-[68px_repeat(7,minmax(0,1fr))] border-b border-border bg-surface">
              <div className="flex items-center justify-center border-r border-border font-mono text-[10px] font-medium text-ink-muted">
                TIME
              </div>
              {weekDays.map((day) => {
                const count = visiblePosts.filter(
                  (p) => p.dateKey === day.dateKey
                ).length;
                return (
                  <div
                    key={day.dateKey}
                    className={`flex items-center justify-between border-r border-border px-3 py-2.5 last:border-r-0 ${
                      day.isToday ? "bg-accent-soft/50" : ""
                    }`}
                  >
                    <div className="flex items-center gap-2">
                      <span
                        className={`text-xs font-medium ${
                          day.isToday ? "text-accent-hover" : "text-ink-muted"
                        }`}
                      >
                        {day.label}
                      </span>
                      <span
                        className={`inline-flex h-6 w-6 items-center justify-center rounded-full font-mono text-xs font-semibold ${
                          day.isToday ? "bg-accent text-white" : "text-ink"
                        }`}
                      >
                        {day.dateNum}
                      </span>
                    </div>
                    {count > 0 && (
                      <span className="font-mono text-[10px] text-ink-muted">
                        {count}
                      </span>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Time Slot Rows */}
            <div className="divide-y divide-border">
              {TIME_ROWS.map((timeSlot) => (
                <div
                  key={timeSlot}
                  className="grid min-h-[126px] grid-cols-[68px_repeat(7,minmax(0,1fr))]"
                >
                  <div className="flex items-start justify-center border-r border-border bg-surface/40 pt-3 font-mono text-[11px] font-medium text-ink-muted">
                    {timeSlot}
                  </div>

                  {weekDays.map((day) => {
                    const cellPosts = visiblePosts.filter(
                      (p) =>
                        p.dateKey === day.dateKey && p.timeSlot === timeSlot
                    );

                    const cellKey = `${day.dateKey}-${timeSlot}`;
                    const isOver = dropTargetKey === cellKey;

                    return (
                      <div
                        key={cellKey}
                        onDragOver={(e) => {
                          if (!draggingPostId) return;
                          e.preventDefault();
                          e.dataTransfer.dropEffect = "move";
                          if (dropTargetKey !== cellKey) {
                            setDropTargetKey(cellKey);
                          }
                        }}
                        onDragLeave={() => {
                          if (dropTargetKey === cellKey) setDropTargetKey(null);
                        }}
                        onDrop={(e) => {
                          e.preventDefault();
                          const postId =
                            e.dataTransfer.getData("text/plain") ||
                            draggingPostId;
                          setDropTargetKey(null);
                          setDraggingPostId(null);
                          const dragged = posts.find((p) => p.id === postId);
                          if (dragged) {
                            onMovePost(dragged, day.dateKey, timeSlot);
                          }
                        }}
                        className={`group relative flex flex-col gap-1.5 border-r border-border p-1.5 transition-colors last:border-r-0 hover:bg-surface-elevated/45 ${
                          isOver
                            ? "bg-accent-soft/35 ring-2 ring-inset ring-accent"
                            : day.isToday
                              ? "bg-accent-soft/15"
                              : ""
                        }`}
                      >
                        {cellPosts.map((post) => {
                          const meta = PLATFORM_META[post.platform];
                          const account = accountById.get(post.accountId);
                          const media = mediaAssets.find(
                            (m) => m.id === post.mediaId
                          );
                          const canDrag =
                            post.status !== "published" &&
                            (post.source !== "external_sync" ||
                              post.platform === "youtube");
                          return (
                            <button
                              key={post.id}
                              type="button"
                              draggable={canDrag}
                              onDragStart={(e) => {
                                if (!canDrag) return;
                                e.dataTransfer.setData("text/plain", post.id);
                                e.dataTransfer.effectAllowed = "move";
                                setDraggingPostId(post.id);
                              }}
                              onDragEnd={() => {
                                setDraggingPostId(null);
                                setDropTargetKey(null);
                              }}
                              onClick={() => onSelectPost(post)}
                              className={`relative flex w-full flex-col overflow-hidden rounded-lg border border-border bg-surface-elevated p-2 text-left transition-all hover:border-accent/60 hover:bg-surface-subtle focus-visible:outline-2 focus-visible:outline-accent ${
                                canDrag ? "cursor-grab active:cursor-grabbing" : ""
                              } ${draggingPostId === post.id ? "opacity-45" : ""}`}
                            >
                              <span
                                className={`absolute inset-y-0 left-0 w-[3px] ${meta.barClass}`}
                              />

                              <div className="flex items-center justify-between gap-1 pl-1">
                                <span
                                  className={`inline-flex items-center gap-1 whitespace-nowrap rounded px-1.5 py-0.5 font-mono text-[9px] font-semibold ${meta.bgClass}`}
                                >
                                  <PlatformIcon
                                    platform={post.platform}
                                    className="h-2.5 w-2.5"
                                  />
                                  {post.format}
                                </span>
                                <span className="font-mono text-[10px] text-ink-muted">
                                  {post.exactTime}
                                </span>
                              </div>

                              <p className="mt-1.5 line-clamp-2 pl-1 text-[11px] font-semibold leading-snug text-ink">
                                {post.title}
                              </p>

                              {account && (
                                <div className="mt-1 flex items-center gap-1.5 pl-1">
                                  <ChannelAvatar
                                    src={account.avatarUrl}
                                    initials={account.avatarInitials}
                                    alt={account.name}
                                    className="h-4 w-4 ring-1 ring-border"
                                    fallbackClassName="bg-canvas font-mono text-[8px] font-bold text-ink-secondary"
                                  />
                                  <span className="truncate text-[10px] font-medium text-ink-muted">
                                    {account.name}
                                  </span>
                                </div>
                              )}

                              <div className="mt-2 flex items-center justify-between gap-1 pl-1">
                                {post.source === "external_sync" ? (
                                  <span className="inline-flex items-center rounded border border-border-strong bg-canvas/80 px-1.5 py-0.5 font-mono text-[9px] font-semibold uppercase tracking-wider text-ink-muted">
                                    Synced
                                  </span>
                                ) : media ? (
                                  <span className="inline-flex items-center gap-1 rounded bg-canvas/80 px-1.5 py-0.5 font-mono text-[9px] text-ink-secondary">
                                    {media.type === "video" ? (
                                      <Film className="h-2.5 w-2.5 text-accent-hover" />
                                    ) : media.type === "pdf" ? (
                                      <FileText className="h-2.5 w-2.5 text-li" />
                                    ) : (
                                      <ImageIcon className="h-2.5 w-2.5 text-ig" />
                                    )}
                                    {media.duration ?? media.aspect}
                                  </span>
                                ) : (
                                  <span />
                                )}

                                <span
                                  className={`h-2 w-2 rounded-full ${
                                    post.status === "published"
                                      ? "bg-status-live"
                                      : post.status === "processing"
                                        ? "bg-status-queue animate-pulse"
                                        : post.status === "scheduled"
                                          ? "bg-accent-hover"
                                          : post.status === "failed"
                                            ? "bg-yt"
                                            : "bg-ink-muted"
                                  }`}
                                  title={post.status}
                                />
                              </div>
                            </button>
                          );
                        })}

                        <button
                          type="button"
                          onClick={() => onCreateAtCell(day.dateKey, timeSlot)}
                          className={`flex items-center justify-center gap-1 rounded-lg border border-dashed border-border-strong/70 py-1.5 text-[11px] font-medium text-ink-muted transition-all hover:border-accent hover:bg-accent-soft hover:text-accent-hover ${
                            cellPosts.length > 0
                              ? "opacity-0 group-hover:opacity-100"
                              : "flex-1 opacity-0 group-hover:opacity-100"
                          }`}
                          aria-label={`Schedule post on ${day.fullLabel} at ${timeSlot}`}
                        >
                          <Plus className="h-3.5 w-3.5" />
                          <span>Add</span>
                        </button>
                      </div>
                    );
                  })}
                </div>
              ))}
            </div>
          </div>
        </div>
      ) : viewMode === "month" ? (
        /* Month Calendar Grid View */
        <div className="flex-1 overflow-auto">
          <div className="flex min-w-[820px] flex-col">
            {/* Weekday Column Headers */}
            <div className="sticky top-0 z-10 grid grid-cols-7 border-b border-border bg-surface">
              {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((wd) => (
                <div
                  key={wd}
                  className="border-r border-border px-3 py-2 text-center font-mono text-[11px] font-semibold uppercase tracking-wider text-ink-muted last:border-r-0"
                >
                  {wd}
                </div>
              ))}
            </div>

            {/* Day Cells */}
            <div className="grid grid-cols-7 divide-x divide-y divide-border">
              {monthCells.map((cell) => {
                const dayPosts = visiblePosts
                  .filter((p) => p.dateKey === cell.dateKey)
                  .sort((a, b) => a.exactTime.localeCompare(b.exactTime));

                const monthCellKey = `month-${cell.dateKey}`;
                const isOver = dropTargetKey === monthCellKey;

                return (
                  <div
                    key={cell.dateKey}
                    onDragOver={(e) => {
                      if (!draggingPostId) return;
                      e.preventDefault();
                      e.dataTransfer.dropEffect = "move";
                      if (dropTargetKey !== monthCellKey) {
                        setDropTargetKey(monthCellKey);
                      }
                    }}
                    onDragLeave={() => {
                      if (dropTargetKey === monthCellKey) {
                        setDropTargetKey(null);
                      }
                    }}
                    onDrop={(e) => {
                      e.preventDefault();
                      const postId =
                        e.dataTransfer.getData("text/plain") || draggingPostId;
                      setDropTargetKey(null);
                      setDraggingPostId(null);
                      const dragged = posts.find((p) => p.id === postId);
                      if (dragged) {
                        // Preserve the post's existing exact time when moving to a new day in Month view
                        onMovePost(dragged, cell.dateKey, dragged.exactTime);
                      }
                    }}
                    className={`group relative flex min-h-[132px] flex-col gap-1.5 p-2 transition-colors hover:bg-surface-elevated/40 ${
                      isOver
                        ? "bg-accent-soft/35 ring-2 ring-inset ring-accent"
                        : !cell.inCurrentMonth
                          ? "bg-canvas/70 opacity-45"
                          : cell.isToday
                            ? "bg-accent-soft/20"
                            : "bg-canvas"
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span
                        className={`inline-flex h-6 w-6 items-center justify-center rounded-full font-mono text-xs font-semibold ${
                          cell.isToday
                            ? "bg-accent text-white"
                            : "text-ink-secondary"
                        }`}
                      >
                        {cell.dateNum}
                      </span>

                      <button
                        type="button"
                        onClick={() => onCreateAtCell(cell.dateKey)}
                        aria-label={`Schedule post on ${cell.fullLabel}`}
                        className="inline-flex h-6 w-6 items-center justify-center rounded-md border border-border-strong bg-surface-elevated text-ink-muted opacity-0 transition-opacity hover:border-accent hover:text-accent-hover group-hover:opacity-100"
                      >
                        <Plus className="h-3 w-3" />
                      </button>
                    </div>

                    <div className="flex flex-col gap-1">
                      {dayPosts.slice(0, 4).map((post) => {
                        const meta = PLATFORM_META[post.platform];
                        const account = accountById.get(post.accountId);
                        const canDrag =
                          post.status !== "published" &&
                          (post.source !== "external_sync" ||
                            post.platform === "youtube");
                        return (
                          <button
                            key={post.id}
                            type="button"
                            draggable={canDrag}
                            onDragStart={(e) => {
                              if (!canDrag) return;
                              e.dataTransfer.setData("text/plain", post.id);
                              e.dataTransfer.effectAllowed = "move";
                              setDraggingPostId(post.id);
                            }}
                            onDragEnd={() => {
                              setDraggingPostId(null);
                              setDropTargetKey(null);
                            }}
                            onClick={() => onSelectPost(post)}
                            title={
                              account
                                ? `${account.name} · ${post.exactTime} · ${post.title}`
                                : `${post.exactTime} · ${post.title}`
                            }
                            className={`relative flex w-full flex-col overflow-hidden rounded-md border border-border bg-surface-elevated px-2 py-1 text-left transition-colors hover:border-accent/60 hover:bg-surface-subtle ${
                              canDrag ? "cursor-grab active:cursor-grabbing" : ""
                            } ${draggingPostId === post.id ? "opacity-45" : ""}`}
                          >
                            <span
                              className={`absolute inset-y-0 left-0 w-[2.5px] ${meta.barClass}`}
                            />
                            <div className="flex w-full items-center gap-1.5">
                              <PlatformIcon
                                platform={post.platform}
                                className={`ml-0.5 h-3 w-3 shrink-0 ${meta.colorClass}`}
                              />
                              <span className="shrink-0 font-mono text-[9px] text-ink-muted">
                                {post.exactTime}
                              </span>
                              <span className="truncate text-[10px] font-medium text-ink">
                                {post.title}
                              </span>
                              <span
                                className={`ml-auto h-1.5 w-1.5 shrink-0 rounded-full ${
                                  post.status === "published"
                                    ? "bg-status-live"
                                    : post.status === "processing"
                                      ? "bg-status-queue animate-pulse"
                                      : post.status === "scheduled"
                                        ? "bg-accent-hover"
                                        : post.status === "failed"
                                          ? "bg-yt"
                                          : "bg-ink-muted"
                                }`}
                              />
                            </div>
                            {account && (
                              <div className="mt-0.5 flex items-center gap-1 pl-0.5">
                                <ChannelAvatar
                                  src={account.avatarUrl}
                                  initials={account.avatarInitials}
                                  alt={account.name}
                                  className="h-3.5 w-3.5 ring-1 ring-border"
                                  fallbackClassName="bg-canvas font-mono text-[7px] font-bold text-ink-secondary"
                                />
                                <span className="truncate text-[9px] font-medium text-ink-muted">
                                  {account.name}
                                </span>
                              </div>
                            )}
                          </button>
                        );
                      })}
                      {dayPosts.length > 4 && (
                        <span className="pl-1 font-mono text-[10px] text-ink-muted">
                          +{dayPosts.length - 4} more
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      ) : (
        /* Chronological List View (Exact Real Dates) */
        <div className="flex-1 overflow-auto p-5">
          <div className="mx-auto flex max-w-4xl flex-col gap-2.5">
            {visiblePosts.map((post) => {
              const meta = PLATFORM_META[post.platform];
              const account = accountById.get(post.accountId);
              const media = mediaAssets.find((m) => m.id === post.mediaId);
              const dateLabel =
                formatShortDate(post.scheduledAt) || post.dayKey;

              return (
                <button
                  key={post.id}
                  type="button"
                  onClick={() => onSelectPost(post)}
                  className="relative flex flex-col gap-3 overflow-hidden rounded-xl border border-border bg-surface px-4 py-3.5 text-left transition-colors hover:border-accent/50 hover:bg-surface-elevated sm:flex-row sm:items-center"
                >
                  <span
                    className={`absolute inset-y-0 left-0 w-1 ${meta.barClass}`}
                  />

                  <div className="flex w-44 shrink-0 items-center gap-1.5 pl-1 font-mono text-xs text-ink-secondary">
                    <Clock className="h-3.5 w-3.5 shrink-0 text-ink-muted" />
                    <span className="truncate">
                      {dateLabel} · {post.exactTime}
                    </span>
                  </div>

                  {media && (
                    <div
                      className="flex h-11 w-16 shrink-0 flex-col items-center justify-center rounded-lg text-white"
                      style={{
                        background: `linear-gradient(135deg, ${media.accentFrom}, ${media.accentTo})`,
                      }}
                    >
                      {media.type === "video" ? (
                        <Film className="h-3.5 w-3.5" />
                      ) : media.type === "pdf" ? (
                        <FileText className="h-3.5 w-3.5" />
                      ) : (
                        <ImageIcon className="h-3.5 w-3.5" />
                      )}
                      <span className="mt-0.5 font-mono text-[9px] opacity-90">
                        {media.duration ?? media.aspect}
                      </span>
                    </div>
                  )}

                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 font-mono text-[10px] font-semibold ${meta.bgClass}`}
                      >
                        <PlatformIcon
                          platform={post.platform}
                          className="h-3 w-3"
                        />
                        {post.format}
                      </span>
                      {account && (
                        <span className="inline-flex items-center gap-1.5 rounded border border-border bg-surface-elevated px-1.5 py-0.5 text-[10px] font-medium text-ink-secondary">
                          <ChannelAvatar
                            src={account.avatarUrl}
                            initials={account.avatarInitials}
                            alt={account.name}
                            className="h-4 w-4 ring-1 ring-border"
                            fallbackClassName="bg-canvas font-mono text-[8px] font-bold text-ink"
                          />
                          {account.name}
                        </span>
                      )}
                      {post.source === "external_sync" && (
                        <span className="rounded border border-border-strong bg-canvas px-1.5 py-0.5 font-mono text-[9px] font-semibold uppercase text-ink-muted">
                          Synced
                        </span>
                      )}
                      <span className="truncate text-sm font-semibold text-ink">
                        {post.title}
                      </span>
                    </div>
                    <p className="mt-1 line-clamp-1 text-xs text-ink-muted">
                      {post.caption}
                    </p>
                  </div>

                  <div className="shrink-0">
                    <StatusPill status={post.status} />
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
