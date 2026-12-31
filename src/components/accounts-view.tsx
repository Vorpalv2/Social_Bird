"use client";

import { useEffect, useState } from "react";
import {
  ShieldCheck,
  RefreshCw,
  Link2,
  KeyRound,
  ChevronDown,
  ChevronUp,
  Globe,
  Trash2,
  X,
  Loader2,
  CheckCircle2,
  AlertCircle,
  FlaskConical,
  SlidersHorizontal,
} from "lucide-react";
import type { Platform, SocialAccount } from "@/lib/types";
import {
  BLOG_PRESETS,
  getBlogPresetMeta,
  type BlogAuthType,
  type BlogPresetId,
} from "@/lib/blog-presets";
import { ChannelAvatar, PLATFORM_META, PlatformIcon } from "./platform-badge";

interface ProviderEnvInfo {
  configured: boolean;
  requiredVars: string[];
  callbackUrl: string;
}

interface AccountsViewProps {
  accounts: SocialAccount[];
  onAccountUpdated: (message: string) => void;
}

const OAUTH_PLATFORMS: Platform[] = ["youtube", "instagram", "linkedin"];

export function AccountsView({
  accounts,
  onAccountUpdated,
}: AccountsViewProps) {
  const [refreshingId, setRefreshingId] = useState<string | null>(null);
  const [deletingBlogId, setDeletingBlogId] = useState<string | null>(null);
  const [confirmDeleteBlogId, setConfirmDeleteBlogId] = useState<string | null>(
    null
  );
  const [providers, setProviders] = useState<Record<
    Platform,
    ProviderEnvInfo
  > | null>(null);
  const [showSetup, setShowSetup] = useState(false);

  // Website / Blog endpoint modal state
  const [blogModalOpen, setBlogModalOpen] = useState(false);
  const [blogPreset, setBlogPreset] = useState<BlogPresetId>("custom");
  const [blogName, setBlogName] = useState("");
  const [blogSiteUrl, setBlogSiteUrl] = useState("");
  const [blogEndpointUrl, setBlogEndpointUrl] = useState("");
  const [blogMethod, setBlogMethod] = useState<"POST" | "PUT">("POST");
  const [blogAuthType, setBlogAuthType] = useState<BlogAuthType>("bearer");
  const [blogAuthHeaderName, setBlogAuthHeaderName] = useState("x-api-key");
  const [blogAuthUsername, setBlogAuthUsername] = useState("");
  const [blogToken, setBlogToken] = useState("");
  const [blogHmacSecret, setBlogHmacSecret] = useState("");
  const [blogPublicationId, setBlogPublicationId] = useState("");
  const [blogSanityDocType, setBlogSanityDocType] = useState("post");
  const [sanityBodyFormat, setSanityBodyFormat] = useState<
    "portable_text" | "markdown" | "html"
  >("portable_text");
  const [sanityTitleKey, setSanityTitleKey] = useState("title");
  const [sanitySlugKey, setSanitySlugKey] = useState("slug");
  const [sanityBodyKey, setSanityBodyKey] = useState("body");
  const [sanityImageKey, setSanityImageKey] = useState("mainImage");
  const [sanityExcerptKey, setSanityExcerptKey] = useState("excerpt");
  const [sanityTagsKey, setSanityTagsKey] = useState("tags");
  const [sanityPublishedAtKey, setSanityPublishedAtKey] =
    useState("publishedAt");
  const [sanityExtraFieldsJson, setSanityExtraFieldsJson] = useState("");
  const [showAdvancedMapping, setShowAdvancedMapping] = useState(false);
  const [mapTitle, setMapTitle] = useState("title");
  const [mapSlug, setMapSlug] = useState("slug");
  const [mapExcerpt, setMapExcerpt] = useState("excerpt");
  const [mapContentHtml, setMapContentHtml] = useState("contentHtml");
  const [mapCoverImageUrl, setMapCoverImageUrl] = useState("coverImageUrl");
  const [mapTags, setMapTags] = useState("tags");
  const [mapStatus, setMapStatus] = useState("status");

  const [testingBlog, setTestingBlog] = useState(false);
  const [savingBlog, setSavingBlog] = useState(false);
  const [blogTestResult, setBlogTestResult] = useState<{
    ok: boolean;
    status: number;
    statusText: string;
    preview: string;
  } | null>(null);
  const [blogError, setBlogError] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/oauth/status")
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data?.providers) setProviders(data.providers);
      })
      .catch(() => {});
  }, []);

  function applyPreset(presetId: BlogPresetId) {
    const meta = getBlogPresetMeta(presetId);
    setBlogPreset(presetId);
    setBlogMethod(meta.defaultMethod);
    setBlogAuthType(meta.defaultAuthType);
    if (meta.defaultAuthHeader) setBlogAuthHeaderName(meta.defaultAuthHeader);
    if (presetId === "devto") setBlogEndpointUrl("https://dev.to/api/articles");
    else if (presetId === "hashnode")
      setBlogEndpointUrl("https://gql.hashnode.com");
    else if (
      blogEndpointUrl === "https://dev.to/api/articles" ||
      blogEndpointUrl === "https://gql.hashnode.com"
    ) {
      setBlogEndpointUrl("");
    }
    setBlogTestResult(null);
    setBlogError(null);
  }

  function openNewBlogModal() {
    applyPreset("custom");
    setBlogName("");
    setBlogSiteUrl("");
    setBlogEndpointUrl("");
    setBlogAuthUsername("");
    setBlogToken("");
    setBlogHmacSecret("");
    setBlogPublicationId("");
    setBlogSanityDocType("post");
    setSanityBodyFormat("portable_text");
    setSanityTitleKey("title");
    setSanitySlugKey("slug");
    setSanityBodyKey("body");
    setSanityImageKey("mainImage");
    setSanityExcerptKey("excerpt");
    setSanityTagsKey("tags");
    setSanityPublishedAtKey("publishedAt");
    setSanityExtraFieldsJson("");
    setShowAdvancedMapping(false);
    setBlogTestResult(null);
    setBlogError(null);
    setBlogModalOpen(true);
  }

  function buildBlogPayload(action: "test" | "save") {
    return {
      action,
      name: blogName.trim() || "My Website Blog",
      siteUrl: blogSiteUrl.trim(),
      preset: blogPreset,
      endpointUrl: blogEndpointUrl.trim(),
      method: blogMethod,
      authType: blogAuthType,
      authHeaderName: blogAuthHeaderName.trim(),
      authUsername: blogAuthUsername.trim(),
      token: blogToken.trim(),
      hmacSecret: blogHmacSecret.trim(),
      publicationId: blogPublicationId.trim(),
      sanityDocType: blogSanityDocType.trim(),
      sanityBodyFormat:
        blogPreset === "sanity" ? sanityBodyFormat : undefined,
      sanityFieldMapping:
        blogPreset === "sanity"
          ? {
              title: sanityTitleKey.trim(),
              slug: sanitySlugKey.trim(),
              body: sanityBodyKey.trim(),
              mainImage: sanityImageKey.trim(),
              excerpt: sanityExcerptKey.trim(),
              tags: sanityTagsKey.trim(),
              publishedAt: sanityPublishedAtKey.trim(),
            }
          : undefined,
      sanityExtraFieldsJson:
        blogPreset === "sanity" ? sanityExtraFieldsJson.trim() : undefined,
      fieldMapping:
        blogPreset === "custom"
          ? {
              title: mapTitle.trim() || "title",
              slug: mapSlug.trim() || "slug",
              excerpt: mapExcerpt.trim() || "excerpt",
              contentHtml: mapContentHtml.trim() || "contentHtml",
              coverImageUrl: mapCoverImageUrl.trim() || "coverImageUrl",
              tags: mapTags.trim() || "tags",
              status: mapStatus.trim() || "status",
            }
          : undefined,
    };
  }

  async function handleTestBlogEndpoint() {
    if (!blogEndpointUrl.trim()) {
      setBlogError("Enter your publish endpoint URL first.");
      return;
    }
    setTestingBlog(true);
    setBlogError(null);
    setBlogTestResult(null);
    try {
      const res = await fetch("/api/accounts/blog", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(buildBlogPayload("test")),
      });
      const json = await res.json();
      if (!res.ok) {
        setBlogError(json.error || "Connection test failed");
      } else {
        setBlogTestResult(json.test);
      }
    } catch (err) {
      setBlogError(
        err instanceof Error ? err.message : "Could not reach test endpoint"
      );
    } finally {
      setTestingBlog(false);
    }
  }

  async function handleSaveBlogChannel(e: React.FormEvent) {
    e.preventDefault();
    if (!blogName.trim() || !blogEndpointUrl.trim()) {
      setBlogError("Channel name and endpoint URL are required.");
      return;
    }
    setSavingBlog(true);
    setBlogError(null);
    try {
      const res = await fetch("/api/accounts/blog", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(buildBlogPayload("save")),
      });
      const json = await res.json();
      if (!res.ok) {
        setBlogError(json.error || "Could not save blog endpoint");
        return;
      }
      setBlogModalOpen(false);
      onAccountUpdated(`Connected Website Blog endpoint: ${blogName.trim()}`);
    } catch (err) {
      setBlogError(
        err instanceof Error ? err.message : "Could not save blog endpoint"
      );
    } finally {
      setSavingBlog(false);
    }
  }

  async function handleDeleteBlog(acc: SocialAccount) {
    setDeletingBlogId(acc.id);
    try {
      const res = await fetch(
        `/api/accounts/blog?id=${encodeURIComponent(acc.id)}`,
        { method: "DELETE" }
      );
      if (!res.ok) {
        const json = await res.json().catch(() => ({}));
        onAccountUpdated(json.error || "Could not remove blog channel");
      } else {
        onAccountUpdated(`Removed blog endpoint: ${acc.name}`);
      }
    } finally {
      setDeletingBlogId(null);
    }
  }

  async function handleRefresh(id: string) {
    setRefreshingId(id);
    try {
      const res = await fetch(`/api/accounts/${id}/refresh`, {
        method: "POST",
      });
      const json = await res.json();
      if (!res.ok) {
        onAccountUpdated(json.error || "Could not refresh token");
      } else {
        onAccountUpdated("Refreshed OAuth token in Neon Postgres");
      }
    } catch {
      onAccountUpdated("Could not reach token refresh endpoint");
    } finally {
      setRefreshingId(null);
    }
  }

  const activePresetMeta = getBlogPresetMeta(blogPreset);

  return (
    <div className="flex flex-col gap-5">
      {/* Connected Channel Cards or Clean Empty State */}
      {accounts.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-xl border border-border bg-surface py-12 text-center">
          <h3 className="font-display text-base font-bold text-ink">
            No channels connected yet
          </h3>
          <p className="mt-1 max-w-md text-xs text-ink-muted">
            Connect your YouTube channels, Instagram Professional accounts,
            LinkedIn profiles, or your own Website / Blog HTTP endpoint.
          </p>
          <div className="mt-5 flex flex-wrap justify-center gap-2.5">
            {OAUTH_PLATFORMS.map((p) => {
              const meta = PLATFORM_META[p];
              return (
                <a
                  key={p}
                  href={`/api/oauth/${p}/connect`}
                  className="inline-flex items-center gap-2 rounded-lg bg-accent px-4 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-accent-hover"
                >
                  <PlatformIcon platform={p} className="h-3.5 w-3.5" />
                  Connect {meta.label}
                </a>
              );
            })}
            <button
              type="button"
              onClick={openNewBlogModal}
              className="inline-flex items-center gap-2 rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-4 py-2.5 text-xs font-semibold text-emerald-400 transition-colors hover:bg-emerald-500 hover:text-white"
            >
              <Globe className="h-3.5 w-3.5" />
              Connect Website / Blog
            </button>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          {accounts.map((acc) => {
            const meta = PLATFORM_META[acc.platform];
            const lowToken = acc.tokenDaysLeft <= 14;
            const envInfo = providers?.[acc.platform];
            const isConfigured = Boolean(envInfo?.configured);
            const isBlog = acc.platform === "blog";

            return (
              <article
                key={acc.id}
                className="relative flex flex-col justify-between overflow-hidden rounded-xl border border-border bg-surface p-5"
              >
                <div className={`absolute inset-x-0 top-0 h-1 ${meta.barClass}`} />

                <div>
                  <div className="flex items-start justify-between">
                    <div className="flex items-center gap-3">
                      <ChannelAvatar
                        src={acc.avatarUrl}
                        initials={acc.avatarInitials}
                        alt={acc.name}
                        className="h-10 w-10 ring-1 ring-border"
                        fallbackClassName={`font-display text-sm font-bold text-white ${meta.barClass}`}
                      />
                      <div className="min-w-0">
                        <h3 className="truncate text-sm font-semibold text-ink">
                          {acc.name}
                        </h3>
                        <p className="truncate font-mono text-[11px] text-ink-muted">
                          {acc.handle}
                        </p>
                      </div>
                    </div>
                    <span className={`rounded-md p-1.5 ${meta.bgClass}`}>
                      <PlatformIcon platform={acc.platform} className="h-4 w-4" />
                    </span>
                  </div>

                  <div className="mt-4 grid grid-cols-2 gap-2 rounded-lg border border-border bg-canvas p-3">
                    <div>
                      <div className="text-[10px] uppercase tracking-wider text-ink-muted">
                        {isBlog ? "Preset" : "Account"}
                      </div>
                      <div className="mt-0.5 truncate text-xs font-medium text-ink">
                        {acc.accountType}
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] uppercase tracking-wider text-ink-muted">
                        {isBlog ? "Credentials" : "OAuth Keys"}
                      </div>
                      <div
                        className={`mt-0.5 font-mono text-xs font-semibold ${
                          isBlog || isConfigured
                            ? "text-status-live"
                            : "text-ink-muted"
                        }`}
                      >
                        {isBlog
                          ? "Encrypted"
                          : isConfigured
                            ? "Configured"
                            : "Needs .env"}
                      </div>
                    </div>
                  </div>
                </div>

                <div className="mt-4 flex flex-col gap-2.5 border-t border-border pt-3">
                  {isBlog ? (
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 font-mono text-[11px] text-status-live">
                        <ShieldCheck className="h-3.5 w-3.5" />
                        HTTP Endpoint Ready
                      </span>
                      {confirmDeleteBlogId === acc.id ? (
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteBlogId(null)}
                            className="rounded px-2 py-0.5 text-[11px] font-medium text-ink-muted hover:text-ink"
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            disabled={deletingBlogId === acc.id}
                            onClick={async () => {
                              await handleDeleteBlog(acc);
                              setConfirmDeleteBlogId(null);
                            }}
                            className="inline-flex items-center gap-1 rounded bg-yt px-2.5 py-0.5 text-[11px] font-semibold text-white hover:bg-yt/90 disabled:opacity-50"
                          >
                            {deletingBlogId === acc.id && (
                              <Loader2 className="h-3 w-3 animate-spin" />
                            )}
                            Confirm
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          disabled={deletingBlogId === acc.id}
                          onClick={() => setConfirmDeleteBlogId(acc.id)}
                          className="inline-flex items-center gap-1 rounded-md border border-border bg-surface-elevated px-2.5 py-1 text-[11px] font-medium text-ink-muted hover:border-yt/40 hover:text-yt disabled:opacity-50"
                        >
                          <Trash2 className="h-3 w-3" />
                          Remove
                        </button>
                      )}
                    </div>
                  ) : (
                    <>
                      <div className="flex items-center justify-between">
                        <span
                          className={`inline-flex items-center gap-1.5 font-mono text-[11px] ${
                            !acc.connected
                              ? "font-semibold text-yt"
                              : acc.autoRefresh
                                ? "text-status-live"
                                : lowToken
                                  ? "font-semibold text-status-queue"
                                  : "text-ink-muted"
                          }`}
                        >
                          <ShieldCheck
                            className={`h-3.5 w-3.5 ${
                              acc.connected ? "text-status-live" : "text-yt"
                            }`}
                          />
                          {!acc.connected
                            ? "Reconnect needed"
                            : acc.autoRefresh
                              ? "Auto-refresh ON"
                              : `Token: ${acc.tokenDaysLeft}d left`}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleRefresh(acc.id)}
                          className="inline-flex items-center gap-1 rounded-md border border-border bg-surface-elevated px-2.5 py-1 text-[11px] font-medium text-ink-secondary hover:text-ink"
                        >
                          <RefreshCw
                            className={`h-3 w-3 ${
                              refreshingId === acc.id ? "animate-spin" : ""
                            }`}
                          />
                          Refresh
                        </button>
                      </div>

                      <a
                        href={`/api/oauth/${acc.platform}/connect`}
                        className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-border-strong bg-surface-elevated px-3 py-2 text-xs font-semibold text-ink-secondary transition-colors hover:border-accent hover:text-ink"
                      >
                        <Link2 className="h-3.5 w-3.5" />
                        Reconnect {meta.label}
                      </a>
                    </>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Add Additional Channels Strip */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-dashed border-border-strong bg-surface/60 px-5 py-4">
        <div>
          <div className="text-xs font-semibold text-ink">
            Connect channels &amp; blog endpoints
          </div>
          <p className="mt-0.5 text-[11px] text-ink-muted">
            Link social OAuth channels or connect your own website&apos;s blog
            HTTP endpoint (Custom REST, WordPress, Dev.to, Hashnode, Sanity,
            Ghost).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {OAUTH_PLATFORMS.map((p) => {
            const meta = PLATFORM_META[p];
            return (
              <a
                key={p}
                href={`/api/oauth/${p}/connect`}
                className="inline-flex items-center gap-1.5 rounded-lg border border-border-strong bg-surface-elevated px-3 py-2 text-xs font-semibold text-ink transition-colors hover:border-accent hover:text-accent-hover"
              >
                <PlatformIcon
                  platform={p}
                  className={`h-3.5 w-3.5 ${meta.colorClass}`}
                />
                + Add {meta.label}
              </a>
            );
          })}
          <button
            type="button"
            onClick={openNewBlogModal}
            className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/45 bg-emerald-500/15 px-3 py-2 text-xs font-semibold text-emerald-400 transition-colors hover:bg-emerald-500 hover:text-white"
          >
            <Globe className="h-3.5 w-3.5" />+ Add Website / Blog
          </button>
        </div>
      </div>

      {/* Collapsible OAuth Environment & Callback Setup Reference */}
      <div className="rounded-xl border border-border bg-surface">
        <button
          type="button"
          onClick={() => setShowSetup((v) => !v)}
          className="flex w-full items-center justify-between px-5 py-3.5 text-left"
        >
          <div className="flex items-center gap-2.5">
            <KeyRound className="h-4 w-4 text-accent-hover" />
            <span className="text-xs font-semibold text-ink">
              OAuth App Credentials &amp; Callback URLs (.env.local)
            </span>
          </div>
          {showSetup ? (
            <ChevronUp className="h-4 w-4 text-ink-muted" />
          ) : (
            <ChevronDown className="h-4 w-4 text-ink-muted" />
          )}
        </button>

        {showSetup && providers && (
          <div className="grid grid-cols-1 gap-3 border-t border-border p-5 md:grid-cols-3">
            {OAUTH_PLATFORMS.map((p) => {
              const info = providers[p];
              return (
                <div
                  key={p}
                  className="rounded-lg border border-border bg-canvas p-3.5"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-ink">
                      {PLATFORM_META[p].label}
                    </span>
                    <span
                      className={`font-mono text-[10px] ${
                        info.configured
                          ? "text-status-live"
                          : "text-status-queue"
                      }`}
                    >
                      {info.configured ? "READY" : "MISSING"}
                    </span>
                  </div>
                  <div className="mt-2 font-mono text-[10px] text-ink-muted">
                    Env vars:
                  </div>
                  <div className="mt-0.5 font-mono text-[11px] text-ink">
                    {info.requiredVars.join(", ")}
                  </div>
                  <div className="mt-2 font-mono text-[10px] text-ink-muted">
                    Redirect URI:
                  </div>
                  <div className="mt-0.5 break-all font-mono text-[10px] text-accent-hover">
                    {info.callbackUrl}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Connect Website / Blog Endpoint Modal */}
      {blogModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-label="Connect Website or Blog Endpoint"
        >
          <div className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-border-strong bg-surface shadow-2xl">
            <div className="flex items-center justify-between border-b border-border bg-surface-elevated/60 px-5 py-4">
              <div className="flex items-center gap-2.5">
                <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-500/15 text-emerald-400 ring-1 ring-emerald-500/35">
                  <Globe className="h-4 w-4" />
                </span>
                <div>
                  <h3 className="font-display text-sm font-bold text-ink">
                    Connect Website / Blog HTTP Endpoint
                  </h3>
                  <p className="text-[11px] text-ink-muted">
                    Schedule &amp; auto-publish articles straight to your own
                    API or CMS
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setBlogModalOpen(false)}
                className="rounded-lg p-1.5 text-ink-muted hover:bg-surface-elevated hover:text-ink"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form
              onSubmit={handleSaveBlogChannel}
              className="flex flex-1 flex-col gap-4 overflow-y-auto p-5"
            >
              {/* Preset Selector */}
              <div>
                <label className="mb-2 block text-xs font-semibold text-ink-secondary">
                  Choose a preset or custom HTTP endpoint
                </label>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                  {BLOG_PRESETS.map((p) => {
                    const active = blogPreset === p.id;
                    return (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => applyPreset(p.id)}
                        className={`flex flex-col items-start rounded-xl border p-3 text-left transition-all ${
                          active
                            ? "border-emerald-500/60 bg-emerald-500/10 ring-1 ring-emerald-500/35"
                            : "border-border bg-canvas hover:border-border-strong"
                        }`}
                      >
                        <span className="text-xs font-semibold text-ink">
                          {p.label}
                        </span>
                        <span className="mt-0.5 font-mono text-[10px] text-ink-muted">
                          {p.badge}
                        </span>
                      </button>
                    );
                  })}
                </div>
                <p className="mt-2 rounded-lg border border-border bg-canvas px-3 py-2 text-[11px] text-ink-muted">
                  {activePresetMeta.docsHint}
                </p>
              </div>

              {/* Core Site & Endpoint Details */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-ink-secondary">
                    Channel name *
                  </label>
                  <input
                    type="text"
                    required
                    value={blogName}
                    onChange={(e) => setBlogName(e.target.value)}
                    placeholder="My Engineering Blog"
                    className="w-full rounded-lg border border-border bg-canvas px-3 py-2 text-xs text-ink placeholder:text-ink-muted focus:border-accent focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-ink-secondary">
                    Public site URL{" "}
                    <span className="text-ink-muted">(optional)</span>
                  </label>
                  <input
                    type="url"
                    value={blogSiteUrl}
                    onChange={(e) => setBlogSiteUrl(e.target.value)}
                    placeholder="https://yoursite.com/blog"
                    className="w-full rounded-lg border border-border bg-canvas px-3 py-2 text-xs text-ink placeholder:text-ink-muted focus:border-accent focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-[100px_1fr] gap-2.5">
                <div>
                  <label className="mb-1 block text-xs font-medium text-ink-secondary">
                    Method
                  </label>
                  <select
                    value={blogMethod}
                    onChange={(e) =>
                      setBlogMethod(e.target.value as "POST" | "PUT")
                    }
                    className="w-full rounded-lg border border-border bg-canvas px-2.5 py-2 font-mono text-xs text-ink focus:border-accent focus:outline-none"
                  >
                    <option value="POST">POST</option>
                    <option value="PUT">PUT</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-ink-secondary">
                    Publish endpoint URL *
                  </label>
                  <input
                    type="url"
                    required
                    value={blogEndpointUrl}
                    onChange={(e) => setBlogEndpointUrl(e.target.value)}
                    placeholder={activePresetMeta.endpointPlaceholder}
                    className="w-full rounded-lg border border-border bg-canvas px-3 py-2 font-mono text-xs text-ink placeholder:text-ink-muted focus:border-accent focus:outline-none"
                  />
                </div>
              </div>

              {/* Auth Configuration */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-ink-secondary">
                    Authentication
                  </label>
                  <select
                    value={blogAuthType}
                    onChange={(e) =>
                      setBlogAuthType(e.target.value as BlogAuthType)
                    }
                    className="w-full rounded-lg border border-border bg-canvas px-3 py-2 text-xs text-ink focus:border-accent focus:outline-none"
                  >
                    <option value="bearer">Bearer Token (Authorization)</option>
                    <option value="header">Custom Header (e.g. x-api-key)</option>
                    <option value="basic">Basic Auth (Username + Password)</option>
                    <option value="none">No Auth</option>
                  </select>
                </div>

                {blogAuthType === "header" && (
                  <div>
                    <label className="mb-1 block text-xs font-medium text-ink-secondary">
                      Header name
                    </label>
                    <input
                      type="text"
                      value={blogAuthHeaderName}
                      onChange={(e) => setBlogAuthHeaderName(e.target.value)}
                      placeholder="x-api-key"
                      className="w-full rounded-lg border border-border bg-canvas px-3 py-2 font-mono text-xs text-ink focus:border-accent focus:outline-none"
                    />
                  </div>
                )}

                {blogAuthType === "basic" && (
                  <div>
                    <label className="mb-1 block text-xs font-medium text-ink-secondary">
                      Username
                    </label>
                    <input
                      type="text"
                      value={blogAuthUsername}
                      onChange={(e) => setBlogAuthUsername(e.target.value)}
                      placeholder="admin"
                      className="w-full rounded-lg border border-border bg-canvas px-3 py-2 text-xs text-ink focus:border-accent focus:outline-none"
                    />
                  </div>
                )}
              </div>

              {blogAuthType !== "none" && (
                <div>
                  <label className="mb-1 block text-xs font-medium text-ink-secondary">
                    {activePresetMeta.tokenLabel}{" "}
                    <span className="font-normal text-ink-muted">
                      (AES-GCM encrypted in Neon)
                    </span>
                  </label>
                  <input
                    type="password"
                    value={blogToken}
                    onChange={(e) => setBlogToken(e.target.value)}
                    placeholder={activePresetMeta.tokenPlaceholder}
                    className="w-full rounded-lg border border-border bg-canvas px-3 py-2 font-mono text-xs text-ink placeholder:text-ink-muted focus:border-accent focus:outline-none"
                  />
                </div>
              )}

              {/* Preset-specific extra fields */}
              {blogPreset === "hashnode" && (
                <div>
                  <label className="mb-1 block text-xs font-medium text-ink-secondary">
                    Hashnode Publication ID *
                  </label>
                  <input
                    type="text"
                    required
                    value={blogPublicationId}
                    onChange={(e) => setBlogPublicationId(e.target.value)}
                    placeholder="64f0a1b2c3d4e5f6..."
                    className="w-full rounded-lg border border-border bg-canvas px-3 py-2 font-mono text-xs text-ink focus:border-accent focus:outline-none"
                  />
                </div>
              )}

              {blogPreset === "sanity" && (
                <div className="space-y-3 rounded-xl border border-emerald-500/30 bg-emerald-500/5 p-3.5">
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 block text-xs font-medium text-ink-secondary">
                        Sanity Document `_type`
                      </label>
                      <input
                        type="text"
                        value={blogSanityDocType}
                        onChange={(e) => setBlogSanityDocType(e.target.value)}
                        placeholder="post"
                        className="w-full rounded-lg border border-border bg-canvas px-3 py-2 font-mono text-xs text-ink focus:border-accent focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium text-ink-secondary">
                        Body field format
                      </label>
                      <select
                        value={sanityBodyFormat}
                        onChange={(e) =>
                          setSanityBodyFormat(
                            e.target.value as
                              | "portable_text"
                              | "markdown"
                              | "html"
                          )
                        }
                        className="w-full rounded-lg border border-border bg-canvas px-3 py-2 text-xs text-ink focus:border-accent focus:outline-none"
                      >
                        <option value="portable_text">
                          Portable Text blocks (Recommended)
                        </option>
                        <option value="markdown">Markdown string</option>
                        <option value="html">Raw HTML string</option>
                      </select>
                    </div>
                  </div>

                  <div>
                    <p className="mb-1.5 text-[11px] font-semibold text-ink-secondary">
                      Sanity Schema Field Mapping{" "}
                      <span className="font-normal text-ink-muted">
                        (leave any box blank to skip that field; cover images
                        upload to Sanity Asset CDN automatically)
                      </span>
                    </p>
                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                      {[
                        {
                          label: "Title field",
                          val: sanityTitleKey,
                          set: setSanityTitleKey,
                          ph: "title",
                        },
                        {
                          label: "Slug field",
                          val: sanitySlugKey,
                          set: setSanitySlugKey,
                          ph: "slug",
                        },
                        {
                          label: "Body field",
                          val: sanityBodyKey,
                          set: setSanityBodyKey,
                          ph: "body",
                        },
                        {
                          label: "Cover image field",
                          val: sanityImageKey,
                          set: setSanityImageKey,
                          ph: "mainImage",
                        },
                        {
                          label: "Excerpt field",
                          val: sanityExcerptKey,
                          set: setSanityExcerptKey,
                          ph: "excerpt",
                        },
                        {
                          label: "Tags field",
                          val: sanityTagsKey,
                          set: setSanityTagsKey,
                          ph: "tags",
                        },
                        {
                          label: "Published date",
                          val: sanityPublishedAtKey,
                          set: setSanityPublishedAtKey,
                          ph: "publishedAt",
                        },
                      ].map((f) => (
                        <div key={f.label}>
                          <label className="mb-0.5 block text-[10px] text-ink-muted">
                            {f.label}
                          </label>
                          <input
                            type="text"
                            value={f.val}
                            onChange={(e) => f.set(e.target.value)}
                            placeholder={f.ph}
                            className="w-full rounded border border-border bg-canvas px-2 py-1 font-mono text-[11px] text-ink placeholder:text-ink-muted/50 focus:border-accent focus:outline-none"
                          />
                        </div>
                      ))}
                    </div>
                  </div>

                  <div>
                    <label className="mb-1 block text-[11px] font-medium text-ink-secondary">
                      Extra Static JSON Fields{" "}
                      <span className="font-normal text-ink-muted">
                        (optional — e.g. author or category references)
                      </span>
                    </label>
                    <textarea
                      rows={2}
                      value={sanityExtraFieldsJson}
                      onChange={(e) => setSanityExtraFieldsJson(e.target.value)}
                      placeholder='{"author": {"_type": "reference", "_ref": "author-id"}}'
                      className="w-full rounded-lg border border-border bg-canvas px-3 py-2 font-mono text-[11px] text-ink placeholder:text-ink-muted/60 focus:border-accent focus:outline-none"
                    />
                  </div>
                </div>
              )}

              {/* Advanced: HMAC + Custom JSON Key Mapping (Custom preset) */}
              {blogPreset === "custom" && (
                <div className="rounded-xl border border-border bg-canvas/70">
                  <button
                    type="button"
                    onClick={() => setShowAdvancedMapping((v) => !v)}
                    className="flex w-full items-center justify-between px-3.5 py-2.5 text-xs font-semibold text-ink-secondary hover:text-ink"
                  >
                    <span className="inline-flex items-center gap-1.5">
                      <SlidersHorizontal className="h-3.5 w-3.5 text-accent-hover" />
                      Advanced: HMAC Webhook Secret &amp; Custom JSON Field Mapping
                    </span>
                    {showAdvancedMapping ? (
                      <ChevronUp className="h-3.5 w-3.5" />
                    ) : (
                      <ChevronDown className="h-3.5 w-3.5" />
                    )}
                  </button>
                  {showAdvancedMapping && (
                    <div className="space-y-3 border-t border-border p-3.5">
                      <div>
                        <label className="mb-1 block text-[11px] font-medium text-ink-secondary">
                          HMAC-SHA256 Signing Secret{" "}
                          <span className="text-ink-muted">
                            (adds X-Social-Bird-Signature header)
                          </span>
                        </label>
                        <input
                          type="password"
                          value={blogHmacSecret}
                          onChange={(e) => setBlogHmacSecret(e.target.value)}
                          placeholder="whsec_..."
                          className="w-full rounded-lg border border-border bg-surface px-3 py-1.5 font-mono text-xs text-ink focus:border-accent focus:outline-none"
                        />
                      </div>
                      <div>
                        <p className="mb-1.5 text-[11px] font-medium text-ink-secondary">
                          JSON payload keys sent to your endpoint:
                        </p>
                        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                          {[
                            { label: "Title key", val: mapTitle, set: setMapTitle },
                            { label: "Slug key", val: mapSlug, set: setMapSlug },
                            { label: "Excerpt key", val: mapExcerpt, set: setMapExcerpt },
                            { label: "HTML body key", val: mapContentHtml, set: setMapContentHtml },
                            { label: "Cover URL key", val: mapCoverImageUrl, set: setMapCoverImageUrl },
                            { label: "Tags key", val: mapTags, set: setMapTags },
                            { label: "Status key", val: mapStatus, set: setMapStatus },
                          ].map((f) => (
                            <div key={f.label}>
                              <label className="mb-0.5 block text-[10px] text-ink-muted">
                                {f.label}
                              </label>
                              <input
                                type="text"
                                value={f.val}
                                onChange={(e) => f.set(e.target.value)}
                                className="w-full rounded border border-border bg-surface px-2 py-1 font-mono text-[11px] text-ink focus:border-accent focus:outline-none"
                              />
                            </div>
                          ))}
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Test Result / Error Feedback */}
              {blogError && (
                <div className="flex items-start gap-2 rounded-lg border border-yt/40 bg-yt-soft/25 px-3.5 py-2.5 text-xs text-yt">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{blogError}</span>
                </div>
              )}

              {blogTestResult && (
                <div
                  className={`rounded-lg border px-3.5 py-2.5 text-xs ${
                    blogTestResult.ok
                      ? "border-status-live/40 bg-status-live/10 text-status-live"
                      : "border-yt/40 bg-yt-soft/25 text-yt"
                  }`}
                >
                  <div className="flex items-center gap-1.5 font-semibold">
                    {blogTestResult.ok ? (
                      <CheckCircle2 className="h-4 w-4" />
                    ) : (
                      <AlertCircle className="h-4 w-4" />
                    )}
                    HTTP {blogTestResult.status} {blogTestResult.statusText}
                  </div>
                  {blogTestResult.preview && (
                    <pre className="mt-1.5 max-h-24 overflow-auto whitespace-pre-wrap break-all rounded bg-canvas/70 p-2 font-mono text-[10px] text-ink-secondary">
                      {blogTestResult.preview}
                    </pre>
                  )}
                </div>
              )}

              {/* Footer Actions */}
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-4">
                <button
                  type="button"
                  disabled={testingBlog || !blogEndpointUrl.trim()}
                  onClick={handleTestBlogEndpoint}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-border-strong bg-surface-elevated px-3.5 py-2 text-xs font-semibold text-ink-secondary hover:border-accent hover:text-ink disabled:opacity-50"
                >
                  {testingBlog ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <FlaskConical className="h-3.5 w-3.5" />
                  )}
                  {testingBlog ? "Testing..." : "Test endpoint"}
                </button>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setBlogModalOpen(false)}
                    className="rounded-lg border border-border bg-canvas px-3.5 py-2 text-xs font-semibold text-ink-secondary hover:text-ink"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={savingBlog}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-600 disabled:opacity-50"
                  >
                    {savingBlog && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                    {savingBlog ? "Saving..." : "Connect Blog Endpoint"}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
