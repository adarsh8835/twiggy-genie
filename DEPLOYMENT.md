# Twiggy Genie — Deployment Guide

> **Deployment status:** Deployed live — Frontend on Vercel (`https://twiggy-genie-sigma-lovat.vercel.app/`), API & Remote MCP on Render (`https://twiggy-genie-9jha.onrender.com`), Database on Neon PostgreSQL. Never commit secrets to source control; manage all values in each hosting provider's secret manager.

---

## 1. Required Hosting Services

| Component | Recommended Service Type | Notes |
| --- | --- | --- |
| Database (`packages/db`) | **Neon PostgreSQL** | Serverless Postgres providing both a pooled runtime endpoint (`DATABASE_URL`) and a direct unpooled endpoint (`DIRECT_URL`). |
| API & Remote MCP (`apps/api`) | **Persistent Node.js 22+ Web Service** (e.g., Render) | Needs a persistent HTTP process for SSE streaming (`/api/chat`) and Streamable HTTP MCP sessions (`/mcp`). |
| Frontend (`apps/web`) | **Next.js Hosting** (e.g., Vercel) | Builds and serves the App Router frontend (`/` through `/chat`). |
| AI Provider | **Google Gemini API** | Accessed exclusively server-side by `apps/api`. |

> **Important — MCP session storage:** Active `/mcp` Streamable HTTP sessions are currently stored in **process memory** (30-minute idle TTL, max 1,000 sessions per instance). Deploy `apps/api` as a **single persistent instance**, or configure **sticky sessions** at your load balancer. Multi-instance stateless scaling requires adding shared external session storage (e.g., Redis).

---

## 2. Required Environment Variable Names

Set values directly in each platform's dashboard. Do **not** commit real values or `.env` files.

### API Service (`apps/api`)

| Variable Name | Required? | Purpose |
| --- | --- | --- |
| `NODE_ENV` | Yes | Set to `production`. |
| `API_PORT` | Optional | Listening port (default `4000`; set to host-assigned port if needed). |
| `DATABASE_URL` | Yes | Pooled Neon PostgreSQL connection string for runtime queries. |
| `DIRECT_URL` | Yes (for migrations) | Direct unpooled Neon PostgreSQL connection string for `prisma migrate deploy`. |
| `DATABASE_URL_UNPOOLED` | Optional | Alias written by Neon CLI tooling (same unpooled URL as `DIRECT_URL`). |
| `CORS_ORIGINS` | Yes | Comma-separated allowed browser origins (exact production web origin, no trailing slash). |
| `EVAL_TOKEN_SECRET` | Yes | Strong random secret (32+ chars) used for HMAC-SHA-256 hashing of eval bearer tokens and order confirmation tokens. |
| `JWT_SECRET` | Optional | Optional fallback signing secret (32+ chars if set). |
| `EVAL_TOKEN_TTL_SECONDS` | Optional | Eval token lifetime in seconds (`60`–`604800`, default `3600`). |
| `GEMINI_API_KEY` | Yes (for `/api/chat`) | Server-side Google Gemini API key. Never expose to the browser. |
| `GEMINI_MODEL` | Optional | Gemini model ID (default `gemini-3.5-flash-lite`). |
| `MCP_PATH` | Optional | Mount path for the Streamable HTTP MCP server (default `/mcp`). |

### Web Frontend (`apps/web`)

| Variable Name | Required? | Purpose |
| --- | --- | --- |
| `NEXT_PUBLIC_API_URL` | Yes | Public base URL of the deployed `apps/api` service (no trailing slash). |

---

## 3. Neon PostgreSQL Setup & Migrations

1. Provision a Neon PostgreSQL project/database and copy both connection strings:
   - Pooled URL → `DATABASE_URL`
   - Direct unpooled URL → `DIRECT_URL`
2. Confirm SSL is enabled (`sslmode=require`).
3. Apply all committed Prisma migrations (non-destructive, never use `migrate dev` or `db push` in production):

```bash
pnpm --filter @twiggy/db exec prisma migrate deploy --schema=./prisma/schema.prisma
```

4. Confirm migration status reports up to date (5 migrations):

```bash
pnpm --filter @twiggy/db exec prisma migrate status --schema=./prisma/schema.prisma
```

---

## 4. Official Dataset Import

After migrations succeed, build `@twiggy/db` and run the validated, idempotent importer once against the target database:

```bash
pnpm --filter @twiggy/db build
pnpm --filter @twiggy/db db:import
```

Verify expected row counts directly in PostgreSQL:
- `Restaurant`: **120** (`R001`–`R120`, 9 closed, 12 overnight `18:00-02:00`)
- `Dish`: **3,000** (`D0001`–`D3000`, 25 per restaurant, 0 orphans)

Re-running `db:import` is safe and idempotent (`ON CONFLICT ("id") DO UPDATE`).

---

## 5. Deploying API (`apps/api`)

- **Build command:**
  ```bash
  pnpm install --frozen-lockfile && pnpm --filter @twiggy/shared build && pnpm --filter @twiggy/db db:generate && pnpm --filter @twiggy/db build && pnpm --filter @twiggy/api build
  ```
- **Start command:**
  ```bash
  pnpm --filter @twiggy/api start
  ```
- **Node version:** `22` (matches `.nvmrc` and `.node-version`).
- **Health check path:** `/health` (returns HTTP `200` with `checks.database: "connected"` when Neon is reachable, or `503 degraded` otherwise).
- **Instance count:** Keep **1 instance** unless sticky sessions or shared MCP session storage is added.
- **MCP endpoint URL format:** `https://<your-api-host>/mcp` (or `https://<your-api-host><MCP_PATH>`).

