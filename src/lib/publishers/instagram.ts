import type { LivePublishInput, LivePublishOutput } from "./types";

const GRAPH_BASE = "https://graph.facebook.com/v21.0";

export async function createInstagramContainer(
  input: LivePublishInput
): Promise<{ containerId: string; isVideo: boolean }> {
  // Multi-slide Instagram Carousel (2–10 items): child containers -> parent CAROUSEL container
  if (
    input.format === "IG Carousel" &&
    input.carouselItems &&
    input.carouselItems.length >= 2
  ) {
    const slides = input.carouselItems.slice(0, 10);
    const childIds: string[] = [];

    for (let i = 0; i < slides.length; i++) {
      const slide = slides[i];
      const slideIsVideo = Boolean(slide.mimeType?.startsWith("video/"));
      const childParams = new URLSearchParams({
        access_token: input.accessToken,
        is_carousel_item: "true",
      });
      if (slideIsVideo) {
        childParams.set("media_type", "VIDEO");
        childParams.set("video_url", slide.url);
      } else {
        childParams.set("image_url", slide.url);
      }

      const childRes = await fetch(
        `${GRAPH_BASE}/${input.externalAccountId}/media`,
        { method: "POST", body: childParams }
      );
      const childJson = await childRes.json();
      if (!childRes.ok || !childJson.id) {
        throw new Error(
          `Instagram carousel slide ${i + 1} failed: ${childJson.error?.message || JSON.stringify(childJson)}`
        );
      }

      const childId = childJson.id as string;

      // Video child items must finish processing before attaching to parent CAROUSEL container
      if (slideIsVideo) {
        for (let attempt = 0; attempt < 8; attempt++) {
          const st = await checkInstagramContainerStatus(
            childId,
            input.accessToken
          );
          if (st === "FINISHED") break;
          if (st === "ERROR" || st === "EXPIRED") {
            throw new Error(
              `Instagram carousel video slide ${i + 1} failed processing (${st}).`
            );
          }
          await new Promise((r) => setTimeout(r, 4000));
        }
      }

      childIds.push(childId);
    }

    const parentParams = new URLSearchParams({
      access_token: input.accessToken,
      media_type: "CAROUSEL",
      children: childIds.join(","),
      caption: input.caption || input.title,
    });

    const parentRes = await fetch(
      `${GRAPH_BASE}/${input.externalAccountId}/media`,
      { method: "POST", body: parentParams }
    );
    const parentJson = await parentRes.json();
    if (!parentRes.ok || !parentJson.id) {
      throw new Error(
        `Instagram carousel container creation failed: ${parentJson.error?.message || JSON.stringify(parentJson)}`
      );
    }

    // Returning isVideo: true ensures the runner polls parent container readiness before media_publish
    return { containerId: parentJson.id as string, isVideo: true };
  }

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
