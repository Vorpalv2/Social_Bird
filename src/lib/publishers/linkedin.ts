import type { LivePublishInput, LivePublishOutput } from "./types";

const LINKEDIN_VERSION = "202411";

function linkedInHeaders(accessToken: string) {
  return {
    Authorization: `Bearer ${accessToken}`,
    "Content-Type": "application/json",
    "X-Restli-Protocol-Version": "2.0.0",
    "Linkedin-Version": LINKEDIN_VERSION,
  };
}

async function uploadMediaToLinkedIn(
  accessToken: string,
  ownerUrn: string,
  mediaUrl: string,
  kind: "image" | "document"
): Promise<string> {
  const endpoint =
    kind === "document"
      ? "https://api.linkedin.com/rest/documents?action=initializeUpload"
      : "https://api.linkedin.com/rest/images?action=initializeUpload";

  const initRes = await fetch(endpoint, {
    method: "POST",
    headers: linkedInHeaders(accessToken),
    body: JSON.stringify({
      initializeUploadRequest: { owner: ownerUrn },
    }),
  });
  const initJson = await initRes.json();
  if (!initRes.ok) {
    throw new Error(
      `LinkedIn ${kind} upload init failed: ${JSON.stringify(initJson)}`
    );
  }

  const uploadUrl: string = initJson.value?.uploadUrl;
  const assetUrn: string =
    initJson.value?.document ?? initJson.value?.image ?? "";

  if (!uploadUrl || !assetUrn) {
    throw new Error("LinkedIn did not return uploadUrl or asset URN");
  }

  const fileRes = await fetch(mediaUrl);
  if (!fileRes.ok) {
    throw new Error("Could not fetch media from Neon Object Storage");
  }
  const bytes = await fileRes.arrayBuffer();

  const putRes = await fetch(uploadUrl, {
    method: "PUT",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/octet-stream",
    },
    body: bytes,
  });

  if (!putRes.ok) {
    throw new Error(`LinkedIn binary upload failed (${putRes.status})`);
  }

  return assetUrn;
}

async function uploadVideoToLinkedIn(
  accessToken: string,
  ownerUrn: string,
  mediaUrl: string
): Promise<string> {
  const fileRes = await fetch(mediaUrl);
  if (!fileRes.ok) {
    throw new Error("Could not fetch video from Neon Object Storage");
  }
  const bytes = new Uint8Array(await fileRes.arrayBuffer());

  const initRes = await fetch(
    "https://api.linkedin.com/rest/videos?action=initializeUpload",
    {
      method: "POST",
      headers: linkedInHeaders(accessToken),
      body: JSON.stringify({
        initializeUploadRequest: {
          owner: ownerUrn,
          fileSizeBytes: bytes.byteLength,
          uploadCaptions: false,
          uploadThumbnail: false,
        },
      }),
    }
  );
  const initJson = await initRes.json();
  if (!initRes.ok) {
    throw new Error(
      `LinkedIn video upload init failed: ${JSON.stringify(initJson)}`
    );
  }

  const videoUrn: string = initJson.value?.video;
  const uploadToken: string = initJson.value?.uploadToken ?? "";
  const instructions: Array<{
    uploadUrl: string;
    firstByte: number;
    lastByte: number;
  }> = initJson.value?.uploadInstructions || [];

  if (!videoUrn || instructions.length === 0) {
    throw new Error("LinkedIn did not return video upload instructions");
  }

  const uploadedPartIds: string[] = [];
  for (const part of instructions) {
    const chunk = bytes.slice(part.firstByte, part.lastByte + 1);
    const putRes = await fetch(part.uploadUrl, {
      method: "PUT",
      headers: { "Content-Type": "application/octet-stream" },
      body: chunk,
    });
    if (!putRes.ok) {
      throw new Error(`LinkedIn video chunk upload failed (${putRes.status})`);
    }
    const etag = putRes.headers.get("etag");
    if (etag) uploadedPartIds.push(etag);
  }

  const finalizeRes = await fetch(
    "https://api.linkedin.com/rest/videos?action=finalizeUpload",
    {
      method: "POST",
      headers: linkedInHeaders(accessToken),
      body: JSON.stringify({
        finalizeUploadRequest: {
          video: videoUrn,
          uploadToken,
          uploadedPartIds,
        },
      }),
    }
  );
  if (!finalizeRes.ok) {
    const errText = await finalizeRes.text();
    throw new Error(
      `LinkedIn video finalize failed (${finalizeRes.status}): ${errText}`
    );
  }

  return videoUrn;
}

