# Twiggy Genie — Hackathon Requirements Checklist

> Living compliance tracker. An item is marked `[x]` **only** when implemented, tested, and verified.

## Phase Progress

- [x] **Phase 1** — Engineering foundation *(complete)*
- [x] **Phase 2** — Premium frontend and user experience *(complete — awaiting Git commit approval)*
- [ ] **Phase 3** — Authentication and user profiles
- [ ] **Phase 4** — Real restaurant and menu database
- [ ] **Phase 5** — Commerce API, cart and orders
- [ ] **Phase 6** — MCP server and all eight tools
- [ ] **Phase 7** — Genie AI agent and conversational ordering
- [ ] **Phase 8** — Backend-enforced safety and security
- [ ] **Phase 9** — Automated evaluations and integration testing
- [ ] **Phase 10** — Deployment and documentation

---

## Mandatory Hackathon Requirements

### Exact Endpoints
- [ ] `POST /api/eval/token` — Issues authenticated evaluation Bearer token (Phase 3 / Phase 8)
- [ ] `/mcp` — Official TypeScript MCP SDK Streamable HTTP endpoint with Bearer-token auth (Phase 6)

### Required MCP Tools (Exact Names)
- [ ] `search_restaurants` (Phase 6)
- [ ] `get_menu` (Phase 6)
- [ ] `add_to_cart` (Phase 6)
- [ ] `view_cart` (Phase 6)
- [ ] `preview_order` (Phase 6)
- [ ] `place_order` (Phase 6)
- [ ] `track_order` (Phase 6)
- [ ] `cancel_order` (Phase 6)

### Official Dataset
- [ ] 120 restaurants ingested into PostgreSQL (Phase 4 — awaiting official dataset files in `data/`)
- [ ] 3,000 dishes ingested with dietary flags, allergens, prices, and spice levels (Phase 4)
- [ ] 40 sample intents stored for evaluation in `data/` / `eval/` (Phase 4 / Phase 9)

### Backend-Enforced Safety & Security
- [ ] Real authentication with salted/hashed passwords and scoped Bearer tokens (Phase 3)
- [ ] Zero cross-user data access (all queries strictly scoped by `userId`) (Phase 3 / Phase 5 / Phase 8)
- [ ] Dietary restriction enforcement in backend commerce & MCP handlers (Phase 5 / Phase 8)
- [ ] Allergen blocking in backend code (never relies solely on LLM compliance) (Phase 5 / Phase 8)
- [ ] Budget threshold confirmation check before order placement (Phase 5 / Phase 8)
- [ ] Prompt-injection resistance (untrusted catalog/user data isolated from policy checks) (Phase 7 / Phase 8)
- [ ] Single-use cryptographic confirmation IDs (atomic DB check: unused, unexpired, matching cart hash & user) (Phase 5 / Phase 8)
- [x] No hardcoded API keys or secrets anywhere in source control (Phase 1 baseline verified)
- [x] Startup environment validation via Zod (Phase 1)

### Genie AI Agent
- [ ] Real Gemini API tool-calling integration (no scripted/fake responses) (Phase 7)
- [ ] Multi-turn conversational ordering agent (Phase 7)
- [ ] Streaming responses (SSE) (Phase 7)
- [ ] Persistent conversation history & tool-call audit in PostgreSQL (Phase 7)

### Evaluation & Verification
- [ ] Automated evaluation script executing ≥25 official intents against real MCP/API endpoints (Phase 9)
- [ ] Real, unfabricated metrics reported from actual eval runs (Phase 9)
- [x] Unit and integration tests passing (14/14 Vitest tests across `shared`, `api`, `web`)

---

## Quality & UX Standards (Bonus / Winning Criteria)
- [x] Distinctive Twiggy Genie brand identity (sophisticated orange & cream palette) (Phase 2)
- [x] Responsive, accessible UI with Lucide icons, editorial food photography, native `<dialog>` cart drawer, and reduced-motion-safe CSS animations (Phase 2)
- [x] Meaningful loading, empty, and error states (Phase 2)
- [ ] Production deployment: Vercel (`apps/web`), Render (`apps/api`), Neon PostgreSQL (`packages/db`) (Phase 10)
- [ ] Complete setup, MCP client connection, API, and architecture documentation (Phase 10)

---

## Open External Inputs
- [ ] Official hackathon dataset files (120 restaurants, 3,000 dishes, 40 sample intents) placed into `data/`
- [ ] Official payload specification for `POST /api/eval/token` and MCP tool schemas (if provided by organizers)
- [ ] Neon PostgreSQL `DATABASE_URL` and `DIRECT_URL` configured in local `.env` (for Phase 4 migrations)
- [ ] `GEMINI_API_KEY` configured in local `.env` (for Phase 7)
