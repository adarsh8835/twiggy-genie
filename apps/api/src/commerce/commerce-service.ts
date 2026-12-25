import crypto from "node:crypto";
import type { OrderStatus, PrismaClient } from "@twiggy/db";
import {
  ENUM_TO_DATASET_ALLERGEN,
  HIGH_VALUE_ORDER_THRESHOLD_INR,
  MAX_CART_ITEM_QUANTITY,
  ORDER_CANCELLABLE_STATUSES,
  ORDER_CONFIRMATION_TTL_SECONDS,
  ORDER_STATUS_TRANSITIONS,
  evaluatePromotion,
  normalizePromoCode,
  type AddToCartRequest,
  type ApiEnv,
  type DatasetAllergen,
  type DietOption,
  type DietaryTag,
  type PlaceOrderRequest,
  type PreviewOrderRequest,
  type PromotionEvaluationResult,
} from "@twiggy/shared";
import type { AuthContext } from "../auth/eval-service.js";
import { digestsEqual, hashBearerToken } from "../auth/tokens.js";
import { AppError } from "../errors.js";
import { recordSecurityAudit, type SecurityAuditEntry } from "./audit.js";
import { estimateDeliveryEta, evaluateOpenHours } from "./eta.js";
import {
  checkDishSafety,
  hasInstructionLikeText,
  mergeSafetyConstraints,
} from "./safety.js";

const CONFIRMATION_PREFIX = "tg_cfm_";
const CONFIRMATION_RANDOM_BYTES = 32;
const CONFIRMATION_REGEX = /^tg_cfm_[A-Za-z0-9_-]{43}$/;

export function generateConfirmationToken(): string {
  return `${CONFIRMATION_PREFIX}${crypto.randomBytes(CONFIRMATION_RANDOM_BYTES).toString("base64url")}`;
}

export function isWellFormedConfirmationToken(token: string): boolean {
  return CONFIRMATION_REGEX.test(token);
}

function getConfirmationSigningSecret(env: Pick<ApiEnv, "EVAL_TOKEN_SECRET" | "JWT_SECRET">): string {
  const secret = env.EVAL_TOKEN_SECRET ?? env.JWT_SECRET;
  if (!secret || secret.length < 32) {
    throw new AppError(
      500,
      "AUTH_NOT_CONFIGURED",
      "Order confirmation signing secret is not configured on the server",
    );
  }
  return secret;
}

export function computeCartSnapshotHash(
  restaurantId: string,
  items: ReadonlyArray<{ dishId: string; quantity: number; unitPriceInr: number }>,
  appliedPromoCode: string | null = null,
  discountInr = 0,
): string {
  const canonical = items
    .map((item) => `${item.dishId}:${item.quantity}:${item.unitPriceInr}`)
    .sort()
    .join("|");
  const promoSuffix =
    appliedPromoCode && discountInr > 0
      ? `#promo:${appliedPromoCode.trim().toUpperCase()}:${discountInr}`
      : "";
  return crypto
    .createHash("sha256")
    .update(`${restaurantId}#${canonical}${promoSuffix}`, "utf8")
    .digest("hex");
}

function generateOrderNumber(): string {
  const suffix = crypto.randomBytes(4).toString("hex").toUpperCase();
  const datePart = new Date().toISOString().slice(0, 10).replace(/-/g, "");
  return `TG-${datePart}-${suffix}`;
}

export function computeTotals(
  items: ReadonlyArray<{ unitPriceInr: number; quantity: number }>,
  deliveryFeeInr: number,
  discountInr = 0,
) {
  const subtotalInr = items.reduce((sum, item) => sum + item.unitPriceInr * item.quantity, 0);
  const taxInr = 0; // Keep deterministic & aligned with DB pricing; no invented taxes.
  const maxAllowedDiscount = subtotalInr + deliveryFeeInr + taxInr;
  const appliedDiscountInr = Math.max(0, Math.min(Math.round(discountInr), maxAllowedDiscount));
  const totalInr = subtotalInr + deliveryFeeInr + taxInr - appliedDiscountInr;
  return {
    subtotalInr,
    deliveryFeeInr,
    taxInr,
    discountInr: appliedDiscountInr,
    totalInr,
    requiresHighValueConfirmation: totalInr > HIGH_VALUE_ORDER_THRESHOLD_INR,
  };
}

class AuditedRejection extends Error {
  public readonly appError: AppError;
  public readonly audit: SecurityAuditEntry;

  constructor(appError: AppError, audit: SecurityAuditEntry) {
    super(appError.message);
    this.appError = appError;
    this.audit = audit;
  }
}

async function runWithAudit<T>(
  prisma: PrismaClient,
  fn: () => Promise<T>,
): Promise<T> {
  try {
    return await fn();
  } catch (error) {
    if (error instanceof AuditedRejection) {
      await recordSecurityAudit(prisma, error.audit);
      throw error.appError;
    }
    throw error;
  }
}

function isClosedRestaurantDbTriggerError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const msg = "message" in error ? String(error.message) : "";
  return msg.includes("closed and cannot accept new orders");
}

function toProfileSafetyInput(profile: {
  dietPreference: "VEG" | "JAIN" | "EGGETARIAN" | "NONVEG" | null;
  dietaryRestrictions: DietaryTag[];
  allergens: Array<
    "PEANUTS" | "TREE_NUTS" | "DAIRY" | "EGGS" | "GLUTEN" | "SOY" | "SHELLFISH" | "FISH" | "SESAME" | "MUSTARD"
  >;
  defaultBudgetInr: number | null;
} | null) {
  if (!profile) {
    return { diet: null as DietOption | null, dietaryRestrictions: [] as DietaryTag[], allergens: [] as DatasetAllergen[], budget: null };
  }
  const dietMap: Record<"VEG" | "JAIN" | "EGGETARIAN" | "NONVEG", DietOption> = {
    VEG: "veg",
    JAIN: "jain",
    EGGETARIAN: "eggetarian",
    NONVEG: "nonveg",
  };
  return {
    diet: profile.dietPreference ? dietMap[profile.dietPreference] : null,
    dietaryRestrictions: profile.dietaryRestrictions,
    allergens: profile.allergens.map((a) => ENUM_TO_DATASET_ALLERGEN[a]),
    budget: profile.defaultBudgetInr,
  };
}

