import { createHmac, randomBytes, timingSafeEqual } from "crypto";
import type { Platform } from "./types";

export interface OAuthStatePayload {
  platform: Platform;
  workspaceId: string;
  userId: string;
  nonce: string;
  iat: number;
}

function getStateSecret(): string {
  return (
    process.env.NEON_AUTH_COOKIE_SECRET ||
    process.env.TOKEN_ENCRYPTION_KEY ||
    "dev-oauth-state-secret"
  );
}

export function getAppBaseUrl(requestUrl?: string): string {
  if (process.env.NEXT_PUBLIC_APP_URL) {
    return process.env.NEXT_PUBLIC_APP_URL.replace(/\/$/, "");
  }
  if (requestUrl) {
    try {
      return new URL(requestUrl).origin.replace(/\/$/, "");
    } catch {
      // fall through
    }
  }
  return "http://localhost:3000";
}

export function getRedirectUri(platform: Platform, requestUrl?: string): string {
  return `${getAppBaseUrl(requestUrl)}/api/oauth/${platform}/callback`;
}

export function getProviderEnvStatus(requestUrl?: string): Record<
  Platform,
  { configured: boolean; requiredVars: string[]; callbackUrl: string }
> {
  return {
    youtube: {
      configured: Boolean(
        process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET
      ),
      requiredVars: ["GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET"],
      callbackUrl: getRedirectUri("youtube", requestUrl),
    },
    instagram: {
      configured: Boolean(
        process.env.META_APP_ID && process.env.META_APP_SECRET
      ),
      requiredVars: ["META_APP_ID", "META_APP_SECRET"],
      callbackUrl: getRedirectUri("instagram", requestUrl),
    },
    linkedin: {
      configured: Boolean(
        process.env.LINKEDIN_CLIENT_ID && process.env.LINKEDIN_CLIENT_SECRET
      ),
      requiredVars: ["LINKEDIN_CLIENT_ID", "LINKEDIN_CLIENT_SECRET"],
      callbackUrl: getRedirectUri("linkedin", requestUrl),
    },
    blog: {
      configured: true,
      requiredVars: [],
      callbackUrl: `${getAppBaseUrl(requestUrl)}/api/accounts/blog`,
    },
  };
}

export function signOAuthState(
  payload: Omit<OAuthStatePayload, "nonce" | "iat">
): string {
  const full: OAuthStatePayload = {
    ...payload,
    nonce: randomBytes(8).toString("hex"),
    iat: Date.now(),
  };
  const encoded = Buffer.from(JSON.stringify(full), "utf8").toString(
    "base64url"
  );
  const sig = createHmac("sha256", getStateSecret())
    .update(encoded)
    .digest("base64url");
  return `${encoded}.${sig}`;
}

export function verifyOAuthState(state: string): OAuthStatePayload | null {
  const [encoded, sig] = state.split(".");
  if (!encoded || !sig) return null;

  const expected = createHmac("sha256", getStateSecret())
    .update(encoded)
    .digest("base64url");

  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expected);
  if (
    sigBuf.length !== expBuf.length ||
    !timingSafeEqual(sigBuf, expBuf)
  ) {
    return null;
  }

  try {
    const parsed = JSON.parse(
      Buffer.from(encoded, "base64url").toString("utf8")
    ) as OAuthStatePayload;
    // Expire OAuth state after 15 minutes
    if (Date.now() - parsed.iat > 15 * 60 * 1000) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function buildAuthorizeUrl(
  platform: Platform,
  state: string,
  requestUrl?: string
): string {
  const redirectUri = getRedirectUri(platform, requestUrl);

  if (platform === "youtube") {
    const params = new URLSearchParams({
      client_id: process.env.GOOGLE_CLIENT_ID!,
      redirect_uri: redirectUri,
      response_type: "code",
      access_type: "offline",
      prompt: "select_account consent",
      scope: [
        "https://www.googleapis.com/auth/youtube",
        "https://www.googleapis.com/auth/youtube.force-ssl",
        "https://www.googleapis.com/auth/youtube.upload",
        "https://www.googleapis.com/auth/youtube.readonly",
        "https://www.googleapis.com/auth/yt-analytics.readonly",
      ].join(" "),
      state,
    });
    return `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`;
  }

  if (platform === "instagram") {
    if (process.env.META_LOGIN_CONFIG_ID) {
      const params = new URLSearchParams({
        client_id: process.env.META_APP_ID!,
        config_id: process.env.META_LOGIN_CONFIG_ID,
        override_default_response_type: "true",
        redirect_uri: redirectUri,
        response_type: "code",
        state,
      });
      return `https://www.facebook.com/v21.0/dialog/oauth?${params.toString()}`;
    }

    const params = new URLSearchParams({
      client_id: process.env.META_APP_ID!,
      redirect_uri: redirectUri,
      response_type: "code",
      auth_type: "rerequest",
      scope: [
        "instagram_basic",
        "instagram_content_publish",
        "instagram_manage_insights",
        "pages_show_list",
        "pages_read_engagement",
        "business_management",
      ].join(","),
      state,
    });
    return `https://www.facebook.com/v21.0/dialog/oauth?${params.toString()}`;
  }

  // LinkedIn
  const params = new URLSearchParams({
    response_type: "code",
    client_id: process.env.LINKEDIN_CLIENT_ID!,
    redirect_uri: redirectUri,
    scope: "openid profile email w_member_social",
    state,
  });
  return `https://www.linkedin.com/oauth/v2/authorization?${params.toString()}`;
}
