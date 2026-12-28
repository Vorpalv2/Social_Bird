import {
  executePlatformUpload,
  finalizeInstagramPublish,
  finalizePublish,
  pollInstagramContainer,
  prepareTarget,
  recordPublishFailure,
} from "./publish-runner";

interface CfWorkflowBinding {
  create(options: {
    id?: string;
    params: {
      targetId: string;
      scheduledAt?: string;
      mode?: "publish" | "youtube_comment";
    };
  }): Promise<{ id: string }>;
}

async function getPublishWorkflowBinding(): Promise<CfWorkflowBinding | null> {
  try {
    const cf = await import("cloudflare:workers");
    const cfEnv = cf.env as Record<string, unknown> | undefined;
    return (cfEnv?.PUBLISH_WORKFLOW as CfWorkflowBinding | undefined) ?? null;
  } catch {
    return null;
  }
}

export async function runDirectPublish(targetId: string) {
  try {
    const prepared = await prepareTarget(targetId);
    let result = await executePlatformUpload(prepared);

    if (result.needsIgPolling && result.igContainerId) {
      for (let attempt = 0; attempt < 8; attempt++) {
        await new Promise((r) => setTimeout(r, 15000));
        const status = await pollInstagramContainer(
          prepared.accountId,
          result.igContainerId
        );
        if (status === "FINISHED") {
          result = await finalizeInstagramPublish(
            prepared.accountId,
            prepared.externalAccountId,
            result.igContainerId
          );
          break;
        }
        if (status === "ERROR" || status === "EXPIRED") {
          throw new Error(`Instagram container failed: ${status}`);
        }
      }
    }

    if (!result.externalPostId || !result.externalPostUrl) {
      throw new Error("Publishing did not produce an external post URL.");
    }

    const isFutureYouTube =
      prepared.platform === "youtube" &&
      Boolean(prepared.scheduledAt) &&
      prepared.scheduledAt!.getTime() > Date.now() + 60 * 1000;

    await finalizePublish(
      prepared.targetId,
      prepared.postId,
      prepared.platform,
      result.externalPostId,
      result.externalPostUrl,
      isFutureYouTube
    );
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Unknown publish error";
    await recordPublishFailure(targetId, msg);
  }
}

export async function triggerImmediatePublish(
  targetId: string
): Promise<string | null> {
  const workflow = await getPublishWorkflowBinding();
  if (workflow) {
    const instance = await workflow.create({
      id: `pub-${targetId}-${Date.now()}`,
      params: { targetId },
    });
    return instance.id;
  }

  // Run directly and await completion so Cloudflare Workers doesn't cancel in-flight uploads
  await runDirectPublish(targetId);
  return `direct-${targetId.slice(0, 8)}`;
}

export async function scheduleWorkflowForTarget(opts: {
  targetId: string;
  scheduledAt: Date;
  mode: "publish" | "youtube_comment";
}): Promise<string | null> {
  const workflow = await getPublishWorkflowBinding();
  if (!workflow) return null;
  const prefix = opts.mode === "youtube_comment" ? "ytc" : "sched";
  const instance = await workflow.create({
    id: `${prefix}-${opts.targetId.slice(0, 8)}-${Date.now()}`,
    params: {
      targetId: opts.targetId,
      scheduledAt: opts.scheduledAt.toISOString(),
      mode: opts.mode,
    },
  });
  return instance.id;
}

export async function registerDynamicSchedule(opts: {
  workspaceId: string;
  postId: string;
  targetIds?: string[];
  atLocalIso: string;
  timezone: string;
}): Promise<string | null> {
  const workflow = await getPublishWorkflowBinding();
  if (!workflow || !opts.targetIds?.length) {
    return null;
  }

  const normalizedIso =
    opts.atLocalIso.length === 16 ? `${opts.atLocalIso}:00` : opts.atLocalIso;
  const scheduledAt = new Date(`${normalizedIso}+05:30`).toISOString();
  const ids: string[] = [];

  for (const targetId of opts.targetIds) {
    const instance = await workflow.create({
      id: `sched-${targetId.slice(0, 8)}-${Date.now()}`,
      params: { targetId, scheduledAt, mode: "publish" },
    });
    ids.push(instance.id);
  }

  return ids.join(",");
}
