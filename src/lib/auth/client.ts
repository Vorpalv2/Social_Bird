let clientPromise: Promise<
  ReturnType<typeof import("@neon/auth/next").createAuthClient>
> | null = null;

export async function getAuthClient() {
  if (!clientPromise) {
    clientPromise = import("@neon/auth/next").then((m) =>
      m.createAuthClient()
    );
  }
  return clientPromise;
}
