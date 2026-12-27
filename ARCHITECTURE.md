# Twiggy Genie — Architecture

This document reflects the actual implemented repository architecture across `apps/web`, `apps/api`, `packages/shared`, `packages/db`, and `eval/`.

---

## 1. Monorepo Structure & Package Responsibilities

| Workspace | Package | Responsibility |
| --- | --- | --- |
| `apps/web` | `@twiggy/web` | Next.js 15 App Router frontend. Static catalog browsing (`/`, `/restaurants`, `/restaurants/[id]`) reads `data/*.json`; conversational ordering (`/chat`) calls `apps/api` over HTTP/SSE. |
| `apps/api` | `@twiggy/api` | Express 5 HTTP service hosting REST commerce APIs, Bearer authentication, SSE Genie AI agent (`/api/chat`), conversation APIs, safe root info (`GET /`), health check (`/health`), and remote Streamable HTTP MCP server (`/mcp`). |
| `packages/shared` | `@twiggy/shared` | Shared Zod v3 schemas, environment validator (`parseApiEnv`), domain enums/mappings, lifecycle transition maps, ETA constants, and exact `MCP_TOOL_NAMES`. |
| `packages/db` | `@twiggy/db` | Prisma 6 schema, PostgreSQL migrations (5 applied), lazy `PrismaClient` singleton (`getPrismaClient`), and validated idempotent dataset importer (`dataset-importer.ts`). |
| `eval/` | *(CLI harness)* | Live 40-intent Gemini evaluator (`run-eval.ts`), provider retry/sanitization helper (`retry.ts`), high-value vs. unavailable bulk-order evaluator (`checks.ts`), and unit tests. |

---

## 2. High-Level System Architecture

```mermaid
flowchart TB
    User["User Browser"]
    ExtAI["External AI Assistant (MCP Client)"]

    subgraph Web["apps/web (Next.js 15)"]
        CatalogUI["Catalog UI (/, /restaurants, /restaurants/id)"]
        ChatUI["Genie Chat UI (/chat)"]
    end

    DataFiles["data/*.json (120 restaurants, 3,000 dishes, 40 intents)"]

    subgraph API["apps/api (Express 5 + Node.js 22)"]
        Health["GET / & GET /health"]
        AuthRoutes["POST /api/eval/token & GET /api/me"]
        AuthMW["Bearer Auth Middleware (HMAC-SHA-256)"]
        RestRoutes["Commerce REST Routes (/api/restaurants, /api/cart, /api/orders)"]
        ChatRoutes["SSE Chat & Conversations (/api/chat, /api/conversations)"]
        McpRouter["Streamable HTTP MCP (/mcp, in-memory sessions)"]
        Agent["Genie Agent Loop (apps/api/src/agent)"]
        Services["Commerce & Safety Services (apps/api/src/commerce)"]
    end

    Gemini["Google Gemini API (@google/genai)"]
    Neon["Neon PostgreSQL (Prisma ORM + CHECKs + FOR SHARE triggers)"]

    User --> CatalogUI
    User --> ChatUI
    CatalogUI --> DataFiles
    ChatUI -->|POST /api/eval/token| AuthRoutes
    ChatUI -->|SSE + REST with Bearer token| ChatRoutes
    ChatUI -->|POST /api/orders confirmation| RestRoutes
    ExtAI -->|Streamable HTTP + Bearer token| McpRouter

    RestRoutes --> AuthMW
    ChatRoutes --> AuthMW
    McpRouter --> AuthMW

    AuthMW --> Neon
    AuthRoutes --> Neon
    Health --> Neon

    ChatRoutes --> Agent
    Agent -->|function calling + thoughtSignature| Gemini
    Agent --> Services
    McpRouter --> Services
    RestRoutes --> Services
    Services --> Neon
```

---

## 3. PostgreSQL & Prisma Data Model

Defined in [packages/db/prisma/schema.prisma](./packages/db/prisma/schema.prisma) with **13 domain models** and **8 enums**:

