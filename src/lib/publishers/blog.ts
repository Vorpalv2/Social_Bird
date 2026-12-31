import { createHmac, randomBytes } from "crypto";
import type { BlogEndpointConfig } from "@/lib/blog-presets";
import { slugifyTitle } from "@/lib/blog-presets";
import type { LivePublishInput, LivePublishOutput } from "./types";

function makeKey(prefix = "k"): string {
  return `${prefix}${randomBytes(5).toString("hex")}`;
}

function decodeHtmlEntities(str: string): string {
  return str
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'");
}

interface PortableTextSpan {
  _type: "span";
  _key: string;
  text: string;
  marks: string[];
}

interface PortableTextMarkDef {
  _key: string;
  _type: "link";
  href: string;
}

interface PortableTextBlock {
  _type: "block";
  _key: string;
  style: "normal" | "h1" | "h2" | "h3" | "blockquote";
  listItem?: "bullet" | "number";
  level?: number;
  markDefs: PortableTextMarkDef[];
  children: PortableTextSpan[];
}

function parseInlineToPortableSpans(inlineHtml: string): {
  children: PortableTextSpan[];
  markDefs: PortableTextMarkDef[];
} {
  const children: PortableTextSpan[] = [];
  const markDefs: PortableTextMarkDef[] = [];
  const activeMarks: string[] = [];
  const linkKeyStack: string[] = [];

  const tokenRegex = /(<\/?[a-z0-9]+(?:\s[^>]*)?>)/gi;
  const parts = inlineHtml.split(tokenRegex);

  for (const part of parts) {
    if (!part) continue;
    if (part.startsWith("<") && part.endsWith(">")) {
      const lower = part.toLowerCase();
      if (/^<br\s*\/?>$/.test(lower)) {
        children.push({
          _type: "span",
          _key: makeKey("s"),
          text: "\n",
          marks: [...activeMarks],
        });
      } else if (/^<(strong|b)(\s|>)/.test(lower)) {
        activeMarks.push("strong");
      } else if (/^<\/(strong|b)>/.test(lower)) {
        const idx = activeMarks.lastIndexOf("strong");
        if (idx !== -1) activeMarks.splice(idx, 1);
      } else if (/^<(em|i)(\s|>)/.test(lower)) {
        activeMarks.push("em");
      } else if (/^<\/(em|i)>/.test(lower)) {
        const idx = activeMarks.lastIndexOf("em");
        if (idx !== -1) activeMarks.splice(idx, 1);
      } else if (/^<u(\s|>)/.test(lower)) {
        activeMarks.push("underline");
      } else if (/^<\/u>/.test(lower)) {
        const idx = activeMarks.lastIndexOf("underline");
        if (idx !== -1) activeMarks.splice(idx, 1);
      } else if (/^<code(\s|>)/.test(lower)) {
        activeMarks.push("code");
      } else if (/^<\/code>/.test(lower)) {
        const idx = activeMarks.lastIndexOf("code");
        if (idx !== -1) activeMarks.splice(idx, 1);
      } else if (/^<a\s/i.test(part)) {
        const hrefMatch = part.match(/href=["']([^"']+)["']/i);
        const href = hrefMatch?.[1]?.trim();
        if (href) {
          const linkKey = makeKey("l");
          markDefs.push({ _key: linkKey, _type: "link", href });
          linkKeyStack.push(linkKey);
          activeMarks.push(linkKey);
        }
      } else if (/^<\/a>/.test(lower)) {
        const linkKey = linkKeyStack.pop();
        if (linkKey) {
          const idx = activeMarks.lastIndexOf(linkKey);
          if (idx !== -1) activeMarks.splice(idx, 1);
        }
      }
      continue;
    }

    const decoded = decodeHtmlEntities(part);
    if (decoded.length > 0) {
      children.push({
        _type: "span",
        _key: makeKey("s"),
        text: decoded,
        marks: [...activeMarks],
      });
    }
  }

  if (children.length === 0) {
    children.push({
      _type: "span",
      _key: makeKey("s"),
      text: "",
      marks: [],
    });
  }

  return { children, markDefs };
}

