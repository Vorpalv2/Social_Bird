import type { LivePublishInput, LivePublishOutput } from "./types";

export async function publishToYouTube(
  input: LivePublishInput
): Promise<LivePublishOutput> {
  if (!input.mediaUrl) {
    throw new Error("YouTube publishing requires an attached video asset.");
  }

  const videoRes = await fetch(input.mediaUrl);
  if (!videoRes.ok || !videoRes.body) {
    throw new Error("Could not fetch video stream from Object Storage.");
  }

  const contentType =
    input.mediaMimeType || videoRes.headers.get("content-type") || "video/mp4";
  const contentLength = videoRes.headers.get("content-length");

  const isFutureSchedule =
    Boolean(input.scheduledAt) &&
    input.scheduledAt!.getTime() > Date.now() + 60 * 1000;

  // Step 1: Start YouTube resumable upload session
  const metadata = {
    snippet: {
      title: (input.title || "Untitled Video").slice(0, 100),
      description: input.caption || "",
      categoryId: "22",
    },
    status: {
      privacyStatus: isFutureSchedule ? "private" : "public",
      ...(isFutureSchedule
        ? {
            publishAt: input.scheduledAt!
              .toISOString()
              .replace(/\.\d{3}Z$/, "Z"),
          }
        : {}),
      selfDeclaredMadeForKids: false,
    },
  };

  const initHeaders: Record<string, string> = {
    Authorization: `Bearer ${input.accessToken}`,
    "Content-Type": "application/json; charset=UTF-8",
    "X-Upload-Content-Type": contentType,
  };
  if (contentLength) {
    initHeaders["X-Upload-Content-Length"] = contentLength;
  }

  const initRes = await fetch(
    "https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status",
    {
      method: "POST",
      headers: initHeaders,
      body: JSON.stringify(metadata),
    }
  );

  if (!initRes.ok) {
    const errText = await initRes.text();
    throw new Error(`YouTube upload init failed (${initRes.status}): ${errText}`);
  }

  const uploadUrl = initRes.headers.get("location");
  if (!uploadUrl) {
    throw new Error("YouTube did not return a resumable upload Location URL.");
  }

  // Step 2: Stream video directly to YouTube without buffering full file in Worker RAM
  const putHeaders: Record<string, string> = {
    Authorization: `Bearer ${input.accessToken}`,
    "Content-Type": contentType,
  };
  if (contentLength) {
    putHeaders["Content-Length"] = contentLength;
  }

  const uploadRes = await fetch(uploadUrl, {
    method: "PUT",
    headers: putHeaders,
    body: videoRes.body,
    // Required by undici/Node fetch when sending a ReadableStream body
    ...({ duplex: "half" } as Record<string, unknown>),
  });

  const uploadJson = await uploadRes.json();
  if (!uploadRes.ok || !uploadJson.id) {
    throw new Error(
      `YouTube video upload failed (${uploadRes.status}): ${JSON.stringify(uploadJson)}`
    );
  }

  const videoId: string = uploadJson.id;
  const isShort = input.format === "YT Short";
  return {
    externalPostId: videoId,
    externalPostUrl: isFutureSchedule
      ? `https://studio.youtube.com/video/${videoId}/edit`
      : isShort
        ? `https://youtube.com/shorts/${videoId}`
        : `https://youtube.com/watch?v=${videoId}`,
  };
}