- **Identity & Auth:** `User`, `UserProfile` (`dietPreference`, `dietaryRestrictions`, `allergens`, `city`, `defaultBudgetInr`), `EvalSession` (`tokenHash` unique, `expiresAt`, `revokedAt`, `lastUsedAt`).
- **Catalog:** `Restaurant` (official IDs `R001`–`R120`, nullable `avgDeliveryMinutes`, `openHours` verbatim incl. `18:00-02:00`, untrusted `description`, `priceTier` `1–4`), `Dish` (official IDs `D0001`–`D3000`, required `vegType`, required `spiceLevelValue` `0–5`, `isJainFriendly`, nullable `category`, no unique constraint on `(restaurantId, name)`).
- **Cart & Orders:** `Cart`, `CartItem`, `OrderConfirmation` (HMAC `tokenHash`, `cartSnapshotHash`, `requiresBudgetApproval`, `budgetApproved`, `usedAt`, `expiresAt`), `Order` (default status `PLACED`), `OrderItem` (immutable price/allergen/dietary snapshots).
- **Conversations & Audit:** `Conversation`, `Message` (`toolCalls` and `toolResults` redacted before save), `SecurityAuditLog` (`ALLOW`, `BLOCK`, `REQUIRE_CONFIRMATION`).

### Database-Level Integrity (Migrations)

Five non-destructive migrations applied in `packages/db/prisma/migrations/`:
1. `20261222020800_init_schema_alignment` — core tables, enums, 15 `CHECK` constraints (incl. `isVegetarian = (vegType = 'VEG'::"VegType")`, `spiceLevelValue BETWEEN 0 AND 5`, `priceTier BETWEEN 1 AND 4`, `quantity > 0`), and race-safe `FOR SHARE` triggers `trg_order_confirmation_require_open_restaurant` / `trg_order_require_open_restaurant`.
2. `20261222021500_add_user_profile_diet_and_city` — `DietPreference` enum, `UserProfile.dietPreference`, `UserProfile.city`, and `defaultBudgetInr > 0` `CHECK`.
3. `20261222022000_make_missing_dataset_fields_nullable` — makes `Restaurant.avgDeliveryMinutes` and `Dish.category` nullable to avoid inventing missing dataset values.
4. `20261222023000_add_order_status_lifecycle_values` — adds `PLACED` and `ACCEPTED` to `OrderStatus`.
5. `20261222023001_set_order_default_placed` — sets `Order.status` default to `'PLACED'`.

---

## 4. Authentication & Bearer-Token Flow

- `POST /api/eval/token` validates `{ diet, allergens, city, budget }` with `evalTokenRequestSchema` (`.strict()`).
- Inside a single `prisma.$transaction`, creates a fresh `User` (`role: "EVAL"`, random salted `scrypt` disabled password hash), `UserProfile`, and `EvalSession`.
- Generates a 256-bit CSPRNG token (`tg_eval_<base64url>`). Stores **only** its keyed HMAC-SHA-256 digest (`EVAL_TOKEN_SECRET`). Returns `{ token }` once with `Cache-Control: no-store`.
- `createRequireAuthMiddleware` ([apps/api/src/auth/middleware.ts](./apps/api/src/auth/middleware.ts)) verifies Bearer header syntax, token format, HMAC digest (constant-time `crypto.timingSafeEqual`), revocation, expiry (`EVAL_TOKEN_TTL_SECONDS`, default `3600`), and user record on every protected request (REST, chat, and `/mcp`).

---

## 5. REST API Flow

