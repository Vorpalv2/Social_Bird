import { and, eq } from "drizzle-orm";
import { auth } from "@/lib/auth/server";
import { ensureWorkspace } from "@/lib/workspace";
import { db, mediaAssets } from "@/db";
import { mediaBucket } from "@/lib/storage";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { data: session } = await auth.getSession();
    if (!session?.user) {
      return Response.json({ error: "Unauthorized" }, { status: 401 });
    }

    const workspace = await ensureWorkspace(session.user);
    const { id } = await context.params;
    const body = (await request.json().catch(() => ({}))) as { name?: string };
    const trimmed = typeof body.name === "string" ? body.name.trim() : "";

    if (!trimmed || trimmed.length > 160) {
      return Response.json(
        { error: "Asset name must be between 1 and 160 characters." },
        { status: 400 }
      );
    }

    const existing = await db
      .select({ id: mediaAssets.id })
      .from(mediaAssets)
      .where(
        and(eq(mediaAssets.id, id), eq(mediaAssets.workspaceId, workspace.id))
      )
      .limit(1);

    if (existing.length === 0) {
      return Response.json({ error: "Asset not found" }, { status: 404 });
    }

    await db
      .update(mediaAssets)
      .set({ name: trimmed })
      .where(eq(mediaAssets.id, id));

    return Response.json({ id, name: trimmed });
  } catch (err) {
    return Response.json(
      {
        error:
          err instanceof Error ? err.message : "Could not rename media asset",
      },
      { status: 500 }
    );
  }
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { data: session } = await auth.getSession();
    if (!session?.user) {
      return Response.json({ error: "Unauthorized" }, { status: 401 });
    }

    const workspace = await ensureWorkspace(session.user);
    const { id } = await context.params;

    const existing = await db
      .select({ id: mediaAssets.id, storageKey: mediaAssets.storageKey })
      .from(mediaAssets)
      .where(
        and(eq(mediaAssets.id, id), eq(mediaAssets.workspaceId, workspace.id))
      )
      .limit(1);

    if (existing.length === 0) {
      return Response.json({ error: "Asset not found" }, { status: 404 });
    }

    try {
      await mediaBucket.delete(existing[0].storageKey);
    } catch {
      // Ignore if object was already deleted from S3; still clean up DB row
    }

    await db.delete(mediaAssets).where(eq(mediaAssets.id, id));
    return Response.json({ deleted: true, id });
  } catch (err) {
    return Response.json(
      {
        error:
          err instanceof Error ? err.message : "Could not delete media asset",
      },
      { status: 500 }
    );
  }
}
