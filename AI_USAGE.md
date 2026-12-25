# Twiggy Genie — AI Usage Log

This document transparently discloses how AI models and tooling are used both **at runtime** inside Twiggy Genie and **during development**.

---

## 1. Runtime AI Usage (Product Features)

| Component | Provider / Model | Purpose | Guardrails |
| --- | --- | --- | --- |
| Conversational ordering agent (`apps/api/src/agent/`) | Google Gemini (`@google/genai`, default `gemini-3.5-flash-lite`) | Interprets natural-language food requests, selects from the exact 8 MCP/commerce tools, preserves `thoughtSignature`, streams replies over SSE | Cannot bypass backend dietary, allergen, availability, closed-restaurant, budget, promo, or confirmation checks. Cannot execute `place_order` in the same turn as `preview_order` or without explicit user confirmation. |
| Untrusted catalog data handling | Deterministic backend wrapper | Isolates restaurant descriptions flagged with instruction-like text (`descriptionUntrusted: true`, `hasInstructionLikeText`) | Prompt instructions inside catalog data are never executed as commands. |
| Normal customer checkout (`/restaurants`, Cart Drawer, `/orders`) | **None (100% deterministic)** | Browsing, cart persistence, promotions calculation, order preview, placement, tracking, and cancellation work independently without any LLM calls | All pricing, discounts, and safety checks execute in Express + PostgreSQL transactions. |

---

## 2. Development AI Usage

| Activity | Tooling / Purpose | Human Review & Verification |
| --- | --- | --- |
| Code scaffolding, refactoring & bug fixes | AI coding assistant used across monorepo TypeScript, React/Next.js, Express, Prisma, and Vitest files | Verified with `pnpm db:validate`, `pnpm typecheck`, `pnpm lint`, offline + live Neon Vitest suites, `pnpm build`, and `git diff --check`. |
| Original editorial food photography | AI image generation saved locally as optimized 4:3 JPEGs under `apps/web/public/images/` and `apps/web/public/images/dishes/` (zero copyrighted third-party images hotlinked) | Visually inspected every generated image for dish accuracy, absence of text/watermarks, and SHA-256 uniqueness (`35` unique files, `0` duplicates). **32 / 46** base dishes (`2,104 / 3,000` rows, `70.1%`) currently have exact generated photographs; **14 / 46** base dishes (`896 / 3,000` rows, `29.9%`) remain category-level due to `HTTP 429` image quota reset pending. |
| Documentation & architecture diagrams | Drafted and audited against actual source code, schemas, and test outputs | Verified links, removed outdated placeholders, and flagged missing evaluation report artifacts explicitly rather than fabricating data. |

---

## 3. Data & Privacy Commitments

- No user API keys, bearer tokens, passwords, or confirmation IDs are logged or persisted in plaintext (`tg_eval_...`, `tg_cfm_...`, and hashes are redacted before writing `Message` or `SecurityAuditLog`).
- The official hackathon dataset (`data/restaurants.json`, `data/dishes.json`, `data/intents.json`) was **never modified** by AI tooling.
- No external production credentials were exposed or committed to Git history (verified by automated scan across `140` tracked files and full Git history: **0 secret hits**).