function stripRichHtml(input: string): string {
  if (!input || !/<[a-z][\s\S]*>/i.test(input)) return input;
  return input
    .replace(/<\/(p|div|h1|h2|h3|blockquote|pre|li)>/gi, "\n")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<hr\s*\/?>/gi, "\n---\n")
    .replace(/<li[^>]*>/gi, "• ")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export async function publishToLinkedIn(
  input: LivePublishInput
): Promise<LivePublishOutput> {
  const author = input.externalAccountId.startsWith("urn:li:")
    ? input.externalAccountId
    : `urn:li:person:${input.externalAccountId}`;

  let content: Record<string, unknown> | undefined;

  if (input.format === "LI Article" && input.articleUrl?.trim()) {
    const source = input.articleUrl.trim();
    let thumbnailUrn: string | undefined;
    if (
      input.mediaUrl &&
      input.mediaMimeType !== "application/pdf" &&
      !input.mediaMimeType?.startsWith("video/")
    ) {
      thumbnailUrn = await uploadMediaToLinkedIn(
        input.accessToken,
        author,
        input.mediaUrl,
        "image"
      );
    }

    content = {
      article: {
        source,
        title: (input.title || source).slice(0, 200),
        ...(input.articleDescription?.trim()
          ? { description: input.articleDescription.trim().slice(0, 256) }
          : {}),
        ...(thumbnailUrn ? { thumbnail: thumbnailUrn } : {}),
      },
    };
  } else if (input.mediaUrl) {
    const isVideo =
      Boolean(input.mediaMimeType?.startsWith("video/")) ||
      /\.(mp4|mov|webm)$/i.test(input.mediaName || "");
    const isPdf =
      input.format === "LI PDF" ||
      input.mediaMimeType === "application/pdf" ||
      input.mediaName?.toLowerCase().endsWith(".pdf");

    const assetUrn = isVideo
      ? await uploadVideoToLinkedIn(input.accessToken, author, input.mediaUrl)
      : await uploadMediaToLinkedIn(
          input.accessToken,
          author,
          input.mediaUrl,
          isPdf ? "document" : "image"
        );

    content = {
      media: {
        title: input.title || input.mediaName || "Attachment",
        id: assetUrn,
      },
    };
  }

  const commentary = stripRichHtml(input.caption || input.title).slice(0, 2990);

  const res = await fetch("https://api.linkedin.com/rest/posts", {
    method: "POST",
    headers: linkedInHeaders(input.accessToken),
    body: JSON.stringify({
      author,
      commentary,
      visibility: "PUBLIC",
      distribution: {
        feedDistribution: "MAIN_FEED",
        targetEntities: [],
        thirdPartyDistributionChannels: [],
      },
      ...(content ? { content } : {}),
      lifecycleState: "PUBLISHED",
      isReshareDisabledByAuthor: false,
    }),
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`LinkedIn post failed (${res.status}): ${errText}`);
  }

  const postUrn = res.headers.get("x-restli-id") || `li_${Date.now()}`;
  return {
    externalPostId: postUrn,
    externalPostUrl: `https://www.linkedin.com/feed/update/${encodeURIComponent(postUrn)}`,
  };
}

export async function postLinkedInFirstComment(input: {
  accessToken: string;
  externalAccountId: string;
  postUrn: string;
  text: string;
}): Promise<{ commentId: string }> {
  const actor = input.externalAccountId.startsWith("urn:li:")
    ? input.externalAccountId
    : `urn:li:person:${input.externalAccountId}`;

  const res = await fetch(
    `https://api.linkedin.com/rest/socialActions/${encodeURIComponent(input.postUrn)}/comments`,
    {
      method: "POST",
      headers: linkedInHeaders(input.accessToken),
      body: JSON.stringify({
        actor,
        message: { text: input.text.trim() },
      }),
    }
  );

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(
      `LinkedIn first comment failed (${res.status}): ${errText.slice(0, 180)}`
    );
  }

  const commentId =
    res.headers.get("x-restli-id") || `li_comment_${Date.now()}`;
  return { commentId };
}
