![TypeScript](https://img.shields.io/badge/TypeScript-v5-3178C6?style=for-the-badge&logo=typescript&logoColor=white)
![Next.js](https://img.shields.io/badge/Next.js-v16.5-000000?style=for-the-badge&logo=nextdotjs&logoColor=white)
![React](https://img.shields.io/badge/React-v19.3-61DAFB?style=for-the-badge&logo=react&logoColor=black)
![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-v4.3-06B6D4?style=for-the-badge&logo=tailwindcss&logoColor=white)
![Zod](https://img.shields.io/badge/Zod-v4.6-3068B5?style=for-the-badge&logo=zod&logoColor=white)
![Neon PostgreSQL](https://img.shields.io/badge/Neon_PostgreSQL-4169E1?style=for-the-badge&logo=postgresql&logoColor=white)
![Drizzle ORM](https://img.shields.io/badge/Drizzle_ORM-v0.45-C5F74F?style=for-the-badge&logo=drizzle&logoColor=black)
![Cloudflare Workers](https://img.shields.io/badge/Cloudflare_Workers-f38020?style=for-the-badge&logo=cloudflare&logoColor=white)
![Vite](https://img.shields.io/badge/Vite-v8.4-646CFF?style=for-the-badge&logo=vite&logoColor=white)

Social Bird is a Next.js 16-based multi-platform publishing studio that orchestrates cross-channel posts (LinkedIn, YouTube, Instagram) with edge-native scheduling and AI-assisted prep.

The core shift: replace cron + always-on infra with an edge-centric pipeline that sleeps until the publish window, retries on failure, and keeps platform data in sync.

The Architecture:
- Next.js 16 studio running through Vinext on Cloudflare Workers
- Neon PostgreSQL + Drizzle ORM for asset/channel tracking
- Zod to enforce structured AI prompts
- Edge-native scheduling with built-in retries and media prep
- One workspace for LinkedIn, YouTube and Instagram, plus AI-assisted repurposing

The Old Way
- Cron jobs + always-on infra
- Fragmented toolchains for scheduling and publishing
- Separate AI repurposing and scheduling steps

The New Way (This Project)
- Cloudflare Workflows sleep until the exact publish time
- Built-in retries, token refresh, media prep and stale-schedule checks
- Unified workspace for multiple channels (LinkedIn, YouTube, Instagram)
- AI repurposing with Workers AI and Gemini fallback

The Result:
An end-to-end path from idea to published post, with auditable scheduling and rich channel data.

Repo: https://github.com/Vorpalv2/Social_Bird
