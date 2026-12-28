import { auth } from "@/lib/auth/server";
import { ensureWorkspace } from "@/lib/workspace";
import { syncWorkspaceExternalPosts } from "@/lib/sync";

export async function POST() {
  const { data: session } = await auth.getSession();
  if (!session?.user) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  const workspace = await ensureWorkspace(session.user);
  const summary = await syncWorkspaceExternalPosts({
    workspaceId: workspace.id,
    userId: session.user.id,
    timezone: workspace.timezone,
  });

  return Response.json(summary);
}