export function htmlToPortableText(html: string): PortableTextBlock[] {
  const trimmed = html.trim();
  if (!trimmed) return [];

  // If input has no HTML tags, split plain paragraphs directly
  if (!/<[a-z][\s\S]*>/i.test(trimmed)) {
    return trimmed
      .split(/\n{2,}/)
      .map((para) => para.trim())
      .filter(Boolean)
      .map((para) => ({
        _type: "block",
        _key: makeKey("b"),
        style: "normal",
        markDefs: [],
        children: [
          {
            _type: "span",
            _key: makeKey("s"),
            text: para,
            marks: [],
          },
        ],
      }));
  }

  const blocks: PortableTextBlock[] = [];
  const blockRegex =
    /<(h1|h2|h3|blockquote|p|div|ul|ol)(?:\s[^>]*)?>([\s\S]*?)<\/\1>/gi;

  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = blockRegex.exec(trimmed)) !== null) {
    const leadingText = decodeHtmlEntities(
      trimmed.slice(lastIndex, match.index).replace(/<[^>]+>/g, "")
    ).trim();
    if (leadingText) {
      blocks.push({
        _type: "block",
        _key: makeKey("b"),
        style: "normal",
        markDefs: [],
        children: [
          { _type: "span", _key: makeKey("s"), text: leadingText, marks: [] },
        ],
      });
    }
    lastIndex = blockRegex.lastIndex;

    const tag = match[1].toLowerCase();
    const inner = match[2];

    if (tag === "ul" || tag === "ol") {
      const liRegex = /<li(?:\s[^>]*)?>([\s\S]*?)<\/li>/gi;
      let liMatch: RegExpExecArray | null;
      while ((liMatch = liRegex.exec(inner)) !== null) {
        const { children, markDefs } = parseInlineToPortableSpans(liMatch[1]);
        blocks.push({
          _type: "block",
          _key: makeKey("b"),
          style: "normal",
          listItem: tag === "ol" ? "number" : "bullet",
          level: 1,
          markDefs,
          children,
        });
      }
      continue;
    }

    const style: PortableTextBlock["style"] =
      tag === "h1" || tag === "h2" || tag === "h3" || tag === "blockquote"
        ? tag
        : "normal";
    const { children, markDefs } = parseInlineToPortableSpans(inner);
    const hasContent = children.some((c) => c.text.trim().length > 0);
    if (hasContent) {
      blocks.push({
        _type: "block",
        _key: makeKey("b"),
        style,
        markDefs,
        children,
      });
    }
  }

  const trailingText = decodeHtmlEntities(
    trimmed.slice(lastIndex).replace(/<[^>]+>/g, "")
  ).trim();
  if (trailingText) {
    blocks.push({
      _type: "block",
      _key: makeKey("b"),
      style: "normal",
      markDefs: [],
      children: [
        { _type: "span", _key: makeKey("s"), text: trailingText, marks: [] },
      ],
    });
  }

  return blocks;
}

