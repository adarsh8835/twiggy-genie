# Twiggy Genie — Demo & Evaluator Walkthrough

Use this guide to test both the **normal commercial ordering flow** and the **AI/MCP ordering flow** safely.

---

## Links

- **Live Website (Vercel):** https://twiggy-genie-sigma-lovat.vercel.app/
- **API Base URL (Render):** https://twiggy-genie-9jha.onrender.com
- **API Info (Root):** https://twiggy-genie-9jha.onrender.com/
- **Health Check:** https://twiggy-genie-9jha.onrender.com/health
- **Remote MCP Endpoint:** https://twiggy-genie-9jha.onrender.com/mcp
- **GitHub Repository:** https://github.com/adarsh8835/twiggy-genie

*(Note: On Render Free tier, the first request after idle periods may take up to ~60–90 seconds to wake up. The frontend status badge retries `/health` automatically.)*

---

## 1. Quick Start — Evaluator Token (No Hardcoded Passwords)

Twiggy Genie does **not** use shared hardcoded demo passwords. Generate an isolated evaluator account and bearer token in one request:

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

The API returns a single-use-shown opaque token (`tg_eval_...`) scoped to a fresh isolated user and dietary profile.

---

## 2. Normal Customer Checkout Flow (No AI Required)

1. Open `/` — inspect the hero, search bar, **Offers banner** (`FIRST20`, `BIRYANI20`, `SAVE50`, `SAVE10`, `FEAST15`), **Popular Cuisines**, **Trending Dishes** (with dish-matched photography & live offer-adjusted prices), **Featured Restaurants**, and **Popular Near You** city selector.
2. Click `/restaurants` — test search, city chips, cuisine chips, dietary filters (`Has Vegetarian`, `Has Jain-friendly`, `Has Egg options`), price tier, open-now toggle, and sort options.
3. Open any open restaurant (`/restaurants/[id]`) — test the sticky category bar (`All Dishes`, `Vegetarian`, `Jain-friendly`, `Egg`, `Non-veg`, `Spicy (4–5)`), allergen exclusion toggles, and click **Add** on a dish.
4. On first add, set your dietary profile in the **Cart Drawer** (calls `POST /api/eval/token` securely and stores the session token in `sessionStorage`).
5. Adjust quantities, optionally apply a real promo code (e.g., `SAVE50` on orders ₹299+ or `FIRST20` on your first order ₹249+), enter a delivery address, and click **Preview Order**.
6. Review the server-verified summary (subtotal, discount, free delivery, total, expiration time). **Do not click Confirm unless you intend to place a test order.**
7. Visit `/orders` to track an order number, view the itemized receipt (including derived discount), refresh live status, or cancel eligible orders.

---

## 3. Genie AI Conversational Flow (`/chat`)

1. Open `/chat` — shares your active dietary session from checkout (or creates a new one).
2. Try a suggested prompt, e.g. `"Find spicy vegetarian dishes under ₹300 that arrive fast"`.
3. Observe tool activity chips (`search_restaurants`, `get_menu`, `add_to_cart`, `preview_order`), matched restaurant cards, and the live **Order Preview** card.
4. Verify safety guardrails: asking for a non-veg dish as a `veg` user, a peanut dish when `peanut` is blocked, or ordering from a closed restaurant is blocked by the backend.
5. Verify explicit confirmation: Genie never places an order automatically after adding items; you must explicitly approve the preview (plus an additional checkbox above `₹2,000` or your budget).

---

## 4. Remote MCP Smoke Test

Connect any Streamable HTTP MCP client (see [MCP.md](./MCP.md)) using `Authorization: Bearer <YOUR_EVAL_TOKEN>`:
1. Verify `tools/list` returns the exact 8 tools (`search_restaurants`, `get_menu`, `add_to_cart`, `view_cart`, `preview_order`, `place_order`, `track_order`, `cancel_order`).
2. Call `search_restaurants` → `get_menu` → `add_to_cart` → `view_cart` → `preview_order`.
3. Verify unauthenticated `POST /mcp` returns `401`, and authenticated `GET /mcp` returns `405` with `Allow: POST, DELETE`.

---

## 5. Dish Image & Endpoint Smoke-Test Checklist

All **46 / 46** dataset base dishes (`3,000 / 3,000` rows) map to exact local photographs (`49` unique JPEGs, `0` duplicate SHA-256 hashes, `0` dataset fallbacks).

- [ ] `GET https://twiggy-genie-9jha.onrender.com/` returns `200` with `service: "Twiggy Genie API"`
- [ ] `GET https://twiggy-genie-9jha.onrender.com/health` returns `200` with `database: "connected"`
- [ ] Unauthenticated `GET /mcp` and `POST /mcp` return `401 MISSING_AUTH_TOKEN`
- [ ] `https://twiggy-genie-sigma-lovat.vercel.app/images/dishes/peanut-chikki.jpg` returns `200` (`image/jpeg`)
- [ ] `https://twiggy-genie-sigma-lovat.vercel.app/images/dishes/veg-thali-coastal.jpg` returns `200` (`image/jpeg`)
- [ ] `/restaurants/R007` renders **Peanut Chikki** with `/images/dishes/peanut-chikki.jpg`
- [ ] `/restaurants/R015` renders **Veg Thali (Coastal)** with `/images/dishes/veg-thali-coastal.jpg`
