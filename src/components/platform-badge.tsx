"use client";

import { useState } from "react";
import type { Platform, PostStatus } from "@/lib/types";

export function ChannelAvatar({
  src,
  initials,
  alt,
  className = "h-8 w-8",
  fallbackClassName = "bg-canvas text-ink text-[11px] font-bold",
}: {
  src?: string;
  initials: string;
  alt: string;
  className?: string;
  fallbackClassName?: string;
}) {
  const [failed, setFailed] = useState(false);

  if (src && !failed) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={src}
        alt={alt}
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className={`${className} shrink-0 rounded-full object-cover`}
      />
    );
  }

  return (
    <span
      className={`${className} ${fallbackClassName} inline-flex shrink-0 items-center justify-center rounded-full`}
    >
      {initials}
    </span>
  );
}

export function PlatformIcon({
  platform,
  className = "h-4 w-4",
}: {
  platform: Platform;
  className?: string;
}) {
  if (platform === "youtube") {
    return (
      <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
        <path d="M23.5 6.2a3.01 3.01 0 0 0-2.12-2.13C19.5 3.55 12 3.55 12 3.55s-7.5 0-9.38.52A3.01 3.01 0 0 0 .5 6.2 31.4 31.4 0 0 0 0 12a31.4 31.4 0 0 0 .5 5.8 3.01 3.01 0 0 0 2.12 2.13c1.88.52 9.38.52 9.38.52s7.5 0 9.38-.52a3.01 3.01 0 0 0 2.12-2.13A31.4 31.4 0 0 0 24 12a31.4 31.4 0 0 0-.5-5.8ZM9.6 15.6V8.4l6.3 3.6-6.3 3.6Z" />
      </svg>
    );
  }
  if (platform === "instagram") {
    return (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className={className} aria-hidden="true">
        <rect x="2.5" y="2.5" width="19" height="19" rx="5" />
        <circle cx="12" cy="12" r="4.2" />
        <circle cx="17.5" cy="6.5" r="1" fill="currentColor" stroke="none" />
      </svg>
    );
  }
  if (platform === "blog") {
    return (
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        className={className}
        aria-hidden="true"
      >
        <circle cx="12" cy="12" r="9.5" />
        <path d="M2.5 12h19" />
        <path d="M12 2.5a14.5 14.5 0 0 1 0 19" />
        <path d="M12 2.5a14.5 14.5 0 0 0 0 19" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
      <path d="M20.45 20.45h-3.55v-5.57c0-1.33-.03-3.04-1.85-3.04-1.85 0-2.14 1.45-2.14 2.94v5.67H9.36V9h3.41v1.56h.05c.48-.9 1.64-1.85 3.37-1.85 3.6 0 4.27 2.37 4.27 5.45v6.29ZM5.34 7.43a2.06 2.06 0 1 1 0-4.12 2.06 2.06 0 0 1 0 4.12ZM7.12 20.45H3.56V9h3.56v11.45ZM22.22 0H1.77C.79 0 0 .77 0 1.73v20.54C0 23.23.79 24 1.77 24h20.45c.98 0 1.78-.77 1.78-1.73V1.73C24 .77 23.2 0 22.22 0Z" />
    </svg>
  );
}

export const PLATFORM_META: Record<
  Platform,
  {
    label: string;
    short: string;
    colorClass: string;
    bgClass: string;
    barClass: string;
    borderClass: string;
  }
> = {
  youtube: {
    label: "YouTube",
    short: "YT",
    colorClass: "text-yt",
    bgClass: "bg-yt-soft text-yt",
    barClass: "bg-yt",
    borderClass: "border-yt/35",
  },
  instagram: {
    label: "Instagram",
    short: "IG",
    colorClass: "text-ig",
    bgClass: "bg-ig-soft text-ig",
    barClass: "bg-ig",
    borderClass: "border-ig/35",
  },
  linkedin: {
    label: "LinkedIn",
    short: "LI",
    colorClass: "text-li",
    bgClass: "bg-li-soft text-li",
    barClass: "bg-li",
    borderClass: "border-li/35",
  },
  blog: {
    label: "Website Blog",
    short: "WEB",
    colorClass: "text-emerald-400",
    bgClass: "bg-emerald-500/15 text-emerald-400",
    barClass: "bg-emerald-500",
    borderClass: "border-emerald-500/35",
  },
};

export function StatusPill({ status }: { status: PostStatus }) {
  const styles: Record<PostStatus, { label: string; cls: string; dot: string }> = {
    published: {
      label: "Published",
      cls: "bg-status-live-soft text-status-live border-status-live/25",
      dot: "bg-status-live",
    },
    processing: {
      label: "Publishing",
      cls: "bg-status-queue-soft text-status-queue border-status-queue/30",
      dot: "bg-status-queue animate-pulse",
    },
    scheduled: {
      label: "Scheduled",
      cls: "bg-accent-soft text-accent-hover border-accent/30",
      dot: "bg-accent-hover",
    },
    draft: {
      label: "Draft",
      cls: "bg-surface-elevated text-ink-muted border-border",
      dot: "bg-ink-muted",
    },
    failed: {
      label: "Failed",
      cls: "bg-yt-soft text-yt border-yt/30",
      dot: "bg-yt",
    },
  };

  const s = styles[status];
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[10px] font-medium ${s.cls}`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${s.dot}`} />
      {s.label}
    </span>
  );
}
