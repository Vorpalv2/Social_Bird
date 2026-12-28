import { and, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { auth } from "@/lib/auth/server";
import { db, socialAccounts } from "@/db";
import { encryptToken } from "@/lib/crypto";
import type { Platform } from "@/lib/types";
import {
  getAppBaseUrl,
  getRedirectUri,
  verifyOAuthState,
} from "@/lib/oauth";

interface ConnectedAccountProfile {
  externalAccountId: string;
  displayName: string;
  handle: string;
  accountType: string;
  avatarInitials: string;
  avatarUrl?: string;
  accessToken: string;
  refreshToken?: string;
  expiresInSec: number;
}

function makeInitials(name: string): string {
  return (
    name
      .trim()
      .split(/\s+/)
      .map((p) => p[0])
      .join("")
      .toUpperCase()
      .slice(0, 2) || "SB"
  );
}

async function exchangeYouTubeCode(
  code: string,
  requestUrl: string
): Promise<ConnectedAccountProfile> {
  const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: process.env.GOOGLE_CLIENT_ID!,
      client_secret: process.env.GOOGLE_CLIENT_SECRET!,
      redirect_uri: getRedirectUri("youtube", requestUrl),
      grant_type: "authorization_code",
    }),
  });
  const tokenJson = await tokenRes.json();
  if (!tokenRes.ok || !tokenJson.access_token) {
    throw new Error(tokenJson.error_description || "Google token exchange failed");
  }

  const channelRes = await fetch(
    "https://www.googleapis.com/youtube/v3/channels?part=snippet&mine=true",
    { headers: { Authorization: `Bearer ${tokenJson.access_token}` } }
  );
  const channelJson = await channelRes.json();
  const channel = channelJson.items?.[0];
  const title = channel?.snippet?.title || "YouTube Channel";
  const customUrl = channel?.snippet?.customUrl || `@${title.toLowerCase().replace(/\s+/g, "")}`;
  const avatarUrl: string | undefined =
    channel?.snippet?.thumbnails?.medium?.url ||
    channel?.snippet?.thumbnails?.default?.url ||
    undefined;

  return {
    externalAccountId: channel?.id || `yt-${Date.now()}`,
    displayName: title,
    handle: customUrl,
    accountType: "YouTube Channel",
    avatarInitials: makeInitials(title),
    avatarUrl,
    accessToken: tokenJson.access_token,
    refreshToken: tokenJson.refresh_token,
    expiresInSec: Number(tokenJson.expires_in || 3600),
  };
}

