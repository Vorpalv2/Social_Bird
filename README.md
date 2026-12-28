Most social media schedulers still assume a server is awake, a cron job fires, and an API request goes out.

Social Bird takes a different approach: the publishing step becomes a durable workflow.

The Next.js + React studio runs on Cloudflare Workers through Vinext. Neon Postgres and Drizzle track the workspace, connected channels, media, and every platform-specific post target. When a post is scheduled, a Cloudflare Workflow sleeps until the exact time, then handles token refresh, media preparation, uploads, retries, Instagram processing checks, and first comments.

🧵 Old way vs. this project:

**The Old Way**
- Cron jobs + always-on infrastructure
- Fragile, request-driven publishing
- Separate tools for AI repurposing and scheduling

**The New Way (This Project)**
- Durable, retryable workflows with stale-schedule checks
- One source of truth across LinkedIn, Instagram, and YouTube
- AI repurposing with structured outputs, Workers AI, and a Gemini fallback

⚡ The result is a content studio that doesn’t just store drafts—it owns the entire path from idea to published post.

Repo: https://github.com/Vorpalv2/Social_Bird
