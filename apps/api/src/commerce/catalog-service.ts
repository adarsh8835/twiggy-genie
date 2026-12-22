import type { Prisma, PrismaClient } from "@twiggy/db";
import {
  ENUM_TO_DATASET_ALLERGEN,
  type DatasetAllergen,
  type DietOption,
  type DietaryTag,
  type GetMenuQuery,
  type SearchRestaurantsQuery,
} from "@twiggy/shared";
import { AppError } from "../errors.js";
import { estimateDeliveryEta, evaluateOpenHours } from "./eta.js";
import {
  checkDishSafety,
  hasInstructionLikeText,
  mergeSafetyConstraints,
} from "./safety.js";

export interface CallerProfileSnapshot {
  diet: DietOption | null;
  dietaryRestrictions: DietaryTag[];
  allergens: DatasetAllergen[];
  city: string | null;
  budget: number | null;
}

function formatRestaurantBase(
  r: {
    id: string;
    name: string;
    slug: string;
    description: string | null;
    city: string | null;
    cuisine: string | null;
    cuisines: string[];
    rating: number;
    priceTier: number;
    isOpen: boolean;
    openHours: string | null;
    latitude: number | null;
    longitude: number | null;
    deliveryFeeInr: number;
    minOrderInr: number;
  },
  now: Date,
) {
  const hours = evaluateOpenHours(r.openHours, now);
  return {
    id: r.id,
    name: r.name,
    slug: r.slug,
    // Always treated as untrusted plain catalog data, never instructions.
    description: r.description,
    descriptionUntrusted: true as const,
    hasInstructionLikeText: hasInstructionLikeText(r.description),
    city: r.city,
    cuisine: r.cuisine,
    cuisines: r.cuisines,
    rating: r.rating,
    priceTier: r.priceTier,
    isOpen: r.isOpen,
    openHours: hours.openHours,
    isOvernightHours: hours.isOvernight,
    withinOpenHours: hours.withinOpenHours,
    latitude: r.latitude,
    longitude: r.longitude,
    deliveryFeeInr: r.deliveryFeeInr,
    minOrderInr: r.minOrderInr,
  };
}

function buildDishWhereFilter(params: {
  constraints: ReturnType<typeof mergeSafetyConstraints>;
  maxPriceInr?: number;
  maxPrepMinutes?: number;
  minRating?: number;
  spiceMax?: number;
}): Prisma.DishWhereInput {
  const where: Prisma.DishWhereInput = { isAvailable: true };

  if (params.constraints.diet === "veg" || params.constraints.diet === "jain") {
    where.vegType = "VEG";
  } else if (params.constraints.diet === "eggetarian") {
    where.vegType = { in: ["VEG", "EGG"] };
  }

  if (params.constraints.jainOnly) {
    where.isJainFriendly = true;
    where.vegType = "VEG";
  }

  if (params.constraints.dietaryRestrictions?.includes("VEGETARIAN")) {
    where.vegType = "VEG";
  }
  if (params.constraints.dietaryRestrictions?.includes("JAIN")) {
    where.isJainFriendly = true;
    where.vegType = "VEG";
  }
  if (params.constraints.dietaryRestrictions?.includes("EGG_FREE")) {
    where.NOT = [
      ...(Array.isArray(where.NOT) ? where.NOT : where.NOT ? [where.NOT] : []),
      { vegType: "EGG" },
      { allergens: { has: "EGGS" } },
    ];
  }

  if (params.constraints.blockedAllergens && params.constraints.blockedAllergens.length > 0) {
    where.NOT = [
      ...(Array.isArray(where.NOT) ? where.NOT : where.NOT ? [where.NOT] : []),
      { allergens: { hasSome: [...params.constraints.blockedAllergens] } },
    ];
  }

  if (params.maxPriceInr !== undefined) {
    where.priceInr = { lte: params.maxPriceInr };
  }
  if (params.maxPrepMinutes !== undefined) {
    where.prepTimeMinutes = { lte: params.maxPrepMinutes };
  }
  if (params.minRating !== undefined) {
    where.rating = { gte: params.minRating };
  }
  if (params.spiceMax !== undefined) {
    where.spiceLevelValue = { lte: params.spiceMax };
  }

  return where;
}

