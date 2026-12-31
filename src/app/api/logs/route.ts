import { and, desc, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { db, posts, postTargets, socialAccounts } from "@/db";
import { auth } from "@/lib/auth/server";
import { ensureWorkspace } from "@/lib/workspace";
import {
  getCloudflareLogsMode,
  getWorkflowInstanceTrace,
  type CloudflareWorkflowTrace,
} from "@/lib/scheduler";
import { appendTargetLog, type TargetLogEntry } from "@/lib/publish-runner";

export interface PostLogItem {
  targetId: string;
  postId: string;
  platform: "youtube" | "instagram" | "linkedin" | "blog";
  format: string;
  title: string;
  caption: string;
  accountName: string;
  accountHandle: string;
  accountAvatarUrl: string | null;
  status: string;
  source: string;
  scheduledAt: string | null;
  publishedAt: string | null;
  createdAt: string;
  workflowRunId: string | null;
  workflowNote: string | null;
  lastError: string | null;
  externalPostId: string | null;
  externalPostUrl: string | null;
  firstComment: {
    text: string | null;
    postedAt: string | null;
    error: string | null;
  };
  neonLogs: TargetLogEntry[];
  cloudflare: CloudflareWorkflowTrace | null;
}

const createLogSchema = z.object({
  targetId: z.string().uuid(),
  level: z.enum(["info", "success", "error"]).default("info"),
  step: z.string().min(1).max(64).default("manual-note"),
  message: z.string().min(1).max(1000),
});

export async function GET(request: Request) {
  const { data: session } = await auth.getSession();
  if (!session?.user) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  const workspace = await ensureWorkspace(session.user);
  const url = new URL(request.url);
  const focusTargetId = url.searchParams.get("targetId");

  const rows = await db
    .select({
      targetId: postTargets.id,
      postId: posts.id,
      platform: postTargets.platform,
      format: postTargets.format,
      caption: postTargets.caption,
      status: postTargets.status,
      workflowRunId: postTargets.workflowRunId,
      workflowNote: postTargets.workflowNote,
      lastError: postTargets.lastError,
      externalPostId: postTargets.externalPostId,
      externalPostUrl: postTargets.externalPostUrl,
      publishedAt: postTargets.publishedAt,
      createdAt: postTargets.createdAt,
      payloadJson: postTargets.payloadJson,
      title: posts.title,
      source: posts.source,
      scheduledAt: posts.scheduledAt,
      accountName: socialAccounts.displayName,
      accountHandle: socialAccounts.handle,
      accountAvatarUrl: socialAccounts.avatarUrl,
    })
    .from(postTargets)
    .innerJoin(posts, eq(postTargets.postId, posts.id))
    .innerJoin(
      socialAccounts,
      eq(postTargets.socialAccountId, socialAccounts.id)
    )
    .where(eq(posts.workspaceId, workspace.id))
    .orderBy(
      desc(
        sql`COALESCE(${posts.scheduledAt}, ${postTargets.publishedAt}, ${postTargets.createdAt})`
      )
    )
    .limit(150);

  const cfMode = await getCloudflareLogsMode();

  // Fetch live Cloudflare Workflow trace for the focused target (or top 5 workflow-backed targets)
  const cfTraceByTargetId = new Map<string, CloudflareWorkflowTrace>();
  const targetsToInspect = focusTargetId
    ? rows.filter((r) => r.targetId === focusTargetId && r.workflowRunId)
    : rows.filter((r) => Boolean(r.workflowRunId)).slice(0, 5);

  await Promise.all(
    targetsToInspect.map(async (r) => {
      if (!r.workflowRunId) return;
      const trace = await getWorkflowInstanceTrace(r.workflowRunId);
      cfTraceByTargetId.set(r.targetId, trace);
    })
  );

  const items: PostLogItem[] = rows.map((r) => {
    const payload = (r.payloadJson ?? {}) as Record<string, unknown>;
    const rawLogs = Array.isArray(payload.logs)
      ? (payload.logs as TargetLogEntry[])
      : [];

    // Synthesize baseline Neon events if no explicit logs array was recorded yet
    const neonLogs: TargetLogEntry[] = [...rawLogs];
    if (neonLogs.length === 0) {
      neonLogs.push({
        ts: r.createdAt.toISOString(),
        source: "neon",
        level: "info",
        step: "record-created",
        message: `Row created in Neon post_targets (${r.platform.toUpperCase()} · ${r.format}) with status "${r.status}".`,
      });
      if (r.workflowNote) {
        neonLogs.push({
          ts: (r.publishedAt ?? r.createdAt).toISOString(),
          source: "neon",
          level: r.status === "failed" ? "error" : "info",
          step: "workflow-note",
          message: r.workflowNote,
        });
      }
      if (r.lastError) {
        neonLogs.push({
          ts: (r.publishedAt ?? r.createdAt).toISOString(),
          source: "neon",
          level: "error",
          step: "last-error",
          message: r.lastError,
        });
      }
    }

    return {
      targetId: r.targetId,
      postId: r.postId,
      platform: r.platform as "youtube" | "instagram" | "linkedin" | "blog",
      format: r.format,
      title: r.title,
      caption: r.caption,
      accountName: r.accountName,
      accountHandle: r.accountHandle,
      accountAvatarUrl: r.accountAvatarUrl ?? null,
      status: r.status,
      source: r.source,
      scheduledAt: r.scheduledAt?.toISOString() ?? null,
      publishedAt: r.publishedAt?.toISOString() ?? null,
      createdAt: r.createdAt.toISOString(),
      workflowRunId: r.workflowRunId,
      workflowNote: r.workflowNote,
      lastError: r.lastError,
      externalPostId: r.externalPostId,
      externalPostUrl: r.externalPostUrl,
      firstComment: {
        text:
          typeof payload.firstComment === "string" && payload.firstComment.trim()
            ? payload.firstComment.trim()
            : null,
        postedAt:
          typeof payload.firstCommentPostedAt === "string"
            ? payload.firstCommentPostedAt
            : null,
        error:
          typeof payload.firstCommentError === "string"
            ? payload.firstCommentError
            : null,
      },
      neonLogs,
      cloudflare: cfTraceByTargetId.get(r.targetId) ?? null,
    };
  });

  return Response.json({
    sources: {
      neon: {
        connected: true,
        branch: process.env.NEON_BRANCH || "main",
        totalRows: items.length,
      },
      cloudflare: {
        mode: cfMode,
        workflowName:
          process.env.CLOUDFLARE_WORKFLOW_NAME || "social-bird-publish",
      },
    },
    items,
  });
}

export async function POST(request: Request) {
  const { data: session } = await auth.getSession();
  if (!session?.user) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  const workspace = await ensureWorkspace(session.user);
  const parsed = createLogSchema.safeParse(await request.json());
  if (!parsed.success) {
    return Response.json(
      { error: "Invalid log payload", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const { targetId, level, step, message } = parsed.data;

  // Verify target belongs to this workspace
  const rows = await db
    .select({ id: postTargets.id })
    .from(postTargets)
    .innerJoin(posts, eq(postTargets.postId, posts.id))
    .where(
      and(eq(postTargets.id, targetId), eq(posts.workspaceId, workspace.id))
    )
    .limit(1);

  if (rows.length === 0) {
    return Response.json({ error: "Post target not found" }, { status: 404 });
  }

  await appendTargetLog(targetId, {
    source: "user",
    level,
    step,
    message,
  });

  return Response.json({ ok: true });
}
