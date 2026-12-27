# Twiggy Genie — Hackathon Requirements Checklist

> Living compliance tracker. An item is marked `[x]` **only** when implemented, tested, and verified in this codebase.

## Phase Progress

- [x] **Phase 1** — Engineering foundation *(complete)*
- [x] **Phase 2** — Commercial frontend and user experience *(deployed to Vercel at commit `79591be`)*
- [x] **Phase 3** — Authentication and user profiles (`POST /api/eval/token`, `GET /api/me`, HMAC-SHA-256 `EvalSession`)
- [x] **Phase 4** — Real restaurant and menu database (`120` restaurants, `3,000` dishes in Neon PostgreSQL, idempotent importer)
- [x] **Phase 5** — Commerce API, cart, promotions, and orders (REST routes, preview, single-use confirmation, tracking, cancellation)
- [x] **Phase 6** — Remote Streamable HTTP MCP server (`/mcp`) and all eight required tools
- [x] **Phase 7** — Genie AI agent and conversational ordering (Gemini `gemini-3.5-flash-lite`, `thoughtSignature`, SSE, confirmation guard)
- [x] **Phase 8** — Backend-enforced safety and security (`CHECK` constraints, `FOR SHARE` triggers, anti-IDOR, prompt-injection isolation, audit logs)
- [x] **Phase 9** — Automated tests and evaluation harness (`17` test files: `101` passed, `1` skipped offline `2026-12-27` + historical `2026-12-25` `4/4` live Neon commerce & `1/1` live Neon MCP + `eval/run-eval.ts`)
- [ ] **Phase 10** — Final public submission *(Vercel, Render, and Neon are live with commit `79591be`; complete final portal submission check)*

---

## Mandatory Hackathon Requirements

### Exact Endpoints
- [x] `POST /api/eval/token` — Issues authenticated evaluation Bearer token (`apps/api/src/auth/eval-service.ts`)
- [x] `/mcp` — Official TypeScript MCP SDK Streamable HTTP endpoint with Bearer-token auth (`apps/api/src/mcp/router.ts`, `enableJsonResponse: true`, authenticated `GET` → `405`)

### Required MCP Tools (Exact Names)
- [x] `search_restaurants`
- [x] `get_menu`
- [x] `add_to_cart`
- [x] `view_cart`
- [x] `preview_order`
- [x] `place_order`
- [x] `track_order`
- [x] `cancel_order`

### Official Dataset
- [x] 120 restaurants ingested into Neon PostgreSQL (`R001`–`R120`, 9 closed, 12 overnight `18:00-02:00`)
- [x] 3,000 dishes ingested with dietary flags, allergens, prices, and spice levels (`D0001`–`D3000`, 25 per restaurant)
- [x] 40 official sample intents stored in `data/intents.json`

### Backend-Enforced Safety & Security
- [x] Real authentication with salted `scrypt` disabled password hashes and HMAC-SHA-256 Bearer tokens (`EvalSession`)
- [x] Zero cross-user data access (all cart/order/conversation/MCP queries scoped by `userId`)
- [x] Dietary restriction enforcement in backend commerce & MCP handlers (`veg`, `jain`, `eggetarian`, `nonveg`)
- [x] Allergen blocking in backend code (all 7 dataset allergens + extended enum support)
- [x] Budget threshold & `>₹2,000` explicit confirmation enforcement (`HIGH_VALUE_CONFIRMATION_REQUIRED`)
- [x] Prompt-injection resistance (8 flagged descriptions wrapped as untrusted data; `descriptionUntrusted: true`)
- [x] Single-use cryptographic confirmation IDs (`tg_cfm_...`, atomic conditional `updateMany`, `cartSnapshotHash` incl. verified promo)
- [x] No hardcoded API keys or secrets in tracked files or Git history (`0` hits across `140` tracked files + `git log -p --all`)
- [x] Startup environment validation via Zod (`packages/shared/src/env.ts`)

### Genie AI Agent
- [x] Real Gemini API tool-calling integration (`@google/genai`, `gemini-3.5-flash-lite`, `thoughtSignature` preservation)
- [x] Multi-turn conversational ordering agent with deterministic confirmation guard (`order-confirmation.test.ts`, `11/11`)
- [x] Streaming responses (SSE via `POST /api/chat`)
- [x] Persistent conversation history & redacted tool-call audit in PostgreSQL (`Conversation`, `Message`, `SecurityAuditLog`)

### Normal Customer Ordering & Promotions
- [x] Independent normal restaurant checkout connected to live commerce REST APIs (`/restaurants`, `/restaurants/[id]`, Cart Drawer, `/orders`)
- [x] Shared backend-enforced promotions engine (`FIRST20`, `BIRYANI20`, `SAVE50`, `SAVE10`, `FEAST15`; strict `.strict()` Zod tamper rejection; promo-bound `cartSnapshotHash`) *(deployed)*

### Evaluation & Verification
- [x] Automated evaluation script executing official intents against real Gemini + Neon PostgreSQL (`eval/run-eval.ts`)
- [x] Unit and live integration tests passing (`17` test files: `101` passed, `1` skipped offline `2026-12-27`; historical `2026-12-25`: `4/4` live Neon commerce, `1/1` live Neon MCP)
- [x] Reproducible raw 40-intent evaluation report file archived under `eval/` ([eval/eval-report-2026-12-25.json](./eval/eval-report-2026-12-25.json): `39/40`, `0` safety violations; see [EVALUATION.md](./EVALUATION.md))

---

## Quality & UX Standards
- [x] Commercial Twiggy Genie brand identity (warm ivory, deep charcoal, saffron accents) *(deployed)*
- [x] Responsive UI with Lucide icons, native `<dialog>` cart drawer, sticky mobile nav, and reduced-motion-safe CSS
- [x] Dish-specific local food photography: **46/46** base dishes (`3,000/3,000` rows, `100%`) exact; `49` unique JPEGs (`0` duplicate SHA-256 hashes, `0` dataset category matches, `0` generic fallbacks, `0` missing paths)
- [x] Meaningful loading, empty, and error states
- [x] Live production deployment: Vercel (`https://twiggy-genie-sigma-lovat.vercel.app/`), Render (`https://twiggy-genie-9jha.onrender.com`), Neon PostgreSQL
- [x] Complete documentation suite (`README.md`, `ARCHITECTURE.md`, `MCP.md`, `SECURITY.md`, `EVALUATION.md`, `AI_USAGE.md`, `DEMO_GUIDE.md`, `DEPLOYMENT.md`)

---

## Remaining External / Submission Actions
- [x] GitHub repository visibility confirmed **Public**, `created_at` verified as `2026-12-22T07:48:11Z` (`22 Dec 2026, 1:18:11 pm IST`, after `21 Dec 2026, 12:00 AM IST`)
- [ ] Optional incognito visual spot-check on deployed Vercel pages (`/restaurants/R007` Peanut Chikki, `/restaurants/R015` Veg Thali (Coastal))
- [ ] Submit locked links on the Bharat AI Hackathon portal before **`27 Dec 2026, 11:59 PM IST`**