async function exchangeInstagramCode(
  code: string,
  requestUrl: string
): Promise<ConnectedAccountProfile[]> {
  const shortParams = new URLSearchParams({
    client_id: process.env.META_APP_ID!,
    client_secret: process.env.META_APP_SECRET!,
    redirect_uri: getRedirectUri("instagram", requestUrl),
    code,
  });
  const shortRes = await fetch(
    `https://graph.facebook.com/v21.0/oauth/access_token?${shortParams.toString()}`
  );
  const shortJson = await shortRes.json();
  if (!shortRes.ok || !shortJson.access_token) {
    throw new Error(shortJson.error?.message || "Meta token exchange failed");
  }

  // Unified Login SUAT tokens never expire (no expires_in); standard tokens upgrade via fb_exchange_token
  let accessToken: string = shortJson.access_token;
  let expiresInSec = 10 * 365 * 24 * 3600; // Non-expiring SUAT default

  if (!process.env.META_LOGIN_CONFIG_ID || shortJson.expires_in) {
    const longParams = new URLSearchParams({
      grant_type: "fb_exchange_token",
      client_id: process.env.META_APP_ID!,
      client_secret: process.env.META_APP_SECRET!,
      fb_exchange_token: shortJson.access_token,
    });
    const longRes = await fetch(
      `https://graph.facebook.com/v21.0/oauth/access_token?${longParams.toString()}`
    );
    const longJson = await longRes.json();
    if (longJson.access_token) {
      accessToken = longJson.access_token;
      expiresInSec = Number(longJson.expires_in || 5184000);
    }
  }

  const discoveredMap = new Map<
    string,
    { id: string; username?: string; name?: string; profile_picture_url?: string }
  >();

  // 1. Primary for Meta Unified Login (SUAT): /me/assigned_instagram_accounts
  const probeErrors: string[] = [];
  try {
    const assignedRes = await fetch(
      `https://graph.facebook.com/v21.0/me/assigned_instagram_accounts?fields=id,username,name,profile_picture_url&access_token=${encodeURIComponent(accessToken)}`
    );
    const assignedJson = await assignedRes.json();
    if (Array.isArray(assignedJson.data)) {
      for (const acc of assignedJson.data) {
        if (acc.id) {
          discoveredMap.set(acc.id, {
            id: acc.id,
            username: acc.username,
            name: acc.name,
            profile_picture_url: acc.profile_picture_url,
          });
        }
      }
    } else if (assignedJson.error?.message) {
      probeErrors.push(`assigned_ig: ${assignedJson.error.message}`);
    }
  } catch (err) {
    probeErrors.push(
      `assigned_ig: ${err instanceof Error ? err.message : String(err)}`
    );
  }

  // 2. Also inspect debug_token granular_scopes for directly authorized IG account IDs
  const appAccessToken = `${process.env.META_APP_ID}|${process.env.META_APP_SECRET}`;
  const debugRes = await fetch(
    `https://graph.facebook.com/v21.0/debug_token?input_token=${encodeURIComponent(accessToken)}&access_token=${encodeURIComponent(appAccessToken)}`
  );
  const debugJson = await debugRes.json();
  const granularScopes: Array<{ scope?: string; target_ids?: string[] }> =
    debugJson.data?.granular_scopes || [];

  const igTargetIds = Array.from(
    new Set(
      granularScopes
        .filter((s) => Boolean(s.scope?.includes("instagram")))
        .flatMap((s) => s.target_ids || [])
    )
  );

  for (const igId of igTargetIds) {
    // Try Graph Facebook first, then Graph Instagram
    const igRes = await fetch(
      `https://graph.facebook.com/v21.0/${igId}?fields=id,username,name&access_token=${encodeURIComponent(accessToken)}`
    );
    const igJson = await igRes.json();
    if (igJson.id) {
      discoveredMap.set(igJson.id, {
        id: igJson.id,
        username: igJson.username,
        name: igJson.name,
      });
      continue;
    }

    const igDirectRes = await fetch(
      `https://graph.instagram.com/v21.0/${igId}?fields=id,username,name&access_token=${encodeURIComponent(accessToken)}`
    );
    const igDirectJson = await igDirectRes.json();
    if (igDirectJson.id) {
      discoveredMap.set(igDirectJson.id, {
        id: igDirectJson.id,
        username: igDirectJson.username,
        name: igDirectJson.name,
      });
    } else {
      probeErrors.push(
        `ig:${igId} -> ${igJson.error?.message || igDirectJson.error?.message || "no id"}`
      );
    }
  }

  // 2. Also check direct /me/instagram_accounts and /me on graph.instagram.com (Unified Login SUAT)
  if (discoveredMap.size === 0) {
    for (const url of [
      `https://graph.facebook.com/v21.0/me/instagram_accounts?fields=id,username,name&access_token=${encodeURIComponent(accessToken)}`,
      `https://graph.instagram.com/v21.0/me?fields=id,username,name&access_token=${encodeURIComponent(accessToken)}`,
    ]) {
      try {
        const r = await fetch(url);
        const j = await r.json();
        if (Array.isArray(j.data)) {
          for (const acc of j.data) {
            if (acc.id) discoveredMap.set(acc.id, acc);
          }
        } else if (j.id && j.username) {
          discoveredMap.set(j.id, {
            id: j.id,
            username: j.username,
            name: j.name,
          });
        }
      } catch {
        // ignore probe error
      }
    }
  }

  // 3. Also check Facebook Pages (/me/accounts) for any linked IG Business/Creator accounts
  const pagesRes = await fetch(
    `https://graph.facebook.com/v21.0/me/accounts?fields=id,name,access_token,instagram_business_account{id,username,name},connected_instagram_account{id,username,name}&access_token=${encodeURIComponent(accessToken)}`
  );
  const pagesJson = await pagesRes.json();
  const pages: Array<{
    id: string;
    name?: string;
    access_token?: string;
    instagram_business_account?: { id: string; username?: string; name?: string };
    connected_instagram_account?: { id: string; username?: string; name?: string };
  }> = pagesJson.data || [];

  for (const p of pages) {
    const found = p.instagram_business_account ?? p.connected_instagram_account;
    if (found?.id) {
      discoveredMap.set(found.id, found);
    } else if (p.access_token) {
      const pageDetailRes = await fetch(
        `https://graph.facebook.com/v21.0/${p.id}?fields=instagram_business_account{id,username,name},connected_instagram_account{id,username,name}&access_token=${encodeURIComponent(p.access_token)}`
      );
      const pageDetail = await pageDetailRes.json();
      const detailFound =
        pageDetail.instagram_business_account ??
        pageDetail.connected_instagram_account;
      if (detailFound?.id) {
        discoveredMap.set(detailFound.id, detailFound);
      }
    }
  }

  // 4. Fallback: check Meta Business Portfolios (/me/businesses) & business IDs from granular_scopes
  if (discoveredMap.size === 0) {
    const bizRes = await fetch(
      `https://graph.facebook.com/v21.0/me/businesses?fields=id,name,owned_instagram_accounts{id,username,name},client_instagram_accounts{id,username,name}&access_token=${encodeURIComponent(accessToken)}`
    );
    const bizJson = await bizRes.json();
    const businesses: Array<{
      owned_instagram_accounts?: {
        data?: Array<{ id: string; username?: string; name?: string }>;
      };
      client_instagram_accounts?: {
        data?: Array<{ id: string; username?: string; name?: string }>;
      };
    }> = bizJson.data || [];

    for (const biz of businesses) {
      for (const acc of [
        ...(biz.owned_instagram_accounts?.data ?? []),
        ...(biz.client_instagram_accounts?.data ?? []),
      ]) {
        if (acc.id) discoveredMap.set(acc.id, acc);
      }
    }
  }

  const discovered = Array.from(discoveredMap.values());

  if (discovered.length === 0) {
    const scopeSummary = granularScopes
      .map((s) => `${s.scope}(${s.target_ids?.length ?? 0})`)
      .join(", ");
    const diag = [
      scopeSummary ? `scopes=[${scopeSummary}]` : "scopes=[]",
      probeErrors.length ? `errors=[${probeErrors.join("; ")}]` : "",
    ]
      .filter(Boolean)
      .join(" ");
    throw new Error(
      `No Instagram account resolved from Meta Unified Login (${diag}).`
    );
  }

  return discovered.map((igAccount) => {
    const name = igAccount.name || igAccount.username || "Instagram Creator";
    return {
      externalAccountId: igAccount.id,
      displayName: name,
      handle: `@${igAccount.username || "instagram"}`,
      accountType: "Instagram Professional",
      avatarInitials: makeInitials(name),
      avatarUrl: igAccount.profile_picture_url,
      accessToken,
      expiresInSec,
    };
  });
}

