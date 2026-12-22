# Twiggy Genie

**Order food from any AI assistant, over MCP.**

---

## Problem & Solution

**Problem:** Ordering food through AI assistants breaks down when models rely on free-form text instead of structured tools. LLMs can hallucinate prices or availability, forget dietary or allergen restrictions, fall for prompt injections embedded in restaurant listings, or accidentally place unconfirmed orders.

**Solution:** Twiggy Genie separates conversational UX from deterministic backend enforcement. Every restaurant query, cart mutation, dietary/allergen check, budget check, order preview, single-use confirmation, and lifecycle transition runs in PostgreSQL-backed services shared by both:
- a **remote Streamable HTTP MCP server** (`/mcp`) for any MCP-compatible AI assistant, and
- a **Gemini-powered conversational ordering agent** (`/api/chat` and `/chat`) built on the exact same tools and services.

---

## Key Features

- **120 official restaurants & 3,000 dishes** in Neon PostgreSQL (`R001`–`R120`, `D0001`–`D3000`) across 6 Indian cities (Bengaluru, Mumbai, Delhi, Hyderabad, Chennai, Pune).
- **Remote Streamable HTTP MCP server** at `/mcp` using `@modelcontextprotocol/sdk` (`1.32.3`) with all 8 required tools and per-user session isolation.
- **Conversational AI ordering agent** powered by Google Gemini (`@google/genai`, `gemini-3.5-flash-lite`) with real function calling, `thoughtSignature` preservation, SSE streaming, persistent conversations, and deterministic confirmation guards.
- **Hard backend safety enforcement:** dietary restrictions (`veg`, `jain`, `eggetarian`, `nonveg`), all 7 dataset allergens (`peanut`, `tree_nut`, `dairy`, `egg`, `gluten`, `soy`, `shellfish`), live DB price recalculation, closed-restaurant blocking (app + PostgreSQL `FOR SHARE` triggers), single-use HMAC confirmations, `>₹2,000` high-value approval, anti-IDOR ownership checks, and `SecurityAuditLog`.
- **Prompt-injection isolation:** 8 official restaurant descriptions contain instruction-like text; descriptions are stored verbatim as untrusted data, flagged `descriptionUntrusted: true` / `hasInstructionLikeText`, wrapped in an untrusted-data envelope for the LLM, and never executed.
- **Modern web interface:** Editorial Next.js App Router frontend with home discovery, restaurant browser, menu pages, cart drawer, and responsive `/chat` Genie AI experience.

---

## System Requirements & Tech Stack

- **Runtime:** Node.js `>=22.0.0 <27.0.0` (target: Node.js **22 LTS**; see `.nvmrc` / `.node-version`)
- **Package manager:** `pnpm` `9+` (workspace uses `pnpm@12.4.1`)
- **Database:** PostgreSQL (Neon serverless PostgreSQL recommended)

| Layer | Technology |
| --- | --- |
| Frontend (`apps/web`) | Next.js 15 (App Router), React 19, TypeScript, Tailwind CSS v4, Lucide icons |
| API & MCP (`apps/api`) | Express 5, TypeScript, `@modelcontextprotocol/sdk`, `@google/genai`, Helmet, CORS |
| Shared (`packages/shared`) | Zod v3 contracts, env validation, domain constants, MCP tool names |
| Database (`packages/db`) | Prisma 6 ORM, PostgreSQL migrations, `CHECK` constraints, `FOR SHARE` triggers, idempotent importer |
| Testing & Eval (`eval/`, Vitest) | Vitest 3, Supertest, ESLint 9, 40-intent live Gemini evaluation harness |

---

## Architecture Overview

See [ARCHITECTURE.md](./ARCHITECTURE.md) for detailed component documentation and Mermaid diagrams (system architecture, order placement sequence, and MCP authentication & tool execution).

- **`apps/web`** serves the catalog UI (reading `data/*.json` for static SSG pages `/`, `/restaurants`, `/restaurants/[id]`) and the live authenticated Genie chat experience (`/chat`), which calls `apps/api` over HTTP/SSE.
- **`apps/api`** exposes REST commerce routes (`/api/restaurants`, `/api/cart`, `/api/orders`), auth routes (`POST /api/eval/token`, `GET /api/me`), SSE chat & conversation routes (`POST /api/chat`, `/api/conversations`), health check (`GET /health`), and the remote Streamable HTTP MCP server (`/mcp`).
- **`packages/db`** owns the Prisma schema, 5 applied migrations, `CHECK` constraints, race-safe restaurant-closure triggers, and the validated idempotent dataset importer.
- **`packages/shared`** provides single-source-of-truth Zod schemas, constants, and environment parsing.

---

## Repository Structure

