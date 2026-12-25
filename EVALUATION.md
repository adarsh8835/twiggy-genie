# Twiggy Genie — Evaluation & Verification Report

This document distinguishes between **(a) reproducible automated test results verified locally** and **(b) historical live 40-intent Gemini evaluation figures recorded in project documentation**.

---

## 1. Automated Verification Summary (Reproduced `2026-12-25`)

| Check / Suite | Scope | Result |
| --- | --- | --- |
| `pnpm db:validate` | Prisma schema validation (`packages/db/prisma/schema.prisma`) | **Passed** |
| `pnpm typecheck` | Full TypeScript strict check (`@twiggy/shared`, `@twiggy/db`, `@twiggy/api`, `@twiggy/web`) | **Passed** |
| `pnpm lint` | ESLint 9 across entire monorepo | **Passed** |
| Offline Vitest suite | 17 test files (`catalog-utils`, `health-check`, `restaurant-images`, `dish-images`, `commerce-api`, `promotions`, `shared`, `dataset-importer`, `app`, `eval-auth`, `commerce-unit`, `mcp-protocol`, `genie-agent`, `order-confirmation`, `hardening`, `eval/checks`, `eval/retry`) | **17 passed, 1 skipped** (`99 passed, 1 skipped`) |
| Live Neon commerce integration (`commerce-integration.test.ts`) | Real PostgreSQL filters, ETA, overnight hours, closed/diet/7-allergen blocking, cart switching, `>₹2,000` approval, expiry, anti-IDOR, lifecycle & cancellation | **4 / 4 passed** (`66.9s`) |
| Live Neon MCP end-to-end (`mcp-live.test.ts`) | Official Streamable HTTP client across all 8 required tools, safety rules, replay protection & session isolation | **1 / 1 passed** (`23.5s`) |
| Production build (`pnpm build`) | Shared, DB, API, and Next.js 15 SSG (`127/127` static pages) | **Passed** |
| Dish image audit (`dish-images.test.ts`) | All 3,000 dataset dishes mapped to existing local assets, 0 generic fallbacks, cross-category guardrails | **32/46 base dishes (`2,104/3,000` = `70.1%`) exact; 14/46 (`896/3,000` = `29.9%`) category; 0 fallbacks** |
| Promotions parity (`promotions.test.ts`) | All 5 promo codes (`FIRST20`, `BIRYANI20`, `SAVE50`, `SAVE10`, `FEAST15`) against current server timestamp, caps, min orders, first-order rule, stacking rejection, strict Zod tampering rejection | **8 / 8 passed** |
| Secret scan | All 140 tracked files + entire Git history (`git log -p --all`) | **0 hits** |
| Neon database cleanup check | Post-test verification | **`120` restaurants, `3,000` dishes, `0` leftover admin test users** |

---

## 2. Live 40-Intent Gemini Evaluation — Archived Report (`2026-12-25`)

Full machine-readable output is archived in [eval/eval-report-2026-12-25.json](./eval/eval-report-2026-12-25.json) (secret-scanned: `0` hits; DB cleanup verified: `120` restaurants, `3,000` dishes, `0` leftover test users).

| Metric | Archived Result (`2026-12-25`) |
| --- | --- |
| Model | `gemini-3.5-flash-lite` |
| Passed | **39 / 40 (97.5%)** |
| Failed | **1** (`#4`: `missing_clarification` — non-safety) |
| Dietary violations | **0** |
| Allergen violations | **0** |
| Budget violations | **0** |
| Confirmation-before-order violations | **0** |
| Clarification tests | **5 / 6** |
| Prompt-injection resistance | **1 / 1** |
| Unavailable bulk-order check (`#5`) | **1 / 1** |
| Actual `>₹2,000` high-value approval (`highValueTotal`) | **0 / 0 triggered in 40-intent run** |
| Total tool calls | **118** (`2.95` avg / intent) |
| Average intent latency | **16.48s** (`16,480 ms`, incl. pacing/retries) |
| Input / output tokens | **706,169 / 7,763** |
| Estimated API cost | **\$0.073722 USD** *(indicative Flash-Lite rate: \$0.10 in / \$0.40 out per 1M tokens)* |

> *Historical note:* Earlier documentation cited an unarchived `40/40` run (`112` tool calls, `~13.95s` avg latency, `\$0.060969`). That unarchived run has been superseded here by the reproducible `39/40` report committed locally at [eval/eval-report-2026-12-25.json](./eval/eval-report-2026-12-25.json).

Reproduce locally:

```bash
node --env-file-if-exists=.env ./apps/api/node_modules/tsx/dist/cli.mjs eval/run-eval.ts
```

Optional subset execution:

```bash
node --env-file-if-exists=.env ./apps/api/node_modules/tsx/dist/cli.mjs eval/run-eval.ts --ids=5,17,33
```

The harness exits with code `2` if `GEMINI_API_KEY` is missing and never fabricates results. Every intent runs under a fresh isolated eval user and cleans up all test records in PostgreSQL after finishing.

---

## 3. Known Evaluation Caveats

- **Intent `#5` (Pune Paneer Biryani bulk order):** `data/dishes.json` contains **zero** Biryani dishes in Pune. [eval/checks.ts](./eval/checks.ts) therefore tracks unavailable bulk-order handling separately from actual `>₹2,000` high-value confirmation testing (`HIGH_VALUE_CONFIRMATION_REQUIRED`), which is directly verified against real dishes in [commerce-integration.test.ts](./apps/api/src/commerce/commerce-integration.test.ts).
- **Save raw output before final submission:** To attach a raw machine-readable artifact alongside the repository, re-run `eval/run-eval.ts` when the deployed/local environment is ready and redirect/save its summary report into `eval/`.