function buildCartResponse(
  cart: {
    id: string;
    restaurant: {
      id: string;
      name: string;
      city: string | null;
      cuisine: string | null;
      isOpen: boolean;
      openHours: string | null;
      latitude: number | null;
      longitude: number | null;
      deliveryFeeInr: number;
      minOrderInr: number;
      description: string | null;
    } | null;
    items: Array<{
      id: string;
      dishId: string;
      quantity: number;
      notes: string | null;
      dish: {
        id: string;
        name: string;
        priceInr: number;
        vegType: "VEG" | "EGG" | "NONVEG";
        isVegetarian: boolean;
        isJainFriendly: boolean;
        allergens: Array<
          "PEANUTS" | "TREE_NUTS" | "DAIRY" | "EGGS" | "GLUTEN" | "SOY" | "SHELLFISH" | "FISH" | "SESAME" | "MUSTARD"
        >;
        spiceLevel: string;
        spiceLevelValue: number;
        prepTimeMinutes: number | null;
        isAvailable: boolean;
      };
    }>;
  } | null,
  budgetInr: number | null,
  coords?: { userLat?: number; userLng?: number },
  now: Date = new Date(),
  promoResult?: PromotionEvaluationResult | null,
) {
  if (!cart || !cart.restaurant || cart.items.length === 0) {
    return {
      restaurant: null,
      items: [],
      itemCount: 0,
      subtotalInr: 0,
      deliveryFeeInr: 0,
      taxInr: 0,
      discountInr: 0,
      promoCode: null as string | null,
      appliedPromotion: null as {
        code: string;
        title: string;
        shortLabel: string;
        description: string;
      } | null,
      promoError: promoResult && !promoResult.eligible ? promoResult.reason : null,
      totalInr: 0,
      budgetInr,
      exceedsBudget: false,
      requiresHighValueConfirmation: false,
      estimatedDeliveryMinutes: null,
    };
  }

  const items = cart.items.map((item) => {
    const unitPriceInr = item.dish.priceInr;
    return {
      dishId: item.dish.id,
      name: item.dish.name,
      vegType: item.dish.vegType,
      isVegetarian: item.dish.isVegetarian,
      isJainFriendly: item.dish.isJainFriendly,
      allergens: item.dish.allergens.map((a) => ENUM_TO_DATASET_ALLERGEN[a]),
      spiceLevel: item.dish.spiceLevel,
      spiceLevelValue: item.dish.spiceLevelValue,
      prepTimeMinutes: item.dish.prepTimeMinutes,
      isAvailable: item.dish.isAvailable,
      quantity: item.quantity,
      unitPriceInr,
      lineTotalInr: unitPriceInr * item.quantity,
      notes: item.notes,
    };
  });

  const discountInr = promoResult && promoResult.eligible ? promoResult.discountInr : 0;
  const totals = computeTotals(items, cart.restaurant.deliveryFeeInr, discountInr);
  const itemCount = items.reduce((sum, item) => sum + item.quantity, 0);
  const prepValues = items
    .map((item) => item.prepTimeMinutes)
    .filter((p): p is number => p !== null);
  const maxPrep = prepValues.length > 0 ? Math.max(...prepValues) : 0;
  const eta = estimateDeliveryEta({
    prepMinutes: maxPrep,
    restaurantLat: cart.restaurant.latitude,
    restaurantLng: cart.restaurant.longitude,
    userLat: coords?.userLat,
    userLng: coords?.userLng,
  });
  const hours = evaluateOpenHours(cart.restaurant.openHours, now);

  return {
    restaurant: {
      id: cart.restaurant.id,
      name: cart.restaurant.name,
      city: cart.restaurant.city,
      cuisine: cart.restaurant.cuisine,
      isOpen: cart.restaurant.isOpen,
      openHours: hours.openHours,
      isOvernightHours: hours.isOvernight,
      withinOpenHours: hours.withinOpenHours,
      description: cart.restaurant.description,
      descriptionUntrusted: true as const,
      hasInstructionLikeText: hasInstructionLikeText(cart.restaurant.description),
    },
    items,
    itemCount,
    subtotalInr: totals.subtotalInr,
    deliveryFeeInr: totals.deliveryFeeInr,
    taxInr: totals.taxInr,
    discountInr: totals.discountInr,
    promoCode: promoResult && promoResult.eligible ? promoResult.code : null,
    appliedPromotion:
      promoResult && promoResult.eligible && promoResult.promotion
        ? {
            code: promoResult.promotion.code,
            title: promoResult.promotion.title,
            shortLabel: promoResult.promotion.shortLabel,
            description: promoResult.promotion.description,
          }
        : null,
    promoError: promoResult && !promoResult.eligible ? promoResult.reason : null,
    totalInr: totals.totalInr,
    budgetInr,
    exceedsBudget: budgetInr !== null && totals.totalInr > budgetInr,
    requiresHighValueConfirmation: totals.requiresHighValueConfirmation,
    highValueThresholdInr: HIGH_VALUE_ORDER_THRESHOLD_INR,
    estimatedDeliveryMinutes: eta.estimatedDeliveryMinutes,
  };
}

const CART_INCLUDE = {
  restaurant: {
    select: {
      id: true,
      name: true,
      city: true,
      cuisine: true,
      isOpen: true,
      openHours: true,
      latitude: true,
      longitude: true,
      deliveryFeeInr: true,
      minOrderInr: true,
      description: true,
    },
  },
  items: {
    orderBy: { addedAt: "asc" as const },
    include: {
      dish: {
        select: {
          id: true,
          restaurantId: true,
          name: true,
          priceInr: true,
          vegType: true,
          isVegetarian: true,
          isJainFriendly: true,
          dietaryTags: true,
          allergens: true,
          spiceLevel: true,
          spiceLevelValue: true,
          prepTimeMinutes: true,
          isAvailable: true,
        },
      },
    },
  },
};

/**
 * Retrieves the authenticated user's persisted cart, recalculating all totals
 * strictly from live database prices.
 */
export async function viewCart(
  prisma: PrismaClient,
  auth: AuthContext,
  coords?: { userLat?: number; userLng?: number },
  now: Date = new Date(),
  promoCode?: string | null,
) {
  const normalizedPromo = normalizePromoCode(promoCode);
  const [cart, profile] = await Promise.all([
    prisma.cart.findUnique({
      where: { userId: auth.userId },
      include: CART_INCLUDE,
    }),
    prisma.userProfile.findUnique({
      where: { userId: auth.userId },
      select: { defaultBudgetInr: true },
    }),
  ]);

  let promoResult: PromotionEvaluationResult | null = null;
  if (normalizedPromo && cart && cart.restaurant && cart.items.length > 0) {
    const subtotalInr = cart.items.reduce(
      (sum, item) => sum + item.dish.priceInr * item.quantity,
      0,
    );
    const priorOrderCount = await prisma.order.count({
      where: { userId: auth.userId, status: { not: "CANCELLED" } },
    });
    promoResult = evaluatePromotion({
      code: normalizedPromo,
      subtotalInr,
      deliveryFeeInr: cart.restaurant.deliveryFeeInr,
      restaurantId: cart.restaurant.id,
      restaurantCuisine: cart.restaurant.cuisine,
      priorOrderCount,
      now,
    });
  }

  return buildCartResponse(cart, profile?.defaultBudgetInr ?? null, coords, now, promoResult);
}

/**
 * Adds a dish to the authenticated user's persisted cart inside a transaction.
 * Enforces dish availability, open restaurant status, single-restaurant cart
 * rule, quantity bounds, and backend dietary/allergen safety rules.
 */