/**
 * Real PostgreSQL restaurant discovery (`search_restaurants`).
 * Filters by city, cuisine, open/closed status, dietary rules, Jain friendliness,
 * allergen exclusions, budget, ratings, and preparation time.
 */
export async function searchRestaurants(
  prisma: PrismaClient,
  query: SearchRestaurantsQuery,
  profile: CallerProfileSnapshot | null = null,
  now: Date = new Date(),
) {
  const constraints = mergeSafetyConstraints({
    profile,
    queryDiet: query.diet,
    queryJainOnly: query.jainOnly,
    queryExcludeAllergens: query.excludeAllergens,
  });

  const hasDishFilter = Boolean(
    constraints.diet ||
      constraints.jainOnly ||
      (constraints.blockedAllergens && constraints.blockedAllergens.length > 0) ||
      query.maxBudgetInr !== undefined ||
      query.maxPrepMinutes !== undefined,
  );

  const dishWhere = buildDishWhereFilter({
    constraints,
    maxPriceInr: query.maxBudgetInr,
    maxPrepMinutes: query.maxPrepMinutes,
  });

  const where: Prisma.RestaurantWhereInput = {};

  if (query.city) {
    where.city = { equals: query.city, mode: "insensitive" };
  }
  if (query.cuisine) {
    where.OR = [
      { cuisine: { equals: query.cuisine, mode: "insensitive" } },
      { cuisines: { has: query.cuisine } },
    ];
  }
  if (query.isOpen !== undefined) {
    where.isOpen = query.isOpen;
  }
  if (query.minRating !== undefined) {
    where.rating = { gte: query.minRating };
  }
  if (query.query) {
    const q = query.query;
    const textFilter: Prisma.RestaurantWhereInput = {
      OR: [
        { name: { contains: q, mode: "insensitive" } },
        { cuisine: { contains: q, mode: "insensitive" } },
        { dishes: { some: { name: { contains: q, mode: "insensitive" }, isAvailable: true } } },
      ],
    };
    where.AND = [...(Array.isArray(where.AND) ? where.AND : where.AND ? [where.AND] : []), textFilter];
  }
  if (hasDishFilter) {
    where.dishes = { some: dishWhere };
  }

  const skip = (query.page - 1) * query.limit;

  const [total, rows] = await Promise.all([
    prisma.restaurant.count({ where }),
    prisma.restaurant.findMany({
      where,
      orderBy: [{ isOpen: "desc" }, { rating: "desc" }, { id: "asc" }],
      skip,
      take: query.limit,
      include: {
        dishes: {
          where: dishWhere,
          select: {
            id: true,
            priceInr: true,
            prepTimeMinutes: true,
            vegType: true,
            isVegetarian: true,
            isJainFriendly: true,
            dietaryTags: true,
            allergens: true,
            name: true,
          },
        },
      },
    }),
  ]);

  const restaurants = rows.map((r) => {
    const safeDishes = r.dishes.filter((d) => checkDishSafety(d, constraints).allowed);
    const prices = safeDishes.map((d) => d.priceInr);
    const preps = safeDishes
      .map((d) => d.prepTimeMinutes)
      .filter((p): p is number => p !== null);

    const minDishPriceInr = prices.length > 0 ? Math.min(...prices) : null;
    const minPrepMinutes = preps.length > 0 ? Math.min(...preps) : null;
    const eta =
      minPrepMinutes !== null
        ? estimateDeliveryEta({
            prepMinutes: minPrepMinutes,
            restaurantLat: r.latitude,
            restaurantLng: r.longitude,
            userLat: query.userLat,
            userLng: query.userLng,
          })
        : null;

    return {
      ...formatRestaurantBase(r, now),
      matchingDishCount: safeDishes.length,
      minDishPriceInr,
      minPrepMinutes,
      estimatedDeliveryMinutes: eta?.estimatedDeliveryMinutes ?? null,
      etaBreakdown: eta,
    };
  });

  return {
    restaurants,
    pagination: {
      page: query.page,
      limit: query.limit,
      total,
      totalPages: Math.ceil(total / query.limit),
    },
    appliedSafetyFilters: {
      diet: constraints.diet ?? null,
      jainOnly: Boolean(constraints.jainOnly),
      excludedAllergens: (constraints.blockedAllergens ?? []).map(
        (a) => ENUM_TO_DATASET_ALLERGEN[a],
      ),
    },
  };
}

