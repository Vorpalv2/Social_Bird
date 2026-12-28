import { WorkflowEntrypoint } from "cloudflare:workers";
import vinextHandler from "vinext/server/fetch-handler";
import {
  runPublishWorkflowSteps,
  type PublishWorkflowParams,
} from "@/cloudflare/publish-workflow";

interface ExecutionContextLike {
  waitUntil(promise: Promise<unknown>): void;
  passThroughOnException(): void;
}

function hydrateProcessEnv(env: Record<string, unknown>) {
  if (typeof process === "undefined" || !process.env) return;
  for (const [key, value] of Object.entries(env)) {
    if (typeof value === "string" && !process.env[key]) {
      process.env[key] = value;
    }
  }
}

export class PublishWorkflow extends WorkflowEntrypoint<
  Record<string, unknown>,
  PublishWorkflowParams
> {
  async run(
    event: { payload: PublishWorkflowParams },
    step: Parameters<typeof runPublishWorkflowSteps>[1]
  ) {
    hydrateProcessEnv(this.env);
    return runPublishWorkflowSteps(event.payload, step);
  }
}

const worker = {
  async fetch(
    request: Request,
    env: Record<string, unknown>,
    ctx: ExecutionContextLike
  ): Promise<Response> {
    hydrateProcessEnv(env);
    return vinextHandler.fetch(request, env, ctx);
  },
};

export default worker;