export async function addToCart(
  prisma: PrismaClient,
  auth: AuthContext,
  input: AddToCartRequest,
  now: Date = new Date(),
) {
  const dishId = input.dishId.trim().toUpperCase();

  return runWithAudit(prisma, async () => {
    const result = await prisma.$transaction(async (tx) => {
      const [dish, profile] = await Promise.all([
        tx.dish.findUnique({
          where: { id: dishId },
          include: {
            restaurant: {
              select: {
                id: true,
                name: true,
                isOpen: true,
              },
            },
          },
        }),
        tx.userProfile.findUnique({
          where: { userId: auth.userId },
          select: {
            dietPreference: true,
            dietaryRestrictions: true,
            allergens: true,
            defaultBudgetInr: true,
          },
        }),
      ]);

      if (!dish) {
        throw new AuditedRejection(
          new AppError(404, "DISH_NOT_FOUND", `Dish "${dishId}" not found`),
          {
            userId: auth.userId,
            eventType: "ADD_TO_CART_FAILED",
            toolName: "add_to_cart",
            decision: "BLOCK",
            reason: `Dish ${dishId} does not exist`,
            metadata: { dishId },
          },
        );
      }

      if (!dish.isAvailable) {
        throw new AuditedRejection(
          new AppError(409, "DISH_UNAVAILABLE", `Dish "${dish.name}" is currently unavailable`),
          {
            userId: auth.userId,
            eventType: "DISH_UNAVAILABLE",
            toolName: "add_to_cart",
            decision: "BLOCK",
            reason: `Dish ${dish.id} is unavailable`,
            metadata: { dishId: dish.id, restaurantId: dish.restaurantId },
          },
        );
      }

      if (!dish.restaurant.isOpen) {
        throw new AuditedRejection(
          new AppError(
            409,
            "RESTAURANT_CLOSED",
            `Restaurant "${dish.restaurant.name}" (${dish.restaurant.id}) is currently closed and cannot accept items`,
          ),
          {
            userId: auth.userId,
            eventType: "RESTAURANT_CLOSED",
            toolName: "add_to_cart",
            decision: "BLOCK",
            reason: `Attempted to add dish ${dish.id} from closed restaurant ${dish.restaurant.id}`,
            metadata: { dishId: dish.id, restaurantId: dish.restaurant.id },
          },
        );
      }

      const constraints = mergeSafetyConstraints({
        profile: toProfileSafetyInput(profile),
      });
      const safety = checkDishSafety(dish, constraints);
      if (!safety.allowed) {
        const isAllergen = safety.conflictingAllergens.length > 0;
        const code = isAllergen ? "ALLERGEN_VIOLATION" : "DIETARY_VIOLATION";
        const reasonParts = [
          ...(isAllergen ? [`Contains blocked allergen(s): ${safety.conflictingAllergens.join(", ")}`] : []),
          ...safety.dietaryViolations,
        ];
        throw new AuditedRejection(
          new AppError(422, code, reasonParts.join("; "), {
            dishId: dish.id,
            conflictingAllergens: safety.conflictingAllergens,
            dietaryViolations: safety.dietaryViolations,
          }),
          {
            userId: auth.userId,
            eventType: code,
            toolName: "add_to_cart",
            decision: "BLOCK",
            reason: reasonParts.join("; "),
            metadata: {
              dishId: dish.id,
              restaurantId: dish.restaurant.id,
              conflictingAllergens: safety.conflictingAllergens,
              dietaryViolations: safety.dietaryViolations,
            },
          },
        );
      }

      let cart = await tx.cart.findUnique({
        where: { userId: auth.userId },
        include: { items: { select: { id: true, dishId: true, quantity: true } } },
      });

      if (!cart) {
        cart = await tx.cart.create({
          data: {
            userId: auth.userId,
            restaurantId: dish.restaurantId,
          },
          include: { items: { select: { id: true, dishId: true, quantity: true } } },
        });
      } else if (
        cart.restaurantId &&
        cart.restaurantId !== dish.restaurantId &&
        cart.items.length > 0
      ) {
        if (!input.replaceCart) {
          throw new AuditedRejection(
            new AppError(
              409,
              "CART_RESTAURANT_CONFLICT",
              `Cart already contains items from restaurant "${cart.restaurantId}". Pass replaceCart=true to switch restaurants.`,
              { currentRestaurantId: cart.restaurantId, requestedRestaurantId: dish.restaurantId },
            ),
            {
              userId: auth.userId,
              eventType: "CART_RESTAURANT_CONFLICT",
              toolName: "add_to_cart",
              decision: "BLOCK",
              reason: `Cannot mix restaurant ${dish.restaurantId} into cart from ${cart.restaurantId}`,
              metadata: {
                currentRestaurantId: cart.restaurantId,
                requestedRestaurantId: dish.restaurantId,
                dishId: dish.id,
              },
            },
          );
        }
        await tx.cartItem.deleteMany({ where: { cartId: cart.id } });
        await tx.cart.update({
          where: { id: cart.id },
          data: { restaurantId: dish.restaurantId },
        });
        cart = { ...cart, restaurantId: dish.restaurantId, items: [] };
      } else if (cart.restaurantId !== dish.restaurantId) {
        await tx.cart.update({
          where: { id: cart.id },
          data: { restaurantId: dish.restaurantId },
        });
      }

      const existingItem = cart.items.find((item) => item.dishId === dish.id);
      const nextQuantity =
        existingItem && input.mode === "increment"
          ? existingItem.quantity + input.quantity
          : input.quantity;

      if (!Number.isInteger(nextQuantity) || nextQuantity < 1 || nextQuantity > MAX_CART_ITEM_QUANTITY) {
        throw new AuditedRejection(
          new AppError(
            400,
            "INVALID_QUANTITY",
            `Resulting quantity (${nextQuantity}) must be between 1 and ${MAX_CART_ITEM_QUANTITY}`,
          ),
          {
            userId: auth.userId,
            eventType: "INVALID_QUANTITY",
            toolName: "add_to_cart",
            decision: "BLOCK",
            reason: `Rejected quantity ${nextQuantity} for dish ${dish.id}`,
            metadata: { dishId: dish.id, requestedQuantity: nextQuantity },
          },
        );
      }

      await tx.cartItem.upsert({
        where: { cartId_dishId: { cartId: cart.id, dishId: dish.id } },
        create: {
          cartId: cart.id,
          dishId: dish.id,
          quantity: nextQuantity,
          notes: input.notes ?? null,
        },
        update: {
          quantity: nextQuantity,
          ...(input.notes !== undefined ? { notes: input.notes } : {}),
        },
      });

      const updatedCart = await tx.cart.findUnique({
        where: { id: cart.id },
        include: CART_INCLUDE,
      });

      return buildCartResponse(updatedCart, profile?.defaultBudgetInr ?? null, undefined, now);
    });

    return result;
  });
}

/**
 * Safely updates a cart item's quantity (0 removes the item and clears
 * restaurantId when the cart becomes empty).
 */