async function uploadCoverImageToSanity(
  mutateEndpointUrl: string,
  token: string,
  coverImageUrl: string,
  coverMimeType?: string | null,
  coverName?: string | null
): Promise<{ _type: "image"; asset: { _type: "reference"; _ref: string } } | null> {
  // Derive https://<projectId>.api.sanity.io/<version>/assets/images/<dataset>
  const m = mutateEndpointUrl.match(
    /^(https:\/\/[^/]+\/[^/]+)\/data\/mutate\/([^/?#]+)/i
  );
  if (!m) return null;

  const imgRes = await fetch(coverImageUrl);
  if (!imgRes.ok) return null;
  const imgBuf = await imgRes.arrayBuffer();
  const contentType =
    coverMimeType || imgRes.headers.get("content-type") || "image/jpeg";

  const assetUrl = new URL(`${m[1]}/assets/images/${m[2]}`);
  if (coverName) assetUrl.searchParams.set("filename", coverName);

  const uploadRes = await fetch(assetUrl.toString(), {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": contentType,
    },
    body: imgBuf,
  });

  if (!uploadRes.ok) {
    const errText = await uploadRes.text();
    throw new Error(
      `Sanity image upload failed (${uploadRes.status}): ${errText.slice(0, 220)}`
    );
  }

  const uploadJson = (await uploadRes.json()) as {
    document?: { _id?: string };
  };
  const assetId = uploadJson.document?._id;
  if (!assetId) return null;

  return {
    _type: "image",
    asset: {
      _type: "reference",
      _ref: assetId,
    },
  };
}

const PRIVATE_HOST_PATTERNS = [
  /^127\./,
  /^10\./,
  /^192\.168\./,
  /^169\.254\./,
  /^172\.(1[6-9]|2\d|3[0-1])\./,
  /^0\.0\.0\.0$/,
  /^\[?::1\]?$/,
  /\.internal$/i,
  /^metadata\.google\.internal$/i,
];

export function assertSafeBlogEndpointUrl(rawUrl: string): URL {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    throw new Error("Invalid endpoint URL. Must be a valid https:// URL.");
  }

  const isDev = process.env.NODE_ENV !== "production";
  const host = parsed.hostname.toLowerCase();
  const isLocalhost = host === "localhost" || host === "127.0.0.1";

  if (parsed.protocol !== "https:" && !(isDev && parsed.protocol === "http:" && isLocalhost)) {
    throw new Error(
      "Blog endpoint URL must use https:// (http://localhost is only allowed in local dev)."
    );
  }

  if (!isDev || !isLocalhost) {
    if (
      host === "localhost" ||
      PRIVATE_HOST_PATTERNS.some((re) => re.test(host))
    ) {
      throw new Error(
        "Private or internal network addresses cannot be used as blog endpoints."
      );
    }
  }

  return parsed;
}

export function htmlToMarkdown(html: string): string {
  if (!html) return "";
  return html
    .replace(/<h1[^>]*>([\s\S]*?)<\/h1>/gi, "\n# $1\n\n")
    .replace(/<h2[^>]*>([\s\S]*?)<\/h2>/gi, "\n## $1\n\n")
    .replace(/<h3[^>]*>([\s\S]*?)<\/h3>/gi, "\n### $1\n\n")
    .replace(/<blockquote[^>]*>([\s\S]*?)<\/blockquote>/gi, "\n> $1\n\n")
    .replace(/<strong[^>]*>([\s\S]*?)<\/strong>/gi, "**$1**")
    .replace(/<b[^>]*>([\s\S]*?)<\/b>/gi, "**$1**")
    .replace(/<em[^>]*>([\s\S]*?)<\/em>/gi, "*$1*")
    .replace(/<i[^>]*>([\s\S]*?)<\/i>/gi, "*$1*")
    .replace(/<code[^>]*>([\s\S]*?)<\/code>/gi, "`$1`")
    .replace(/<a[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi, "[$2]($1)")
    .replace(/<li[^>]*>([\s\S]*?)<\/li>/gi, "- $1\n")
    .replace(/<hr\s*\/?>/gi, "\n---\n\n")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/p>/gi, "\n\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function htmlToPlain(html: string): string {
  return html
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|li|h1|h2|h3|blockquote)>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function signGhostAdminJwt(adminApiKey: string): string {
  const [id, secretHex] = adminApiKey.trim().split(":");
  if (!id || !secretHex) {
    throw new Error(
      "Ghost Admin API Key must be in `id:secret` format (copy from Ghost Integrations)."
    );
  }
  const now = Math.floor(Date.now() / 1000);
  const header = Buffer.from(
    JSON.stringify({ alg: "HS256", typ: "JWT", kid: id })
  ).toString("base64url");
  const payload = Buffer.from(
    JSON.stringify({ iat: now, exp: now + 300, aud: "/admin/" })
  ).toString("base64url");
  const sig = createHmac("sha256", Buffer.from(secretHex, "hex"))
    .update(`${header}.${payload}`)
    .digest("base64url");
  return `${header}.${payload}.${sig}`;
}

function buildAuthHeaders(
  config: BlogEndpointConfig,
  token: string,
  bodyString: string
): Record<string, string> {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    "User-Agent": "SocialBird/1.0 (+https://social-bird.social-bird.workers.dev)",
  };

  if (config.preset === "ghost" && token) {
    headers["Authorization"] = `Ghost ${signGhostAdminJwt(token)}`;
  } else if (config.authType === "bearer" && token) {
    headers["Authorization"] = `Bearer ${token}`;
  } else if (config.authType === "header" && token) {
    const headerName = (config.authHeaderName || "x-api-key").trim();
    headers[headerName] = token;
  } else if (config.authType === "basic" && token) {
    const user = (config.authUsername || "").trim();
    const encoded = Buffer.from(`${user}:${token}`, "utf8").toString("base64");
    headers["Authorization"] = `Basic ${encoded}`;
  }

  if (config.hmacSecret?.trim()) {
    const sig = createHmac("sha256", config.hmacSecret.trim())
      .update(bodyString)
      .digest("hex");
    headers["X-Social-Bird-Signature"] = `sha256=${sig}`;
    headers["X-Social-Bird-Timestamp"] = new Date().toISOString();
  }

  return headers;
}

