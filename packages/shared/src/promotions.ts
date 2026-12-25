export type PromotionType = "PERCENT" | "FLAT" | "FREE_DELIVERY";

export interface PromotionDefinition {
  code: string;
  title: string;
  shortLabel: string;
  description: string;
  type: PromotionType;
  /** Percentage (1-100) for PERCENT, INR amount for FLAT, 0 for FREE_DELIVERY */
  value: number;
  minOrderInr: number;
  /** Maximum INR discount cap (null means no separate cap beyond subtotal/fee) */
  maxDiscountInr: number | null;
  /** ISO UTC start timestamp (inclusive) */
  validFrom: string;
  /** ISO UTC end timestamp (inclusive) */
  validUntil: string;
  /** Optional cuisine restriction (case-insensitive match against restaurant.cuisine) */
  cuisines?: readonly string[];
  /** Optional restaurant ID allowlist */
  restaurantIds?: readonly string[];
  /** Eligible only when customer has 0 non-cancelled prior orders */
  firstOrderOnly?: boolean;
  /** Whether this promo may be previewed directly on individual catalog dish cards */
  showOnDishCards: boolean;
}

export const PROMOTIONS: readonly PromotionDefinition[] = [
  {
    code: "FIRST20",
    title: "20% off your first order",
    shortLabel: "20% OFF",
    description: "Save 20% up to ₹120 on your very first order of ₹249 or more.",
    type: "PERCENT",
    value: 20,
    minOrderInr: 249,
    maxDiscountInr: 120,
    validFrom: "2026-01-01T00:00:00Z",
    validUntil: "2027-12-31T23:59:59Z",
    firstOrderOnly: true,
    showOnDishCards: false,
  },
  {
    code: "BIRYANI20",
    title: "20% off Biryani feasts",
    shortLabel: "20% OFF",
    description: "Enjoy 20% off up to ₹100 on Biryani kitchens when your subtotal is ₹299+.",
    type: "PERCENT",
    value: 20,
    minOrderInr: 299,
    maxDiscountInr: 100,
    validFrom: "2026-01-01T00:00:00Z",
    validUntil: "2027-12-31T23:59:59Z",
    cuisines: ["Biryani"],
    showOnDishCards: true,
  },
  {
    code: "SAVE50",
    title: "Flat ₹50 off",
    shortLabel: "₹50 OFF",
    description: "Instant ₹50 savings on any open restaurant order of ₹299 or more.",
    type: "FLAT",
    value: 50,
    minOrderInr: 299,
    maxDiscountInr: 50,
    validFrom: "2026-01-01T00:00:00Z",
    validUntil: "2027-12-31T23:59:59Z",
    showOnDishCards: true,
  },
  {
    code: "SAVE10",
    title: "10% off everyday meals",
    shortLabel: "10% OFF",
    description: "Save 10% up to ₹75 on any order of ₹149 or more across all open kitchens.",
    type: "PERCENT",
    value: 10,
    minOrderInr: 149,
    maxDiscountInr: 75,
    validFrom: "2026-01-01T00:00:00Z",
    validUntil: "2027-12-31T23:59:59Z",
    showOnDishCards: true,
  },
  {
    code: "FEAST15",
    title: "15% off family feasts",
    shortLabel: "15% OFF",
    description: "Save 15% up to ₹200 when ordering ₹599 or more from any open restaurant.",
    type: "PERCENT",
    value: 15,
    minOrderInr: 599,
    maxDiscountInr: 200,
    validFrom: "2026-01-01T00:00:00Z",
    validUntil: "2027-12-31T23:59:59Z",
    showOnDishCards: true,
  },
];

export function normalizePromoCode(code: string | null | undefined): string | null {
  if (!code) return null;
  const normalized = code.trim().toUpperCase();
  return normalized.length > 0 ? normalized : null;
}