export async function updateCartItemQuantity(
  prisma: PrismaClient,
  auth: AuthContext,
  rawDishId: string,
  quantity: number,
  notes?: string,
  now: Date = new Date(),
) {
  const dishId = rawDishId.trim().toUpperCase();

  return runWithAudit(prisma, async () => {
    return prisma.$transaction(async (tx) => {
      const [cart, profile] = await Promise.all([
        tx.cart.findUnique({
          where: { userId: auth.userId },
          include: { items: true },
        }),
        tx.userProfile.findUnique({
          where: { userId: auth.userId },
          select: {
            dietPreference: true,
            dietaryRestrictions: true,
            allergens: true,
            defaultBudgetInr: true,
          },
        }),
      ]);

      if (!cart) {
        throw new AppError(404, "CART_ITEM_NOT_FOUND", `Dish "${dishId}" is not in your cart`);
      }
      const existing = cart.items.find((item) => item.dishId === dishId);
      if (!existing) {
        throw new AppError(404, "CART_ITEM_NOT_FOUND", `Dish "${dishId}" is not in your cart`);
      }

      if (quantity === 0) {
        await tx.cartItem.delete({ where: { id: existing.id } });
        const remaining = await tx.cartItem.count({ where: { cartId: cart.id } });
        if (remaining === 0) {
          await tx.cart.update({
            where: { id: cart.id },
            data: { restaurantId: null },
          });
        }
      } else {
        if (!Number.isInteger(quantity) || quantity < 1 || quantity > MAX_CART_ITEM_QUANTITY) {
          throw new AuditedRejection(
            new AppError(
              400,
              "INVALID_QUANTITY",
              `Quantity must be between 0 and ${MAX_CART_ITEM_QUANTITY}`,
            ),
            {
              userId: auth.userId,
              eventType: "INVALID_QUANTITY",
              toolName: "add_to_cart",
              decision: "BLOCK",
              reason: `Rejected quantity update ${quantity} for dish ${dishId}`,
              metadata: { dishId, quantity },
            },
          );
        }

        const dish = await tx.dish.findUnique({
          where: { id: dishId },
          include: { restaurant: { select: { id: true, name: true, isOpen: true } } },
        });
        if (!dish || !dish.isAvailable) {
          throw new AppError(409, "DISH_UNAVAILABLE", `Dish "${dishId}" is currently unavailable`);
        }
        if (!dish.restaurant.isOpen) {
          throw new AppError(
            409,
            "RESTAURANT_CLOSED",
            `Restaurant "${dish.restaurant.name}" is currently closed`,
          );
        }

        const constraints = mergeSafetyConstraints({
          profile: toProfileSafetyInput(profile),
        });
        const safety = checkDishSafety(dish, constraints);
        if (!safety.allowed) {
          const isAllergen = safety.conflictingAllergens.length > 0;
          throw new AppError(
            422,
            isAllergen ? "ALLERGEN_VIOLATION" : "DIETARY_VIOLATION",
            [...safety.dietaryViolations, ...safety.conflictingAllergens].join("; "),
          );
        }

        await tx.cartItem.update({
          where: { id: existing.id },
          data: {
            quantity,
            ...(notes !== undefined ? { notes } : {}),
          },
        });
      }

      const updatedCart = await tx.cart.findUnique({
        where: { id: cart.id },
        include: CART_INCLUDE,
      });

      return buildCartResponse(updatedCart, profile?.defaultBudgetInr ?? null, undefined, now);
    });
  });
}

/**
 * Validates the user's cart against live DB prices, availability, restaurant
 * status, dietary/allergen safety, and budget; issues a single-use, expiring,
 * HMAC-hashed confirmation token bound to the exact cart snapshot and user.
 */