| Method & Path | Auth | Handler / Service |
| --- | --- | --- |
| `GET /` | Public | Returns safe service metadata (`service`, `status`, `message`, `health`, `mcp`, `documentation`); exposes no secrets or internal paths. |
| `GET /health` | Public | Probes DB connectivity (`SELECT 1`); returns `200 ok` or `503 degraded`. |
| `POST /api/eval/token` | Public | Transactional eval user/profile/session creation (`201 Created`, `{ token }`). |
| `GET /api/me` | Required Bearer | Returns authenticated `{ user, profile, session }` (no secrets/hashes). |
| `GET /api/restaurants` | Optional Bearer* | `searchRestaurants` (live PostgreSQL, Haversine ETA, overnight hours). |
| `GET /api/restaurants/:id/menu` | Optional Bearer* | `getMenu` (official dish IDs, server-side dietary/allergen filtering). |
| `GET /api/cart` | Required Bearer | `viewCart` (recalculates totals from live DB prices). |
| `POST /api/cart/items` | Required Bearer | `addToCart` (availability, open status, single-restaurant, safety rules). |
| `PATCH /api/cart/items/:dishId` | Required Bearer | `updateCartItemQuantity` (`0` removes item). |
| `POST /api/orders/preview` | Required Bearer | `previewOrder` (issues single-use `confirmationId`, flags `>₹2,000`/budget). |
| `POST /api/orders` | Required Bearer | `placeOrder` (atomic claim, revalidation, DB trigger, creates `PLACED` order). |
| `GET /api/orders/:id` | Required Bearer | `trackOrder` (strict ownership check). |
| `POST /api/orders/:id/cancel` | Required Bearer | `cancelOrder` (allowed in `PLACED`, `ACCEPTED`, `CONFIRMED`). |
| `PATCH /api/orders/:id/status` | Required `ADMIN` | `advanceOrderStatus` (strict transition map enforcement). |
| `POST /api/chat` | Required Bearer | SSE streaming Gemini agent turn (`runGenieTurn`). |
| `GET /api/conversations` | Required Bearer | `listUserConversations` (scoped to `userId`). |
| `GET /api/conversations/:id` | Required Bearer | `getUserConversation` (anti-IDOR, bounded history). |
| `DELETE /api/conversations/:id` | Required Bearer | `deleteUserConversation` (anti-IDOR). |

*\*If an `Authorization` header is supplied on discovery routes, it is strictly validated (`401` on invalid/expired/revoked) and profile restrictions are enforced and cannot be relaxed.*

---

## 6. MCP Streamable HTTP Architecture & Auth Sequence

Implemented in [tool-schemas.ts](./apps/api/src/mcp/tool-schemas.ts), [server.ts](./apps/api/src/mcp/server.ts), and [router.ts](./apps/api/src/mcp/router.ts) using `@modelcontextprotocol/sdk` `StreamableHTTPServerTransport` at `MCP_PATH` (default `/mcp`).

- **In-memory session map:** Each `initialize` request creates a dedicated `McpServer` + `StreamableHTTPServerTransport` bound to `auth.userId` (30-minute idle TTL, max 1,000 active sessions/instance). `DELETE /mcp` closes and removes the session.
- **No identity overrides:** Tool arguments cannot supply `userId`, `priceInr`, `totalInr`, or `status` (`.strict()` Zod validation).
- **Exact 8 tool delegates:**
  - `search_restaurants` → `searchRestaurants`
  - `get_menu` → `getMenu`
  - `add_to_cart` → `addToCart`
  - `view_cart` → `viewCart`
  - `preview_order` → `previewOrder`
  - `place_order` → `placeOrder`
  - `track_order` → `trackOrder`
  - `cancel_order` → `cancelOrder`

```mermaid
sequenceDiagram
    participant Client as External MCP Client
    participant MW as Auth Middleware (/mcp)
    participant Router as MCP Session Router
    participant Server as Per-Session McpServer
    participant Svc as Phase 5 Commerce Service
    participant DB as Neon PostgreSQL

    Client->>MW: POST /mcp (initialize, Authorization: Bearer tg_eval_...)
    MW->>DB: Lookup EvalSession by HMAC-SHA-256(token)
    DB-->>MW: Session + User + UserProfile
    MW->>MW: Verify timingSafeEqual, !revokedAt, expiresAt > now
    MW->>Router: req.auth = AuthContext
    Router->>Server: Create isolated McpServer + StreamableHTTPServerTransport
    Router-->>Client: 200 OK + Mcp-Session-Id header

    Client->>MW: POST /mcp (tools/call, Bearer token + Mcp-Session-Id)
    MW->>DB: Re-verify Bearer token (expiry/revocation)
    MW->>Router: req.auth = AuthContext
    Router->>Router: Verify session.userId === req.auth.userId (403 + Audit on mismatch)
    Router->>Server: Refresh session auth & dispatch tool call
    Server->>Server: Validate args with strict Zod schema
    Server->>Svc: Execute service with verified auth context
    Svc->>DB: Transactional query/mutation + safety checks
    DB-->>Svc: Result
    Svc-->>Server: Structured domain result
    Server-->>Client: content (JSON text) + structuredContent
```

