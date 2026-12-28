declare module "cloudflare:workers" {
  export const env: Record<string, unknown>;
  export class WorkflowEntrypoint<
    TEnv = Record<string, unknown>,
    TParams = unknown,
  > {
    protected env: TEnv;
    protected ctx: unknown;
    run(event: { payload: TParams }, step: unknown): Promise<unknown>;
  }
}