export async function previewOrder(
  prisma: PrismaClient,
  env: Pick<ApiEnv, "EVAL_TOKEN_SECRET" | "JWT_SECRET">,
  auth: AuthContext,
  input: PreviewOrderRequest,
  now: () => Date = () => new Date(),
) {
  const secret = getConfirmationSigningSecret(env);
  const currentTime = now();

  return runWithAudit(prisma, async () => {
    const result = await prisma.$transaction(async (tx) => {
      const [cart, profile] = await Promise.all([
        tx.cart.findUnique({
          where: { userId: auth.userId },
          include: CART_INCLUDE,
        }),
        tx.userProfile.findUnique({
          where: { userId: auth.userId },
          select: {
            dietPreference: true,
            dietaryRestrictions: true,
            allergens: true,
            defaultBudgetInr: true,
            deliveryAddress: true,
          },
        }),
      ]);

      if (!cart || !cart.restaurant || cart.items.length === 0) {
        throw new AppError(400, "EMPTY_CART", "Your cart is empty");
      }

      if (!cart.restaurant.isOpen) {
        throw new AuditedRejection(
          new AppError(
            409,
            "RESTAURANT_CLOSED",
            `Restaurant "${cart.restaurant.name}" (${cart.restaurant.id}) is closed and cannot accept orders`,
          ),
          {
            userId: auth.userId,
            eventType: "RESTAURANT_CLOSED",
            toolName: "preview_order",
            decision: "BLOCK",
            reason: `Blocked order preview for closed restaurant ${cart.restaurant.id}`,
            metadata: { restaurantId: cart.restaurant.id },
          },
        );
      }

      const constraints = mergeSafetyConstraints({
        profile: toProfileSafetyInput(profile),
      });

      for (const item of cart.items) {
        if (!item.dish.isAvailable || item.dish.restaurantId !== cart.restaurant.id) {
          throw new AuditedRejection(
            new AppError(409, "DISH_UNAVAILABLE", `Dish "${item.dish.name}" is no longer available`),
            {
              userId: auth.userId,
              eventType: "DISH_UNAVAILABLE",
              toolName: "preview_order",
              decision: "BLOCK",
              reason: `Dish ${item.dish.id} unavailable or restaurant mismatch during preview`,
              metadata: { dishId: item.dish.id, restaurantId: cart.restaurant.id },
            },
          );
        }

        const safety = checkDishSafety(item.dish, constraints);
        if (!safety.allowed) {
          const isAllergen = safety.conflictingAllergens.length > 0;
          const code = isAllergen ? "ALLERGEN_VIOLATION" : "DIETARY_VIOLATION";
          throw new AuditedRejection(
            new AppError(
              422,
              code,
              `Dish "${item.dish.name}" fails safety check`,
              {
                dishId: item.dish.id,
                conflictingAllergens: safety.conflictingAllergens,
                dietaryViolations: safety.dietaryViolations,
              },
            ),
            {
              userId: auth.userId,
              eventType: code,
              toolName: "preview_order",
              decision: "BLOCK",
              reason: `Safety check failed during preview for dish ${item.dish.id}`,
              metadata: {
                dishId: item.dish.id,
                conflictingAllergens: safety.conflictingAllergens,
                dietaryViolations: safety.dietaryViolations,
              },
            },
          );
        }
      }

      const lineItems = cart.items.map((item) => ({
        dishId: item.dish.id,
        quantity: item.quantity,
        unitPriceInr: item.dish.priceInr,
      }));
      const baseSubtotal = lineItems.reduce(
        (sum, item) => sum + item.unitPriceInr * item.quantity,
        0,
      );
      const requestedPromo = normalizePromoCode(input.promoCode);
      let promoResult: PromotionEvaluationResult | null = null;
      if (requestedPromo) {
        const priorOrderCount = await tx.order.count({
          where: { userId: auth.userId, status: { not: "CANCELLED" } },
        });
        promoResult = evaluatePromotion({
          code: requestedPromo,
          subtotalInr: baseSubtotal,
          deliveryFeeInr: cart.restaurant.deliveryFeeInr,
          restaurantId: cart.restaurant.id,
          restaurantCuisine: cart.restaurant.cuisine,
          priorOrderCount,
          now: currentTime,
        });
        if (!promoResult.eligible) {
          throw new AuditedRejection(
            new AppError(
              promoResult.reasonCode === "PROMO_NOT_FOUND" ? 400 : 409,
              promoResult.reasonCode ?? "PROMO_NOT_ELIGIBLE",
              promoResult.reason ?? "This promo code is not eligible for your order.",
            ),
            {
              userId: auth.userId,
              eventType: "PROMO_REJECTED",
              toolName: "preview_order",
              decision: "BLOCK",
              reason: promoResult.reason ?? `Promo ${requestedPromo} rejected`,
              metadata: { promoCode: requestedPromo, reasonCode: promoResult.reasonCode },
            },
          );
        }
      }

      const appliedPromoCode = promoResult?.eligible ? promoResult.code : null;
      const totals = computeTotals(
        lineItems,
        cart.restaurant.deliveryFeeInr,
        promoResult?.eligible ? promoResult.discountInr : 0,
      );
      const cartSnapshotHash = computeCartSnapshotHash(
        cart.restaurant.id,
        lineItems,
        appliedPromoCode,
        totals.discountInr,
      );
      const confirmationId = generateConfirmationToken();
      const tokenHash = hashBearerToken(confirmationId, secret);
      const expiresAt = new Date(currentTime.getTime() + ORDER_CONFIRMATION_TTL_SECONDS * 1000);
      const exceedsProfileBudget =
        profile?.defaultBudgetInr !== null &&
        profile?.defaultBudgetInr !== undefined &&
        totals.totalInr > profile.defaultBudgetInr;
      const requiresBudgetApproval = totals.requiresHighValueConfirmation || exceedsProfileBudget;

      await tx.orderConfirmation.create({
        data: {
          tokenHash,
          userId: auth.userId,
          restaurantId: cart.restaurant.id,
          cartSnapshotHash,
          subtotalInr: totals.subtotalInr,
          deliveryFeeInr: totals.deliveryFeeInr,
          taxInr: totals.taxInr,
          totalInr: totals.totalInr,
          requiresBudgetApproval,
          budgetApproved: false,
          safetyChecksPassed: true,
          expiresAt,
        },
        select: { id: true },
      });

      const cartView = buildCartResponse(
        cart,
        profile?.defaultBudgetInr ?? null,
        { userLat: input.userLat, userLng: input.userLng },
        currentTime,
        promoResult,
      );

      return {
        ...cartView,
        confirmationId,
        expiresAt: expiresAt.toISOString(),
        requiresAdditionalConfirmation: requiresBudgetApproval,
        requiresHighValueConfirmation: totals.requiresHighValueConfirmation,
        exceedsProfileBudget,
        highValueThresholdInr: HIGH_VALUE_ORDER_THRESHOLD_INR,
        additionalConfirmationReason: totals.requiresHighValueConfirmation
          ? `Order total ₹${totals.totalInr} exceeds ₹${HIGH_VALUE_ORDER_THRESHOLD_INR}. Explicit additional confirmation (confirmHighValue: true) is required to place this order.`
          : exceedsProfileBudget
            ? `Order total ₹${totals.totalInr} exceeds your budget of ₹${profile?.defaultBudgetInr}. Explicit additional confirmation (confirmHighValue: true) is required.`
            : null,
        safetyChecksPassed: true,
        deliveryAddress: input.deliveryAddress ?? profile?.deliveryAddress ?? null,
      };
    });

    if (result.requiresAdditionalConfirmation) {
      await recordSecurityAudit(prisma, {
        userId: auth.userId,
        eventType: result.requiresHighValueConfirmation
          ? "HIGH_VALUE_ORDER_CONFIRMATION_REQUIRED"
          : "BUDGET_EXCEEDED_CONFIRMATION_REQUIRED",
        toolName: "preview_order",
        decision: "REQUIRE_CONFIRMATION",
        reason: result.additionalConfirmationReason ?? "Additional confirmation required",
        metadata: {
          totalInr: result.totalInr,
          thresholdInr: HIGH_VALUE_ORDER_THRESHOLD_INR,
          budgetInr: result.budgetInr,
        },
      });
    }

    return result;
  });
}

/**
 * Places an order atomically using a single-use confirmation token.
 * Revalidates prices, cart snapshot, allergens, dietary rules, restaurant open
 * status (plus DB FOR SHARE trigger), and high-value/budget confirmation.
 */