export function findPromotionByCode(code: string | null | undefined): PromotionDefinition | null {
  const normalized = normalizePromoCode(code);
  if (!normalized) return null;
  return PROMOTIONS.find((p) => p.code === normalized) ?? null;
}

export interface PromotionEvaluationInput {
  code: string;
  subtotalInr: number;
  deliveryFeeInr: number;
  restaurantId?: string | null;
  restaurantCuisine?: string | null;
  priorOrderCount?: number;
  now?: Date;
}

export type PromotionRejectionCode =
  | "PROMO_NOT_FOUND"
  | "PROMO_NOT_STARTED"
  | "PROMO_EXPIRED"
  | "PROMO_MIN_ORDER_NOT_MET"
  | "PROMO_CUISINE_INELIGIBLE"
  | "PROMO_RESTAURANT_INELIGIBLE"
  | "PROMO_FIRST_ORDER_ONLY"
  | "PROMO_NO_DISCOUNT";

export interface PromotionEvaluationResult {
  eligible: boolean;
  code: string;
  promotion: PromotionDefinition | null;
  discountInr: number;
  /** Discount applied specifically to food subtotal */
  subtotalDiscountInr: number;
  /** Discount applied specifically to delivery fee */
  deliveryDiscountInr: number;
  reasonCode: PromotionRejectionCode | null;
  reason: string | null;
}

function rejectPromo(
  code: string,
  promotion: PromotionDefinition | null,
  reasonCode: PromotionRejectionCode,
  reason: string,
): PromotionEvaluationResult {
  return {
    eligible: false,
    code,
    promotion,
    discountInr: 0,
    subtotalDiscountInr: 0,
    deliveryDiscountInr: 0,
    reasonCode,
    reason,
  };
}

/**
 * Deterministic, pure server/client shared promotion evaluator.
 * Always floors percentage discounts to whole INR and caps them so total
 * payable can never go negative or exceed the configured maximum discount.
 */
export function evaluatePromotion(input: PromotionEvaluationInput): PromotionEvaluationResult {
  const normalized = normalizePromoCode(input.code);
  if (!normalized) {
    return rejectPromo("", null, "PROMO_NOT_FOUND", "Please enter a valid promo code.");
  }

  const promo = findPromotionByCode(normalized);
  if (!promo) {
    return rejectPromo(normalized, null, "PROMO_NOT_FOUND", `Promo code "${normalized}" is not valid.`);
  }

  const currentMs = (input.now ?? new Date()).getTime();
  const validFromMs = Date.parse(promo.validFrom);
  const validUntilMs = Date.parse(promo.validUntil);
  if (currentMs < validFromMs) {
    return rejectPromo(
      promo.code,
      promo,
      "PROMO_NOT_STARTED",
      `Offer ${promo.code} is not active yet.`,
    );
  }
  if (currentMs > validUntilMs) {
    return rejectPromo(
      promo.code,
      promo,
      "PROMO_EXPIRED",
      `Offer ${promo.code} has expired.`,
    );
  }

  const subtotal = Math.max(0, Math.round(input.subtotalInr));
  const deliveryFee = Math.max(0, Math.round(input.deliveryFeeInr));

  if (promo.firstOrderOnly && (input.priorOrderCount ?? 0) > 0) {
    return rejectPromo(
      promo.code,
      promo,
      "PROMO_FIRST_ORDER_ONLY",
      `${promo.code} is valid on your first order only.`,
    );
  }

  if (promo.restaurantIds && promo.restaurantIds.length > 0) {
    if (!input.restaurantId || !promo.restaurantIds.includes(input.restaurantId)) {
      return rejectPromo(
        promo.code,
        promo,
        "PROMO_RESTAURANT_INELIGIBLE",
        `${promo.code} is not valid at this restaurant.`,
      );
    }
  }

  if (promo.cuisines && promo.cuisines.length > 0) {
    const restCuisine = (input.restaurantCuisine ?? "").trim().toLowerCase();
    const matched = promo.cuisines.some((c) => c.trim().toLowerCase() === restCuisine);
    if (!matched) {
      return rejectPromo(
        promo.code,
        promo,
        "PROMO_CUISINE_INELIGIBLE",
        `${promo.code} is valid on ${promo.cuisines.join(", ")} restaurants only.`,
      );
    }
  }

  if (subtotal < promo.minOrderInr) {
    const shortBy = promo.minOrderInr - subtotal;
    return rejectPromo(
      promo.code,
      promo,
      "PROMO_MIN_ORDER_NOT_MET",
      `Add ₹${shortBy} more to use ${promo.code} (minimum order ₹${promo.minOrderInr}).`,
    );
  }

  let subtotalDiscountInr = 0;
  let deliveryDiscountInr = 0;

  if (promo.type === "PERCENT") {
    let raw = Math.floor((subtotal * promo.value) / 100);
    if (promo.maxDiscountInr !== null) {
      raw = Math.min(raw, promo.maxDiscountInr);
    }
    subtotalDiscountInr = Math.max(0, Math.min(raw, subtotal));
  } else if (promo.type === "FLAT") {
    let raw = Math.round(promo.value);
    if (promo.maxDiscountInr !== null) {
      raw = Math.min(raw, promo.maxDiscountInr);
    }
    subtotalDiscountInr = Math.max(0, Math.min(raw, subtotal));
  } else if (promo.type === "FREE_DELIVERY") {
    deliveryDiscountInr = deliveryFee;
  }

  const discountInr = subtotalDiscountInr + deliveryDiscountInr;
  if (discountInr <= 0) {
    return rejectPromo(
      promo.code,
      promo,
      "PROMO_NO_DISCOUNT",
      `${promo.code} does not reduce the payable total for this order.`,
    );
  }

  return {
    eligible: true,
    code: promo.code,
    promotion: promo,
    discountInr,
    subtotalDiscountInr,
    deliveryDiscountInr,
    reasonCode: null,
    reason: null,
  };
}