---

## 7. Order Preview, Confirmation & Placement Sequence

```mermaid
sequenceDiagram
    participant User as User / AI Client
    participant API as Express API / MCP Tool
    participant Svc as commerce-service.ts
    participant DB as Neon PostgreSQL

    User->>API: preview_order (Bearer token)
    API->>Svc: previewOrder(prisma, env, auth, input)
    Svc->>DB: Transaction: load Cart, Dishes, Restaurant, UserProfile
    Svc->>Svc: Check restaurant.isOpen, availability, diet, allergens
    Svc->>Svc: Recompute totals from live DB prices + SHA-256 cartSnapshotHash
    Svc->>Svc: Generate CSPRNG tg_cfm_... and store HMAC hash in OrderConfirmation (10m TTL)
    Svc-->>User: Preview + confirmationId + requiresHighValueConfirmation (>₹2,000)

    User->>API: place_order (confirmationId, deliveryAddress, confirmHighValue?)
    API->>Svc: placeOrder(prisma, env, auth, input)
    Svc->>DB: Transaction: lookup OrderConfirmation by HMAC hash
    Svc->>Svc: Verify owner, usedAt IS NULL, expiresAt > now
    Svc->>Svc: Revalidate cart snapshot hash, live prices, isOpen, diet, allergens
    alt totalInr > 2000 or exceeds budget AND !confirmHighValue
        Svc-->>User: 409 HIGH_VALUE_CONFIRMATION_REQUIRED (confirmation NOT consumed)
        Svc->>DB: Record SecurityAuditLog (REQUIRE_CONFIRMATION) outside tx
    else valid & confirmed
        Svc->>DB: Atomic claim: UPDATE OrderConfirmation SET usedAt=now WHERE usedAt IS NULL
        Svc->>DB: INSERT Order (status=PLACED) — FOR SHARE trigger locks Restaurant.isOpen
        Svc->>DB: INSERT OrderItem snapshots & clear CartItem / reset Cart.restaurantId
        Svc->>DB: Record SecurityAuditLog (ALLOW)
        Svc-->>User: 201 Order created (status: PLACED)
    end
```

---

## 8. Gemini Agent Loop & Conversation Persistence

Implemented in `apps/api/src/agent/`:
- **Provider (`llm-provider.ts`):** Official `@google/genai` (`3.12.0`) targeting `GEMINI_MODEL` (default `gemini-3.5-flash-lite`). Preserves opaque `thoughtSignature` verbatim on every follow-up `functionCall` part (required by Gemini 3.x models). Maps `400`, `401/403`, `404`, `429` (with `Retry-After`), timeout (`504`), and unavailable (`503`) errors cleanly without exposing secrets or headers.
- **Tool adapter (`tools.ts`):** Exposes the exact 8 MCP tool declarations and delegates directly to Phase 5 services after validating against `apps/api/src/mcp/tool-schemas.ts`.
- **Hardened loop (`genie-agent.ts`):**
  - Loads up to `CHAT_MAX_HISTORY_MESSAGES = 40` messages from `Conversation` / `Message` (anti-IDOR enforced).
  - Bounded to `CHAT_MAX_TOOL_ITERATIONS = 8` tool iterations per turn.
  - Injects stop guidance after 3 empty `search_restaurants` calls.
  - On loop exhaustion without text, executes **exactly one** final tool-less summarization call (`tools: []`), ignoring any tool calls returned during summarization (zero cart/order mutations).
  - Deterministically blocks `place_order` unless a prior `preview_order` exists, the cart was not mutated in the same turn, the preview was not created in the same turn, and the user message shows explicit non-negated confirmation (`AGENT_UNCONFIRMED_ORDER_BLOCKED`).
  - Wraps every tool output with `untrustedDataNotice` before returning it to Gemini.
  - Redacts `tg_eval_...`, `tg_cfm_...`, API keys, passwords, and `tokenHash` before persisting to `Message` (and persists assistant replies only after the turn finishes cleanly — aborted streams leave no partial assistant message).

