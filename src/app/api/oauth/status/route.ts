import { auth } from "@/lib/auth/server";
import { getProviderEnvStatus } from "@/lib/oauth";

export async function GET(request: Request) {
  const { data: session } = await auth.getSession();
  if (!session?.user) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }
  return Response.json({ providers: getProviderEnvStatus(request.url) });
}
