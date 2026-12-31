"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, CalendarClock } from "lucide-react";
import {
  buildMonthCells,
  type Platform,
  type ScheduledPost,
} from "@/lib/types";

interface ScheduleDatePickerProps {
  dateKey: string; // "YYYY-MM-DD"
  posts: ScheduledPost[];
  onChange: (nextDateKey: string) => void;
}

const DOT_CLASS: Record<Platform, string> = {
  youtube: "bg-yt",
  linkedin: "bg-li",
  instagram: "bg-ig",
  blog: "bg-emerald-500",
};

function parseDateKey(dateKey: string): Date {
  const [y, m, d] = dateKey.split("-").map(Number);
  if (!y || !m || !d) return new Date();
  return new Date(y, m - 1, d);
}

function formatDateButton(dateKey: string): string {
  const d = parseDateKey(dateKey);
  return d.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

export function ScheduleDatePicker({
  dateKey,
  posts,
  onChange,
}: ScheduleDatePickerProps) {
  const [open, setOpen] = useState(false);
  const [hoveredDateKey, setHoveredDateKey] = useState<string | null>(null);
  const [monthAnchor, setMonthAnchor] = useState<Date>(() => {
    const d = parseDateKey(dateKey);
    return new Date(d.getFullYear(), d.getMonth(), 1);
  });
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    function handleOutside(e: MouseEvent) {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        setOpen(false);
      }
    }
    document.addEventListener("mousedown", handleOutside);
    return () => document.removeEventListener("mousedown", handleOutside);
  }, [open]);

  const monthCells = useMemo(() => buildMonthCells(monthAnchor), [monthAnchor]);

  const postsByDate = useMemo(() => {
    const map = new Map<string, ScheduledPost[]>();
    for (const post of posts) {
      if (!post.dateKey) continue;
      const list = map.get(post.dateKey) ?? [];
      list.push(post);
      map.set(post.dateKey, list);
    }
    return map;
  }, [posts]);

  const inspectKey = hoveredDateKey ?? dateKey;
  const inspectPosts = useMemo(
    () =>
      (postsByDate.get(inspectKey) ?? []).sort((a, b) =>
        a.exactTime.localeCompare(b.exactTime)
      ),
    [postsByDate, inspectKey]
  );

  const monthLabel = monthAnchor.toLocaleDateString("en-US", {
    month: "long",
    year: "numeric",
  });

  function handleToggle() {
    if (!open) {
      const d = parseDateKey(dateKey);
      setMonthAnchor(new Date(d.getFullYear(), d.getMonth(), 1));
    }
    setOpen((v) => !v);
  }

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={handleToggle}
        aria-label="Select schedule date"
        aria-expanded={open}
        className="inline-flex cursor-pointer items-center gap-1.5 rounded px-1.5 py-0.5 font-mono text-xs text-ink transition-colors hover:bg-surface-elevated focus:bg-surface-elevated focus:outline-none"
      >
        <CalendarClock className="h-3.5 w-3.5 shrink-0 text-accent-hover" />
        <span>{formatDateButton(dateKey)}</span>
      </button>

      {open && (
        <div className="absolute right-0 top-full z-50 mt-2 w-[308px] rounded-xl border border-border-strong bg-surface p-3.5 shadow-2xl">
          {/* Month Navigation */}
          <div className="mb-2.5 flex items-center justify-between">
            <button
              type="button"
              onClick={() =>
                setMonthAnchor(
                  (prev) => new Date(prev.getFullYear(), prev.getMonth() - 1, 1)
                )
              }
              aria-label="Previous month"
              className="rounded-md p-1 text-ink-muted hover:bg-surface-elevated hover:text-ink"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>

            <span className="font-display text-xs font-semibold text-ink">
              {monthLabel}
            </span>

            <button
              type="button"
              onClick={() =>
                setMonthAnchor(
                  (prev) => new Date(prev.getFullYear(), prev.getMonth() + 1, 1)
                )
              }
              aria-label="Next month"
              className="rounded-md p-1 text-ink-muted hover:bg-surface-elevated hover:text-ink"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>

          {/* Weekday Headers */}
          <div className="mb-1 grid grid-cols-7 text-center font-mono text-[10px] font-medium text-ink-muted">
            {["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"].map((d) => (
              <div key={d} className="py-1">
                {d}
              </div>
            ))}
          </div>

          {/* Day Grid with Colored Platform Dots */}
          <div className="grid grid-cols-7 gap-0.5">
            {monthCells.map((cell) => {
              const dayPosts = postsByDate.get(cell.dateKey) ?? [];
              const platformsPresent = Array.from(
                new Set(dayPosts.map((p) => p.platform))
              );
              const isSelected = cell.dateKey === dateKey;

              return (
                <button
                  key={cell.dateKey}
                  type="button"
                  onMouseEnter={() => setHoveredDateKey(cell.dateKey)}
                  onMouseLeave={() => setHoveredDateKey(null)}
                  onClick={() => {
                    onChange(cell.dateKey);
                    setOpen(false);
                  }}
                  title={
                    dayPosts.length > 0
                      ? `${cell.fullLabel}: ${dayPosts.length} post(s)`
                      : cell.fullLabel
                  }
                  className={`flex h-9 flex-col items-center justify-center rounded-lg text-xs transition-colors ${
                    isSelected
                      ? "bg-accent font-semibold text-white shadow-xs"
                      : cell.isToday
                        ? "bg-accent-soft font-semibold text-accent-hover ring-1 ring-accent/40 hover:bg-accent/25"
                        : cell.inCurrentMonth
                          ? "text-ink hover:bg-surface-elevated"
                          : "text-ink-muted/40 hover:bg-surface-elevated/40"
                  }`}
                >
                  <span className="font-mono text-[11px] leading-none">
                    {cell.dateNum}
                  </span>
                  <div className="mt-1 flex h-1.5 items-center gap-0.5">
                    {platformsPresent.map((platform) => (
                      <span
                        key={platform}
                        className={`h-1.5 w-1.5 rounded-full ${
                          isSelected
                            ? `${DOT_CLASS[platform]} ring-1 ring-white/70`
                            : DOT_CLASS[platform]
                        }`}
                      />
                    ))}
                  </div>
                </button>
              );
            })}
          </div>

          {/* Platform Dot Legend */}
          <div className="mt-2.5 flex items-center justify-between border-t border-border pt-2 font-mono text-[10px] text-ink-muted">
            <div className="flex items-center gap-3">
              <span className="inline-flex items-center gap-1">
                <span className="h-2 w-2 rounded-full bg-yt" />
                YouTube
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="h-2 w-2 rounded-full bg-li" />
                LinkedIn
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="h-2 w-2 rounded-full bg-ig" />
                Instagram
              </span>
            </div>
          </div>

          {/* Compact Preview of Scheduled Posts on Hovered / Selected Day */}
          {inspectPosts.length > 0 && (
            <div className="mt-2 rounded-lg border border-border bg-canvas/80 p-2">
              <div className="mb-1 flex items-center justify-between font-mono text-[10px] text-ink-muted">
                <span>{formatDateButton(inspectKey)}</span>
                <span>
                  {inspectPosts.length}{" "}
                  {inspectPosts.length === 1 ? "post" : "posts"}
                </span>
              </div>
              <div className="flex max-h-24 flex-col gap-1 overflow-y-auto">
                {inspectPosts.slice(0, 5).map((p) => (
                  <div
                    key={p.id}
                    className="flex items-center gap-1.5 text-[11px]"
                  >
                    <span
                      className={`h-1.5 w-1.5 shrink-0 rounded-full ${DOT_CLASS[p.platform]}`}
                    />
                    <span className="shrink-0 font-mono text-[10px] text-ink-muted">
                      {p.exactTime}
                    </span>
                    <span className="truncate text-ink-secondary">
                      {p.title}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