function buildBlogPayload(
  config: BlogEndpointConfig,
  input: LivePublishInput,
  dryRun = false,
  sanityImageRef?: {
    _type: "image";
    asset: { _type: "reference"; _ref: string };
  } | null
): Record<string, unknown> {
  const title = input.title.trim() || "Untitled Article";
  const slug = input.blogSlug?.trim() || slugifyTitle(title) || `post-${Date.now()}`;
  const contentHtml = input.caption || "";
  const contentMarkdown = htmlToMarkdown(contentHtml);
  const contentText = htmlToPlain(contentHtml);
  const excerpt =
    input.blogExcerpt?.trim() || contentText.slice(0, 180);
  const tags = (input.blogTags ?? []).filter(Boolean);
  const isDraft = input.format === "Blog Draft";
  const coverImageUrl = input.mediaUrl || null;

  if (config.preset === "wordpress") {
    return {
      title,
      content: contentHtml,
      excerpt,
      slug,
      status: isDraft ? "draft" : "publish",
    };
  }

  if (config.preset === "devto") {
    return {
      article: {
        title,
        body_markdown: contentMarkdown || contentText,
        published: !isDraft,
        description: excerpt,
        ...(coverImageUrl ? { main_image: coverImageUrl } : {}),
        ...(tags.length > 0 ? { tags: tags.slice(0, 4) } : {}),
      },
    };
  }

  if (config.preset === "hashnode") {
    return {
      query: `mutation PublishPost($input: PublishPostInput!) {
        publishPost(input: $input) {
          post { id url slug title }
        }
      }`,
      variables: {
        input: {
          publicationId: config.publicationId || "",
          title,
          subtitle: excerpt || undefined,
          slug,
          contentMarkdown: contentMarkdown || contentText,
          ...(coverImageUrl
            ? { coverImageOptions: { coverImageURL: coverImageUrl } }
            : {}),
          tags: tags.slice(0, 5).map((t) => ({
            slug: slugifyTitle(t) || "blog",
            name: t,
          })),
        },
      },
    };
  }

  if (config.preset === "sanity") {
    const docType = config.sanityDocType?.trim() || "post";
    const bodyFormat = config.sanityBodyFormat ?? "portable_text";
    const sm = config.sanityFieldMapping ?? {};

    const titleKey = sm.title !== undefined ? sm.title.trim() : "title";
    const slugKey = sm.slug !== undefined ? sm.slug.trim() : "slug";
    const bodyKey = sm.body !== undefined ? sm.body.trim() : "body";
    const mainImageKey =
      sm.mainImage !== undefined ? sm.mainImage.trim() : "mainImage";
    const excerptKey = sm.excerpt !== undefined ? sm.excerpt.trim() : "excerpt";
    const tagsKey = sm.tags !== undefined ? sm.tags.trim() : "tags";
    const publishedAtKey =
      sm.publishedAt !== undefined ? sm.publishedAt.trim() : "publishedAt";

    const doc: Record<string, unknown> = {
      _type: docType,
      ...(isDraft ? { _id: `drafts.${makeKey("sb")}` } : {}),
    };

    if (titleKey) doc[titleKey] = title;
    if (slugKey) doc[slugKey] = { _type: "slug", current: slug };
    if (excerptKey && excerpt) doc[excerptKey] = excerpt;
    if (bodyKey) {
      doc[bodyKey] =
        bodyFormat === "portable_text"
          ? htmlToPortableText(contentHtml)
          : bodyFormat === "markdown"
            ? contentMarkdown || contentText
            : contentHtml;
    }
    if (mainImageKey) {
      if (sanityImageRef) {
        doc[mainImageKey] = sanityImageRef;
      } else if (coverImageUrl && mainImageKey.toLowerCase().includes("url")) {
        doc[mainImageKey] = coverImageUrl;
      }
    }
    if (tagsKey && tags.length > 0) doc[tagsKey] = tags;
    if (publishedAtKey) doc[publishedAtKey] = new Date().toISOString();

    if (config.sanityExtraFieldsJson?.trim()) {
      try {
        const extra = JSON.parse(config.sanityExtraFieldsJson) as unknown;
        if (extra && typeof extra === "object" && !Array.isArray(extra)) {
          Object.assign(doc, extra as Record<string, unknown>);
        }
      } catch {
        // Ignore invalid extra JSON
      }
    }

    return {
      mutations: [{ create: doc }],
    };
  }

  if (config.preset === "ghost") {
    return {
      posts: [
        {
          title,
          slug,
          html: contentHtml,
          custom_excerpt: excerpt,
          ...(coverImageUrl ? { feature_image: coverImageUrl } : {}),
          tags: tags.map((name) => ({ name })),
          status: isDraft ? "draft" : "published",
        },
      ],
    };
  }

  // Default: Custom HTTP Endpoint with optional user-defined field mapping
  const map = config.fieldMapping ?? {};
  const payload: Record<string, unknown> = {
    [map.title?.trim() || "title"]: title,
    [map.slug?.trim() || "slug"]: slug,
    [map.excerpt?.trim() || "excerpt"]: excerpt,
    [map.contentHtml?.trim() || "contentHtml"]: contentHtml,
    [map.contentText?.trim() || "contentText"]: contentText,
    contentMarkdown,
    [map.coverImageUrl?.trim() || "coverImageUrl"]: coverImageUrl,
    [map.tags?.trim() || "tags"]: tags,
    [map.status?.trim() || "status"]: isDraft ? "draft" : "published",
    publishedAt: new Date().toISOString(),
    source: "social-bird",
  };
  if (dryRun) {
    payload.dryRun = true;
  }
  return payload;
}

