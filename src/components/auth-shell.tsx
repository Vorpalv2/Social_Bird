"use client";

import { useState } from "react";
import Link from "next/link";
import { Sun, Moon, CalendarClock, Sparkles, CheckCircle2 } from "lucide-react";
import { PlatformIcon } from "./platform-badge";

interface AuthShellProps {
  mode: "sign-in" | "sign-up";
  title: string;
  subtitle: string;
  children: React.ReactNode;
}

const PREVIEW_CARDS = [
  {
    platform: "youtube" as const,
    format: "YT Short",
    time: "19:30",
    title: "Why 1 Hard Set Beats 3 Easy Sets",
    barClass: "bg-yt",
    badgeClass: "bg-yt-soft text-yt",
    note: "Native Studio schedule · Auto first comment",
  },
  {
    platform: "instagram" as const,
    format: "IG Reel",
    time: "18:00",
    title: "Behind the 30-second studio workflow",
    barClass: "bg-ig",
    badgeClass: "bg-ig-soft text-ig",
    note: "Unified Login · Zero-expiry token",
  },
  {
    platform: "linkedin" as const,
    format: "LI Article",
    time: "15:00",
    title: "How We Cut Firestore Reads to Zero",
    barClass: "bg-li",
    badgeClass: "bg-li-soft text-li",
    note: "Rich text + cover image · Exact-time workflow",
  },
];

