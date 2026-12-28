export interface LivePublishInput {
  accessToken: string;
  externalAccountId: string;
  format: string;
  title: string;
  caption: string;
  mediaUrl: string | null;
  mediaMimeType: string | null;
  mediaName: string | null;
  scheduledAt?: Date | null;
  articleUrl?: string | null;
  articleDescription?: string | null;
}

export interface LivePublishOutput {
  externalPostId: string;
  externalPostUrl: string;
}
