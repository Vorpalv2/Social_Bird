export type BlogPresetId =
  | "custom"
  | "wordpress"
  | "devto"
  | "hashnode"
  | "sanity"
  | "ghost";

export type BlogAuthType = "bearer" | "header" | "basic" | "none";

export interface BlogFieldMapping {
  title?: string;
  contentHtml?: string;
  contentText?: string;
  slug?: string;
  excerpt?: string;
  coverImageUrl?: string;
  tags?: string;
  status?: string;
}

export interface SanityFieldMapping {
  title?: string;
  slug?: string;
  body?: string;
  mainImage?: string;
  excerpt?: string;
  tags?: string;
  publishedAt?: string;
}

export interface BlogEndpointConfig {
  preset: BlogPresetId;
  endpointUrl: string;
  siteUrl?: string;
  method: "POST" | "PUT";
  authType: BlogAuthType;
  authHeaderName?: string; // e.g. "x-api-key" or "api-key"
  authUsername?: string; // for Basic auth (e.g. WordPress username)
  hmacSecret?: string; // optional X-Social-Bird-Signature HMAC-SHA256
  publicationId?: string; // for Hashnode GraphQL
  sanityDocType?: string; // for Sanity CMS (default: "post")
  sanityBodyFormat?: "portable_text" | "markdown" | "html";
  sanityFieldMapping?: SanityFieldMapping;
  sanityExtraFieldsJson?: string;
  fieldMapping?: BlogFieldMapping; // optional custom JSON key mapping
}

export interface BlogPresetMeta {
  id: BlogPresetId;
  label: string;
  badge: string;
  description: string;
  defaultMethod: "POST" | "PUT";
  defaultAuthType: BlogAuthType;
  defaultAuthHeader?: string;
  endpointPlaceholder: string;
  tokenLabel: string;
  tokenPlaceholder: string;
  docsHint: string;
}

export const BLOG_PRESETS: BlogPresetMeta[] = [
  {
    id: "custom",
    label: "Custom HTTP Endpoint",
    badge: "REST / Webhook",
    description:
      "Connect your own website's HTTP endpoint (Next.js, Node, Cloudflare Worker, FastAPI, etc.) with optional field mapping and HMAC signing.",
    defaultMethod: "POST",
    defaultAuthType: "bearer",
    defaultAuthHeader: "x-api-key",
    endpointPlaceholder: "https://yoursite.com/api/blog/posts",
    tokenLabel: "API Token / Secret",
    tokenPlaceholder: "sb_live_...",
    docsHint:
      "Receives clean JSON ({ title, slug, excerpt, contentHtml, contentText, coverImageUrl, tags, status }) and reads back { id, url }.",
  },
  {
    id: "wordpress",
    label: "WordPress",
    badge: "WP REST API",
    description:
      "Publish directly to any self-hosted WordPress site using an Application Password.",
    defaultMethod: "POST",
    defaultAuthType: "basic",
    endpointPlaceholder: "https://yoursite.com/wp-json/wp/v2/posts",
    tokenLabel: "Application Password",
    tokenPlaceholder: "xxxx xxxx xxxx xxxx xxxx xxxx",
    docsHint:
      "In WP Admin -> Users -> Profile -> Application Passwords, generate a password and enter your WP username below.",
  },
  {
    id: "devto",
    label: "Dev.to",
    badge: "Forem API",
    description:
      "Publish articles directly to Dev.to with cover image, tags, and canonical URL support.",
    defaultMethod: "POST",
    defaultAuthType: "header",
    defaultAuthHeader: "api-key",
    endpointPlaceholder: "https://dev.to/api/articles",
    tokenLabel: "Dev.to API Key",
    tokenPlaceholder: "Generate in Settings -> Extensions -> DEV Community API Keys",
    docsHint:
      "Sends { article: { title, body_markdown, published, main_image, tags, description } }.",
  },
  {
    id: "hashnode",
    label: "Hashnode",
    badge: "GraphQL API",
    description:
      "Publish straight to your Hashnode publication using your Personal Access Token and Publication ID.",
    defaultMethod: "POST",
    defaultAuthType: "header",
    defaultAuthHeader: "Authorization",
    endpointPlaceholder: "https://gql.hashnode.com",
    tokenLabel: "Hashnode Personal Access Token",
    tokenPlaceholder: "From hashnode.com/settings/developer",
    docsHint:
      "Calls Hashnode's publishPost GraphQL mutation with title, subtitle, slug, contentMarkdown, coverImageOptions, and tags.",
  },
  {
    id: "sanity",
    label: "Sanity CMS",
    badge: "Mutate API",
    description:
      "Create blog documents directly in your Sanity dataset via the HTTP Mutations API.",
    defaultMethod: "POST",
    defaultAuthType: "bearer",
    endpointPlaceholder:
      "https://<projectId>.api.sanity.io/v2025-01-01/data/mutate/production",
    tokenLabel: "Sanity Write Token",
    tokenPlaceholder: "sk...",
    docsHint:
      "Converts rich text to native Sanity Portable Text blocks, uploads cover images directly to Sanity's Asset CDN, and lets you map any custom schema field or static JSON references below.",
  },
  {
    id: "ghost",
    label: "Ghost CMS",
    badge: "Admin API",
    description:
      "Publish HTML posts directly to Ghost via your Admin API key (`id:secret`).",
    defaultMethod: "POST",
    defaultAuthType: "bearer",
    endpointPlaceholder: "https://yoursite.com/ghost/api/admin/posts/?source=html",
    tokenLabel: "Ghost Admin API Key (id:secret)",
    tokenPlaceholder: "64a1b2c3...:9f8e7d6c5b...",
    docsHint:
      "From Ghost Admin -> Settings -> Integrations -> Add custom integration -> copy Admin API Key (we sign the short-lived HS256 JWT automatically).",
  },
];

export function getBlogPresetMeta(id: string): BlogPresetMeta {
  return (
    BLOG_PRESETS.find((p) => p.id === id) ?? BLOG_PRESETS[0]
  );
}

export function slugifyTitle(title: string): string {
  return title
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, "")
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 80);
}