export async function updateYouTubeVideoSchedule(input: {
  accessToken: string;
  videoId: string;
  scheduledAt: Date;
  title?: string;
  caption?: string;
}): Promise<void> {
  if (input.scheduledAt.getTime() <= Date.now() + 15 * 60 * 1000) {
    throw new Error(
      "YouTube Studio requires scheduled times to be at least 15 minutes in the future."
    );
  }

  const updateSnippet = input.title !== undefined || input.caption !== undefined;
  let part = "status";
  const payload: Record<string, unknown> = {
    id: input.videoId,
    status: {
      privacyStatus: "private",
      publishAt: input.scheduledAt.toISOString().replace(/\.\d{3}Z$/, "Z"),
      selfDeclaredMadeForKids: false,
    },
  };

  if (updateSnippet) {
    // Fetch current snippet so we preserve categoryId and untouched fields
    const currentRes = await fetch(
      `https://www.googleapis.com/youtube/v3/videos?part=snippet&id=${encodeURIComponent(input.videoId)}`,
      {
        headers: { Authorization: `Bearer ${input.accessToken}` },
      }
    );
    const currentJson = currentRes.ok ? await currentRes.json() : null;
    const currentSnippet = currentJson?.items?.[0]?.snippet;

    part = "snippet,status";
    payload.snippet = {
      title: (
        input.title?.trim() ||
        currentSnippet?.title ||
        "Untitled Video"
      ).slice(0, 100),
      description: input.caption ?? currentSnippet?.description ?? "",
      categoryId: currentSnippet?.categoryId || "22",
    };
  }

  const res = await fetch(
    `https://www.googleapis.com/youtube/v3/videos?part=${part}`,
    {
      method: "PUT",
      headers: {
        Authorization: `Bearer ${input.accessToken}`,
        "Content-Type": "application/json; charset=UTF-8",
      },
      body: JSON.stringify(payload),
    }
  );

  if (!res.ok) {
    const errText = await res.text();
    if (
      res.status === 403 &&
      (errText.includes("insufficientPermissions") ||
        errText.includes("ACCESS_TOKEN_SCOPE_INSUFFICIENT") ||
        errText.includes("Insufficient Permission"))
    ) {
      throw new Error(
        "Reconnect this YouTube channel once in Channels to grant Studio reschedule permission."
      );
    }
    if (
      res.status === 400 &&
      errText.includes("invalid scheduled publishing time")
    ) {
      throw new Error(
        "YouTube Studio rejected that time — pick a date & time at least 15 minutes in the future (and ensure the video isn't already published)."
      );
    }
    throw new Error(
      `YouTube Studio update failed (${res.status}): ${errText.slice(0, 180)}`
    );
  }
}

export async function getYouTubeVideoPrivacyStatus(
  accessToken: string,
  videoId: string
): Promise<"public" | "private" | "unlisted" | null> {
  const res = await fetch(
    `https://www.googleapis.com/youtube/v3/videos?part=status&id=${encodeURIComponent(videoId)}`,
    {
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );
  if (!res.ok) return null;
  const json = await res.json();
  const status = json?.items?.[0]?.status?.privacyStatus;
  if (status === "public" || status === "private" || status === "unlisted") {
    return status;
  }
  return null;
}

export async function postYouTubeFirstComment(input: {
  accessToken: string;
  videoId: string;
  text: string;
}): Promise<{ commentId: string }> {
  const res = await fetch(
    "https://www.googleapis.com/youtube/v3/commentThreads?part=snippet",
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${input.accessToken}`,
        "Content-Type": "application/json; charset=UTF-8",
      },
      body: JSON.stringify({
        snippet: {
          videoId: input.videoId,
          topLevelComment: {
            snippet: {
              textOriginal: input.text.trim(),
            },
          },
        },
      }),
    }
  );

  if (!res.ok) {
    const errText = await res.text();
    if (
      res.status === 403 &&
      (errText.includes("insufficientPermissions") ||
        errText.includes("ACCESS_TOKEN_SCOPE_INSUFFICIENT"))
    ) {
      throw new Error(
        "Reconnect YouTube in Channels to grant comment permission (youtube.force-ssl)."
      );
    }
    throw new Error(
      `YouTube comment failed (${res.status}): ${errText.slice(0, 180)}`
    );
  }

  const json = await res.json();
  return { commentId: json.id || `yt_comment_${Date.now()}` };
}

export async function deleteYouTubeVideo(
  accessToken: string,
  videoId: string
): Promise<void> {
  const res = await fetch(
    `https://www.googleapis.com/youtube/v3/videos?id=${encodeURIComponent(videoId)}`,
    {
      method: "DELETE",
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    }
  );

  // 204 No Content = deleted, 404 Not Found = already deleted in YouTube Studio
  if (res.ok || res.status === 404) {
    return;
  }

  const errText = await res.text();
  if (
    res.status === 403 &&
    (errText.includes("insufficientPermissions") ||
      errText.includes("ACCESS_TOKEN_SCOPE_INSUFFICIENT"))
  ) {
    throw new Error(
      "Reconnect this YouTube channel once in Channels to grant Studio delete permission."
    );
  }
  throw new Error(
    `YouTube Studio delete failed (${res.status}): ${errText.slice(0, 180)}`
  );
}