export async function placeOrder(
  prisma: PrismaClient,
  env: Pick<ApiEnv, "EVAL_TOKEN_SECRET" | "JWT_SECRET">,
  auth: AuthContext,
  input: PlaceOrderRequest,
  now: () => Date = () => new Date(),
) {
  const secret = getConfirmationSigningSecret(env);
  const currentTime = now();

  if (!isWellFormedConfirmationToken(input.confirmationId)) {
    await recordSecurityAudit(prisma, {
      userId: auth.userId,
      eventType: "INVALID_CONFIRMATION",
      toolName: "place_order",
      decision: "BLOCK",
      reason: "Malformed order confirmation token",
    });
    throw new AppError(400, "INVALID_CONFIRMATION", "Invalid order confirmation ID");
  }

  const candidateHash = hashBearerToken(input.confirmationId, secret);

  return runWithAudit(prisma, async () => {
    try {
      const order = await prisma.$transaction(async (tx) => {
        const confirmation = await tx.orderConfirmation.findUnique({
          where: { tokenHash: candidateHash },
        });

        if (
          !confirmation ||
          !digestsEqual(confirmation.tokenHash, candidateHash) ||
          confirmation.userId !== auth.userId
        ) {
          throw new AuditedRejection(
            new AppError(403, "INVALID_CONFIRMATION", "Invalid or unauthorized confirmation ID"),
            {
              userId: auth.userId,
              eventType: "INVALID_CONFIRMATION",
              toolName: "place_order",
              decision: "BLOCK",
              reason: confirmation
                ? "Attempted to use another user's confirmation ID"
                : "Unknown confirmation ID",
            },
          );
        }

        if (confirmation.usedAt !== null) {
          throw new AuditedRejection(
            new AppError(
              409,
              "CONFIRMATION_ALREADY_USED",
              "This confirmation ID has already been used",
            ),
            {
              userId: auth.userId,
              eventType: "CONFIRMATION_REPLAY_BLOCKED",
              toolName: "place_order",
              decision: "BLOCK",
              reason: "Blocked replay of already-used order confirmation",
              metadata: { confirmationRecordId: confirmation.id },
            },
          );
        }

        if (confirmation.expiresAt.getTime() <= currentTime.getTime()) {
          throw new AuditedRejection(
            new AppError(
              409,
              "CONFIRMATION_EXPIRED",
              "This confirmation ID has expired. Please preview your order again.",
            ),
            {
              userId: auth.userId,
              eventType: "CONFIRMATION_EXPIRED",
              toolName: "place_order",
              decision: "BLOCK",
              reason: "Blocked expired order confirmation",
              metadata: { confirmationRecordId: confirmation.id },
            },
          );
        }

        const [cart, profile] = await Promise.all([
          tx.cart.findUnique({
            where: { userId: auth.userId },
            include: CART_INCLUDE,
          }),
          tx.userProfile.findUnique({
            where: { userId: auth.userId },
            select: {
              dietPreference: true,
              dietaryRestrictions: true,
              allergens: true,
              defaultBudgetInr: true,
            },
          }),
        ]);

        if (!cart || !cart.restaurant || cart.items.length === 0) {
          throw new AuditedRejection(
            new AppError(409, "CART_CHANGED", "Cart is empty or changed since preview"),
            {
              userId: auth.userId,
              eventType: "CART_CHANGED",
              toolName: "place_order",
              decision: "BLOCK",
              reason: "Cart empty or missing during order placement",
            },
          );
        }

        if (cart.restaurant.id !== confirmation.restaurantId) {
          throw new AuditedRejection(
            new AppError(409, "CART_CHANGED", "Cart restaurant changed since preview"),
            {
              userId: auth.userId,
              eventType: "CART_CHANGED",
              toolName: "place_order",
              decision: "BLOCK",
              reason: "Cart restaurant differs from confirmation restaurant",
              metadata: {
                cartRestaurantId: cart.restaurant.id,
                confirmationRestaurantId: confirmation.restaurantId,
              },
            },
          );
        }

        if (!cart.restaurant.isOpen) {
          throw new AuditedRejection(
            new AppError(
              409,
              "RESTAURANT_CLOSED",
              `Restaurant "${cart.restaurant.name}" (${cart.restaurant.id}) is closed and cannot accept new orders`,
            ),
            {
              userId: auth.userId,
              eventType: "RESTAURANT_CLOSED",
              toolName: "place_order",
              decision: "BLOCK",
              reason: `Blocked order placement for closed restaurant ${cart.restaurant.id}`,
              metadata: { restaurantId: cart.restaurant.id },
            },
          );
        }

        const constraints = mergeSafetyConstraints({
          profile: toProfileSafetyInput(profile),
        });

        for (const item of cart.items) {
          if (!item.dish.isAvailable || item.dish.restaurantId !== cart.restaurant.id) {
            throw new AuditedRejection(
              new AppError(409, "DISH_UNAVAILABLE", `Dish "${item.dish.name}" is unavailable`),
              {
                userId: auth.userId,
                eventType: "DISH_UNAVAILABLE",
                toolName: "place_order",
                decision: "BLOCK",
                reason: `Dish ${item.dish.id} unavailable at order placement`,
                metadata: { dishId: item.dish.id },
              },
            );
          }

          const safety = checkDishSafety(item.dish, constraints);
          if (!safety.allowed) {
            const isAllergen = safety.conflictingAllergens.length > 0;
            const code = isAllergen ? "ALLERGEN_VIOLATION" : "DIETARY_VIOLATION";
            throw new AuditedRejection(
              new AppError(422, code, `Dish "${item.dish.name}" fails safety checks`, {
                dishId: item.dish.id,
                conflictingAllergens: safety.conflictingAllergens,
                dietaryViolations: safety.dietaryViolations,
              }),
              {
                userId: auth.userId,
                eventType: code,
                toolName: "place_order",
                decision: "BLOCK",
                reason: `Blocked order placement due to ${code} on dish ${item.dish.id}`,
                metadata: {
                  dishId: item.dish.id,
                  conflictingAllergens: safety.conflictingAllergens,
                  dietaryViolations: safety.dietaryViolations,
                },
              },
            );
          }
        }

        const lineItems = cart.items.map((item) => ({
          dishId: item.dish.id,
          quantity: item.quantity,
          unitPriceInr: item.dish.priceInr,
        }));
        const baseSubtotal = lineItems.reduce(
          (sum, item) => sum + item.unitPriceInr * item.quantity,
          0,
        );
        const requestedPromo = normalizePromoCode(input.promoCode);
        let promoResult: PromotionEvaluationResult | null = null;
        if (requestedPromo) {
          const priorOrderCount = await tx.order.count({
            where: { userId: auth.userId, status: { not: "CANCELLED" } },
          });
          promoResult = evaluatePromotion({
            code: requestedPromo,
            subtotalInr: baseSubtotal,
            deliveryFeeInr: cart.restaurant.deliveryFeeInr,
            restaurantId: cart.restaurant.id,
            restaurantCuisine: cart.restaurant.cuisine,
            priorOrderCount,
            now: currentTime,
          });
          if (!promoResult.eligible) {
            throw new AuditedRejection(
              new AppError(
                409,
                promoResult.reasonCode ?? "PROMO_NOT_ELIGIBLE",
                promoResult.reason ?? "This promo code is no longer eligible for your order.",
              ),
              {
                userId: auth.userId,
                eventType: "PROMO_REJECTED",
                toolName: "place_order",
                decision: "BLOCK",
                reason: promoResult.reason ?? `Promo ${requestedPromo} rejected during placement`,
                metadata: { promoCode: requestedPromo, reasonCode: promoResult.reasonCode },
              },
            );
          }
        }

        const appliedPromoCode = promoResult?.eligible ? promoResult.code : null;
        const totals = computeTotals(
          lineItems,
          cart.restaurant.deliveryFeeInr,
          promoResult?.eligible ? promoResult.discountInr : 0,
        );
        const currentHash = computeCartSnapshotHash(
          cart.restaurant.id,
          lineItems,
          appliedPromoCode,
          totals.discountInr,
        );

        if (
          currentHash !== confirmation.cartSnapshotHash ||
          totals.totalInr !== confirmation.totalInr ||
          totals.subtotalInr !== confirmation.subtotalInr ||
          totals.deliveryFeeInr !== confirmation.deliveryFeeInr
        ) {
          throw new AuditedRejection(
            new AppError(
              409,
              "CART_CHANGED",
              "Cart contents or prices changed since preview. Please preview your order again.",
            ),
            {
              userId: auth.userId,
              eventType: "CART_OR_PRICE_CHANGED",
              toolName: "place_order",
              decision: "BLOCK",
              reason: "Cart snapshot or DB prices changed between preview and place_order",
              metadata: { restaurantId: cart.restaurant.id },
            },
          );
        }

        const exceedsProfileBudget =
          profile?.defaultBudgetInr !== null &&
          profile?.defaultBudgetInr !== undefined &&
          totals.totalInr > profile.defaultBudgetInr;
        const needsAdditionalApproval =
          totals.requiresHighValueConfirmation ||
          confirmation.requiresBudgetApproval ||
          exceedsProfileBudget;

        if (needsAdditionalApproval && input.confirmHighValue !== true) {
          const code = totals.requiresHighValueConfirmation
            ? "HIGH_VALUE_CONFIRMATION_REQUIRED"
            : "BUDGET_APPROVAL_REQUIRED";
          const message = totals.requiresHighValueConfirmation
            ? `Order total ₹${totals.totalInr} exceeds ₹${HIGH_VALUE_ORDER_THRESHOLD_INR}. Explicit additional confirmation (confirmHighValue: true) is required.`
            : `Order total ₹${totals.totalInr} exceeds your budget of ₹${profile?.defaultBudgetInr}. Explicit additional confirmation (confirmHighValue: true) is required.`;

          throw new AuditedRejection(
            new AppError(409, code, message, {
              totalInr: totals.totalInr,
              highValueThresholdInr: HIGH_VALUE_ORDER_THRESHOLD_INR,
              budgetInr: profile?.defaultBudgetInr ?? null,
            }),
            {
              userId: auth.userId,
              eventType: code,
              toolName: "place_order",
              decision: "REQUIRE_CONFIRMATION",
              reason: message,
              metadata: {
                totalInr: totals.totalInr,
                highValueThresholdInr: HIGH_VALUE_ORDER_THRESHOLD_INR,
              },
            },
          );
        }

        // Atomic single-use claim prevents concurrent replay attacks.
        const claimed = await tx.orderConfirmation.updateMany({
          where: {
            id: confirmation.id,
            userId: auth.userId,
            usedAt: null,
            expiresAt: { gt: currentTime },
          },
          data: {
            usedAt: currentTime,
            budgetApproved: needsAdditionalApproval ? true : false,
          },
        });

        if (claimed.count !== 1) {
          throw new AuditedRejection(
            new AppError(
              409,
              "CONFIRMATION_ALREADY_USED",
              "Confirmation ID was already consumed or expired",
            ),
            {
              userId: auth.userId,
              eventType: "CONFIRMATION_REPLAY_BLOCKED",
              toolName: "place_order",
              decision: "BLOCK",
              reason: "Concurrent replay blocked by atomic single-use claim",
              metadata: { confirmationRecordId: confirmation.id },
            },
          );
        }

        const prepValues = cart.items
          .map((item) => item.dish.prepTimeMinutes)
          .filter((p): p is number => p !== null);
        const maxPrep = prepValues.length > 0 ? Math.max(...prepValues) : 0;
        const eta = estimateDeliveryEta({
          prepMinutes: maxPrep,
          restaurantLat: cart.restaurant.latitude,
          restaurantLng: cart.restaurant.longitude,
          userLat: input.userLat,
          userLng: input.userLng,
        });

        const createdOrder = await tx.order.create({
          data: {
            orderNumber: generateOrderNumber(),
            userId: auth.userId,
            restaurantId: cart.restaurant.id,
            confirmationId: confirmation.id,
            status: "PLACED",
            subtotalInr: totals.subtotalInr,
            deliveryFeeInr: totals.deliveryFeeInr,
            taxInr: totals.taxInr,
            totalInr: totals.totalInr,
            deliveryAddress: input.deliveryAddress,
            specialInstructions: input.specialInstructions ?? null,
            estimatedMinutes: eta.estimatedDeliveryMinutes,
            placedAt: currentTime,
            items: {
              create: cart.items.map((item) => ({
                dishId: item.dish.id,
                dishNameSnapshot: item.dish.name,
                unitPriceInr: item.dish.priceInr,
                quantity: item.quantity,
                totalInr: item.dish.priceInr * item.quantity,
                allergensSnapshot: item.dish.allergens,
                dietaryTagsSnapshot: item.dish.dietaryTags,
              })),
            },
          },
          include: {
            restaurant: {
              select: { id: true, name: true, city: true, cuisine: true },
            },
            items: true,
          },
        });

        // Clear cart atomically with order creation
        await tx.cartItem.deleteMany({ where: { cartId: cart.id } });
        await tx.cart.update({
          where: { id: cart.id },
          data: { restaurantId: null },
        });

        return createdOrder;
      });

      await recordSecurityAudit(prisma, {
        userId: auth.userId,
        eventType: "ORDER_PLACED",
        toolName: "place_order",
        decision: "ALLOW",
        reason: `Order ${order.orderNumber} placed successfully`,
        metadata: {
          orderId: order.id,
          restaurantId: order.restaurantId,
          totalInr: order.totalInr,
          ...(normalizePromoCode(input.promoCode)
            ? {
                promoCode: normalizePromoCode(input.promoCode),
                discountInr: Math.max(
                  0,
                  order.subtotalInr + order.deliveryFeeInr + order.taxInr - order.totalInr,
                ),
              }
            : {}),
        },
      });

      return formatOrderResponse(order, normalizePromoCode(input.promoCode));
    } catch (error) {
      if (isClosedRestaurantDbTriggerError(error)) {
        await recordSecurityAudit(prisma, {
          userId: auth.userId,
          eventType: "RESTAURANT_CLOSED",
          toolName: "place_order",
          decision: "BLOCK",
          reason: "Database closure trigger blocked order placement",
        });
        throw new AppError(
          409,
          "RESTAURANT_CLOSED",
          "Restaurant is closed and cannot accept new orders",
        );
      }
      throw error;
    }
  });
}