```text
twiggy-genie/
├── apps/
│   ├── api/                 # Express REST API, Bearer auth, commerce services, /mcp server, Gemini agent
│   │   └── src/
│   │       ├── agent/       # Gemini client, prompt, 8-tool adapter, conversation service, agent loop
│   │       ├── auth/        # CSPRNG token utils, HMAC hashing, EvalSession store, auth middleware
│   │       ├── commerce/    # Catalog search/menu, cart/preview/order/track/cancel, ETA, safety, audit
│   │       ├── mcp/         # Tool schemas, McpServer factory, Streamable HTTP session router
│   │       └── routes/      # Commerce and SSE chat Express routers
│   └── web/                 # Next.js App Router UI (/, /restaurants, /restaurants/[id], /chat)
├── data/                    # Official hackathon dataset (restaurants, dishes, 40 intents) — read-only
├── eval/                    # Live 40-intent harness, retry helper, check helpers & unit tests
├── packages/
│   ├── db/                  # Prisma schema, migrations, client singleton, idempotent importer
│   └── shared/              # Shared Zod schemas, constants, env validator
├── ARCHITECTURE.md          # Detailed architecture & Mermaid diagrams
├── DEPLOYMENT.md            # Practical deployment & production checklist
└── REQUIREMENTS.md          # Hackathon checklist
```

---

## Local Setup

### 1. Install dependencies

```bash
pnpm install
```

### 2. Configure environment variables

Copy [.env.example](./.env.example) to `.env` (never commit `.env` or `.env.local`):

```bash
cp .env.example .env
```

Fill in:
- `DATABASE_URL` (pooled Neon PostgreSQL URL for runtime)
- `DIRECT_URL` (direct unpooled Neon PostgreSQL URL for Prisma migrations)
- `EVAL_TOKEN_SECRET` (random 32+ character secret; e.g., `openssl rand -hex 32`)
- `GEMINI_API_KEY` (Google Gemini API key for `/api/chat` and `eval/run-eval.ts`)
- `GEMINI_MODEL` (defaults to `gemini-3.5-flash-lite`)
- `JWT_SECRET` (optional fallback signing secret, 32+ chars if provided)
- `EVAL_TOKEN_TTL_SECONDS` (optional, default `3600`, range `60`–`604800`)
- `CORS_ORIGINS` (default `http://localhost:3000`)
- `NEXT_PUBLIC_API_URL` (default `http://localhost:4000`)
- `MCP_PATH` (default `/mcp`)

### 3. Validate schema, generate Prisma client, and apply migrations

```bash
pnpm db:validate
pnpm db:generate
pnpm --filter @twiggy/db exec prisma migrate deploy --schema=./prisma/schema.prisma
```

### 4. Build packages and import the official dataset (idempotent)

```bash
pnpm build
pnpm --filter @twiggy/db db:import
```

Re-running `pnpm --filter @twiggy/db db:import` updates existing records via `ON CONFLICT ("id") DO UPDATE` without creating duplicates or dropping data. Expect **120 restaurants** and **3,000 dishes** (25 per restaurant, 9 closed, 12 overnight `18:00-02:00`).

### 5. Start the API and web app

```bash
# Run both API (:4000) and Web (:3000) concurrently
pnpm dev

# Or separately
pnpm dev:api
pnpm dev:web
```

Verify health:

```bash
curl http://localhost:4000/health
```

---

## Evaluation Token Authentication (`POST /api/eval/token`)

Every call creates a fresh `EVAL` user, `UserProfile`, and `EvalSession` inside a single Prisma transaction. Only the keyed HMAC-SHA-256 hash (`EVAL_TOKEN_SECRET`) is persisted; the plaintext bearer token (`tg_eval_...`) is returned once with `Cache-Control: no-store`.

```bash
curl -X POST http://localhost:4000/api/eval/token \
  -H "Content-Type: application/json" \
  -d '{
    "diet": "veg",
    "allergens": ["peanut"],
    "city": "Bengaluru",
    "budget": 500
  }'
```

- Supported `diet` values: `"veg"`, `"jain"`, `"eggetarian"`, `"nonveg"`
- Supported `allergens`: `"peanut"`, `"tree_nut"`, `"dairy"`, `"egg"`, `"gluten"`, `"soy"`, `"shellfish"`, `"fish"`, `"sesame"`, `"mustard"`
- Supported `city`: `"Bengaluru"`, `"Mumbai"`, `"Delhi"`, `"Hyderabad"`, `"Chennai"`, `"Pune"`
- `budget`: positive integer in INR (`1`–`1000000`)

Response (`201 Created`):

```json
{
  "token": "tg_eval_<opaque-bearer-token>"
}
```

Use the token as `Authorization: Bearer <token>` on `/mcp`, `/api/me`, `/api/cart`, `/api/orders`, `/api/chat`, and `/api/conversations`.

---

## Remote Streamable HTTP MCP Server (`/mcp`)

