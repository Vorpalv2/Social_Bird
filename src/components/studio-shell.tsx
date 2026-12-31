"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  CalendarDays,
  BarChart3,
  ScrollText,
  FolderKanban,
  Radio,
  Plus,
  CheckCircle2,
  Search,
  Eye,
  EyeOff,
  Sparkles,
  LogOut,
  Loader2,
  RefreshCw,
  Sun,
  Moon,
  X,
} from "lucide-react";
import { getAuthClient } from "@/lib/auth/client";
import type {
  MediaAsset,
  Platform,
  PostFormat,
  ScheduledPost,
  SocialAccount,
} from "@/lib/types";
import { ChannelAvatar, PLATFORM_META, PlatformIcon } from "./platform-badge";
import { CalendarWorkspace } from "./calendar-workspace";
import { ComposerModal } from "./composer-modal";
import { MediaVaultView } from "./media-vault-view";
import { AccountsView } from "./accounts-view";
import { AnalyticsView } from "./analytics-view";
import { LogsView } from "./logs-view";

type NavSection = "calendar" | "analytics" | "logs" | "media" | "channels";

const NAV_ITEMS: { id: NavSection; label: string; icon: typeof CalendarDays }[] = [
  { id: "calendar", label: "Calendar", icon: CalendarDays },
  { id: "analytics", label: "Analytics", icon: BarChart3 },
  { id: "logs", label: "Logs", icon: ScrollText },
  { id: "media", label: "Media Vault", icon: FolderKanban },
  { id: "channels", label: "Channels", icon: Radio },
];

interface StudioUser {
  id: string;
  name?: string | null;
  email?: string | null;
}

