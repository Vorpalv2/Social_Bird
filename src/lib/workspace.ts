import { eq } from "drizzle-orm";
import { db, workspaces } from "@/db";

export async function ensureWorkspace(user: {
  id: string;
  name?: string | null;
  email?: string | null;
}) {
  const existing = await db
    .select()
    .from(workspaces)
    .where(eq(workspaces.ownerUserId, user.id))
    .limit(1);

  if (existing.length > 0) {
    return existing[0];
  }

  const displayName =
    user.name?.trim() || user.email?.split("@")[0] || "Creator";

  const [created] = await db
    .insert(workspaces)
    .values({
      ownerUserId: user.id,
      name: `${displayName}'s Studio`,
      timezone: "Asia/Kolkata",
    })
    .onConflictDoNothing({ target: workspaces.ownerUserId })
    .returning();

  if (!created) {
    const [raced] = await db
      .select()
      .from(workspaces)
      .where(eq(workspaces.ownerUserId, user.id))
      .limit(1);
    return raced;
  }

  return created;
}