async function exchangeLinkedInCode(
  code: string,
  requestUrl: string
): Promise<ConnectedAccountProfile> {
  const tokenRes = await fetch("https://www.linkedin.com/oauth/v2/accessToken", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "authorization_code",
      code,
      client_id: process.env.LINKEDIN_CLIENT_ID!,
      client_secret: process.env.LINKEDIN_CLIENT_SECRET!,
      redirect_uri: getRedirectUri("linkedin", requestUrl),
    }),
  });
  const tokenJson = await tokenRes.json();
  if (!tokenRes.ok || !tokenJson.access_token) {
    throw new Error(
      tokenJson.error_description || "LinkedIn token exchange failed"
    );
  }

  const profileRes = await fetch("https://api.linkedin.com/v2/userinfo", {
    headers: { Authorization: `Bearer ${tokenJson.access_token}` },
  });
  const profile = await profileRes.json();
  const sub = profile.sub || `${Date.now()}`;
  const name = profile.name || "LinkedIn Profile";

  return {
    externalAccountId: `urn:li:person:${sub}`,
    displayName: name,
    handle: profile.email || `in/${name.toLowerCase().replace(/\s+/g, "")}`,
    accountType: "LinkedIn Profile",
    avatarInitials: makeInitials(name),
    avatarUrl: typeof profile.picture === "string" ? profile.picture : undefined,
    accessToken: tokenJson.access_token,
    refreshToken: tokenJson.refresh_token,
    expiresInSec: Number(tokenJson.expires_in || 5184000),
  };
}

