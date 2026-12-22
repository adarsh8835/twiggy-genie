# Twiggy Genie

> **Your cravings. Your AI. Your order.**

An intelligent, security-first AI food commerce platform where users order food naturally via **Genie AI** or any **MCP-compatible AI assistant**.

## Architecture

This repository is a `pnpm` workspace monorepo aligned with production deployment:

| Workspace | Purpose | Deployment Target |
| --- | --- | --- |
| `apps/web` | Next.js App Router, TypeScript, Tailwind CSS | Vercel |
| `apps/api` | Node.js, TypeScript, Express API & future MCP Server (`/mcp`) | Render (persistent service) |
| `packages/shared` | Shared Zod schemas, env validators, domain enums & MCP tool constants | Internal package |
| `packages/db` | Prisma ORM schema, client singleton & migrations (Neon PostgreSQL) | Internal package |
| `eval/` | Automated evaluation harness for official intents (Phase 9) | CLI / CI |
| `data/` | Official dataset directory (120 restaurants, 3,000 dishes, 40 intents) | Static seed input |

## Prerequisites

- **Production / target runtime:** Node.js **22 LTS** (see `.nvmrc` and `.node-version`)
- **Package manager:** `pnpm` 9+ (tested locally with `pnpm@12.4.1`)
- **Database (from Phase 4):** Neon PostgreSQL (`DATABASE_URL` and `DIRECT_URL`)

## Getting Started (Phase 1)

```bash
# 1. Install dependencies
pnpm install

# 2. Copy environment template (never commit .env)
cp .env.example .env

# 3. Validate Prisma schema and generate client (no live DB required)
pnpm db:validate
pnpm db:generate

# 4. Run checks
pnpm typecheck
pnpm lint
pnpm test
pnpm build

# 5. Start development servers (API on :4000, Web on :3000)
pnpm dev
```

## Current Status

See [REQUIREMENTS.md](./REQUIREMENTS.md) for the live hackathon checklist.

Phase 1 provides the runnable monorepo foundation, Prisma schema, shared contracts, API health check (`GET /health`), and a minimal branded Next.js shell. Authentication, full frontend UX, database seeding, commerce endpoints, the `/mcp` server, `POST /api/eval/token`, and Genie AI are intentionally scheduled for Phases 2–9 so nothing is mocked or faked.
