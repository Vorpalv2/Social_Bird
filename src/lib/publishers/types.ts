import type { BlogEndpointConfig } from "@/lib/blog-presets";

export interface CarouselMediaItem {
  url: string;
  mimeType: string | null;
  name: string | null;
}

export interface LivePublishInput {
  accessToken: string;
  externalAccountId: string;
  format: string;
  title: string;
  caption: string;
  mediaUrl: string | null;
  mediaMimeType: string | null;
  mediaName: string | null;
  carouselItems?: CarouselMediaItem[];
  scheduledAt?: Date | null;
  articleUrl?: string | null;
  articleDescription?: string | null;
  blogConfig?: BlogEndpointConfig | null;
  blogSlug?: string | null;
  blogExcerpt?: string | null;
  blogTags?: string[];
}

export interface LivePublishOutput {
  externalPostId: string;
  externalPostUrl: string;
}
