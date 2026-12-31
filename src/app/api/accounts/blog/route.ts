import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { auth } from "@/lib/auth/server";
import { ensureWorkspace } from "@/lib/workspace";
import { db, socialAccounts } from "@/db";
import { encryptToken } from "@/lib/crypto";
import {
  getBlogPresetMeta,
  type BlogEndpointConfig,
} from "@/lib/blog-presets";
import {
  assertSafeBlogEndpointUrl,
  testBlogEndpoint,
} from "@/lib/publishers/blog";

const blogChannelSchema = z.object({
  action: z.enum(["save", "test"]).default("save"),
  accountId: z.string().uuid().optional(),
  name: z.string().min(1).max(80),
  siteUrl: z.string().optional().default(""),
  preset: z
    .enum(["custom", "wordpress", "devto", "hashnode", "sanity", "ghost"])
    .default("custom"),
  endpointUrl: z.string().min(8),
  method: z.enum(["POST", "PUT"]).default("POST"),
  authType: z.enum(["bearer", "header", "basic", "none"]).default("bearer"),
  authHeaderName: z.string().max(64).optional(),
  authUsername: z.string().max(120).optional(),
  token: z.string().optional().default(""),
  hmacSecret: z.string().max(256).optional(),
  publicationId: z.string().max(120).optional(),
  sanityDocType: z.string().max(64).optional(),
  sanityBodyFormat: z.enum(["portable_text", "markdown", "html"]).optional(),
  sanityFieldMapping: z
    .object({
      title: z.string().max(64).optional(),
      slug: z.string().max(64).optional(),
      body: z.string().max(64).optional(),
      mainImage: z.string().max(64).optional(),
      excerpt: z.string().max(64).optional(),
      tags: z.string().max(64).optional(),
      publishedAt: z.string().max(64).optional(),
    })
    .optional(),
  sanityExtraFieldsJson: z.string().max(4000).optional(),
  fieldMapping: z
    .object({
      title: z.string().max(64).optional(),
      contentHtml: z.string().max(64).optional(),
      contentText: z.string().max(64).optional(),
      slug: z.string().max(64).optional(),
      excerpt: z.string().max(64).optional(),
      coverImageUrl: z.string().max(64).optional(),
      tags: z.string().max(64).optional(),
      status: z.string().max(64).optional(),
    })
    .optional(),
});

export async function POST(request: Request) {
  try {
    const { data: session } = await auth.getSession();
    if (!session?.user) {
      return Response.json({ error: "Unauthorized" }, { status: 401 });
    }

    const workspace = await ensureWorkspace(session.user);
    const parsed = blogChannelSchema.safeParse(await request.json());
    if (!parsed.success) {
      return Response.json(
        { error: "Invalid blog endpoint configuration", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const d = parsed.data;
    const safeUrl = assertSafeBlogEndpointUrl(d.endpointUrl);

    if (d.sanityExtraFieldsJson?.trim()) {
      try {
        const extra = JSON.parse(d.sanityExtraFieldsJson);
        if (!extra || typeof extra !== "object" || Array.isArray(extra)) {
          return Response.json(
            { error: "Sanity extra fields must be a valid JSON object (e.g. {\"author\": ...})." },
            { status: 400 }
          );
        }
      } catch {
        return Response.json(
          { error: "Sanity extra fields is not valid JSON." },
          { status: 400 }
        );
      }
    }

    const config: BlogEndpointConfig = {
      preset: d.preset,
      endpointUrl: safeUrl.toString(),
      siteUrl: d.siteUrl?.trim() || `${safeUrl.protocol}//${safeUrl.host}`,
      method: d.method,
      authType: d.authType,
      authHeaderName: d.authHeaderName?.trim() || undefined,
      authUsername: d.authUsername?.trim() || undefined,
      hmacSecret: d.hmacSecret?.trim() || undefined,
      publicationId: d.publicationId?.trim() || undefined,
      sanityDocType: d.sanityDocType?.trim() || undefined,
      sanityBodyFormat: d.sanityBodyFormat,
      sanityFieldMapping: d.sanityFieldMapping,
      sanityExtraFieldsJson: d.sanityExtraFieldsJson?.trim() || undefined,
      fieldMapping: d.fieldMapping,
    };

    if (d.action === "test") {
      const result = await testBlogEndpoint(config, d.token.trim());
      return Response.json({ test: result });
    }

    const presetMeta = getBlogPresetMeta(d.preset);
    const handle = safeUrl.host.replace(/^www\./, "");
    const initials = d.name
      .trim()
      .split(/\s+/)
      .map((w) => w[0])
      .join("")
      .toUpperCase()
      .slice(0, 2) || "BG";

    // Encrypted config JSON lives in refreshTokenEnc; encrypted API token lives in accessTokenEnc
    const encryptedConfig = encryptToken(JSON.stringify(config));
    const encryptedSecret = d.token.trim() ? encryptToken(d.token.trim()) : null;

    if (d.accountId) {
      const [existing] = await db
        .select()
        .from(socialAccounts)
        .where(
          and(
            eq(socialAccounts.id, d.accountId),
            eq(socialAccounts.workspaceId, workspace.id),
            eq(socialAccounts.platform, "blog")
          )
        )
        .limit(1);

      if (!existing) {
        return Response.json(
          { error: "Blog channel not found" },
          { status: 404 }
        );
      }

      const [updated] = await db
        .update(socialAccounts)
        .set({
          displayName: d.name.trim(),
          handle,
          accountType: presetMeta.label,
          externalAccountId: safeUrl.toString(),
          avatarInitials: initials,
          status: "connected",
          refreshTokenEnc: encryptedConfig,
          ...(encryptedSecret ? { accessTokenEnc: encryptedSecret } : {}),
        })
        .where(eq(socialAccounts.id, existing.id))
        .returning();

      return Response.json({ account: updated });
    }

    const [created] = await db
      .insert(socialAccounts)
      .values({
        workspaceId: workspace.id,
        platform: "blog",
        externalAccountId: safeUrl.toString(),
        displayName: d.name.trim(),
        handle,
        accountType: presetMeta.label,
        avatarInitials: initials,
        status: "connected",
        accessTokenEnc: encryptedSecret,
        refreshTokenEnc: encryptedConfig,
        tokenExpiresAt: new Date(Date.now() + 3650 * 24 * 60 * 60 * 1000),
        followers: presetMeta.badge,
      })
      .returning();

    return Response.json({ account: created }, { status: 201 });
  } catch (err) {
    return Response.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Could not save blog endpoint",
      },
      { status: 400 }
    );
  }
}

export async function DELETE(request: Request) {
  try {
    const { data: session } = await auth.getSession();
    if (!session?.user) {
      return Response.json({ error: "Unauthorized" }, { status: 401 });
    }
    const workspace = await ensureWorkspace(session.user);
    const id = new URL(request.url).searchParams.get("id");
    if (!id) {
      return Response.json({ error: "Missing account id" }, { status: 400 });
    }

    await db
      .delete(socialAccounts)
      .where(
        and(
          eq(socialAccounts.id, id),
          eq(socialAccounts.workspaceId, workspace.id),
          eq(socialAccounts.platform, "blog")
        )
      );

    return Response.json({ deleted: true, id });
  } catch (err) {
    return Response.json(
      {
        error:
          err instanceof Error ? err.message : "Could not delete blog channel",
      },
      { status: 500 }
    );
  }
}
