import {
  executePlatformUpload,
  finalizeInstagramPublish,
  finalizePublish,
  pollInstagramContainer,
  prepareTarget,
  recordPublishFailure,
} from "./publish-runner";

interface CfWorkflowInstanceStatus {
  status: string;
  error?: string;
  output?: unknown;
}

interface CfWorkflowBinding {
  create(options: {
    id?: string;
    params: {
      targetId: string;
      scheduledAt?: string;
      mode?: "publish" | "youtube_comment";
    };
  }): Promise<{ id: string }>;
  get?: (id: string) => Promise<{
    status(): Promise<CfWorkflowInstanceStatus>;
  }>;
}

export interface CloudflareWorkflowStepTrace {
  name: string;
  type?: string;
  start?: string | null;
  end?: string | null;
  success?: boolean | null;
  output?: unknown;
  error?: string | null;
}

export interface CloudflareWorkflowTrace {
  source: "cloudflare_api" | "cloudflare_binding" | "unavailable";
  instanceId: string;
  status: string;
  queued?: string | null;
  start?: string | null;
  end?: string | null;
  output?: unknown;
  error?: string | null;
  steps: CloudflareWorkflowStepTrace[];
  note?: string;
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

export async function getCloudflareLogsMode(): Promise<
  "api" | "binding" | "unconfigured"
> {
  if (process.env.CLOUDFLARE_ACCOUNT_ID && process.env.CLOUDFLARE_API_TOKEN) {
    return "api";
  }
  const workflow = await getPublishWorkflowBinding();
  if (workflow?.get) return "binding";
  return "unconfigured";
}

export async function getWorkflowInstanceTrace(
  workflowRunId: string
): Promise<CloudflareWorkflowTrace> {
  const accountId = process.env.CLOUDFLARE_ACCOUNT_ID;
  const apiToken = process.env.CLOUDFLARE_API_TOKEN;
  const workflowName =
    process.env.CLOUDFLARE_WORKFLOW_NAME || "social-bird-publish";

  // 1. Prefer Cloudflare Workflows REST API when configured (returns full step-by-step history everywhere, including localhost)
  if (accountId && apiToken) {
    try {
      const res = await fetch(
        `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(accountId)}/workflows/${encodeURIComponent(workflowName)}/instances/${encodeURIComponent(workflowRunId)}`,
        {
          headers: {
            Authorization: `Bearer ${apiToken}`,
            "Content-Type": "application/json",
          },
          cache: "no-store",
        }
      );

      if (res.ok) {
        const json = (await res.json()) as {
          result?: {
            status?: string;
            queued?: string;
            start?: string;
            end?: string;
            output?: unknown;
            error?: { message?: string; name?: string } | string | null;
            steps?: Array<{
              name?: string;
              type?: string;
              start?: string;
              end?: string;
              success?: boolean;
              output?: unknown;
              error?: { message?: string } | string | null;
            }>;
          };
        };
        const r = json.result;
        const errMsg =
          typeof r?.error === "string"
            ? r.error
            : r?.error?.message ?? null;

        return {
          source: "cloudflare_api",
          instanceId: workflowRunId,
          status: r?.status ?? "unknown",
          queued: r?.queued ?? null,
          start: r?.start ?? null,
          end: r?.end ?? null,
          output: r?.output ?? null,
          error: errMsg,
          steps: (r?.steps ?? []).map((s) => ({
            name: s.name ?? "step",
            type: s.type,
            start: s.start ?? null,
            end: s.end ?? null,
            success: s.success ?? null,
            output: s.output,
            error:
              typeof s.error === "string"
                ? s.error
                : s.error?.message ?? null,
          })),
        };
      }
    } catch {
      // Fall through to binding check
    }
  }

  // 2. Live Cloudflare Worker binding (zero extra tokens needed in production on Cloudflare Workers)
  const workflow = await getPublishWorkflowBinding();
  if (workflow?.get) {
    try {
      const instance = await workflow.get(workflowRunId);
      const st = await instance.status();
      return {
        source: "cloudflare_binding",
        instanceId: workflowRunId,
        status: st.status ?? "unknown",
        output: st.output ?? null,
        error: st.error ?? null,
        steps: [],
      };
    } catch (err) {
      return {
        source: "cloudflare_binding",
        instanceId: workflowRunId,
        status: "not_found",
        error:
          err instanceof Error
            ? err.message
            : "Workflow instance not found on Cloudflare.",
        steps: [],
      };
    }
  }

  return {
    source: "unavailable",
    instanceId: workflowRunId,
    status: "unavailable_locally",
    steps: [],
    note: "Running on localhost without CLOUDFLARE_ACCOUNT_ID + CLOUDFLARE_API_TOKEN. In production on Cloudflare Workers, live workflow status is read automatically via env.PUBLISH_WORKFLOW.",
  };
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
