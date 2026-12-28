import { eq } from "drizzle-orm";
import { auth } from "@/lib/auth/server";
import { ensureWorkspace } from "@/lib/workspace";
import { db, workspaces } from "@/db";

export async function PATCH(request: Request) {
  const { data: session } = await auth.getSession();
  if (!session?.user) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  const workspace = await ensureWorkspace(session.user);
  const body = (await request.json()) as { name?: string; timezone?: string };

  const [updated] = await db
    .update(workspaces)
    .set({
      ...(body.name ? { name: body.name } : {}),
      ...(body.timezone ? { timezone: body.timezone } : {}),
    })
    .where(eq(workspaces.id, workspace.id))
    .returning();

  return Response.json({ workspace: updated });
}
