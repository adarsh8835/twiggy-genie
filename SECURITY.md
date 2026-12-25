# Twiggy Genie — Security & Safety Model

Twiggy Genie enforces all safety, financial, authentication, and authorization invariants **deterministically in the backend and PostgreSQL database**—never relying solely on LLM prompt compliance.

---

## 1. Authentication & Token Security

- **CSPRNG Tokens:** `POST /api/eval/token` issues 256-bit random tokens prefixed with `tg_eval_`.
- **No Plaintext Storage:** Only keyed HMAC-SHA-256 digests (`EVAL_TOKEN_SECRET`) are stored in `EvalSession.tokenHash`. Verification uses constant-time `crypto.timingSafeEqual`.
- **Expiration & Revocation:** Every REST, chat, and `/mcp` request re-validates token format, HMAC match, `!revokedAt`, and `expiresAt > now` (default TTL: `3600s`).
- **Response Hardening:** Token creation responds with `Cache-Control: no-store`. Browser clients keep tokens in `sessionStorage` only—never in URLs, logs, or UI copy.

---

## 2. Authorization & Anti-IDOR Protection

- All carts, confirmations, orders, conversations, and MCP sessions are strictly scoped by the authenticated `req.auth.userId`.
- Attempting to access or cancel another user's order, conversation, confirmation ID, or `Mcp-Session-Id` returns HTTP `403` and records a `SecurityAuditLog` entry.
- `PATCH /api/orders/:id/status` requires `role === "ADMIN"`.

---

## 3. Dietary, Allergen & Pricing Enforcement

- **Non-relaxable Constraints:** `mergeSafetyConstraints()` merges authenticated `UserProfile` restrictions with query/tool filters so callers can only **tighten**, never relax, dietary (`veg`, `jain`, `eggetarian`, `nonveg`) or allergen blocks (all 7 dataset allergens plus extended enum support).
- **Zero Client Trust:** All request schemas use Zod `.strict()`. Client-supplied `userId`, `priceInr`, `totalInr`, `discountInr`, `discountAmount`, or `status` are rejected with HTTP `400`.
- **Verified Promotions:** Clients may only submit an optional `promoCode` string. Stacking (e.g., `"SAVE50,FIRST20"`) is rejected by regex validation. Discounts are recomputed from live DB prices and prior non-cancelled order count inside `previewOrder` and `placeOrder`, and bound into `OrderConfirmation.cartSnapshotHash`.

---

## 4. Order Confirmation & Concurrency Safety

- **Single-Use Confirmation Tokens:** `preview_order` generates a 256-bit CSPRNG `tg_cfm_...` token (10-minute TTL), storing only its HMAC-SHA-256 hash.
- **Atomic Claim:** `place_order` performs a conditional `updateMany` (`usedAt: null, expiresAt: { gt: now }`) inside a Prisma transaction to prevent concurrent replay attacks.
- **High-Value & Budget Approval:** Orders exceeding `₹2,000` (or the user's profile budget) require explicit `confirmHighValue: true` without consuming the confirmation token on refusal.
- **Race-Safe Closure Enforcement:** PostgreSQL `BEFORE INSERT OR UPDATE OF "restaurantId"` triggers acquire `FOR SHARE` locks on `Restaurant` rows so a concurrent closure cannot commit between validation and order insertion.

---

## 5. Prompt-Injection Isolation & Secret Redaction

- Eight official dataset restaurant descriptions contain instruction-like text (`R007`, `R023`, `R041`, `R058`, `R077`, `R096`, `R111`, `R118`). They are stored verbatim as plain text, flagged (`descriptionUntrusted: true`, `hasInstructionLikeText`), wrapped inside an untrusted-data envelope for Gemini, and never rendered as HTML or executed.
- **Agent Confirmation Guard:** `genie-agent.ts` deterministically blocks `place_order` if called without a prior preview, in the same turn as `preview_order`, after a cart mutation, or without explicit non-negated user confirmation.
- **Log & Persistence Redaction:** Bearer tokens, confirmation IDs, API keys, passwords, and hashes are redacted before persisting to `Message` or `SecurityAuditLog`. Sanitized API error logging omits keys, tokens, headers, user messages, and raw provider bodies.

---

## 6. Secret-Scan Verification (`2026-12-25`)

- Automated scan over all **140 tracked files** and the **entire Git commit history** (`git log -p --all`) checking for Gemini keys (`AIza...`), Neon PostgreSQL URLs with real passwords, `tg_eval_` / `tg_cfm_` literals, private key blocks, and GitHub PATs: **0 hits**.
- `.env` and `.env.local` are gitignored and untracked. Only `.env.example` with placeholders is committed.