export interface DishOfferPreview {
  originalPriceInr: number;
  discountedPriceInr: number;
  discountInr: number;
  discountPercent: number;
  promoCode: string;
  badgeLabel: string;
}

/**
 * Computes the best universally redeemable offer (excluding first-order-only promos)
 * for a single dish card using the exact same backend evaluation logic.
 * Returns null if no promotion can actually be redeemed for this dish price alone.
 */
export function getBestDishOfferPreview(params: {
  priceInr: number;
  restaurantId?: string | null;
  restaurantCuisine?: string | null;
  now?: Date;
}): DishOfferPreview | null {
  const originalPriceInr = Math.max(0, Math.round(params.priceInr));
  let best: { result: PromotionEvaluationResult; promo: PromotionDefinition } | null = null;

  for (const promo of PROMOTIONS) {
    if (!promo.showOnDishCards || promo.firstOrderOnly) continue;
    const result = evaluatePromotion({
      code: promo.code,
      subtotalInr: originalPriceInr,
      deliveryFeeInr: 0,
      restaurantId: params.restaurantId,
      restaurantCuisine: params.restaurantCuisine,
      now: params.now,
    });
    if (!result.eligible || result.discountInr <= 0) continue;
    if (!best || result.discountInr > best.result.discountInr) {
      best = { result, promo };
    }
  }

  if (!best) return null;

  const discountedPriceInr = Math.max(0, originalPriceInr - best.result.discountInr);
  const discountPercent =
    originalPriceInr > 0
      ? Math.round((best.result.discountInr / originalPriceInr) * 100)
      : 0;

  return {
    originalPriceInr,
    discountedPriceInr,
    discountInr: best.result.discountInr,
    discountPercent,
    promoCode: best.promo.code,
    badgeLabel:
      best.promo.type === "PERCENT"
        ? `${best.promo.value}% OFF`
        : `₹${best.result.discountInr} OFF`,
  };
}
