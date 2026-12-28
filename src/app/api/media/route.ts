import { eq } from "drizzle-orm";
import { auth } from "@/lib/auth/server";
import { ensureWorkspace } from "@/lib/workspace";
import { db, mediaAssets } from "@/db";
import { mediaBucket } from "@/lib/storage";

export async function DELETE() {
  try {
    const { data: session } = await auth.getSession();
    if (!session?.user) {
      return Response.json({ error: "Unauthorized" }, { status: 401 });
    }

    const workspace = await ensureWorkspace(session.user);
    const rows = await db
      .select({ id: mediaAssets.id, storageKey: mediaAssets.storageKey })
      .from(mediaAssets)
      .where(eq(mediaAssets.workspaceId, workspace.id));

    if (rows.length === 0) {
      return Response.json({ deletedCount: 0 });
    }

    const keys = rows.map((r) => r.storageKey).filter(Boolean);
    if (keys.length > 0) {
      try {
        await mediaBucket.delete(keys);
      } catch {
        // Best-effort S3 batch delete; still clear DB metadata
      }
    }

    await db
      .delete(mediaAssets)
      .where(eq(mediaAssets.workspaceId, workspace.id));

    return Response.json({ deletedCount: rows.length });
  } catch (err) {
    return Response.json(
      {
        error:
          err instanceof Error ? err.message : "Could not empty media storage",
      },
      { status: 500 }
    );
  }
}