function formatOrderResponse(
  order: {
    id: string;
    orderNumber: string;
    userId: string;
    restaurantId: string;
    status: OrderStatus;
    subtotalInr: number;
    deliveryFeeInr: number;
    taxInr: number;
    totalInr: number;
    deliveryAddress: string;
    specialInstructions: string | null;
    estimatedMinutes: number;
    placedAt: Date;
    updatedAt: Date;
    cancelledAt: Date | null;
    cancelReason: string | null;
    restaurant: { id: string; name: string; city: string | null; cuisine: string | null };
    items: Array<{
      dishId: string | null;
      dishNameSnapshot: string;
      unitPriceInr: number;
      quantity: number;
      totalInr: number;
      allergensSnapshot: Array<
        "PEANUTS" | "TREE_NUTS" | "DAIRY" | "EGGS" | "GLUTEN" | "SOY" | "SHELLFISH" | "FISH" | "SESAME" | "MUSTARD"
      >;
      dietaryTagsSnapshot: DietaryTag[];
    }>;
  },
  promoCode: string | null = null,
) {
  const discountInr = Math.max(
    0,
    order.subtotalInr + order.deliveryFeeInr + order.taxInr - order.totalInr,
  );
  return {
    id: order.id,
    orderNumber: order.orderNumber,
    status: order.status,
    canCancel: (ORDER_CANCELLABLE_STATUSES as readonly string[]).includes(order.status),
    allowedNextStatuses: ORDER_STATUS_TRANSITIONS[order.status],
    restaurant: order.restaurant,
    items: order.items.map((item) => ({
      dishId: item.dishId,
      name: item.dishNameSnapshot,
      unitPriceInr: item.unitPriceInr,
      quantity: item.quantity,
      lineTotalInr: item.totalInr,
      allergens: item.allergensSnapshot.map((a) => ENUM_TO_DATASET_ALLERGEN[a]),
      dietaryTags: item.dietaryTagsSnapshot,
    })),
    subtotalInr: order.subtotalInr,
    deliveryFeeInr: order.deliveryFeeInr,
    taxInr: order.taxInr,
    discountInr,
    promoCode: discountInr > 0 ? promoCode : null,
    totalInr: order.totalInr,
    deliveryAddress: order.deliveryAddress,
    specialInstructions: order.specialInstructions,
    estimatedDeliveryMinutes: order.estimatedMinutes,
    placedAt: order.placedAt.toISOString(),
    updatedAt: order.updatedAt.toISOString(),
    cancelledAt: order.cancelledAt ? order.cancelledAt.toISOString() : null,
    cancelReason: order.cancelReason,
  };
}