export function AuthShell({
  mode,
  title,
  subtitle,
  children,
}: AuthShellProps) {
  const [theme, setTheme] = useState<"dark" | "light">(() => {
    if (typeof window === "undefined") return "dark";
    return window.localStorage.getItem("social_bird_theme") === "light"
      ? "light"
      : "dark";
  });

  function toggleTheme() {
    setTheme((prev) => {
      const next = prev === "dark" ? "light" : "dark";
      if (typeof document !== "undefined") {
        document.documentElement.dataset.theme = next;
      }
      if (typeof window !== "undefined") {
        window.localStorage.setItem("social_bird_theme", next);
      }
      return next;
    });
  }

  return (
    <div className="flex min-h-screen bg-canvas text-ink">
      {/* Left Brand Showcase Panel */}
      <aside className="studio-dot-grid relative hidden w-[48%] flex-col justify-between overflow-hidden border-r border-border p-10 lg:flex xl:p-12">
        {/* Ambient Violet Glow */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-28 -left-24 h-96 w-96 rounded-full bg-accent/20 blur-3xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-24 -bottom-28 h-80 w-80 rounded-full bg-ig/10 blur-3xl"
        />

        {/* Top Brand Lockup */}
        <div className="relative z-10 flex items-center gap-3">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/logo.png"
            alt="Social Bird"
            className="h-10 w-10 rounded-xl border border-accent/40 shadow-[0_0_24px_rgba(124,58,237,0.35)]"
          />
          <div className="flex items-center gap-2">
            <span className="font-display text-lg font-bold tracking-tight text-ink">
              Social Bird
            </span>
            <span className="rounded-md border border-accent/35 bg-accent-soft px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-accent-hover">
              Studio
            </span>
          </div>
        </div>

        {/* Center Hero + Live Schedule Preview */}
        <div className="relative z-10 my-auto max-w-md space-y-6">
          <div>
            <h2 className="font-display text-3xl font-bold leading-tight tracking-tight text-ink">
              {mode === "sign-in"
                ? "Schedule once. Publish everywhere."
                : "Your calendar-first publishing studio."}
            </h2>
            <p className="mt-2.5 text-sm leading-relaxed text-ink-secondary">
              Plan YouTube Shorts, Instagram Reels, and LinkedIn Articles on one
              visual timeline—with drag-and-drop rescheduling and automatic
              first comments.
            </p>
          </div>

          {/* Mini Calendar Stack Mock */}
          <div className="rounded-2xl border border-border-strong bg-surface/90 p-4 shadow-2xl backdrop-blur-sm">
            <div className="mb-3 flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 font-mono text-[11px] font-semibold text-ink-secondary">
                <CalendarClock className="h-3.5 w-3.5 text-accent-hover" />
                Upcoming queue
              </span>
              <span className="inline-flex items-center gap-1 rounded-full bg-status-live-soft px-2 py-0.5 font-mono text-[10px] font-semibold text-status-live">
                <CheckCircle2 className="h-3 w-3" />
                Workflows armed
              </span>
            </div>

            <div className="flex flex-col gap-2">
              {PREVIEW_CARDS.map((card) => (
                <div
                  key={card.title}
                  className="relative overflow-hidden rounded-xl border border-border bg-surface-elevated px-3.5 py-2.5"
                >
                  <span
                    className={`absolute inset-y-0 left-0 w-[3px] ${card.barClass}`}
                  />
                  <div className="flex items-center justify-between gap-2 pl-1">
                    <span
                      className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 font-mono text-[10px] font-semibold ${card.badgeClass}`}
                    >
                      <PlatformIcon
                        platform={card.platform}
                        className="h-2.5 w-2.5"
                      />
                      {card.format}
                    </span>
                    <span className="font-mono text-[10px] text-ink-muted">
                      {card.time} IST
                    </span>
                  </div>
                  <p className="mt-1.5 truncate pl-1 text-xs font-semibold text-ink">
                    {card.title}
                  </p>
                  <p className="mt-0.5 truncate pl-1 font-mono text-[10px] text-ink-muted">
                    {card.note}
                  </p>
                </div>
              ))}
            </div>
          </div>

          <div className="flex items-center gap-2 font-mono text-[11px] text-ink-muted">
            <Sparkles className="h-3.5 w-3.5 text-accent-hover" />
            <span>YouTube · Instagram · LinkedIn · AI Repurpose</span>
          </div>
        </div>

        {/* Bottom Legal Footer */}
        <div className="relative z-10 flex items-center justify-between text-xs text-ink-muted">
          <span>© {new Date().getFullYear()} Social Bird</span>
          <div className="flex items-center gap-4">
            <Link href="/privacy" className="hover:text-ink">
              Privacy
            </Link>
            <Link href="/terms" className="hover:text-ink">
              Terms
            </Link>
          </div>
        </div>
      </aside>

      {/* Right Auth Form Panel */}
      <main className="relative flex flex-1 flex-col justify-between bg-surface px-6 py-8 sm:px-10">
        {/* Top Bar: Mobile Logo + Theme Toggle */}
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5 lg:invisible">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/logo.png"
              alt="Social Bird"
              className="h-8 w-8 rounded-lg border border-accent/40"
            />
            <span className="font-display text-base font-bold text-ink">
              Social Bird
            </span>
          </div>

          <button
            type="button"
            onClick={toggleTheme}
            title={
              theme === "dark" ? "Switch to Light Mode" : "Switch to Dark Mode"
            }
            aria-label={
              theme === "dark" ? "Switch to Light Mode" : "Switch to Dark Mode"
            }
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-border bg-surface-elevated text-ink-secondary transition-colors hover:border-accent hover:text-ink"
          >
            {theme === "dark" ? (
              <Sun className="h-4 w-4" />
            ) : (
              <Moon className="h-4 w-4" />
            )}
          </button>
        </div>

        {/* Centered Form */}
        <div className="mx-auto my-auto w-full max-w-[380px] py-8">
          {/* Mode Switcher Tabs */}
          <div className="mb-7 grid grid-cols-2 rounded-xl border border-border bg-canvas p-1">
            <Link
              href="/auth/sign-in"
              className={`rounded-lg py-2 text-center text-xs font-semibold transition-all ${
                mode === "sign-in"
                  ? "bg-surface-elevated text-ink shadow-xs ring-1 ring-border"
                  : "text-ink-muted hover:text-ink"
              }`}
            >
              Sign in
            </Link>
            <Link
              href="/auth/sign-up"
              className={`rounded-lg py-2 text-center text-xs font-semibold transition-all ${
                mode === "sign-up"
                  ? "bg-surface-elevated text-ink shadow-xs ring-1 ring-border"
                  : "text-ink-muted hover:text-ink"
              }`}
            >
              Create account
            </Link>
          </div>

          <div className="mb-6">
            <h1 className="font-display text-2xl font-bold tracking-tight text-ink">
              {title}
            </h1>
            <p className="mt-1.5 text-sm text-ink-muted">{subtitle}</p>
          </div>

          {children}
        </div>

        {/* Mobile Legal Footer */}
        <div className="flex items-center justify-center gap-4 text-xs text-ink-muted lg:invisible">
          <Link href="/privacy" className="hover:text-ink">
            Privacy Policy
          </Link>
          <span>·</span>
          <Link href="/terms" className="hover:text-ink">
            Terms of Service
          </Link>
        </div>
      </main>
    </div>
  );
}