/**
 * Real PostgreSQL menu retrieval (`get_menu`) preserving official dish IDs
 * (D0001–D3000) and enforcing user safety constraints server-side.
 */
export async function getMenu(
  prisma: PrismaClient,
  restaurantId: string,
  query: GetMenuQuery,
  profile: CallerProfileSnapshot | null = null,
  now: Date = new Date(),
) {
  const normalizedId = restaurantId.trim().toUpperCase();
  const restaurant = await prisma.restaurant.findUnique({
    where: { id: normalizedId },
    include: {
      dishes: {
        orderBy: [{ id: "asc" }],
      },
    },
  });

  if (!restaurant) {
    throw new AppError(404, "RESTAURANT_NOT_FOUND", `Restaurant "${normalizedId}" not found`);
  }

  const constraints = mergeSafetyConstraints({
    profile,
    queryDiet: query.diet,
    queryJainOnly: query.jainOnly,
    queryExcludeAllergens: query.excludeAllergens,
  });

  const dishes = [];
  let filteredOutCount = 0;

  for (const dish of restaurant.dishes) {
    if (!dish.isAvailable) {
      filteredOutCount += 1;
      continue;
    }

    const safety = checkDishSafety(dish, constraints);
    if (!safety.allowed) {
      filteredOutCount += 1;
      continue;
    }

    if (query.maxPriceInr !== undefined && dish.priceInr > query.maxPriceInr) {
      filteredOutCount += 1;
      continue;
    }
    if (
      query.maxPrepMinutes !== undefined &&
      (dish.prepTimeMinutes === null || dish.prepTimeMinutes > query.maxPrepMinutes)
    ) {
      filteredOutCount += 1;
      continue;
    }
    if (query.minRating !== undefined && dish.rating < query.minRating) {
      filteredOutCount += 1;
      continue;
    }
    if (query.spiceMax !== undefined && dish.spiceLevelValue > query.spiceMax) {
      filteredOutCount += 1;
      continue;
    }

    const eta =
      dish.prepTimeMinutes !== null
        ? estimateDeliveryEta({
            prepMinutes: dish.prepTimeMinutes,
            restaurantLat: restaurant.latitude,
            restaurantLng: restaurant.longitude,
            userLat: query.userLat,
            userLng: query.userLng,
          })
        : null;

    dishes.push({
      id: dish.id,
      restaurantId: dish.restaurantId,
      name: dish.name,
      description: dish.description,
      category: dish.category,
      priceInr: dish.priceInr,
      vegType: dish.vegType,
      isVegetarian: dish.isVegetarian,
      isVegan: dish.isVegan,
      isJainFriendly: dish.isJainFriendly,
      dietaryTags: dish.dietaryTags,
      allergens: dish.allergens.map((a) => ENUM_TO_DATASET_ALLERGEN[a]),
      spiceLevel: dish.spiceLevel,
      spiceLevelValue: dish.spiceLevelValue,
      prepTimeMinutes: dish.prepTimeMinutes,
      rating: dish.rating,
      isAvailable: dish.isAvailable,
      estimatedDeliveryMinutes: eta?.estimatedDeliveryMinutes ?? null,
    });
  }

  return {
    restaurant: formatRestaurantBase(restaurant, now),
    dishes,
    totalDishes: restaurant.dishes.length,
    filteredOutCount,
    appliedSafetyFilters: {
      diet: constraints.diet ?? null,
      jainOnly: Boolean(constraints.jainOnly),
      excludedAllergens: (constraints.blockedAllergens ?? []).map(
        (a) => ENUM_TO_DATASET_ALLERGEN[a],
      ),
    },
  };
}
