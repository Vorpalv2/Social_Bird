![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?style=for-the-badge&logo=typescript&logoColor=white)
![Next.js](https://img.shields.io/badge/Next.js-v16.5-000000?style=for-the-badge&logo=nextdotjs&logoColor=white)
![React](https://img.shields.io/badge/React-v19.3-61DAFB?style=for-the-badge&logo=react&logoColor=black)
![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-v4.3-06B6D4?style=for-the-badge&logo=tailwindcss&logoColor=white)
![Zod](https://img.shields.io/badge/Zod-v4.6-3068B5?style=for-the-badge&logo=zod&logoColor=white)
![Neon PostgreSQL](https://img.shields.io/badge/Neon_PostgreSQL-4169E1?style=for-the-badge&logo=postgresql&logoColor=white)
![Drizzle ORM](https://img.shields.io/badge/Drizzle_ORM-v0.45-C5F74F?style=for-the-badge&logo=drizzle&logoColor=black)
![Cloudflare Workers](https://img.shields.io/badge/Cloudflare_Workers-F38020?style=for-the-badge&logo=cloudflare&logoColor=white)
![Vite](https://img.shields.io/badge/Vite-v8.4-646CFF?style=for-the-badge&logo=vite&logoColor=white)

Most social media schedulers still assume a server is awake when a post is due. Social Bird treats publishing as a durable workflow instead.

🧵 The Old Way
- Cron jobs + always-on infrastructure
- Fragile, request-driven publishing
- Separate tools for AI repurposing and scheduling

✨ The New Way (This Project)
- Cloudflare Workflows sleep until the exact publishing time
- Built-in retries, token refreshes, media preparation and stale-schedule checks
- One workspace for LinkedIn, Instagram and YouTube
- AI repurposing with Workers AI and a Gemini fallback

The Next.js + React studio runs through Vinext on Cloudflare Workers. Neon PostgreSQL + Drizzle track every channel, asset and platform-specific target, while Zod keeps AI-generated titles and captions structured.

⚡ The result: not just a calendar for drafts, but an end-to-end path from idea to published post.

Repo: https://github.com/Vorpalv2/Social_Bird
