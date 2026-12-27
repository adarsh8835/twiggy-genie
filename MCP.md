# Twiggy Genie — Remote MCP Server Specification

Twiggy Genie implements a **Remote Streamable HTTP MCP server** powered by the official `@modelcontextprotocol/sdk` (`StreamableHTTPServerTransport`), mounted at `/mcp` (configurable via `MCP_PATH`).

---

## 1. Endpoints & Transport Behavior

| Method | Path | Unauthenticated | Authenticated |
| --- | --- | --- | --- |
| `POST` | `/mcp` | `401 Unauthorized` | Handles JSON-RPC (`initialize`, `notifications/initialized`, `tools/list`, `tools/call`). Uses **`enableJsonResponse: true`** so edge proxies never stall on SSE streams. |
| `GET` | `/mcp` | `401 Unauthorized` | Returns **`405 Method Not Allowed`** with `Allow: POST, DELETE` to prevent idle SSE connections from blocking POST requests behind Render/Cloudflare proxies. |
| `DELETE` | `/mcp` | `401 Unauthorized` | Closes and removes the owned MCP session (`Mcp-Session-Id`). |

- **Local URL:** `http://localhost:4000/mcp`
- **Production URL:** `https://twiggy-genie-9jha.onrender.com/mcp` *(first request after idle sleep may wake up Render Free)*
- **API info & health pointers:** `GET /` returns safe service metadata linking to `/health` and `/mcp`; `GET /health` verifies live PostgreSQL connectivity. *(Confirmed read-only against production on `2026-12-27`: `GET /health` → `200 ok`, unauthenticated `GET /mcp` and `POST /mcp` → `401 MISSING_AUTH_TOKEN` — expected browser behavior, not a routing bug.)*
- **Session isolation:** Each `initialize` request creates a dedicated `McpServer` bound to the authenticated `userId` (`30 min` idle TTL, max `1,000` sessions/instance). Cross-user `Mcp-Session-Id` reuse returns `403` and logs a `SecurityAuditLog` event.

---

## 2. Obtaining an Evaluation Bearer Token

```bash
curl -X POST https://twiggy-genie-9jha.onrender.com/api/eval/token \
  -H "Content-Type: application/json" \
  -d '{
    "diet": "veg",
    "allergens": ["peanut"],
    "city": "Bengaluru",
    "budget": 500
  }'
```

Response (`201 Created`):

```json
{
  "token": "tg_eval_<opaque-256-bit-token>"
}
```

### Example MCP Client Configuration

```json
{
  "mcpServers": {
    "twiggy-genie": {
      "url": "https://twiggy-genie-9jha.onrender.com/mcp",
      "headers": {
        "Authorization": "Bearer <YOUR_EVAL_BEARER_TOKEN>"
      }
    }
  }
}
```

---

## 3. Exact Eight Required Tools

All tool names match `MCP_TOOL_NAMES` in [packages/shared/src/constants.ts](./packages/shared/src/constants.ts) and delegate directly to the same PostgreSQL commerce services used by the REST API and Genie AI chat. Strict `.strict()` Zod schemas forbid client-supplied `userId`, `priceInr`, `totalInr`, `discountInr`, or `status`.

| # | Tool Name | Purpose | Key Safety / Business Rules |
| --- | --- | --- | --- |
| 1 | `search_restaurants` | Search restaurants by city, cuisine, text query, open status, diet, Jain flag, allergens, budget, rating, and prep time | Returns Haversine ETA (or default `15 min` travel fallback), overnight IST hours, `descriptionUntrusted: true`, and `hasInstructionLikeText`. Profile restrictions cannot be weakened. |
| 2 | `get_menu` | Retrieve a restaurant's menu by official ID (`R001`–`R120`) | Enforces profile dietary and allergen exclusions server-side. |
| 3 | `add_to_cart` | Add or update a dish in the authenticated user's persistent cart | Blocks unavailable dishes, closed restaurants (`409 RESTAURANT_CLOSED`), diet/allergen conflicts (`422`), mixed-restaurant carts (`409 CART_RESTAURANT_CONFLICT` unless `replaceCart: true`), and invalid quantities (`1–20`). |
| 4 | `view_cart` | Return the user's cart with live DB-calculated totals | Recalculates subtotal, delivery fee, taxes, total, ETA, budget status, and `>₹2,000` high-value flag from live PostgreSQL rows. |
| 5 | `preview_order` | Validate cart and create a single-use preview confirmation | Issues 10-minute expiring CSPRNG `confirmationId` (`tg_cfm_...`), stored only as an HMAC-SHA-256 hash bound to `cartSnapshotHash` and `userId`. |
| 6 | `place_order` | Place an order atomically using a valid `confirmationId` | Verifies ownership, expiry, unused state, matching cart snapshot & live DB prices, `isOpen` (plus PostgreSQL `FOR SHARE` trigger), diet/allergens, and explicit `confirmHighValue: true` above `₹2,000` or budget. |
| 7 | `track_order` | Fetch order status, ETA, items snapshot, and receipt | Strict ownership check (anti-IDOR; `403` for other users). Derives `discountInr` deterministically from persisted totals. |
| 8 | `cancel_order` | Cancel an owned order if status permits | Allowed only in `PLACED`, `ACCEPTED`, or legacy `CONFIRMED`; rejected with `409 ORDER_CANNOT_BE_CANCELLED` once preparation starts. |

---

## 4. Source Files

- [apps/api/src/mcp/router.ts](./apps/api/src/mcp/router.ts) — Express Streamable HTTP session router & auth enforcement
- [apps/api/src/mcp/server.ts](./apps/api/src/mcp/server.ts) — `McpServer` tool registration
- [apps/api/src/mcp/tool-schemas.ts](./apps/api/src/mcp/tool-schemas.ts) — Strict Zod schemas for all 8 tools
- [apps/api/src/mcp/mcp-protocol.test.ts](./apps/api/src/mcp/mcp-protocol.test.ts) — Offline protocol & security tests (`401` unauth, `405` auth GET, JSON response, exact 8 tools, session isolation)
- [apps/api/src/mcp/mcp-live.test.ts](./apps/api/src/mcp/mcp-live.test.ts) — Live Neon PostgreSQL end-to-end test
