import {
  bindings,
  defineConfig,
  defineWorker,
  exports as cfExports,
} from "cf/config";

export default defineConfig({
  worker: defineWorker({
    name: "social-bird",
    entrypoint: "./src/worker.ts",
    compatibilityDate: "2026-12-27",
    exports: {
      PublishWorkflow: cfExports.workflow({ name: "social-bird-publish" }),
    },
    assets: {
      htmlHandling: "none",
      notFoundHandling: "none",
      runWorkerFirst: ["/*", "!/_next/static/*", "!/*/_next/static/*"],
    },
    env: {
      ASSETS: bindings.assets(),
      AI: bindings.ai(),
      PUBLISH_WORKFLOW: bindings.workflow({
        name: "social-bird-publish",
        worker: "social-bird",
        exportName: "PublishWorkflow",
      }),
    },
  }),
});