function extractPublishedResult(
  config: BlogEndpointConfig,
  json: Record<string, unknown>,
  fallbackSlug: string
): LivePublishOutput {
  const siteBase = (config.siteUrl || "").replace(/\/$/, "");

  // WordPress: { id, link }
  if (config.preset === "wordpress") {
    return {
      externalPostId: String(json.id ?? fallbackSlug),
      externalPostUrl:
        typeof json.link === "string"
          ? json.link
          : `${siteBase}/${fallbackSlug}`,
    };
  }

  // Dev.to: { id, url }
  if (config.preset === "devto") {
    return {
      externalPostId: String(json.id ?? fallbackSlug),
      externalPostUrl:
        typeof json.url === "string" ? json.url : `https://dev.to/${fallbackSlug}`,
    };
  }

  // Hashnode: { data: { publishPost: { post: { id, url } } } }
  if (config.preset === "hashnode") {
    const data = json.data as
      | { publishPost?: { post?: { id?: string; url?: string } } }
      | undefined;
    const post = data?.publishPost?.post;
    if (!post?.id) {
      const gqlErr = Array.isArray(json.errors)
        ? (json.errors[0] as { message?: string })?.message
        : undefined;
      throw new Error(
        `Hashnode publish failed: ${gqlErr || JSON.stringify(json).slice(0, 300)}`
      );
    }
    return {
      externalPostId: String(post.id),
      externalPostUrl: post.url || `${siteBase}/${fallbackSlug}`,
    };
  }

  // Ghost: { posts: [{ id, url }] }
  if (config.preset === "ghost") {
    const posts = Array.isArray(json.posts)
      ? (json.posts as Array<{ id?: string; url?: string }>)
      : [];
    return {
      externalPostId: String(posts[0]?.id ?? fallbackSlug),
      externalPostUrl: posts[0]?.url || `${siteBase}/${fallbackSlug}`,
    };
  }

  // Sanity: { transactionId, results: [{ id }] }
  if (config.preset === "sanity") {
    const results = Array.isArray(json.results)
      ? (json.results as Array<{ id?: string }>)
      : [];
    return {
      externalPostId: String(
        results[0]?.id ?? json.transactionId ?? fallbackSlug
      ),
      externalPostUrl: siteBase
        ? `${siteBase}/${fallbackSlug}`
        : config.endpointUrl,
    };
  }

  // Custom HTTP Endpoint: look for url / link / permalink / post.url / data.url
  const nestedPost = (json.post ?? json.data) as
    | Record<string, unknown>
    | undefined;
  const externalPostId = String(
    json.id ??
      json._id ??
      nestedPost?.id ??
      nestedPost?._id ??
      fallbackSlug
  );
  const candidateUrl =
    (typeof json.url === "string" && json.url) ||
    (typeof json.link === "string" && json.link) ||
    (typeof json.permalink === "string" && json.permalink) ||
    (typeof nestedPost?.url === "string" && nestedPost.url) ||
    (typeof nestedPost?.link === "string" && nestedPost.link) ||
    (siteBase ? `${siteBase}/${fallbackSlug}` : config.endpointUrl);

  return {
    externalPostId,
    externalPostUrl: candidateUrl,
  };
}