---

## 9. Order Lifecycle, Tracking & Safety Rules

- **Lifecycle:** `PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED`, with `CANCELLED` permitted only from `PLACED`, `ACCEPTED`, or legacy `CONFIRMED`. Enforced via `ORDER_STATUS_TRANSITIONS` and atomic conditional `updateMany`.
- **Safety (`safety.ts`):** Merges authenticated `UserProfile` restrictions with any query/tool filters so callers can only **tighten**, never weaken, dietary (`veg`, `jain`, `eggetarian`, `nonveg`, `EGG_FREE`, `VEGAN`) or allergen exclusions (`peanut`, `tree_nut`, `dairy`, `egg`, `gluten`, `soy`, `shellfish`, `fish`, `sesame`, `mustard`).
- **ETA & overnight hours (`eta.ts`):** `travelMinutes = max(5, ceil((haversineKm / 22) * 60) + 5)` (fallback `15 min` without coordinates); `evaluateOpenHours` handles `"HH:MM-HH:MM"` in IST including overnight `"18:00-02:00"`. `Restaurant.isOpen` remains authoritative for accepting orders.
- **Audit logging (`audit.ts`):** Blocked/flagged actions persist to `SecurityAuditLog` **outside** rolled-back transactions, with sensitive keys stripped.

---

## 10. Evaluation Harness & Metrics

- [eval/run-eval.ts](./eval/run-eval.ts) runs all 40 official intents from `data/intents.json` under fresh isolated eval users against `gemini-3.5-flash-lite` and Neon PostgreSQL, cleaning up all eval records afterward.
- [eval/retry.ts](./eval/retry.ts) adds polite pacing (`EVAL_REQUEST_DELAY_MS`, default `2500 ms`), bounded `429` exponential backoff respecting `Retry-After`, and at most 1 retry for transient `503`/`504` errors (never retrying `400`/`401`/`403`/`404`/domain/safety errors).
- [eval/checks.ts](./eval/checks.ts) separates **unavailable bulk-order handling** (e.g., intent `#5`, since `data/dishes.json` has zero Biryani dishes in Pune) from **actual `>₹2,000` high-value approval testing** (separately verified in `apps/api/src/commerce/commerce-integration.test.ts`).
- **Archived live run (`2026-12-25`):** `39/40 (97.5%)`, `0` safety violations (`#4` flagged `missing_clarification`), `118` tool calls (`2.95` avg), `16.48s` avg latency, `706,169` in / `7,763` out tokens, `\$0.073722` estimated cost — archived at [eval/eval-report-2026-12-25.json](./eval/eval-report-2026-12-25.json) (see [EVALUATION.md](./EVALUATION.md)).

---

## 11. Normal Customer Checkout Sequence (No AI Required)

```mermaid
sequenceDiagram
    participant Browser as Customer Browser (/restaurants, Cart, /orders)
    participant API as Express REST API (apps/api)
    participant Promo as Shared Promotions Engine (@twiggy/shared)
    participant DB as Neon PostgreSQL

    Browser->>API: POST /api/eval/token (diet, allergens, city, budget)
    API->>DB: Create EVAL User + UserProfile + hashed EvalSession
    API-->>Browser: 201 { token } (stored in sessionStorage)

    Browser->>API: POST /api/cart/items (dishId, quantity, Bearer)
    API->>DB: Enforce isOpen, availability, diet, allergens, single-restaurant
    API-->>Browser: 200 Cart with live DB prices

    Browser->>API: GET /api/cart?promoCode=SAVE50 (optional)
    API->>Promo: evaluatePromotion() (priorOrderCount, minOrder, cap, expiry)
    API-->>Browser: 200 Cart + verified discountInr & totalInr

    Browser->>API: POST /api/orders/preview (deliveryAddress, promoCode?)
    API->>Promo: Revalidate promo & bind into cartSnapshotHash
    API->>DB: Store OrderConfirmation (HMAC hash, 10m TTL)
    API-->>Browser: 200 Preview + confirmationId + discountInr

    Browser->>API: POST /api/orders (confirmationId, deliveryAddress, promoCode?, confirmHighValue?)
    API->>DB: Atomic claim + FOR SHARE closure trigger + INSERT Order (PLACED)
    API-->>Browser: 201 Order receipt + orderNumber
```

