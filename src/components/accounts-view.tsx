"use client";

import { useEffect, useState } from "react";
import {
  ShieldCheck,
  RefreshCw,
  Link2,
  KeyRound,
  ChevronDown,
  ChevronUp,
} from "lucide-react";
import type { Platform, SocialAccount } from "@/lib/types";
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

export function AccountsView({
  accounts,
  onAccountUpdated,
}: AccountsViewProps) {
  const [refreshingId, setRefreshingId] = useState<string | null>(null);
  const [providers, setProviders] = useState<Record<
    Platform,
    ProviderEnvInfo
  > | null>(null);
  const [showSetup, setShowSetup] = useState(false);

  useEffect(() => {
    fetch("/api/oauth/status")
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data?.providers) setProviders(data.providers);
      })
      .catch(() => {});
  }, []);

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

  return (
    <div className="flex flex-col gap-5">
      {/* Connected Channel Cards or Clean Empty State */}
      {accounts.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-xl border border-border bg-surface py-12 text-center">
          <h3 className="font-display text-base font-bold text-ink">
            No channels connected yet
          </h3>
          <p className="mt-1 max-w-md text-xs text-ink-muted">
            Connect your YouTube channels, Instagram Professional accounts, or
            LinkedIn profiles to start scheduling and publishing.
          </p>
          <div className="mt-5 flex flex-wrap justify-center gap-2.5">
            {(["youtube", "instagram", "linkedin"] as Platform[]).map((p) => {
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
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          {accounts.map((acc) => {
            const meta = PLATFORM_META[acc.platform];
            const lowToken = acc.tokenDaysLeft <= 14;
            const envInfo = providers?.[acc.platform];
            const isConfigured = Boolean(envInfo?.configured);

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
                        Account
                      </div>
                      <div className="mt-0.5 truncate text-xs font-medium text-ink">
                        {acc.accountType}
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] uppercase tracking-wider text-ink-muted">
                        OAuth Keys
                      </div>
                      <div
                        className={`mt-0.5 font-mono text-xs font-semibold ${
                          isConfigured ? "text-status-live" : "text-ink-muted"
                        }`}
                      >
                        {isConfigured ? "Configured" : "Needs .env"}
                      </div>
                    </div>
                  </div>
                </div>

                <div className="mt-4 flex flex-col gap-2.5 border-t border-border pt-3">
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
            Connect channels
          </div>
          <p className="mt-0.5 text-[11px] text-ink-muted">
            Link multiple YouTube channels (across different Google accounts),
            Instagram Professional accounts, or LinkedIn profiles.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {(["youtube", "instagram", "linkedin"] as Platform[]).map((p) => {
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
            {(["youtube", "instagram", "linkedin"] as Platform[]).map((p) => {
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
    </div>
  );
}