export async function publishToBlog(
  input: LivePublishInput
): Promise<LivePublishOutput> {
  const config = input.blogConfig;
  if (!config?.endpointUrl) {
    throw new Error(
      "Website Blog endpoint is not configured on this channel."
    );
  }

  const safeUrl = assertSafeBlogEndpointUrl(config.endpointUrl);

  let sanityImageRef: {
    _type: "image";
    asset: { _type: "reference"; _ref: string };
  } | null = null;
  if (
    config.preset === "sanity" &&
    input.mediaUrl &&
    input.accessToken &&
    (config.sanityFieldMapping?.mainImage === undefined ||
      config.sanityFieldMapping.mainImage.trim() !== "")
  ) {
    sanityImageRef = await uploadCoverImageToSanity(
      safeUrl.toString(),
      input.accessToken,
      input.mediaUrl,
      input.mediaMimeType,
      input.mediaName
    );
  }

  const payload = buildBlogPayload(config, input, false, sanityImageRef);
  const bodyString = JSON.stringify(payload);
  const headers = buildAuthHeaders(config, input.accessToken, bodyString);

  const res = await fetch(safeUrl.toString(), {
    method: config.method || "POST",
    headers,
    body: bodyString,
  });

  const rawText = await res.text();
  let parsed: Record<string, unknown> = {};
  try {
    parsed = rawText ? (JSON.parse(rawText) as Record<string, unknown>) : {};
  } catch {
    parsed = { raw: rawText.slice(0, 300) };
  }

  if (!res.ok) {
    throw new Error(
      `Blog endpoint error (${res.status} ${res.statusText}): ${rawText.slice(0, 350)}`
    );
  }

  const fallbackSlug =
    input.blogSlug?.trim() || slugifyTitle(input.title) || `post-${Date.now()}`;
  return extractPublishedResult(config, parsed, fallbackSlug);
}