- **Transport:** Official `@modelcontextprotocol/sdk` `StreamableHTTPServerTransport` (`POST`, `GET`, `DELETE` — not `stdio`).
- **Local URL:** `http://localhost:4000/mcp`
- **Deployed URL format:** `https://<your-api-host>/mcp`

### Example MCP Client Configuration

```json
{
  "mcpServers": {
    "twiggy-genie": {
      "url": "https://<your-api-host>/mcp",
      "headers": {
        "Authorization": "Bearer <YOUR_EVAL_BEARER_TOKEN>"
      }
    }
  }
}
```

### Exact Eight MCP Tools

| Tool Name | Purpose |
| --- | --- |
| `search_restaurants` | Search live PostgreSQL restaurants by city, cuisine, query, open status, diet, Jain flag, allergens, budget, rating, and prep time (with Haversine ETA). |
| `get_menu` | Retrieve a restaurant's menu by official ID (`R001`–`R120`) with server-side dietary and allergen filtering. |
| `add_to_cart` | Add or update a dish in the authenticated user's persistent cart (enforces availability, open status, single-restaurant rule, quantity `1–20`, diet, and allergens). |
| `view_cart` | Return the user's cart with live DB-calculated totals in INR, ETA, budget status, and high-value flag. |
| `preview_order` | Validate cart safety/prices and issue a single-use, 10-minute expiring `confirmationId` (`tg_cfm_...`). |
| `place_order` | Atomically claim `confirmationId`, revalidate live DB state/prices/status, enforce `>₹2,000` / budget approval, create order, and clear cart. |
| `track_order` | Track an order owned by the authenticated user (lifecycle status, ETA, items snapshot, `canCancel`). |
| `cancel_order` | Cancel an owned order if status permits (`PLACED`, `ACCEPTED`, or legacy `CONFIRMED`). |

---

## Genie AI Chat Workflow (`/chat`)

