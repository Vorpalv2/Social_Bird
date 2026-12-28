import { NextResponse } from "next/server";
import { auth } from "@/lib/auth/server";
import { ensureWorkspace } from "@/lib/workspace";
import type { Platform } from "@/lib/types";
import {
  buildAuthorizeUrl,
  getAppBaseUrl,
  getProviderEnvStatus,
  signOAuthState,
} from "@/lib/oauth";

const VALID_PLATFORMS = new Set<Platform>(["youtube", "instagram", "linkedin"]);

export async function GET(
  request: Request,
  context: { params: Promise<{ platform: string }> }
) {
  const { data: session } = await auth.getSession();
  if (!session?.user) {
    return NextResponse.redirect(`${getAppBaseUrl(request.url)}/auth/sign-in`);
  }

  const { platform: raw } = await context.params;
  if (!VALID_PLATFORMS.has(raw as Platform)) {
    return NextResponse.json({ error: "Unsupported platform" }, { status: 400 });
  }
  const platform = raw as Platform;

  const status = getProviderEnvStatus(request.url)[platform];
  if (!status.configured) {
    return NextResponse.redirect(
      `${getAppBaseUrl(request.url)}/?channelError=missing_env&platform=${platform}`
    );
  }

  const workspace = await ensureWorkspace(session.user);
  const state = signOAuthState({
    platform,
    workspaceId: workspace.id,
    userId: session.user.id,
  });

  const authorizeUrl = buildAuthorizeUrl(platform, state, request.url);
  return NextResponse.redirect(authorizeUrl);
}
