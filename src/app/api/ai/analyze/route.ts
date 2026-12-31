import { generateText, Output } from "ai";
import { createWorkersAI } from "workers-ai-provider";
import { google } from "@ai-sdk/google";
import { z } from "zod";
import { auth } from "@/lib/auth/server";

const requestSchema = z.object({
  platform: z.enum(["youtube", "instagram", "linkedin", "blog"]),
  format: z.string(),
  title: z.string().optional().default(""),
  caption: z.string().optional().default(""),
  durationSeconds: z.number().nullable().optional(),
  metrics: z.object({
    views: z.number().default(0),
    engagedViews: z.number().nullable().optional(),
    uniqueViewers: z.number().nullable().optional(),
    stayedToWatchPct: z.number().nullable().optional(),
    swipedAwayPct: z.number().nullable().optional(),
    likes: z.number().default(0),
    comments: z.number().default(0),
    shares: z.number().default(0),
    saves: z.number().nullable().optional(),
    reach: z.number().nullable().optional(),
    estimatedMinutesWatched: z.number().nullable().optional(),
    averageViewDurationSeconds: z.number().nullable().optional(),
    averageViewPercentage: z.number().nullable().optional(),
    relativeRetentionAvg: z.number().nullable().optional(),
    subscribersGained: z.number().nullable().optional(),
    engagementRate: z.number().nullable().optional(),
  }),
  retentionSummary: z.string().optional(),
});

const analysisSchema = z.object({
  score: z
    .number()
    .min(1)
    .max(100)
    .describe("Overall content performance & packaging score from 1 to 100"),
  verdict: z
    .string()
    .describe("One sharp sentence diagnosing how this post performed"),
  whatWorked: z
    .array(z.string())
    .min(1)
    .max(3)
    .describe("1-3 specific strengths based on the numbers and copy"),
  bottlenecks: z
    .array(z.string())
    .min(1)
    .max(3)
    .describe("1-3 concrete reasons retention, CTR, or engagement lagged"),
  actionPlan: z
    .array(
      z.object({
        area: z
          .string()
          .describe("Short area label like Hook, Retention, Packaging, or CTA"),
        recommendation: z
          .string()
          .describe("Concrete, immediately actionable change for the next post"),
      })
    )
    .min(3)
    .max(4),
  improvedTitleOrHook: z
    .string()
    .describe("A sharper rewritten title or opening hook for a follow-up or repackage"),
});

async function getCloudflareAiBinding(): Promise<unknown | null> {
  try {
    const cf = await import("cloudflare:workers");
    const cfEnv = cf.env as Record<string, unknown> | undefined;
    return cfEnv?.AI ?? null;
  } catch {
    return null;
  }
}

export async function POST(request: Request) {
  const { data: session } = await auth.getSession();
  if (!session?.user) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  const parsed = requestSchema.safeParse(await request.json());
  if (!parsed.success) {
    return Response.json(
      { error: "Invalid analytics payload", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const { platform, format, title, caption, durationSeconds, metrics, retentionSummary } =
    parsed.data;

  const systemPrompt = `You are a sharp, data-driven creator strategist inside Social Bird (like a senior YouTube Studio / Instagram / LinkedIn growth coach).
Analyze the post's metrics, retention, title, and caption. Be direct, specific, and practical — avoid generic advice like "post consistently". Reference the actual numbers and copy.`;

  const userPrompt = [
    `Platform: ${platform.toUpperCase()} (${format})`,
    `Title: ${title || "(none)"}`,
    `Caption / Description:\n${caption.slice(0, 1500) || "(none)"}`,
    durationSeconds ? `Duration: ${durationSeconds}s` : null,
    `Metrics: ${JSON.stringify(metrics)}`,
    retentionSummary ? `Retention curve summary: ${retentionSummary}` : null,
  ]
    .filter(Boolean)
    .join("\n\n");

  const aiBinding = await getCloudflareAiBinding();

  try {
    if (aiBinding) {
      const workersai = createWorkersAI({ binding: aiBinding as never });
      const result = await generateText({
        model: workersai("@cf/meta/llama-3.3-70b-instruct-fp8-fast" as never),
        output: Output.object({ schema: analysisSchema }),
        system: systemPrompt,
        prompt: userPrompt,
      });

      return Response.json({
        ...result.output,
        provider: "Cloudflare Workers AI",
      });
    }

    if (process.env.GOOGLE_GENERATIVE_AI_API_KEY) {
      const result = await generateText({
        model: google("gemini-2.5-flash"),
        output: Output.object({ schema: analysisSchema }),
        system: systemPrompt,
        prompt: userPrompt,
      });

      return Response.json({
        ...result.output,
        provider: "Gemini 2.5 Flash",
      });
    }

    return Response.json(
      {
        error:
          "AI coaching uses Cloudflare Workers AI (env.AI) in production. To test AI locally on localhost, add GOOGLE_GENERATIVE_AI_API_KEY to .env.local.",
      },
      { status: 503 }
    );
  } catch (err) {
    console.error("[ai/analyze] AI error:", err);
    return Response.json(
      { error: "AI analysis failed. Please try again." },
      { status: 502 }
    );
  }
}
