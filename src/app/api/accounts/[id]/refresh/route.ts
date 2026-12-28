import { and, eq } from "drizzle-orm";
import { auth } from "@/lib/auth/server";
import { ensureWorkspace } from "@/lib/workspace";
import { db, socialAccounts } from "@/db";
import { decryptToken, encryptToken } from "@/lib/crypto";

export async function refreshSocialAccountToken(accountId: string) {
  const [account] = await db
    .select()
    .from(socialAccounts)
    .where(eq(socialAccounts.id, accountId))
    .limit(1);

  if (!account) throw new Error("Account not found");
  if (!account.accessTokenEnc) {
    throw new Error("No OAuth token stored — reconnect this channel.");
  }

  if (account.platform === "youtube") {
    if (!account.refreshTokenEnc) {
      throw new Error("Missing Google refresh token — reconnect YouTube.");
    }
    const refreshToken = decryptToken(account.refreshTokenEnc);
    const res = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        client_id: process.env.GOOGLE_CLIENT_ID!,
        client_secret: process.env.GOOGLE_CLIENT_SECRET!,
        refresh_token: refreshToken,
        grant_type: "refresh_token",
      }),
    });
    const json = await res.json();
    if (!res.ok || !json.access_token) {
      if (json.error === "invalid_grant") {
        await db
          .update(socialAccounts)
          .set({ status: "expired" })
          .where(eq(socialAccounts.id, account.id));
      }
      throw new Error(json.error_description || "Google token refresh failed");
    }
    const nextExpiry = new Date(
      Date.now() + Number(json.expires_in || 3600) * 1000
    );
    await db
      .update(socialAccounts)
      .set({
        accessTokenEnc: encryptToken(json.access_token),
        tokenExpiresAt: nextExpiry,
        status: "connected",
      })
      .where(eq(socialAccounts.id, account.id));
    return { refreshed: true, mode: "live", expiresAt: nextExpiry };
  }

  if (account.platform === "instagram") {
    const currentToken = decryptToken(account.accessTokenEnc);
    const params = new URLSearchParams({
      grant_type: "fb_exchange_token",
      client_id: process.env.META_APP_ID!,
      client_secret: process.env.META_APP_SECRET!,
      fb_exchange_token: currentToken,
    });
    const res = await fetch(
      `https://graph.facebook.com/v21.0/oauth/access_token?${params.toString()}`
    );
    const json = await res.json();
    if (!res.ok || !json.access_token) {
      throw new Error(json.error?.message || "Meta token refresh failed");
    }
    const nextExpiry = new Date(
      Date.now() + Number(json.expires_in || 5184000) * 1000
    );
    await db
      .update(socialAccounts)
      .set({
        accessTokenEnc: encryptToken(json.access_token),
        tokenExpiresAt: nextExpiry,
        status: "connected",
      })
      .where(eq(socialAccounts.id, account.id));
    return { refreshed: true, mode: "live", expiresAt: nextExpiry };
  }

  // LinkedIn
  if (!account.refreshTokenEnc) {
    throw new Error("LinkedIn refresh token unavailable — reconnect LinkedIn.");
  }
  const liRefresh = decryptToken(account.refreshTokenEnc);
  const res = await fetch("https://www.linkedin.com/oauth/v2/accessToken", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "refresh_token",
      refresh_token: liRefresh,
      client_id: process.env.LINKEDIN_CLIENT_ID!,
      client_secret: process.env.LINKEDIN_CLIENT_SECRET!,
    }),
  });
  const json = await res.json();
  if (!res.ok || !json.access_token) {
    throw new Error(json.error_description || "LinkedIn token refresh failed");
  }
  const nextExpiry = new Date(
    Date.now() + Number(json.expires_in || 5184000) * 1000
  );
  await db
    .update(socialAccounts)
    .set({
      accessTokenEnc: encryptToken(json.access_token),
      ...(json.refresh_token
        ? { refreshTokenEnc: encryptToken(json.refresh_token) }
        : {}),
      tokenExpiresAt: nextExpiry,
      status: "connected",
    })
    .where(eq(socialAccounts.id, account.id));

  return { refreshed: true, mode: "live", expiresAt: nextExpiry };
}

export async function POST(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { data: session } = await auth.getSession();
  if (!session?.user) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  const workspace = await ensureWorkspace(session.user);
  const { id } = await context.params;

  const owned = await db
    .select({ id: socialAccounts.id })
    .from(socialAccounts)
    .where(
      and(
        eq(socialAccounts.id, id),
        eq(socialAccounts.workspaceId, workspace.id)
      )
    )
    .limit(1);

  if (owned.length === 0) {
    return Response.json({ error: "Channel not found" }, { status: 404 });
  }

  try {
    const result = await refreshSocialAccountToken(id);
    return Response.json(result);
  } catch (err) {
    return Response.json(
      { error: err instanceof Error ? err.message : "Refresh failed" },
      { status: 400 }
    );
  }
}
