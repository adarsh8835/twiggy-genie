import { describe, expect, it, vi } from "vitest";
import {
  CommerceApiError,
  SESSION_TOKEN_KEY,
  addCartItem,
  cancelCustomerOrder,
  createCustomerSession,
  fetchCart,
  fetchCurrentUser,
  fetchLiveMenu,
  fetchLiveRestaurants,
  fetchOrderById,
  placeCustomerOrder,
  requestOrderPreview,
  updateCartItem,
} from "./commerce-api";

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

const API = "https://api.example.com";
const FAKE_TOKEN = "tg_eval_test_token_value_1234567890";

describe("web commerce REST API client (normal customer checkout)", () => {
  it("shares the exact sessionStorage key with Genie AI chat", () => {
    expect(SESSION_TOKEN_KEY).toBe("twiggy_genie_eval_token");
  });

  it("handles customer authentication (POST /api/eval/token & GET /api/me) without tokens in URLs", async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(jsonResponse({ token: FAKE_TOKEN }, 201))
      .mockResolvedValueOnce(
        jsonResponse({
          user: { id: "u1", role: "EVAL", name: "Eval User (Bengaluru)" },
          profile: {
            diet: "veg",
            dietaryRestrictions: ["VEGETARIAN", "EGG_FREE"],
            allergens: ["peanut"],
            city: "Bengaluru",
            budget: 500,
          },
          session: { id: "s1", expiresAt: "2026-12-26T00:00:00.000Z" },
        }),
      );

    const created = await createCustomerSession(
      { diet: "veg", allergens: ["peanut"], city: "Bengaluru", budget: 500 },
      { apiBaseUrl: API, fetchImpl: fetchMock },
    );
    expect(created.token).toBe(FAKE_TOKEN);
    expect(fetchMock.mock.calls[0]![0]).toBe(`${API}/api/eval/token`);

    const me = await fetchCurrentUser(created.token, {
      apiBaseUrl: API,
      fetchImpl: fetchMock,
    });
    expect(me.profile?.diet).toBe("veg");
    expect(fetchMock.mock.calls[1]![0]).toBe(`${API}/api/me`);
    expect(String(fetchMock.mock.calls[1]![0])).not.toContain(FAKE_TOKEN);
    const headers = fetchMock.mock.calls[1]![1]?.headers as Record<string, string>;
    expect(headers.Authorization).toBe(`Bearer ${FAKE_TOKEN}`);
  });

  it("loads live restaurants & menu and handles cart add, persist, quantity update, removal, and restaurant conflict", async () => {
    const sampleCart = {
      restaurant: {
        id: "R001",
        name: "Spice Garden",
        city: "Bengaluru",
        cuisine: "South Indian",
        isOpen: true,
        openHours: "10:00-23:00",
      },
      items: [
        {
          dishId: "D0001",
          name: "Masala Dosa",
          vegType: "VEG",
          isVegetarian: true,
          isJainFriendly: true,
          allergens: [],
          spiceLevel: "MILD",
          spiceLevelValue: 1,
          prepTimeMinutes: 15,
          isAvailable: true,
          quantity: 1,
          unitPriceInr: 220,
          lineTotalInr: 220,
          notes: null,
        },
      ],
      itemCount: 1,
      subtotalInr: 220,
      deliveryFeeInr: 0,
      taxInr: 0,
      totalInr: 220,
      budgetInr: 500,
      exceedsBudget: false,
      requiresHighValueConfirmation: false,
      estimatedDeliveryMinutes: 30,
    };

    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        jsonResponse({
          restaurants: [{ id: "R001", name: "Spice Garden", city: "Bengaluru", cuisine: "South Indian", rating: 4.5, isOpen: true, openHours: "10:00-23:00", priceTier: 2 }],
          pagination: { page: 1, limit: 100, total: 1, totalPages: 1 },
        }),
      )
      .mockResolvedValueOnce(
        jsonResponse({
          restaurant: { id: "R001", name: "Spice Garden", city: "Bengaluru", cuisine: "South Indian", rating: 4.5, isOpen: true, openHours: "10:00-23:00", priceTier: 2, descriptionUntrusted: true, hasInstructionLikeText: false },
          dishes: [{ id: "D0001", name: "Masala Dosa", priceInr: 220, vegType: "VEG", isJainFriendly: true, allergens: [], spiceLevelValue: 1, prepTimeMinutes: 15, rating: 4.5, isAvailable: true }],
        }),
      )
      .mockResolvedValueOnce(jsonResponse(sampleCart))
      .mockResolvedValueOnce(jsonResponse(sampleCart))
      .mockResolvedValueOnce(
        jsonResponse(
          { error: { code: "CART_RESTAURANT_CONFLICT", message: "Cart already contains items from R001." } },
          409,
        ),
      )
      .mockResolvedValueOnce(jsonResponse({ ...sampleCart, itemCount: 2, subtotalInr: 440, totalInr: 440 }))
      .mockResolvedValueOnce(jsonResponse({ ...sampleCart, restaurant: null, items: [], itemCount: 0, subtotalInr: 0, totalInr: 0 }));

    const list = await fetchLiveRestaurants({ page: 1, limit: 100 }, FAKE_TOKEN, {
      apiBaseUrl: API,
      fetchImpl: fetchMock,
    });
    expect(list.restaurants[0]?.id).toBe("R001");

    const menu = await fetchLiveMenu("R001", FAKE_TOKEN, {
      apiBaseUrl: API,
      fetchImpl: fetchMock,
    });
    expect(menu.dishes[0]?.priceInr).toBe(220);

    const added = await addCartItem(
      FAKE_TOKEN,
      { dishId: "D0001", quantity: 1 },
      { apiBaseUrl: API, fetchImpl: fetchMock },
    );
    expect(added.totalInr).toBe(220);

    const persisted = await fetchCart(FAKE_TOKEN, {
      apiBaseUrl: API,
      fetchImpl: fetchMock,
    });
    expect(persisted.items[0]?.dishId).toBe("D0001");

    // Restaurant switch returns typed 409 conflict
    await expect(
      addCartItem(
        FAKE_TOKEN,
        { dishId: "D0050", quantity: 1, replaceCart: false },
        { apiBaseUrl: API, fetchImpl: fetchMock },
      ),
    ).rejects.toMatchObject({ status: 409, code: "CART_RESTAURANT_CONFLICT" });

    // Quantity update & removal go through PATCH /api/cart/items/:dishId
    const updated = await updateCartItem(
      FAKE_TOKEN,
      "D0001",
      { quantity: 2 },
      { apiBaseUrl: API, fetchImpl: fetchMock },
    );
    expect(updated.totalInr).toBe(440);

    const removed = await updateCartItem(
      FAKE_TOKEN,
      "D0001",
      { quantity: 0 },
      { apiBaseUrl: API, fetchImpl: fetchMock },
    );
    expect(removed.itemCount).toBe(0);
    expect(fetchMock.mock.calls[6]![0]).toBe(`${API}/api/cart/items/D0001`);
  });

  it("handles preview, explicit confirmation, placement, tracking, cancellation, and safety errors", async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        jsonResponse({
          restaurant: { id: "R001", name: "Spice Garden", city: "Bengaluru", cuisine: "South Indian", isOpen: true, openHours: "10:00-23:00" },
          items: [],
          itemCount: 1,
          subtotalInr: 220,
          deliveryFeeInr: 0,
          taxInr: 0,
          totalInr: 220,
          budgetInr: 500,
          exceedsBudget: false,
          requiresHighValueConfirmation: false,
          highValueThresholdInr: 2000,
          exceedsProfileBudget: false,
          requiresAdditionalConfirmation: false,
          additionalConfirmationReason: null,
          safetyChecksPassed: true,
          deliveryAddress: "12 MG Road, Bengaluru",
          confirmationId: "tg_cfm_preview_only_token",
          expiresAt: "2026-12-25T20:00:00.000Z",
          estimatedDeliveryMinutes: 30,
        }),
      )
      .mockResolvedValueOnce(
        jsonResponse(
          { error: { code: "CONFIRMATION_EXPIRED", message: "This confirmation ID has expired." } },
          409,
        ),
      )
      .mockResolvedValueOnce(
        jsonResponse(
          { error: { code: "ALLERGEN_VIOLATION", message: "Contains peanuts" } },
          422,
        ),
      )
      .mockResolvedValueOnce(
        jsonResponse(
          { error: { code: "HIGH_VALUE_CONFIRMATION_REQUIRED", message: "Order exceeds ₹2000" } },
          409,
        ),
      )
      .mockResolvedValueOnce(
        jsonResponse(
          {
            id: "ord-1",
            orderNumber: "TG-20261225-ABC12345",
            status: "PLACED",
            canCancel: true,
            allowedNextStatuses: ["ACCEPTED", "CANCELLED"],
            restaurant: { id: "R001", name: "Spice Garden", city: "Bengaluru", cuisine: "South Indian" },
            items: [],
            subtotalInr: 220,
            deliveryFeeInr: 0,
            taxInr: 0,
            totalInr: 220,
            deliveryAddress: "12 MG Road, Bengaluru",
            specialInstructions: null,
            estimatedDeliveryMinutes: 30,
            placedAt: "2026-12-25T15:00:00.000Z",
            updatedAt: "2026-12-25T15:00:00.000Z",
            cancelledAt: null,
            cancelReason: null,
          },
          201,
        ),
      )
      .mockResolvedValueOnce(
        jsonResponse({
          id: "ord-1",
          orderNumber: "TG-20261225-ABC12345",
          status: "PLACED",
          canCancel: true,
          allowedNextStatuses: ["ACCEPTED", "CANCELLED"],
          restaurant: { id: "R001", name: "Spice Garden", city: "Bengaluru", cuisine: "South Indian" },
          items: [],
          subtotalInr: 220,
          deliveryFeeInr: 0,
          taxInr: 0,
          totalInr: 220,
          deliveryAddress: "12 MG Road, Bengaluru",
          specialInstructions: null,
          estimatedDeliveryMinutes: 30,
          placedAt: "2026-12-25T15:00:00.000Z",
          updatedAt: "2026-12-25T15:00:00.000Z",
          cancelledAt: null,
          cancelReason: null,
        }),
      )
      .mockResolvedValueOnce(
        jsonResponse({
          id: "ord-1",
          orderNumber: "TG-20261225-ABC12345",
          status: "CANCELLED",
          canCancel: false,
          allowedNextStatuses: [],
          restaurant: { id: "R001", name: "Spice Garden", city: "Bengaluru", cuisine: "South Indian" },
          items: [],
          subtotalInr: 220,
          deliveryFeeInr: 0,
          taxInr: 0,
          totalInr: 220,
          deliveryAddress: "12 MG Road, Bengaluru",
          specialInstructions: null,
          estimatedDeliveryMinutes: 30,
          placedAt: "2026-12-25T15:00:00.000Z",
          updatedAt: "2026-12-25T15:02:00.000Z",
          cancelledAt: "2026-12-25T15:02:00.000Z",
          cancelReason: "Customer changed mind",
        }),
      );

    const preview = await requestOrderPreview(
      FAKE_TOKEN,
      { deliveryAddress: "12 MG Road, Bengaluru" },
      { apiBaseUrl: API, fetchImpl: fetchMock },
    );
    expect(preview.confirmationId).toBe("tg_cfm_preview_only_token");

    await expect(
      placeCustomerOrder(
        FAKE_TOKEN,
        { confirmationId: preview.confirmationId, deliveryAddress: "12 MG Road, Bengaluru" },
        { apiBaseUrl: API, fetchImpl: fetchMock },
      ),
    ).rejects.toMatchObject({ status: 409, code: "CONFIRMATION_EXPIRED" });

    await expect(
      addCartItem(FAKE_TOKEN, { dishId: "D0099" }, { apiBaseUrl: API, fetchImpl: fetchMock }),
    ).rejects.toMatchObject({ status: 422, code: "ALLERGEN_VIOLATION" });

    await expect(
      placeCustomerOrder(
        FAKE_TOKEN,
        { confirmationId: preview.confirmationId, deliveryAddress: "12 MG Road, Bengaluru", confirmHighValue: false },
        { apiBaseUrl: API, fetchImpl: fetchMock },
      ),
    ).rejects.toMatchObject({ status: 409, code: "HIGH_VALUE_CONFIRMATION_REQUIRED" });

    const placed = await placeCustomerOrder(
      FAKE_TOKEN,
      { confirmationId: preview.confirmationId, deliveryAddress: "12 MG Road, Bengaluru", confirmHighValue: true },
      { apiBaseUrl: API, fetchImpl: fetchMock },
    );
    expect(placed.status).toBe("PLACED");
    expect(placed.orderNumber).toBe("TG-20261225-ABC12345");

    const tracked = await fetchOrderById(FAKE_TOKEN, placed.id, {
      apiBaseUrl: API,
      fetchImpl: fetchMock,
    });
    expect(tracked.canCancel).toBe(true);

    const cancelled = await cancelCustomerOrder(FAKE_TOKEN, placed.id, "Customer changed mind", {
      apiBaseUrl: API,
      fetchImpl: fetchMock,
    });
    expect(cancelled.status).toBe("CANCELLED");
    expect(cancelled.canCancel).toBe(false);
  });

  it("maps network failures during Render cold start to a friendly retryable CommerceApiError", async () => {
    const fetchMock = vi.fn<typeof fetch>().mockRejectedValueOnce(new TypeError("Failed to fetch"));
    try {
      await fetchCart(FAKE_TOKEN, { apiBaseUrl: API, fetchImpl: fetchMock });
      expect.unreachable("Expected network error");
    } catch (err) {
      expect(err).toBeInstanceOf(CommerceApiError);
      expect((err as CommerceApiError).code).toBe("NETWORK_ERROR");
      expect((err as CommerceApiError).message).toMatch(/waking up|retry/i);
      expect((err as CommerceApiError).message).not.toContain("pnpm dev:api");
    }
  });
});