---

## 6. Deploying Web (`apps/web`)

- **Root / workspace:** `apps/web` (with monorepo workspace install from repo root).
- **Build command:**
  ```bash
  pnpm --filter @twiggy/shared build && pnpm --filter @twiggy/web build
  ```
- **Environment variable:** Set `NEXT_PUBLIC_API_URL` to your deployed API base URL **before** building (Next.js inlines `NEXT_PUBLIC_*` variables at build time).
- **Frontend-only image/UI deployments:** Changes limited to `apps/web` (such as updating dish photographs under `apps/web/public/images/dishes/` or image mappings in `apps/web/src/lib/dish-images.ts`) deploy automatically via Vercel and do **not** require Prisma migrations, dataset re-imports, or API (`apps/api`) redeploys.
- **CORS:** Add the deployed web origin (e.g., `https://<your-web-host>`) to `CORS_ORIGINS` on the API service.

---

## 7. Gemini API Configuration

- Set `GEMINI_API_KEY` and `GEMINI_MODEL=gemini-3.5-flash-lite` **only** on the API service.
- Verify the key works and supports function calling with `thoughtSignature` (already implemented in `apps/api/src/agent/llm-provider.ts`).
- Ensure the API key has appropriate quota/billing limits if serving concurrent traffic (free-tier RPM limits trigger `429 AI_RATE_LIMITED`).

---

## 8. Production Security Checklist

- [ ] Rotate any API keys, DB passwords, or `EVAL_TOKEN_SECRET` values that were ever shared in chat, comments, or local terminals.
- [ ] Generate a fresh 32+ byte random `EVAL_TOKEN_SECRET` (`openssl rand -hex 32`) for production.
- [ ] Confirm `.env`, `.env.local`, and `.neon` are absent from Git history and remain in `.gitignore`.
- [ ] Set `NODE_ENV=production` and restrict `CORS_ORIGINS` to exact trusted HTTPS origins.
- [ ] Confirm HTTPS/TLS is enforced on both web and API services (required for Bearer tokens and SSE streams).
- [ ] Confirm `GEMINI_API_KEY` is never prefixed with `NEXT_PUBLIC_` and never bundled into `apps/web`.
- [ ] Verify PostgreSQL migrations include the `FOR SHARE` restaurant-closure triggers and `CHECK` constraints (`Dish_isVegetarian_vegType_check`, `Dish_spiceLevelValue_check`, `Restaurant_priceTier_check`, `UserProfile_defaultBudgetInr_check`).
- [ ] Monitor `SecurityAuditLog` for repeated `BLOCK` / `REQUIRE_CONFIRMATION` events and configure log retention without logging request headers or tokens.

---

## 9. Post-Deployment Smoke Tests

Replace `<your-api-host>` and `<your-web-host>` with your real deployed domains:

1. **API Root Information (`GET /`):**
   ```bash
   curl -i https://<your-api-host>/
   ```
   Expect HTTP `200` with JSON containing `"service": "Twiggy Genie API"`, `"status": "ok"`, `"health": "/health"`, and `"mcp": "/mcp"` (no secrets or internal paths).

2. **API Health:**
   ```bash
   curl -i https://<your-api-host>/health
   ```
   Expect HTTP `200`, `"status": "ok"`, `"database": "connected"`.

3. **Eval Token Issuance:**
   ```bash
   curl -i -X POST https://<your-api-host>/api/eval/token \
     -H "Content-Type: application/json" \
     -d '{"diet":"veg","allergens":["peanut"],"city":"Bengaluru","budget":500}'
   ```
   Expect HTTP `201`, `Cache-Control: no-store`, and JSON `{ "token": "tg_eval_..." }`.

4. **Auth Enforcement (unauthenticated MCP call must fail):**
   ```bash
   curl -i -X POST https://<your-api-host>/mcp \
     -H "Content-Type: application/json" \
     -d '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{}}'
   ```
   Expect HTTP `401` with `MISSING_AUTH_TOKEN`.

5. **Discovery Against Live Neon DB:**
   ```bash
   curl -s "https://<your-api-host>/api/restaurants?city=Bengaluru&isOpen=true&limit=3"
   ```
   Expect real restaurants (`R001`, etc.) with `descriptionUntrusted: true`.

6. **Web Frontend, Dish Images & Genie Chat:**
   - Visit `https://<your-web-host>/`, `/restaurants`, `/restaurants/R001`, `/restaurants/R007`, `/restaurants/R015`, and `/chat`.
   - Verify production image URLs return HTTP `200` with `Content-Type: image/jpeg`:
     ```bash
     curl -sI https://<your-web-host>/images/dishes/peanut-chikki.jpg
     curl -sI https://<your-web-host>/images/dishes/veg-thali-coastal.jpg
     ```
   - Start a session on `/chat`, send a natural-language query, confirm SSE streaming works without CORS errors, and verify a closed restaurant (`R013`) cannot accept items.

7. **MCP Client End-to-End Check:**
   - Connect an MCP client to `https://<your-api-host>/mcp` with `Authorization: Bearer <token>`.
   - Verify `tools/list` returns the exact 8 tools (`search_restaurants`, `get_menu`, `add_to_cart`, `view_cart`, `preview_order`, `place_order`, `track_order`, `cancel_order`).
   - Run a preview → explicit confirm → place → track → cancel check using a temporary eval user, and confirm replaying the same `confirmationId` is rejected.