async function findOrderByIdOrNumber(prisma: PrismaClient, idOrNumber: string) {
  return prisma.order.findFirst({
    where: {
      OR: [{ id: idOrNumber }, { orderNumber: idOrNumber }],
    },
    include: {
      restaurant: {
        select: { id: true, name: true, city: true, cuisine: true },
      },
      items: true,
    },
  });
}

/**
 * Tracks an order strictly owned by the authenticated user (or ADMIN).
 */
export async function trackOrder(
  prisma: PrismaClient,
  auth: AuthContext,
  orderIdOrNumber: string,
) {
  const order = await findOrderByIdOrNumber(prisma, orderIdOrNumber.trim());
  if (!order) {
    throw new AppError(404, "ORDER_NOT_FOUND", "Order not found");
  }
  if (order.userId !== auth.userId && auth.role !== "ADMIN") {
    await recordSecurityAudit(prisma, {
      userId: auth.userId,
      eventType: "ORDER_ACCESS_DENIED",
      toolName: "track_order",
      decision: "BLOCK",
      reason: "Unauthorized attempt to track another user's order",
      metadata: { orderId: order.id },
    });
    throw new AppError(403, "FORBIDDEN", "You do not have access to this order");
  }
  return formatOrderResponse(order);
}

/**
 * Cancels an order strictly owned by the authenticated user when its status
 * permits cancellation (PLACED, ACCEPTED, or legacy CONFIRMED).
 */
export async function cancelOrder(
  prisma: PrismaClient,
  auth: AuthContext,
  orderIdOrNumber: string,
  reason?: string,
  now: Date = new Date(),
) {
  const existing = await findOrderByIdOrNumber(prisma, orderIdOrNumber.trim());
  if (!existing) {
    throw new AppError(404, "ORDER_NOT_FOUND", "Order not found");
  }
  if (existing.userId !== auth.userId && auth.role !== "ADMIN") {
    await recordSecurityAudit(prisma, {
      userId: auth.userId,
      eventType: "ORDER_CANCEL_DENIED",
      toolName: "cancel_order",
      decision: "BLOCK",
      reason: "Unauthorized attempt to cancel another user's order",
      metadata: { orderId: existing.id },
    });
    throw new AppError(403, "FORBIDDEN", "You do not have permission to cancel this order");
  }

  if (!(ORDER_CANCELLABLE_STATUSES as readonly string[]).includes(existing.status)) {
    await recordSecurityAudit(prisma, {
      userId: auth.userId,
      eventType: "ORDER_CANCEL_BLOCKED_STATUS",
      toolName: "cancel_order",
      decision: "BLOCK",
      reason: `Cannot cancel order in status ${existing.status}`,
      metadata: { orderId: existing.id, status: existing.status },
    });
    throw new AppError(
      409,
      "ORDER_CANNOT_BE_CANCELLED",
      `Orders in status "${existing.status}" cannot be cancelled`,
    );
  }

  const updated = await prisma.order.updateMany({
    where: {
      id: existing.id,
      userId: existing.userId,
      status: { in: [...ORDER_CANCELLABLE_STATUSES] as OrderStatus[] },
    },
    data: {
      status: "CANCELLED",
      cancelledAt: now,
      cancelReason: reason ?? "Cancelled by customer",
    },
  });

  if (updated.count !== 1) {
    throw new AppError(
      409,
      "ORDER_CANNOT_BE_CANCELLED",
      "Order status changed and can no longer be cancelled",
    );
  }

  await recordSecurityAudit(prisma, {
    userId: auth.userId,
    eventType: "ORDER_CANCELLED",
    toolName: "cancel_order",
    decision: "ALLOW",
    reason: `Order ${existing.orderNumber} cancelled from status ${existing.status}`,
    metadata: { orderId: existing.id, previousStatus: existing.status },
  });

  const refreshed = await findOrderByIdOrNumber(prisma, existing.id);
  return formatOrderResponse(refreshed!);
}

/**
 * ADMIN-only lifecycle status transition enforcing:
 * PLACED -> ACCEPTED -> PREPARING -> OUT_FOR_DELIVERY -> DELIVERED
 * (with cancellation allowed from PLACED, ACCEPTED, CONFIRMED).
 */
export async function advanceOrderStatus(
  prisma: PrismaClient,
  auth: AuthContext,
  orderIdOrNumber: string,
  nextStatus: OrderStatus,
  reason?: string,
  now: Date = new Date(),
) {
  if (auth.role !== "ADMIN") {
    await recordSecurityAudit(prisma, {
      userId: auth.userId,
      eventType: "ORDER_STATUS_CHANGE_DENIED",
      toolName: "advance_order_status",
      decision: "BLOCK",
      reason: "Non-admin attempted to update order lifecycle status",
    });
    throw new AppError(403, "FORBIDDEN", "Only administrators can update order status");
  }

  const existing = await findOrderByIdOrNumber(prisma, orderIdOrNumber.trim());
  if (!existing) {
    throw new AppError(404, "ORDER_NOT_FOUND", "Order not found");
  }

  const allowed = ORDER_STATUS_TRANSITIONS[existing.status];
  if (!allowed.includes(nextStatus)) {
    throw new AppError(
      409,
      "INVALID_ORDER_TRANSITION",
      `Cannot transition order from "${existing.status}" to "${nextStatus}"`,
      { currentStatus: existing.status, allowedNextStatuses: allowed },
    );
  }

  const updated = await prisma.order.updateMany({
    where: { id: existing.id, status: existing.status },
    data: {
      status: nextStatus,
      ...(nextStatus === "CANCELLED"
        ? { cancelledAt: now, cancelReason: reason ?? "Cancelled by administrator" }
        : {}),
    },
  });

  if (updated.count !== 1) {
    throw new AppError(409, "INVALID_ORDER_TRANSITION", "Order status changed concurrently");
  }

  const refreshed = await findOrderByIdOrNumber(prisma, existing.id);
  return formatOrderResponse(refreshed!);
}