---

## 12. Technology Choices & Trade-offs

| Choice | Why Selected | Trade-off |
| --- | --- | --- |
| **Monorepo (`pnpm` workspaces)** | Shares Zod contracts, env parsing, and promotion math (`@twiggy/shared`) between API and Next.js web app | Requires building `@twiggy/shared` before typechecking consumers |
| **Next.js 15 SSG + live API sync** | Fast prerendered pages (`127/127` routes) for catalog discovery with live DB sync on mount | Static build catalog must stay aligned with `data/*.json` |
| **Express 5 + Prisma 6 + Neon PostgreSQL** | Transactional safety, `CHECK` constraints, `FOR SHARE` triggers, and serverless Postgres branching | Render Free tier exhibits ~60s cold starts after idle periods |
| **Streamable HTTP MCP (`enableJsonResponse: true`, `GET` → `405`)** | Official MCP SDK transport compatible with Render/Cloudflare edge proxies (no stalled SSE GETs) | In-memory sessions limit horizontal scaling to 1 instance without sticky sessions/Redis |
| **Google Gemini (`@google/genai`, `gemini-3.5-flash-lite`)** | Low-cost, fast structured function calling with `thoughtSignature` preservation | Model errors/rate limits handled via sanitized errors and bounded retries |
| **Zero-migration promotions binding** | Embeds verified `promoCode:discountInr` into `OrderConfirmation.cartSnapshotHash` without altering prod Neon schema | Reloaded orders derive `discountInr` numerically rather than displaying `promoCode` string |

---

## 13. Static Dish Image Registry (`apps/web`)

Implemented in [apps/web/src/lib/dish-images.ts](./apps/web/src/lib/dish-images.ts) and verified by [apps/web/src/lib/dish-images.test.ts](./apps/web/src/lib/dish-images.test.ts):

- **Coverage:** **46 / 46** unique base dishes in `data/dishes.json` (`3,000 / 3,000` rows, `100%`) resolve to exact dish photographs (`0` dataset category matches, `0` generic fallbacks, `0` missing files).
- **Local asset library:** **49** JPEG files across `apps/web/public/images/` (`22` files) and `apps/web/public/images/dishes/` (`27` files: `13` saved at `800×600` 4:3 + `14` saved at `800×800` 1:1, including final additions `peanut-chikki.jpg` and `veg-thali-coastal.jpg`).
- **Integrity:** **49 / 49** unique SHA-256 hashes (`0` duplicate image files). Variant suffixes like `(Regular)`, `(Large)`, `(Combo)`, and `(Special)` are stripped while meaningful qualifiers like `(Coastal)` are preserved.
- **Defensive rule note:** `DISH_IMAGE_RULES` contains `47` rules total — `46` `exact` rules (1:1 unique photo per base dish) plus `1` unused defensive alias rule (`paneer tikka` → `/images/biryani-paneer.jpg`, `matchType: "category"`, `0` rows in `data/dishes.json`).

---

## 14. Deployed & Target Topology

- **Web (`apps/web`):** Next.js static/SSR hosting (e.g., Vercel) configured with `NEXT_PUBLIC_API_URL` pointing to the API service.
- **API & MCP (`apps/api`):** Single persistent Node.js 22+ HTTP service (e.g., Render) hosting REST `/api/*`, SSE `/api/chat`, and Streamable HTTP `/mcp`. *(Note: MCP sessions live in memory; horizontal scaling requires sticky sessions or a shared session store.)*
- **Database (`packages/db`):** Neon PostgreSQL with pooled runtime URL (`DATABASE_URL`) and direct migration URL (`DIRECT_URL`).
- **AI Provider:** Google Gemini API accessed exclusively from `apps/api` via server-side `GEMINI_API_KEY`.
