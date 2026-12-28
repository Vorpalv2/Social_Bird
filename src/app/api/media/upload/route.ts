import { randomUUID } from "crypto";
import { auth } from "@/lib/auth/server";
import { ensureWorkspace } from "@/lib/workspace";
import { db, mediaAssets } from "@/db";
import { mediaBucket } from "@/lib/storage";

const MAX_SIZE_BYTES = 50 * 1024 * 1024; // 50 MB for direct API upload

function inferMediaMeta(mimeType: string, name: string) {
  if (mimeType.startsWith("video/") || /\.(mp4|mov|webm)$/i.test(name)) {
    return {
      mediaType: "video" as const,
      aspect: "16:9" as const,
      tag: "Video Upload",
      accentFrom: "#1e1b4b",
      accentTo: "#7c3aed",
    };
  }
  if (mimeType === "application/pdf" || /\.pdf$/i.test(name)) {
    return {
      mediaType: "pdf" as const,
      aspect: "PDF" as const,
      tag: "PDF Carousel",
      accentFrom: "#172554",
      accentTo: "#2563eb",
    };
  }
  return {
    mediaType: "image" as const,
    aspect: "4:5" as const,
    tag: "Image Asset",
    accentFrom: "#134e4a",
    accentTo: "#0d9488",
  };
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export async function POST(request: Request) {
  const { data: session } = await auth.getSession();
  if (!session?.user) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  const workspace = await ensureWorkspace(session.user);
  const formData = await request.formData();
  const file = formData.get("file");

  if (!(file instanceof File)) {
    return Response.json({ error: "No file provided" }, { status: 400 });
  }

  if (file.size > MAX_SIZE_BYTES) {
    return Response.json(
      { error: "File exceeds 50 MB direct upload limit" },
      { status: 413 }
    );
  }

  const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
  const storageKey = `${workspace.id}/${randomUUID()}-${safeName}`;
  const buffer = Buffer.from(await file.arrayBuffer());
  const contentType = file.type || "application/octet-stream";

  await mediaBucket.upload(storageKey, buffer, { contentType });

  const meta = inferMediaMeta(contentType, file.name);
  const [created] = await db
    .insert(mediaAssets)
    .values({
      workspaceId: workspace.id,
      name: file.name,
      storageKey,
      mimeType: contentType,
      mediaType: meta.mediaType,
      aspect: meta.aspect,
      sizeBytes: file.size,
      tag: meta.tag,
      accentFrom: meta.accentFrom,
      accentTo: meta.accentTo,
    })
    .returning();

  const previewUrl = await mediaBucket.url(storageKey, { expiresIn: 3600 });

  return Response.json(
    {
      asset: {
        id: created.id,
        name: created.name,
        type: created.mediaType,
        aspect: created.aspect,
        size: formatBytes(created.sizeBytes),
        sizeBytes: created.sizeBytes,
        uploadedAt: created.createdAt.toISOString(),
        accentFrom: created.accentFrom,
        accentTo: created.accentTo,
        tag: created.tag,
        previewUrl,
      },
    },
    { status: 201 }
  );
}
