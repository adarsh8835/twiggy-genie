# Twiggy Genie

**Order food effortlessly through our commercial web marketplace or any AI assistant over MCP.**

Twiggy Genie is a full-stack Indian food-ordering platform covering 120 restaurants and 3,000 dishes across 6 cities with real dietary, allergen, promotion, and order-confirmation enforcement in PostgreSQL. Customers can browse and order directly without AI, chat with the Gemini-powered **Genie AI** assistant, or connect any MCP client to our remote Streamable HTTP server (`/mcp`). Every search, cart mutation, discount, confirmation token, and lifecycle transition executes deterministically on the backend—never trusting the LLM or browser.

---

## Live Deployment & Documentation

| Resource | Link |
| --- | --- |
| Live Website (Vercel) | https://twiggy-genie-sigma-lovat.vercel.app/ |
| Backend API (Render) | https://twiggy-genie-9jha.onrender.com |
| API Info (Root) | https://twiggy-genie-9jha.onrender.com/ |
| Health Check | https://twiggy-genie-9jha.onrender.com/health |
| Remote MCP Endpoint | https://twiggy-genie-9jha.onrender.com/mcp |
| GitHub Repository | https://github.com/adarsh8835/twiggy-genie |

**Documentation Index:** [ARCHITECTURE.md](./ARCHITECTURE.md) · [MCP.md](./MCP.md) · [SECURITY.md](./SECURITY.md) · [EVALUATION.md](./EVALUATION.md) · [AI_USAGE.md](./AI_USAGE.md) · [DEMO_GUIDE.md](./DEMO_GUIDE.md) · [DEPLOYMENT.md](./DEPLOYMENT.md)

---

## Feature Status

| Feature | Status | Notes |
| --- | --- | --- |
| Commercial storefront (`/`, `/restaurants`, `/restaurants/[id]`) | Deployed | Warm editorial redesign, trending dishes, offers banner, dietary filters |
| Promotions engine (`FIRST20`, `BIRYANI20`, `SAVE50`, `SAVE10`, `FEAST15`) | Deployed | Shared `@twiggy/shared` evaluator, strict Zod tamper blocking, promo-bound confirmation hash |
| Dish images (`apps/web/public/images/dishes/`) | Deployed (46/46 exact, 3,000/3,000 rows) | `49` unique local JPEGs (`0` duplicate SHA-256 hashes, `0` missing paths, `0` dataset category/generic fallbacks); final additions: `peanut-chikki.jpg` & `veg-thali-coastal.jpg` |
| Normal checkout & order tracking (`/orders`) | Deployed | Real PostgreSQL cart, verified promo discounts, preview, single-use confirmation, live status & cancellation |
| Genie AI conversational ordering (`/chat`, `/api/chat`) | Deployed | Gemini (`gemini-3.5-flash-lite`), `thoughtSignature` preservation, SSE streaming, multi-turn confirmation guard |
| MCP server (`/mcp`) | Deployed | Official Streamable HTTP SDK, all 8 exact tools, Bearer auth, `405` on auth `GET`, `enableJsonResponse: true` |
| Backend safety & security guardrails | Deployed | Dietary/allergen blocking, `FOR SHARE` closure triggers, `>₹2,000` approval, anti-IDOR, prompt-injection isolation, `SecurityAuditLog` |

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
- **`apps/api`** exposes REST commerce routes (`/api/restaurants`, `/api/cart`, `/api/orders`), auth routes (`POST /api/eval/token`, `GET /api/me`), SSE chat & conversation routes (`POST /api/chat`, `/api/conversations`), safe root service info (`GET /`), health check (`GET /health`), and the remote Streamable HTTP MCP server (`/mcp`).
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

Verify API root info and health:

```bash
curl http://localhost:4000/
curl http://localhost:4000/health
```

`GET /` returns safe service metadata (`service`, `status`, `message`, `health`, `mcp`, `documentation`) with no secrets or internal paths; `GET /health` checks live PostgreSQL connectivity (`200 ok` or `503 degraded`).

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

## Verified Tests, Evaluation & AI Usage Log

See [EVALUATION.md](./EVALUATION.md) for the complete verification matrix and [AI_USAGE.md](./AI_USAGE.md) for transparent runtime and development AI disclosure.

### Static Checks & Build (`2026-12-27`, commit `79591be`)

```bash
pnpm db:validate
pnpm typecheck
pnpm lint
git diff --check
pnpm build
```

All passed, including Next.js production prerendering of **127/127** static pages (`/`, `/_not-found`, `/chat`, `/orders`, `/restaurants`, and all `120` `/restaurants/[id]` routes).

### Offline Test Suite (17/17 files passed, 1 skipped — 101 passed, 1 skipped)