export function StudioShell() {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [section, setSection] = useState<NavSection>("calendar");
  const [user, setUser] = useState<StudioUser | null>(null);
  const [accounts, setAccounts] = useState<SocialAccount[]>([]);
  const [posts, setPosts] = useState<ScheduledPost[]>([]);
  const [mediaAssets, setMediaAssets] = useState<MediaAsset[]>([]);
  const [enabledAccountIds, setEnabledAccountIds] = useState<string[]>([]);
  const [channelQuery, setChannelQuery] = useState("");

  const [composerOpen, setComposerOpen] = useState(false);
  const [composerSeed, setComposerSeed] = useState<{
    key: string;
    dateKey?: string;
    timeSlot?: string;
    mediaId?: string;
    editingPost?: ScheduledPost | null;
  }>({ key: "init" });

  const [toast, setToast] = useState<{
    message: string;
    visible: boolean;
  } | null>(null);
  const toastHideTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const toastClearTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [theme, setTheme] = useState<"dark" | "light">(() => {
    if (typeof window === "undefined") return "dark";
    return window.localStorage.getItem("social_bird_theme") === "light"
      ? "light"
      : "dark";
  });
  const autoSyncedRef = useRef(false);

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

  const dismissToast = useCallback(() => {
    if (toastHideTimerRef.current) clearTimeout(toastHideTimerRef.current);
    if (toastClearTimerRef.current) clearTimeout(toastClearTimerRef.current);
    setToast((curr) => (curr ? { ...curr, visible: false } : null));
    toastClearTimerRef.current = setTimeout(() => {
      setToast(null);
    }, 320);
  }, []);

  const showToast = useCallback(
    (message: string) => {
      if (toastHideTimerRef.current) clearTimeout(toastHideTimerRef.current);
      if (toastClearTimerRef.current) clearTimeout(toastClearTimerRef.current);
      setToast({ message, visible: false });
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          setToast({ message, visible: true });
        });
      });
      toastHideTimerRef.current = setTimeout(() => {
        dismissToast();
      }, 6000);
    },
    [dismissToast]
  );

  useEffect(() => {
    return () => {
      if (toastHideTimerRef.current) clearTimeout(toastHideTimerRef.current);
      if (toastClearTimerRef.current) clearTimeout(toastClearTimerRef.current);
    };
  }, []);

  const loadStudio = useCallback(async () => {
    try {
      const res = await fetch("/api/studio", { cache: "no-store" });
      if (res.status === 401) {
        router.push("/auth/sign-in");
        return;
      }
      if (!res.ok) throw new Error("Failed to load studio");
      const data = await res.json();
      setUser(data.user);
      setAccounts(data.accounts);
      setMediaAssets(data.media);
      setPosts(data.posts);
      setEnabledAccountIds((prev) => {
        const allIds = data.accounts.map((a: SocialAccount) => a.id);
        if (prev.length === 0) return allIds;
        // Include any newly connected channels automatically while preserving user toggles
        const added = allIds.filter((id: string) => !prev.includes(id));
        return [...prev.filter((id) => allIds.includes(id)), ...added];
      });
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Could not load studio");
    } finally {
      setLoading(false);
    }
  }, [router, showToast]);

  useEffect(() => {
    loadStudio();
  }, [loadStudio]);

  // Surface OAuth callback status query params (?connected= or ?channelError=)
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const connected = params.get("connected");
    const channelError = params.get("channelError");
    const platform = params.get("platform");

    if (connected) {
      setSection("channels");
      showToast(`Connected live ${connected} OAuth channel`);
      window.history.replaceState({}, "", "/");
    } else if (channelError) {
      setSection("channels");
      showToast(
        channelError === "missing_env"
          ? `Add ${platform?.toUpperCase()} OAuth keys to .env.local first`
          : `OAuth error (${platform}): ${channelError}`
      );
      window.history.replaceState({}, "", "/");
    }
  }, [showToast]);

  // Poll live status while any Vercel Workflow is processing a post
  const hasProcessing = posts.some((p) => p.status === "processing");
  useEffect(() => {
    if (!hasProcessing) return;
    const interval = setInterval(() => {
      loadStudio();
    }, 2000);
    return () => clearInterval(interval);
  }, [hasProcessing, loadStudio]);

  // Auto-sync once on load if any externally-synced scheduled post is now in the past
  useEffect(() => {
    if (loading || autoSyncedRef.current || syncing) return;
    const now = Date.now();
    const hasPastDueSynced = posts.some(
      (p) =>
        p.source === "external_sync" &&
        p.status === "scheduled" &&
        p.scheduledAt &&
        new Date(p.scheduledAt).getTime() <= now
    );
    if (!hasPastDueSynced) return;

    autoSyncedRef.current = true;
    setSyncing(true);
    fetch("/api/sync", { method: "POST" })
      .then((res) => (res.ok ? res.json() : null))
      .then(async (data) => {
        if (data && (data.imported > 0 || data.updated > 0)) {
          await loadStudio();
          showToast(
            `Auto-synced ${data.updated} updated, ${data.imported} new post(s)`
          );
        }
      })
      .catch(() => {})
      .finally(() => setSyncing(false));
  }, [loading, posts, syncing, loadStudio, showToast]);

  function getLastSelectedTime(): string {
    if (typeof window === "undefined") return "15:00";
    const saved = window.localStorage.getItem("social_bird_last_time");
    return saved && /^\d{2}:\d{2}$/.test(saved) ? saved : "15:00";
  }

  function openNewComposer(opts?: {
    dateKey?: string;
    timeSlot?: string;
    mediaId?: string;
    editingPost?: ScheduledPost | null;
  }) {
    setComposerSeed({
      key: `${Date.now()}-${opts?.editingPost?.id ?? "new"}`,
      dateKey: opts?.dateKey,
      timeSlot: opts?.timeSlot ?? getLastSelectedTime(),
      mediaId: opts?.mediaId,
      editingPost: opts?.editingPost ?? null,
    });
    setComposerOpen(true);
  }

  function toggleChannelFilter(accountId: string) {
    setEnabledAccountIds((prev) =>
      prev.includes(accountId)
        ? prev.length === 1
          ? prev
          : prev.filter((id) => id !== accountId)
        : [...prev, accountId]
    );
  }

  async function handleSavePost(data: {
    editingPostId?: string;
    dateKey: string;
    timeSlot: string;
    accountIds: string[];
    platforms: Platform[];
    formatByPlatform: Record<Platform, PostFormat>;
    title: string;
    captionByPlatform: Record<Platform, string>;
    mediaByPlatform: Record<Platform, string>;
    carouselMediaIds?: string[];
    firstCommentByPlatform: Record<Platform, string>;
    articleUrl?: string;
    articleDescription?: string;
    blogSlug?: string;
    blogExcerpt?: string;
    blogTags?: string[];
    mode: "schedule" | "now" | "draft";
  }) {
    try {
      if (typeof window !== "undefined" && /^\d{2}:\d{2}$/.test(data.timeSlot)) {
        window.localStorage.setItem("social_bird_last_time", data.timeSlot);
      }
      if (data.editingPostId) {
        const p = data.platforms[0];
        const res = await fetch(`/api/posts/${data.editingPostId}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            dateKey: data.dateKey,
            timeSlot: data.timeSlot,
            title: data.title,
            caption: data.captionByPlatform[p],
            format: data.formatByPlatform[p],
            mediaId: data.mediaByPlatform[p],
            carouselMediaIds:
              p === "instagram" ? data.carouselMediaIds : undefined,
            firstComment: data.firstCommentByPlatform[p],
            articleUrl: data.articleUrl,
            articleDescription: data.articleDescription,
            blogSlug: data.blogSlug,
            blogExcerpt: data.blogExcerpt,
            blogTags: data.blogTags,
            mode: data.mode,
          }),
        });
        const json = await res.json().catch(() => ({}));
        if (!res.ok) {
          throw new Error(json.error || "Failed to update post");
        }

        // If user also enabled additional channels while editing, create posts for those channels too
        const originalAccountId = composerSeed.editingPost?.accountId;
        const extraAccountIds = originalAccountId
          ? data.accountIds.filter((id) => id !== originalAccountId)
          : [];
        if (extraAccountIds.length > 0) {
          const extraPlatforms = Array.from(
            new Set(
              accounts
                .filter((a) => extraAccountIds.includes(a.id))
                .map((a) => a.platform)
            )
          );
          await fetch("/api/posts", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              ...data,
              accountIds: extraAccountIds,
              platforms: extraPlatforms,
            }),
          });
        }

        setEnabledAccountIds((prev) =>
          Array.from(new Set([...prev, ...data.accountIds]))
        );
        await loadStudio();
        setComposerOpen(false);
        showToast(
          extraAccountIds.length > 0
            ? `Updated post & scheduled on ${extraAccountIds.length} additional channel(s)`
            : data.mode === "draft"
              ? `Saved draft on calendar (${data.dateKey} · ${data.timeSlot})`
              : json.remoteUpdated
                ? "Updated in Social Bird & YouTube Studio"
                : "Updated post in Neon Postgres"
        );
        return;
      }

      const res = await fetch("/api/posts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || "Failed to save post");
      setPosts((prev) => [...json.posts, ...prev]);
      setEnabledAccountIds((prev) =>
        Array.from(new Set([...prev, ...data.accountIds]))
      );
      setComposerOpen(false);
      setSection("calendar");
      showToast(
        data.mode === "now"
          ? `Triggered ${json.posts.length} publishing workflow(s)`
          : data.mode === "draft"
            ? `Saved ${json.posts.length} draft(s) on calendar (${data.dateKey} · ${data.timeSlot})`
            : `Scheduled ${json.posts.length} post(s) on ${data.dateKey} at ${data.timeSlot}`
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Could not save post");
    }
  }

  async function handleMovePost(
    post: ScheduledPost,
    targetDateKey: string,
    targetTime?: string
  ) {
    const nextExactTime =
      targetTime && /^\d{2}:\d{2}$/.test(targetTime)
        ? targetTime
        : post.exactTime && /^\d{2}:\d{2}$/.test(post.exactTime)
          ? post.exactTime
          : getLastSelectedTime();

    if (post.dateKey === targetDateKey && post.exactTime === nextExactTime) {
      return;
    }

    const hour = Number(nextExactTime.split(":")[0] || "15");
    const rows = ["09:00", "12:00", "15:00", "18:00", "21:00"];
    const snappedRow = rows.reduce((best, r) =>
      Math.abs(hour - Number(r.split(":")[0])) <
      Math.abs(hour - Number(best.split(":")[0]))
        ? r
        : best
    );

    // Optimistic update on the calendar
    setPosts((prev) =>
      prev.map((p) =>
        p.id === post.id
          ? {
              ...p,
              dateKey: targetDateKey,
              timeSlot: snappedRow,
              exactTime: nextExactTime,
              scheduledAt: new Date(
                `${targetDateKey}T${nextExactTime}:00+05:30`
              ).toISOString(),
            }
          : p
      )
    );

    try {
      const res = await fetch(`/api/posts/${post.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          dateKey: targetDateKey,
          timeSlot: nextExactTime,
          mode: post.status === "draft" ? "draft" : "schedule",
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(json.error || "Could not reschedule post");
      }
      showToast(
        json.remoteUpdated
          ? `Rescheduled in YouTube Studio · ${targetDateKey} ${nextExactTime}`
          : `Moved to ${targetDateKey} · ${nextExactTime}`
      );
    } catch (err) {
      await loadStudio();
      showToast(err instanceof Error ? err.message : "Failed to move post");
    }
  }

  async function handleDeletePost(postTargetId: string) {
    try {
      const res = await fetch(`/api/posts/${postTargetId}`, {
        method: "DELETE",
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || "Failed to delete post");
      setPosts((prev) => prev.filter((p) => p.id !== postTargetId));
      setComposerOpen(false);
      showToast(
        json.remoteDeleted
          ? "Deleted from Social Bird & YouTube Studio"
          : "Deleted scheduled post"
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Could not delete post");
    }
  }

  async function handleSyncChannels() {
    if (syncing) return;
    setSyncing(true);
    try {
      const res = await fetch("/api/sync", { method: "POST" });
      const data = await res.json();
      if (!res.ok) {
        showToast(data.error || "Sync failed");
        return;
      }
      await loadStudio();
      const total = (data.imported || 0) + (data.updated || 0);
      if (total > 0) {
        showToast(
          `Synced ${data.imported} new, ${data.updated} updated from ${data.channelsChecked} channel(s)`
        );
      } else if (data.channelsChecked === 0) {
        showToast("Connect a YouTube or Instagram channel first to sync");
      } else {
        showToast("Calendar is already up to date");
      }
    } catch {
      showToast("Could not reach sync endpoint");
    } finally {
      setSyncing(false);
    }
  }

  async function handleDeleteMediaAsset(assetId: string) {
    try {
      const res = await fetch(`/api/media/${assetId}`, { method: "DELETE" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Could not delete file");
      setMediaAssets((prev) => prev.filter((a) => a.id !== assetId));
      showToast("Deleted file from Neon Object Storage");
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Could not delete file");
    }
  }

  async function handleRenameMediaAsset(assetId: string, newName: string) {
    try {
      const res = await fetch(`/api/media/${assetId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: newName }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Could not rename file");
      setMediaAssets((prev) =>
        prev.map((a) => (a.id === assetId ? { ...a, name: data.name } : a))
      );
      showToast(`Renamed file to "${data.name}"`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Could not rename file");
    }
  }

  async function handleEmptyMediaStorage() {
    try {
      const res = await fetch("/api/media", { method: "DELETE" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Could not empty storage");
      setMediaAssets([]);
      showToast(
        `Emptied Neon Object Storage (${data.deletedCount ?? 0} file(s) deleted)`
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Could not empty storage");
    }
  }

  async function handleSignOut() {
    const client = await getAuthClient();
    await client.signOut();
    router.push("/auth/sign-in");
    router.refresh();
  }

  const filteredChannels = accounts.filter(
    (a) =>
      a.name.toLowerCase().includes(channelQuery.toLowerCase()) ||
      a.platform.toLowerCase().includes(channelQuery.toLowerCase())
  );

  const userInitials = (
    user?.name?.trim() ||
    user?.email?.split("@")[0] ||
    "SB"
  )
    .split(/\s+/)
    .map((p) => p[0])
    .join("")
    .toUpperCase()
    .slice(0, 2);

  if (loading) {
    return (
      <div className="flex h-screen overflow-hidden bg-canvas text-ink">
        {/* Top Violet Hairline Progress */}
        <div className="pointer-events-none fixed inset-x-0 top-0 z-50 h-[2.5px] overflow-hidden bg-accent/15">
          <div className="sb-loader-sweep h-full w-1/3 rounded-full bg-gradient-to-r from-transparent via-accent-hover to-transparent" />
        </div>

        {/* Left Icon Rail Shell */}
        <aside className="flex w-[64px] shrink-0 flex-col items-center justify-between border-r border-border bg-surface py-3.5">
          <div className="flex flex-col items-center gap-4">
            <div className="flex h-10 w-10 items-center justify-center overflow-hidden rounded-xl border border-accent/40 bg-canvas shadow-[0_0_20px_rgba(124,58,237,0.3)]">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/logo.png"
                alt="Social Bird"
                className="h-full w-full object-cover"
              />
            </div>
            <div className="flex flex-col items-center gap-1.5">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = item.id === "calendar";
                return (
                  <div
                    key={item.id}
                    className={`flex h-10 w-10 items-center justify-center rounded-xl ${
                      active
                        ? "bg-accent-soft text-accent-hover ring-1 ring-accent/40"
                        : "text-ink-muted/45"
                    }`}
                  >
                    <Icon className="h-4.5 w-4.5" />
                  </div>
                );
              })}
            </div>
          </div>
          <div className="pb-12">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-border bg-surface-elevated text-ink-muted/45">
              <Sparkles className="h-4 w-4" />
            </div>
          </div>
        </aside>

        {/* Main Header + Dotted Canvas Emblem */}
        <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
          <header className="flex items-center justify-between gap-3 border-b border-border bg-surface px-5 py-3">
            <div className="flex items-center gap-2.5">
              <h1 className="font-display text-base font-bold tracking-tight text-ink">
                Social Bird
              </h1>
              <span className="hidden rounded-full border border-border bg-surface-elevated px-2.5 py-0.5 font-mono text-[10px] text-ink-muted sm:inline-block">
                YouTube · Instagram · LinkedIn · Blog
              </span>
            </div>
            <div className="flex items-center gap-2 opacity-60">
              <span className="inline-flex items-center gap-1.5 rounded-lg border border-border-strong bg-surface-elevated px-3 py-2 text-xs font-semibold text-ink-secondary">
                <RefreshCw className="h-3.5 w-3.5" />
                Sync
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-lg bg-accent px-3.5 py-2 text-xs font-semibold text-white">
                <Plus className="h-3.5 w-3.5" />
                Create Post
              </span>
            </div>
          </header>

          <main className="studio-dot-grid flex flex-1 flex-col items-center justify-center gap-4 px-5">
            <div className="relative flex items-center justify-center">
              <div className="sb-loader-halo absolute h-20 w-20 rounded-2xl bg-accent/45 blur-xl" />
              <div className="relative flex h-14 w-14 items-center justify-center overflow-hidden rounded-2xl border border-accent/40 bg-canvas shadow-[0_0_28px_rgba(124,58,237,0.35)]">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src="/logo.png"
                  alt="Social Bird"
                  className="h-full w-full object-cover"
                />
              </div>
            </div>

            <div className="flex flex-col items-center gap-2">
              <div className="h-1 w-40 overflow-hidden rounded-full bg-surface-elevated ring-1 ring-border">
                <div className="sb-loader-sweep h-full w-1/2 rounded-full bg-gradient-to-r from-transparent via-accent-hover to-transparent" />
              </div>
              <p className="font-mono text-xs text-ink-muted">
                Loading your schedule...
              </p>
            </div>
          </main>
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-screen overflow-hidden bg-canvas text-ink">
      {/* Zone 1: Narrow Left Icon Navigation Rail */}
      <aside className="flex w-[64px] shrink-0 flex-col items-center justify-between border-r border-border bg-surface py-3.5">
        <div className="flex flex-col items-center gap-4">
          <button
            type="button"
            onClick={() => setSection("calendar")}
            title="Social Bird"
            className="flex h-10 w-10 items-center justify-center overflow-hidden rounded-xl border border-accent/40 bg-canvas shadow-[0_0_20px_rgba(124,58,237,0.35)] transition-transform hover:scale-105"
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/logo.png"
              alt="Social Bird"
              className="h-full w-full object-cover"
            />
          </button>

          <nav
            className="flex flex-col items-center gap-1.5"
            aria-label="Main navigation"
          >
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = section === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  title={item.label}
                  aria-label={item.label}
                  onClick={() => setSection(item.id)}
                  className={`flex h-10 w-10 items-center justify-center rounded-xl transition-colors ${
                    active
                      ? "bg-accent-soft text-accent-hover ring-1 ring-accent/40"
                      : "text-ink-muted hover:bg-surface-elevated hover:text-ink"
                  }`}
                >
                  <Icon className="h-4.5 w-4.5" />
                </button>
              );
            })}
          </nav>
        </div>

        {/* Bottom Quick Compose */}
        <div className="flex flex-col items-center gap-2.5 pb-12">
          <button
            type="button"
            title="AI Repurpose Studio"
            onClick={() => openNewComposer()}
            className="flex h-9 w-9 items-center justify-center rounded-xl border border-accent/35 bg-accent-soft text-accent-hover hover:bg-accent hover:text-white"
          >
            <Sparkles className="h-4 w-4" />
          </button>
        </div>
      </aside>

      {/* Zone 2: Secondary Channels Sidebar */}
      {section === "calendar" && (
        <aside className="hidden w-[244px] shrink-0 flex-col justify-between border-r border-border bg-surface/75 lg:flex">
          <div className="flex flex-col gap-3 p-3.5">
            <div className="flex items-center justify-between">
              <span className="font-display text-sm font-semibold text-ink">
                Channels
              </span>
              <div className="flex items-center gap-1.5">
                {enabledAccountIds.length < accounts.length && (
                  <button
                    type="button"
                    onClick={() =>
                      setEnabledAccountIds(accounts.map((a) => a.id))
                    }
                    className="rounded bg-accent-soft px-1.5 py-0.5 font-mono text-[10px] font-semibold text-accent-hover hover:bg-accent hover:text-white"
                  >
                    Show all
                  </button>
                )}
                <span className="rounded bg-surface-elevated px-1.5 py-0.5 font-mono text-[10px] text-ink-muted">
                  {enabledAccountIds.length}/{accounts.length}
                </span>
              </div>
            </div>

            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-ink-muted" />
              <input
                type="text"
                value={channelQuery}
                onChange={(e) => setChannelQuery(e.target.value)}
                placeholder="Filter channels..."
                className="w-full rounded-lg border border-border bg-canvas py-1.5 pr-3 pl-8 text-xs text-ink placeholder:text-ink-muted focus:border-accent focus:outline-none"
              />
            </div>

            <button
              type="button"
              onClick={() => setSection("channels")}
              className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-dashed border-border-strong bg-canvas/50 py-2 text-xs font-medium text-ink-secondary transition-colors hover:border-accent hover:bg-accent-soft hover:text-accent-hover"
            >
              <Plus className="h-3.5 w-3.5" />
              Add channel
            </button>

            <div className="mt-1 flex flex-col gap-1.5">
              {filteredChannels.map((acc) => {
                const enabled = enabledAccountIds.includes(acc.id);
                const meta = PLATFORM_META[acc.platform];
                const postCount = posts.filter(
                  (p) =>
                    p.accountId === acc.id &&
                    (p.status === "scheduled" || p.status === "processing")
                ).length;
                return (
                  <button
                    key={acc.id}
                    type="button"
                    onClick={() => toggleChannelFilter(acc.id)}
                    className={`group flex items-center justify-between rounded-xl border px-2.5 py-2 text-left transition-all ${
                      enabled
                        ? "border-border bg-surface-elevated hover:border-border-strong"
                        : "border-transparent bg-transparent opacity-45 hover:opacity-75"
                    }`}
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <div className="relative flex h-8 w-8 shrink-0 items-center justify-center rounded-full ring-1 ring-border">
                        <ChannelAvatar
                          src={acc.avatarUrl}
                          initials={acc.avatarInitials}
                          alt={acc.name}
                          className="h-8 w-8"
                          fallbackClassName="bg-canvas text-[11px] font-bold text-ink"
                        />
                        <span
                          className={`absolute -right-0.5 -bottom-0.5 flex h-4 w-4 items-center justify-center rounded-full border border-surface text-white ${meta.barClass}`}
                        >
                          <PlatformIcon
                            platform={acc.platform}
                            className="h-2.5 w-2.5"
                          />
                        </span>
                      </div>
                      <div className="min-w-0">
                        <div className="truncate text-xs font-semibold text-ink">
                          {acc.name}
                        </div>
                        <div className="font-mono text-[10px] text-ink-muted">
                          {postCount} scheduled
                        </div>
                      </div>
                    </div>

                    <span className="text-ink-muted group-hover:text-ink">
                      {enabled ? (
                        <Eye className="h-3.5 w-3.5 text-accent-hover" />
                      ) : (
                        <EyeOff className="h-3.5 w-3.5" />
                      )}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="border-t border-border p-3.5">
            <div className="rounded-xl border border-border bg-canvas/80 p-3">
              <div className="flex items-center justify-between">
                <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-ink-muted">
                  Neon Live
                </span>
                <span className="font-mono text-[10px] font-semibold text-status-live">
                  CONNECTED
                </span>
              </div>
              <p className="mt-1.5 truncate text-[11px] text-ink-muted">
                Signed in as{" "}
                <span className="font-medium text-ink">
                  {user?.name || user?.email || userInitials}
                </span>
              </p>
            </div>
          </div>
        </aside>
      )}

      {/* Zone 3: Main Workspace Area */}
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        <header className="flex items-center justify-between gap-3 border-b border-border bg-surface px-5 py-3">
          <div className="flex items-center gap-2.5">
            <h1 className="font-display text-base font-bold tracking-tight text-ink">
              {section === "calendar"
                ? "Social Bird"
                : section === "analytics"
                  ? "Analytics"
                  : section === "logs"
                    ? "Execution Logs"
                    : section === "media"
                      ? "Media Vault"
                      : "Connected Channels"}
            </h1>
            <span className="hidden rounded-full border border-border bg-surface-elevated px-2.5 py-0.5 font-mono text-[10px] text-ink-muted sm:inline-block">
              YouTube · Instagram · LinkedIn · Blog
            </span>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleSyncChannels}
              disabled={syncing}
              title="Sync scheduled & published posts from YouTube and Instagram"
              className="inline-flex items-center gap-1.5 rounded-lg border border-border-strong bg-surface-elevated px-3 py-2 text-xs font-semibold text-ink-secondary transition-colors hover:border-accent hover:text-ink disabled:opacity-60"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${syncing ? "animate-spin text-accent-hover" : ""}`}
              />
              {syncing ? "Syncing..." : "Sync"}
            </button>
            <button
              type="button"
              onClick={() => openNewComposer()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-accent px-3.5 py-2 text-xs font-semibold text-white shadow-[0_0_18px_rgba(124,58,237,0.35)] transition-colors hover:bg-accent-hover"
            >
              <Plus className="h-3.5 w-3.5" />
              Create Post
            </button>
            <button
              type="button"
              onClick={toggleTheme}
              title={
                theme === "dark"
                  ? "Switch to Light Mode"
                  : "Switch to Dark Mode"
              }
              aria-label={
                theme === "dark"
                  ? "Switch to Light Mode"
                  : "Switch to Dark Mode"
              }
              className="inline-flex h-8.5 w-8.5 items-center justify-center rounded-lg border border-border bg-surface-elevated text-ink-secondary transition-colors hover:border-accent hover:text-ink"
            >
              {theme === "dark" ? (
                <Sun className="h-3.5 w-3.5" />
              ) : (
                <Moon className="h-3.5 w-3.5" />
              )}
            </button>
            <button
              type="button"
              onClick={handleSignOut}
              title={`Sign out (${user?.email ?? "account"})`}
              aria-label="Sign out"
              className="inline-flex h-8.5 w-8.5 items-center justify-center rounded-lg border border-border bg-surface-elevated text-ink-muted transition-colors hover:border-yt/40 hover:text-yt"
            >
              <LogOut className="h-3.5 w-3.5" />
            </button>
          </div>
        </header>

        <main
          className={`min-h-0 flex-1 ${
            section === "analytics" || section === "logs"
              ? "overflow-hidden"
              : "overflow-auto"
          }`}
        >
          {section === "calendar" && (
            <CalendarWorkspace
              posts={posts}
              accounts={accounts}
              mediaAssets={mediaAssets}
              enabledAccountIds={enabledAccountIds}
              onCreateAtCell={(dateKey, timeSlot) =>
                openNewComposer({ dateKey, timeSlot })
              }
              onSelectPost={(post) => openNewComposer({ editingPost: post })}
              onMovePost={handleMovePost}
            />
          )}

          {section === "analytics" && (
            <AnalyticsView
              posts={posts}
              accounts={accounts}
              onNotify={showToast}
            />
          )}

          {section === "logs" && (
            <LogsView
              onNotify={showToast}
              onPostRetried={() => {
                loadStudio();
              }}
            />
          )}

          {section === "media" && (
            <div className="mx-auto max-w-[1240px] p-5">
              <MediaVaultView
                assets={mediaAssets}
                onUploadSuccess={(asset) => {
                  setMediaAssets((prev) => [asset, ...prev]);
                  showToast(`Uploaded ${asset.name} to Neon Object Storage`);
                }}
                onUploadError={(msg) => showToast(msg)}
                onUseInComposer={(assetId) =>
                  openNewComposer({ mediaId: assetId })
                }
                onRenameAsset={handleRenameMediaAsset}
                onDeleteAsset={handleDeleteMediaAsset}
                onEmptyStorage={handleEmptyMediaStorage}
              />
            </div>
          )}

          {section === "channels" && (
            <div className="mx-auto max-w-[1100px] p-5">
              <AccountsView
                accounts={accounts}
                onAccountUpdated={(msg) => {
                  showToast(msg);
                  loadStudio();
                }}
              />
            </div>
          )}
        </main>
      </div>

      {/* Slide-Over Post Composer Modal */}
      <ComposerModal
        key={composerSeed.key}
        open={composerOpen}
        accounts={accounts}
        mediaAssets={mediaAssets}
        scheduledPosts={posts}
        initialDateKey={composerSeed.dateKey}
        initialTimeSlot={composerSeed.timeSlot}
        initialMediaId={composerSeed.mediaId}
        editingPost={composerSeed.editingPost}
        onClose={() => setComposerOpen(false)}
        onDeletePost={handleDeletePost}
        onMediaUploaded={(asset) => {
          setMediaAssets((prev) => [asset, ...prev]);
          showToast(`Uploaded cover image: ${asset.name}`);
        }}
        onNotify={showToast}
        onSavePost={handleSavePost}
      />

      {toast && (
        <div
          role="status"
          aria-live="polite"
          className={`fixed top-5 right-5 z-[70] flex w-[calc(100vw-2.5rem)] max-w-lg items-start gap-3 rounded-xl border border-accent/45 bg-surface-elevated/95 px-5 py-4 text-sm font-medium leading-relaxed text-ink shadow-[0_16px_48px_rgba(0,0,0,0.45)] backdrop-blur-md transition-all duration-300 ease-out ${
            toast.visible
              ? "translate-x-0 translate-y-0 scale-100 opacity-100"
              : "pointer-events-none translate-x-8 -translate-y-2 scale-95 opacity-0"
          }`}
        >
          <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-status-live/15 text-status-live ring-1 ring-status-live/30">
            <CheckCircle2 className="h-4.5 w-4.5" />
          </div>
          <span className="flex-1 pt-0.5">{toast.message}</span>
          <button
            type="button"
            onClick={dismissToast}
            aria-label="Dismiss notification"
            className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-ink-muted transition-colors hover:bg-surface-subtle hover:text-ink"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}
    </div>
  );
}
