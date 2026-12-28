import type { LivePublishInput, LivePublishOutput } from "./types";

const GRAPH_BASE = "https://graph.facebook.com/v21.0";

export async function createInstagramContainer(
  input: LivePublishInput
): Promise<{ containerId: string; isVideo: boolean }> {
  if (!input.mediaUrl) {
    throw new Error(
      "Instagram publishing requires an attached image or video asset."
    );
  }

  const isVideo =
    input.format === "IG Reel" ||
    Boolean(input.mediaMimeType?.startsWith("video/"));

  const params = new URLSearchParams({
    access_token: input.accessToken,
    caption: input.caption || input.title,
  });

  if (input.format === "IG Story") {
    params.set("media_type", "STORIES");
    params.set(isVideo ? "video_url" : "image_url", input.mediaUrl);
  } else if (isVideo) {
    params.set("media_type", "REELS");
    params.set("video_url", input.mediaUrl);
  } else {
    params.set("image_url", input.mediaUrl);
  }

  const res = await fetch(`${GRAPH_BASE}/${input.externalAccountId}/media`, {
    method: "POST",
    body: params,
  });
  const json = await res.json();
  if (!res.ok || !json.id) {
    throw new Error(
      `Instagram container creation failed: ${json.error?.message || JSON.stringify(json)}`
    );
  }

  return { containerId: json.id as string, isVideo };
}

export async function checkInstagramContainerStatus(
  containerId: string,
  accessToken: string
): Promise<"FINISHED" | "IN_PROGRESS" | "ERROR" | "EXPIRED"> {
  const res = await fetch(
    `${GRAPH_BASE}/${containerId}?fields=status_code&access_token=${encodeURIComponent(accessToken)}`
  );
  const json = await res.json();
  if (!res.ok) {
    throw new Error(
      `Instagram container status check failed: ${json.error?.message || res.status}`
    );
  }
  return (json.status_code || "FINISHED") as
    | "FINISHED"
    | "IN_PROGRESS"
    | "ERROR"
    | "EXPIRED";
}

export async function publishInstagramContainer(
  externalAccountId: string,
  containerId: string,
  accessToken: string
): Promise<LivePublishOutput> {
  const params = new URLSearchParams({
    creation_id: containerId,
    access_token: accessToken,
  });

  const res = await fetch(
    `${GRAPH_BASE}/${externalAccountId}/media_publish`,
    { method: "POST", body: params }
  );
  const json = await res.json();
  if (!res.ok || !json.id) {
    throw new Error(
      `Instagram publish failed: ${json.error?.message || JSON.stringify(json)}`
    );
  }

  return {
    externalPostId: json.id as string,
    externalPostUrl: `https://instagram.com/p/${json.id}`,
  };
}

export async function postInstagramFirstComment(input: {
  accessToken: string;
  mediaId: string;
  text: string;
}): Promise<{ commentId: string }> {
  const params = new URLSearchParams({
    message: input.text.trim(),
    access_token: input.accessToken,
  });

  const res = await fetch(`${GRAPH_BASE}/${input.mediaId}/comments`, {
    method: "POST",
    body: params,
  });
  const json = await res.json();
  if (!res.ok || !json.id) {
    throw new Error(
      `Instagram first comment failed: ${json.error?.message || JSON.stringify(json)}`
    );
  }
  return { commentId: json.id as string };
}
