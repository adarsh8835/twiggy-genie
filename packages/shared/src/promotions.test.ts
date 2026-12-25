import { describe, expect, it } from "vitest";
import {
  PROMOTIONS,
  evaluatePromotion,
  getBestDishOfferPreview,
  placeOrderRequestSchema,
  previewOrderRequestSchema,
} from "./index.js";

const VALID_DATE = new Date("2026-12-25T12:00:00Z");

describe("Promotions engine", () => {
  it("calculates flat discounts accurately when minimum order is met", () => {
    const ok = evaluatePromotion({
      code: "SAVE50",
      subtotalInr: 299,
      deliveryFeeInr: 0,
      now: VALID_DATE,
    });
    expect(ok.eligible).toBe(true);
    expect(ok.discountInr).toBe(50);

    const tooLow = evaluatePromotion({
      code: "save50",
      subtotalInr: 298,
      deliveryFeeInr: 0,
      now: VALID_DATE,
    });
    expect(tooLow.eligible).toBe(false);
    expect(tooLow.reasonCode).toBe("PROMO_MIN_ORDER_NOT_MET");
    expect(tooLow.discountInr).toBe(0);
  });

  it("floors percentage discounts to whole INR and enforces maximum discount caps", () => {
    // 10% of 149 = 14.9 -> floored to 14
    const floored = evaluatePromotion({
      code: "SAVE10",
      subtotalInr: 149,
      deliveryFeeInr: 0,
      now: VALID_DATE,
    });
    expect(floored.eligible).toBe(true);
    expect(floored.discountInr).toBe(14);

    // 15% of 2000 = 300 -> capped at 200
    const capped = evaluatePromotion({
      code: "FEAST15",
      subtotalInr: 2000,
      deliveryFeeInr: 0,
      now: VALID_DATE,
    });
    expect(capped.eligible).toBe(true);
    expect(capped.discountInr).toBe(200);
  });

  it("enforces first-order-only eligibility strictly", () => {
    const first = evaluatePromotion({
      code: "FIRST20",
      subtotalInr: 300,
      deliveryFeeInr: 0,
      priorOrderCount: 0,
      now: VALID_DATE,
    });
    expect(first.eligible).toBe(true);
    expect(first.discountInr).toBe(60);

    const repeat = evaluatePromotion({
      code: "FIRST20",
      subtotalInr: 300,
      deliveryFeeInr: 0,
      priorOrderCount: 1,
      now: VALID_DATE,
    });
    expect(repeat.eligible).toBe(false);
    expect(repeat.reasonCode).toBe("PROMO_FIRST_ORDER_ONLY");
    expect(repeat.discountInr).toBe(0);
  });

  it("enforces cuisine restriction for BIRYANI20", () => {
    const biryani = evaluatePromotion({
      code: "BIRYANI20",
      subtotalInr: 341,
      deliveryFeeInr: 0,
      restaurantCuisine: "Biryani",
      now: VALID_DATE,
    });
    expect(biryani.eligible).toBe(true);
    expect(biryani.discountInr).toBe(68);

    const nonBiryani = evaluatePromotion({
      code: "BIRYANI20",
      subtotalInr: 341,
      deliveryFeeInr: 0,
      restaurantCuisine: "South Indian",
      now: VALID_DATE,
    });
    expect(nonBiryani.eligible).toBe(false);
    expect(nonBiryani.reasonCode).toBe("PROMO_CUISINE_INELIGIBLE");
  });

  it("rejects unknown, expired, and not-yet-started promo codes", () => {
    const unknown = evaluatePromotion({
      code: "FAKE999",
      subtotalInr: 500,
      deliveryFeeInr: 0,
      now: VALID_DATE,
    });
    expect(unknown.eligible).toBe(false);
    expect(unknown.reasonCode).toBe("PROMO_NOT_FOUND");

    const beforeStart = evaluatePromotion({
      code: "SAVE50",
      subtotalInr: 500,
      deliveryFeeInr: 0,
      now: new Date("2025-01-01T00:00:00Z"),
    });
    expect(beforeStart.eligible).toBe(false);
    expect(beforeStart.reasonCode).toBe("PROMO_NOT_STARTED");

    const afterEnd = evaluatePromotion({
      code: "SAVE50",
      subtotalInr: 500,
      deliveryFeeInr: 0,
      now: new Date("2028-01-01T00:00:00Z"),
    });
    expect(afterEnd.eligible).toBe(false);
    expect(afterEnd.reasonCode).toBe("PROMO_EXPIRED");
  });

  it("keeps dish card offer previews identical to backend promo evaluation", () => {
    // Low-priced dish below all minimum order thresholds gets no fake discount
    expect(
      getBestDishOfferPreview({
        priceInr: 92,
        restaurantCuisine: "Street Food",
        now: VALID_DATE,
      }),
    ).toBeNull();

    // Biryani dish ₹341 qualifies for BIRYANI20 (20% off -> ₹68 off -> ₹273)
    const preview = getBestDishOfferPreview({
      priceInr: 341,
      restaurantCuisine: "Biryani",
      now: VALID_DATE,
    });
    expect(preview).not.toBeNull();
    expect(preview?.promoCode).toBe("BIRYANI20");
    expect(preview?.discountInr).toBe(68);
    expect(preview?.discountedPriceInr).toBe(273);

    const backendCheck = evaluatePromotion({
      code: preview!.promoCode,
      subtotalInr: 341,
      deliveryFeeInr: 0,
      restaurantCuisine: "Biryani",
      now: VALID_DATE,
    });
    expect(backendCheck.eligible).toBe(true);
    expect(backendCheck.discountInr).toBe(preview!.discountInr);
  });

  it("rejects arbitrary client-submitted discount amounts in strict Zod schemas", () => {
    expect(
      previewOrderRequestSchema.safeParse({ promoCode: "SAVE50", discountInr: 500 }).success,
    ).toBe(false);
    expect(
      placeOrderRequestSchema.safeParse({
        confirmationId: "tg_cfm_abc",
        deliveryAddress: "12 MG Road",
        promoCode: "SAVE50",
        discountAmount: 500,
      }).success,
    ).toBe(false);
    // Rejects stacking multiple promo codes in one order
    expect(previewOrderRequestSchema.safeParse({ promoCode: "SAVE50,FIRST20" }).success).toBe(
      false,
    );
    expect(previewOrderRequestSchema.safeParse({ promoCode: "SAVE50+SAVE10" }).success).toBe(
      false,
    );
    expect(
      previewOrderRequestSchema.safeParse({ promoCode: " save50 " }),
    ).toEqual({ success: true, data: { promoCode: "SAVE50" } });
    expect(PROMOTIONS).toHaveLength(5);
  });

  it("validates all 5 promotions against the current server timestamp and caps", () => {
    const now = new Date(); // Real current date/time
    const scenarios = [
      { code: "FIRST20", subtotal: 2000, cuisine: "North Indian", prior: 0, expected: 120 },
      { code: "BIRYANI20", subtotal: 1000, cuisine: "Biryani", prior: 2, expected: 100 },
      { code: "SAVE50", subtotal: 299, cuisine: "South Indian", prior: 3, expected: 50 },
      { code: "SAVE10", subtotal: 1200, cuisine: "Chinese", prior: 1, expected: 75 },
      { code: "FEAST15", subtotal: 2000, cuisine: "Seafood", prior: 4, expected: 200 },
    ];
    for (const s of scenarios) {
      const res = evaluatePromotion({
        code: s.code,
        subtotalInr: s.subtotal,
        deliveryFeeInr: 0,
        restaurantCuisine: s.cuisine,
        priorOrderCount: s.prior,
        now,
      });
      expect(res.eligible, `${s.code} should be eligible now`).toBe(true);
      expect(res.discountInr, `${s.code} cap check`).toBe(s.expected);
    }

    // Check exact boundary 1 INR below each min order
    for (const promo of PROMOTIONS) {
      const below = evaluatePromotion({
        code: promo.code,
        subtotalInr: promo.minOrderInr - 1,
        deliveryFeeInr: 0,
        restaurantCuisine: promo.cuisines?.[0] ?? "North Indian",
        priorOrderCount: 0,
        now,
      });
      expect(below.eligible).toBe(false);
      expect(below.reasonCode).toBe("PROMO_MIN_ORDER_NOT_MET");
    }
  });
});
