import { generateText, Output } from "ai";
import { createWorkersAI } from "workers-ai-provider";
import { google } from "@ai-sdk/google";
import { z } from "zod";
import { auth } from "@/lib/auth/server";
import type { Platform } from "@/lib/types";

const requestSchema = z.object({
  platform: z.enum(["youtube", "instagram", "linkedin", "blog"]),
  format: z.string().default("Post"),
  title: z.string().optional().default(""),
  draft: z.string().min(1, "Draft text is required"),
});

const outputSchema = z.object({
  title: z
    .string()
    .describe("Concise, high-click title or opening hook (max 95 chars)"),
  caption: z
    .string()
    .describe("Platform-native body copy tailored to the format and audience"),
  note: z
    .string()
    .describe("Short 5-8 word summary of what was optimized"),
});

const PLATFORM_GUIDANCE: Record<Platform, string> = {
  youtube:
    "Write a clear, searchable YouTube title and a structured description with concise timestamps/chapters and a direct call to action. No clickbait fluff.",
  instagram:
    "Write a punchy 1-line hook followed by scannable short lines or numbered takeaways suited for an Instagram Carousel or Reel, ending with a natural comment CTA.",
  linkedin:
    "Write a crisp founder-style LinkedIn post with a strong first line above the fold, short spaced paragraphs or bullet points, and a thoughtful closing question.",
  blog:
    "Write a clear, SEO-friendly website blog article headline and structured rich HTML body (<p>, <h2>, <ul>, <li>, <strong>) with practical takeaways and scannable subheadings.",
};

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
      { error: "Invalid request payload", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const { platform, format, title, draft } = parsed.data;
  const aiBinding = await getCloudflareAiBinding();

  const systemPrompt = `You are an expert creator editor inside Social Bird. Repurpose the user's draft specifically for ${platform.toUpperCase()} (${format}). ${PLATFORM_GUIDANCE[platform]}`;
  const userPrompt = `Current title: ${title || "(none)"}\n\nDraft:\n${draft}`;

  try {
    if (aiBinding) {
      const workersai = createWorkersAI({ binding: aiBinding as never });
      const result = await generateText({
        model: workersai("@cf/meta/llama-3.3-70b-instruct-fp8-fast" as never),
        output: Output.object({ schema: outputSchema }),
        system: systemPrompt,
        prompt: userPrompt,
      });

      return Response.json({
        title: result.output.title,
        caption: result.output.caption,
        note: `${result.output.note} · Cloudflare Workers AI`,
      });
    }

    if (process.env.GOOGLE_GENERATIVE_AI_API_KEY) {
      const result = await generateText({
        model: google("gemini-2.5-flash"),
        output: Output.object({ schema: outputSchema }),
        system: systemPrompt,
        prompt: userPrompt,
      });

      return Response.json({
        title: result.output.title,
        caption: result.output.caption,
        note: `${result.output.note} · Gemini 2.5 Flash`,
      });
    }

    return Response.json(
      {
        error:
          "Cloudflare Workers AI binding (env.AI) is active on Cloudflare Workers; for plain Node dev, set GOOGLE_GENERATIVE_AI_API_KEY in .env.local.",
      },
      { status: 503 }
    );
  } catch (err) {
    console.error("[ai/repurpose] AI error:", err);
    return Response.json(
      { error: "AI repurpose request failed." },
      { status: 502 }
    );
  }
}