export async function GET(
  request: Request,
  context: { params: Promise<{ platform: string }> }
) {
  const baseUrl = getAppBaseUrl(request.url);
  const { data: session } = await auth.getSession();
  if (!session?.user) {
    return NextResponse.redirect(`${baseUrl}/auth/sign-in`);
  }

  const { platform: raw } = await context.params;
  const platform = raw as Platform;
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  const errorParam = url.searchParams.get("error");

  if (errorParam || !code || !state) {
    return NextResponse.redirect(
      `${baseUrl}/?channelError=${encodeURIComponent(errorParam || "oauth_cancelled")}&platform=${platform}`
    );
  }

  const verified = verifyOAuthState(state);
  if (
    !verified ||
    verified.platform !== platform ||
    verified.userId !== session.user.id
  ) {
    return NextResponse.redirect(
      `${baseUrl}/?channelError=invalid_state&platform=${platform}`
    );
  }

  try {
    const profiles: ConnectedAccountProfile[] =
      platform === "youtube"
        ? [await exchangeYouTubeCode(code, request.url)]
        : platform === "instagram"
          ? await exchangeInstagramCode(code, request.url)
          : [await exchangeLinkedInCode(code, request.url)];

    for (const profile of profiles) {
      const tokenExpiresAt = new Date(Date.now() + profile.expiresInSec * 1000);
      const accessTokenEnc = encryptToken(profile.accessToken);
      const refreshTokenEnc = profile.refreshToken
        ? encryptToken(profile.refreshToken)
        : null;

      // Upsert by (workspaceId, platform, externalAccountId) so multiple accounts per platform coexist
      const exactMatch = await db
        .select()
        .from(socialAccounts)
        .where(
          and(
            eq(socialAccounts.workspaceId, verified.workspaceId),
            eq(socialAccounts.platform, platform),
            eq(socialAccounts.externalAccountId, profile.externalAccountId)
          )
        )
        .limit(1);

      if (exactMatch.length > 0) {
        await db
          .update(socialAccounts)
          .set({
            displayName: profile.displayName,
            handle: profile.handle,
            accountType: profile.accountType,
            avatarInitials: profile.avatarInitials,
            ...(profile.avatarUrl ? { avatarUrl: profile.avatarUrl } : {}),
            accessTokenEnc,
            ...(refreshTokenEnc ? { refreshTokenEnc } : {}),
            tokenExpiresAt,
            status: "connected",
            followers: "Connected",
          })
          .where(eq(socialAccounts.id, exactMatch[0].id));
      } else {
        await db.insert(socialAccounts).values({
          workspaceId: verified.workspaceId,
          platform,
          externalAccountId: profile.externalAccountId,
          displayName: profile.displayName,
          handle: profile.handle,
          accountType: profile.accountType,
          avatarInitials: profile.avatarInitials,
          avatarUrl: profile.avatarUrl ?? null,
          accessTokenEnc,
          refreshTokenEnc,
          tokenExpiresAt,
          status: "connected",
          followers: "Connected",
        });
      }
    }

    return NextResponse.redirect(`${baseUrl}/?connected=${platform}`);
  } catch (err) {
    const message = err instanceof Error ? err.message : "OAuth callback failed";
    console.error(`[oauth:${platform}:callback]`, err);
    return NextResponse.redirect(
      `${baseUrl}/?channelError=${encodeURIComponent(message)}&platform=${platform}`
    );
  }
}