export async function testBlogEndpoint(
  config: BlogEndpointConfig,
  token: string
): Promise<{
  ok: boolean;
  status: number;
  statusText: string;
  preview: string;
}> {
  const safeUrl = assertSafeBlogEndpointUrl(config.endpointUrl);

  // For CMS presets, run a safe read-only auth check instead of creating a real post!
  if (config.preset === "wordpress") {
    const meUrl = safeUrl
      .toString()
      .replace(/\/wp\/v2\/posts.*$/, "/wp/v2/users/me");
    const headers = buildAuthHeaders(config, token, "");
    const res = await fetch(meUrl, { method: "GET", headers });
    const text = await res.text();
    return {
      ok: res.ok,
      status: res.status,
      statusText: res.statusText,
      preview: text.slice(0, 260),
    };
  }

  if (config.preset === "devto") {
    const headers = buildAuthHeaders(config, token, "");
    const res = await fetch("https://dev.to/api/users/me", {
      method: "GET",
      headers,
    });
    const text = await res.text();
    return {
      ok: res.ok,
      status: res.status,
      statusText: res.statusText,
      preview: text.slice(0, 260),
    };
  }

  if (config.preset === "hashnode") {
    const body = JSON.stringify({
      query: "{ me { id username name } }",
    });
    const headers = buildAuthHeaders(config, token, body);
    const res = await fetch(safeUrl.toString(), {
      method: "POST",
      headers,
      body,
    });
    const text = await res.text();
    return {
      ok: res.ok && !text.includes('"errors"'),
      status: res.status,
      statusText: res.statusText,
      preview: text.slice(0, 260),
    };
  }

  if (config.preset === "ghost") {
    const siteUrl = safeUrl
      .toString()
      .replace(/\/ghost\/api\/admin\/posts.*$/, "/ghost/api/admin/site/");
    const headers = buildAuthHeaders(config, token, "");
    const res = await fetch(siteUrl, { method: "GET", headers });
    const text = await res.text();
    return {
      ok: res.ok,
      status: res.status,
      statusText: res.statusText,
      preview: text.slice(0, 260),
    };
  }

  if (config.preset === "sanity") {
    const dryUrl = new URL(safeUrl.toString());
    dryUrl.searchParams.set("dryRun", "true");
    const body = JSON.stringify({ mutations: [] });
    const headers = buildAuthHeaders(config, token, body);
    const res = await fetch(dryUrl.toString(), {
      method: "POST",
      headers,
      body,
    });
    const text = await res.text();
    return {
      ok: res.ok,
      status: res.status,
      statusText: res.statusText,
      preview: text.slice(0, 260),
    };
  }

  // Custom HTTP Endpoint: send a dryRun ping payload
  const samplePayload = buildBlogPayload(
    config,
    {
      accessToken: token,
      externalAccountId: config.endpointUrl,
      format: "Blog Draft",
      title: "Social Bird Connection Test",
      caption: "<p>Dry-run connectivity test from Social Bird.</p>",
      mediaUrl: null,
      mediaMimeType: null,
      mediaName: null,
      blogSlug: "social-bird-test",
      blogExcerpt: "Connection test",
      blogTags: ["test"],
    },
    true
  );
  const bodyString = JSON.stringify(samplePayload);
  const headers = buildAuthHeaders(config, token, bodyString);
  const res = await fetch(safeUrl.toString(), {
    method: config.method || "POST",
    headers,
    body: bodyString,
  });
  const text = await res.text();
  return {
    ok: res.ok,
    status: res.status,
    statusText: res.statusText,
    preview: text.slice(0, 260),
  };
}