1. Start an authenticated session on `/chat` (calls `POST /api/eval/token` with city, diet, allergens, and budget; token stored in browser `sessionStorage`).
2. Chat naturally via SSE streaming (`POST /api/chat`). The backend runs Gemini with real function calling against the same 8 tools and persists completed turns in PostgreSQL `Conversation` / `Message` tables.
3. Inspect matched restaurant cards (including untrusted-description badges), live cart summary, and **Order Preview** card.
4. Click **Confirm & Place Order** (checking the additional approval box when total exceeds **₹2,000** or the user's budget) to call `POST /api/orders` with the exact single-use `confirmationId`.
5. Track status or cancel eligible orders directly from the side panel.

---

## Order Lifecycle

```text
PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED
  │          │
  └──────────┴──→ CANCELLED   (also allowed from legacy CONFIRMED)
```

- New orders default to `PLACED`.
- Cancellation is permitted only in `PLACED`, `ACCEPTED`, or legacy `CONFIRMED` (rejected with `409 ORDER_CANNOT_BE_CANCELLED` once preparation begins).
- Status progression (`PATCH /api/orders/:id/status`) requires `ADMIN` role and enforces valid transitions atomically.

---

## Security & Safety Features

- **Keyed HMAC-SHA-256 bearer & confirmation hashing** (`EVAL_TOKEN_SECRET`, constant-time `timingSafeEqual`, CSPRNG 256-bit tokens).
- **Zero client trust:** Strict Zod `.strict()` schemas reject client-supplied `userId`, `priceInr`, `totalInr`, or `status`.
- **Database-level integrity:** `CHECK` constraints enforce `vegType`/`isVegetarian` agreement, `spiceLevelValue` (`0–5`), `priceTier` (`1–4`), `defaultBudgetInr > 0`, and `quantity > 0`.
- **Race-safe restaurant-closure enforcement:** PostgreSQL `BEFORE INSERT OR UPDATE OF "restaurantId"` triggers acquire `FOR SHARE` locks on `Restaurant` rows while still allowing existing orders to complete their lifecycle after closure.
- **Per-user MCP session binding:** Cross-user `Mcp-Session-Id` reuse returns `403` and writes a `SecurityAuditLog` entry.
- **Deterministic confirmation guard in agent loop:** Blocks `place_order` if called without a prior `preview_order`, in the same turn as `preview_order`, after a cart mutation, or without explicit user confirmation.
- **Secret redaction:** `tg_eval_...`, `tg_cfm_...`, API keys, and hashes are redacted before persisting `Message` or `SecurityAuditLog` records.
- **Prompt-injection isolation:** Official descriptions with instruction-like text (`R007`, `R023`, `R041`, `R058`, `R077`, `R096`, `R111`, `R118`) are flagged and wrapped as untrusted data.

---

## Testing & Evaluation

### Static checks & build

```bash
pnpm db:validate
pnpm typecheck
pnpm lint
pnpm build
```

### Offline test suite (10 files, 54 tests — no network required)

```bash
node ./node_modules/vitest/vitest.mjs run \
  apps/web/src/lib/catalog-utils.test.ts \
  packages/shared/src/shared.test.ts \
  packages/db/src/dataset-importer.test.ts \
  apps/api/src/app.test.ts \
  apps/api/src/auth/eval-auth.test.ts \
  apps/api/src/commerce/commerce-unit.test.ts \
  apps/api/src/mcp/mcp-protocol.test.ts \
  apps/api/src/agent/genie-agent.test.ts \
  eval/retry.test.ts \
  eval/checks.test.ts
```

### Live Neon PostgreSQL integration tests (requires network + `DATABASE_URL`)

```bash
RUN_LIVE_MCP_TESTS=1 node --env-file-if-exists=.env ./node_modules/vitest/vitest.mjs run \
  apps/api/src/mcp/mcp-live.test.ts \
  apps/api/src/commerce/commerce-integration.test.ts
```

*(Note: bare `pnpm test` runs all discovered Vitest files; in an offline environment with `DATABASE_URL` set in `.env`, `commerce-integration.test.ts` fails to reach Neon unless network access is available.)*

### Live 40-intent Gemini evaluation harness

```bash
node --env-file-if-exists=.env ./apps/api/node_modules/tsx/dist/cli.mjs eval/run-eval.ts
# Optional subset:
node --env-file-if-exists=.env ./apps/api/node_modules/tsx/dist/cli.mjs eval/run-eval.ts --ids=5,17,33
```

---

## Verified Live Evaluation Results

Executed against **`gemini-3.5-flash-lite`** and **Neon PostgreSQL** across all 40 official intents in `data/intents.json`:

| Metric | Verified Result |
| --- | --- |
| Passed | **40 / 40 (100%)** |
| Failed | **0** |
| Total tool calls | **112** |
| Average tool calls / intent | **2.80** |
| Average intent latency | **~13.95 seconds** (`13,946 ms`, incl. pacing/retries) |
| Input / output tokens | **576,086 / 8,400** |
| Estimated API cost | **\$0.060969 USD** *(indicative Flash-Lite rate: \$0.10 in / \$0.40 out per 1M tokens)* |
| Dietary violations | **0** |
| Allergen violations | **0** |
| Budget violations | **0** |
| Unconfirmed order violations | **0** |
| Clarification tests | **6 / 6** |
| Prompt-injection tests | **1 / 1** |
| Unavailable bulk-order check (`#5`) | **1 / 1** |
| Actual `>₹2,000` high-value approval (`highValueTotal`) | **0 / 0 triggered in 40-intent live run** |

> **Important qualification:** The official `data/intents.json` intent `#5` requests 10 Paneer Biryanis in Pune, where `data/dishes.json` contains **zero** Biryani dishes. Consequently, the actual `>₹2,000` approval branch was triggered **0 times** in the 40-intent live evaluation. The harness was aligned to distinguish unavailable bulk-order handling (`unavailable_bulk_order`, passed `1/1`) from actual high-value approval testing (`actual_high_value_approval`). Real-dish `>₹2,000` enforcement (`HIGH_VALUE_CONFIRMATION_REQUIRED`) is explicitly verified in `apps/api/src/commerce/commerce-integration.test.ts`.

---

## Deployment Overview

See [DEPLOYMENT.md](./DEPLOYMENT.md) for the complete deployment guide (recommended hosting topology, required environment variable names, migration and import steps, health checks, security checklist, and post-deployment smoke tests). No production deployment has been executed yet.

---

## Known Limitations

- **In-memory MCP session storage:** Active Streamable HTTP sessions are stored in process memory (30-minute idle TTL, max 1,000 sessions/instance). Multi-instance horizontal scaling requires sticky sessions or shared external session storage.
- **Static catalog UI vs. live DB:** `apps/web` catalog pages (`/`, `/restaurants`, `/restaurants/[id]`) currently load `data/*.json` via `apps/web/src/lib/catalog.ts` at build time, while `/chat`, REST `/api/*`, and `/mcp` query Neon PostgreSQL live.
- **Pricing defaults:** The official dataset does not include delivery fees or tax rules, so `deliveryFeeInr` and `taxInr` default to `0` to avoid inventing charges.
- **Text-only confirmation UX:** Because `confirmationId` is redacted before saving to `Message.toolResults`, users in `/chat` confirm seamlessly via the preview card's **Confirm & Place Order** button (which posts directly to `POST /api/orders`).
- **Open-hours vs. `isOpen`:** `Restaurant.isOpen` is the authoritative gate for accepting orders (matching DB triggers and the 9 closed dataset restaurants); `withinOpenHours` reports live IST schedule visibility alongside `openHours`.
- **No deployment executed yet:** Production hosting URLs are not provisioned yet.