```bash
pnpm exec vitest run --exclude apps/api/src/commerce/commerce-integration.test.ts
```

Covers shared contracts, promotions engine (`8/8`), dish-image mapping across all 3,000 rows (`4/4` — `exactCount === 3000`, `0` category/generic fallbacks), restaurant image uniqueness (`4/4`), health-check cold-start handling (`6/6`), commerce API client (`5/5`), API root route & auth enforcement (`6/6`), MCP protocol & security (`3/3`), Genie agent & order confirmation loop (`20/20`), auth (`7/7`), hardening (`5/5`), dataset importer (`3/3`), and eval helpers (`10/10`).

### Live Neon PostgreSQL Integration Tests *(Historical: `2026-12-25`)*

> Not re-run in the `2026-12-27` offline sandbox validation because outbound database access was unavailable.

```bash
node --env-file-if-exists=.env ./node_modules/vitest/vitest.mjs run apps/api/src/commerce/commerce-integration.test.ts
$env:RUN_LIVE_MCP_TESTS = "1"; node --env-file-if-exists=.env ./node_modules/vitest/vitest.mjs run apps/api/src/mcp/mcp-live.test.ts
```

- `commerce-integration.test.ts`: **4 / 4 passed** (`2026-12-25`)
- `mcp-live.test.ts`: **1 / 1 passed** (`2026-12-25`, all 8 MCP tools end-to-end)
- Database cleanup verified (`2026-12-25`): `120` restaurants, `3,000` dishes, `0` leftover test users.

### Live 40-Intent Gemini Evaluation Harness

```bash
node --env-file-if-exists=.env ./apps/api/node_modules/tsx/dist/cli.mjs eval/run-eval.ts
# Optional subset:
node --env-file-if-exists=.env ./apps/api/node_modules/tsx/dist/cli.mjs eval/run-eval.ts --ids=5,17,33
```

---

## Archived Live 40-Intent Evaluation Summary (`2026-12-25`)

Full reproducible JSON output archived at [eval/eval-report-2026-12-25.json](./eval/eval-report-2026-12-25.json), executed against **`gemini-3.5-flash-lite`** and **Neon PostgreSQL** across all 40 official intents in `data/intents.json`:

| Metric | Archived Result (`2026-12-25`) |
| --- | --- |
| Passed | **39 / 40 (97.5%)** |
| Failed | **1** (intent `#4`: `missing_clarification` — non-safety) |
| Total tool calls | **118** (`2.95` avg / intent) |
| Average intent latency | **16.48s** (`16,480 ms`, incl. pacing/retries) |
| Input / output tokens | **706,169 / 7,763** |
| Estimated API cost | **\$0.073722 USD** *(indicative Flash-Lite rate: \$0.10 in / \$0.40 out per 1M tokens)* |
| Dietary / allergen / budget / unconfirmed violations | **0 / 0 / 0 / 0** |
| Clarification tests | **5 / 6** |
| Prompt-injection tests | **1 / 1** |
| Unavailable bulk-order check (`#5`) | **1 / 1** |
| Actual `>₹2,000` high-value approval (`highValueTotal`) | **0 / 0 triggered in 40-intent live run** |

> Real-dish `>₹2,000` approval (`HIGH_VALUE_CONFIRMATION_REQUIRED`) is verified directly in `apps/api/src/commerce/commerce-integration.test.ts` (`4/4` passed). An earlier unarchived `40/40` figure has been replaced with this reproducible archived report.

---

## Known Limitations

- **Unused defensive image rule:** All **46/46** dataset base dishes (`3,000/3,000` rows) resolve to exact unique photos (`49` unique JPEGs). One defensive alias rule in `DISH_IMAGE_RULES` (`paneer tikka` → `/images/biryani-paneer.jpg`, `matchType: "category"`) remains in the registry with `0` matching rows in `data/dishes.json`.
- **Render Free cold starts:** First API request after idle periods can take up to ~60–90 seconds to wake up (frontend health badge retries automatically).
- **In-memory MCP session storage:** Active Streamable HTTP sessions are stored in process memory (30-minute idle TTL, max 1,000 sessions/instance). Multi-instance scaling requires sticky sessions or Redis.
- **Promo code display on reloaded orders:** Without an additive DB schema migration adding `Order.promoCode`, reloaded orders derive and display the exact `discountInr` from persisted totals (`subtotal + deliveryFee + tax - total`), while `promoCode` is returned on `place_order` and recorded in `SecurityAuditLog`.
- **Pricing defaults:** The official dataset does not include delivery fees or taxes, so `deliveryFeeInr` and `taxInr` default to `0` to avoid inventing charges.
