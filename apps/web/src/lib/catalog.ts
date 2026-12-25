import fs from "node:fs";
import path from "node:path";
import {
  slugifyCuisine,
  type CitySummary,
  type CuisineSummary,
  type DatasetDish,
  type DatasetRestaurant,
} from "./catalog-utils";

/**
 * Server-only loader for the official read-only dataset copied into `data/`.
 * Keeps all 3,000 dishes on the server so only the active restaurant's menu
 * is sent to the browser.
 */
function resolveDataFile(filename: string): string {
  const candidates = [
    path.resolve(process.cwd(), "data", filename),
    path.resolve(process.cwd(), "../../data", filename),
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }
  throw new Error(
    `Official dataset file "${filename}" not found. Expected inside the workspace data/ directory.`,
  );
}

let cachedRestaurants: DatasetRestaurant[] | null = null;
let cachedDishesByRestaurant: Map<string, DatasetDish[]> | null = null;
let cachedDishCount = 0;

export function getAllRestaurants(): DatasetRestaurant[] {
  if (!cachedRestaurants) {
    const raw = fs.readFileSync(resolveDataFile("restaurants.json"), "utf-8");
    cachedRestaurants = JSON.parse(raw) as DatasetRestaurant[];
  }
  return cachedRestaurants;
}

function getDishesIndex(): Map<string, DatasetDish[]> {
  if (!cachedDishesByRestaurant) {
    const raw = fs.readFileSync(resolveDataFile("dishes.json"), "utf-8");
    const allDishes = JSON.parse(raw) as DatasetDish[];
    cachedDishCount = allDishes.length;

    const index = new Map<string, DatasetDish[]>();
    for (const dish of allDishes) {
      const bucket = index.get(dish.restaurant_id);
      if (bucket) {
        bucket.push(dish);
      } else {
        index.set(dish.restaurant_id, [dish]);
      }
    }
    cachedDishesByRestaurant = index;
  }
  return cachedDishesByRestaurant;
}

export function getRestaurantById(id: string): DatasetRestaurant | undefined {
  const normalized = id.trim().toUpperCase();
  return getAllRestaurants().find((restaurant) => restaurant.id === normalized);
}

export function getDishesForRestaurant(restaurantId: string): DatasetDish[] {
  const normalized = restaurantId.trim().toUpperCase();
  return getDishesIndex().get(normalized) ?? [];
}

export function getCuisineSummaries(): CuisineSummary[] {
  const map = new Map<string, { total: number; open: number }>();
  for (const r of getAllRestaurants()) {
    const current = map.get(r.cuisine) ?? { total: 0, open: 0 };
    current.total += 1;
    if (r.is_open) current.open += 1;
    map.set(r.cuisine, current);
  }
  return Array.from(map.entries())
    .map(([name, counts]) => ({
      name,
      slug: slugifyCuisine(name),
      restaurantCount: counts.total,
      openCount: counts.open,
    }))
    .sort((a, b) => b.restaurantCount - a.restaurantCount || a.name.localeCompare(b.name));
}

export function getCitySummaries(): CitySummary[] {
  const map = new Map<string, { total: number; open: number }>();
  for (const r of getAllRestaurants()) {
    const current = map.get(r.city) ?? { total: 0, open: 0 };
    current.total += 1;
    if (r.is_open) current.open += 1;
    map.set(r.city, current);
  }
  return Array.from(map.entries())
    .map(([name, counts]) => ({
      name,
      restaurantCount: counts.total,
      openCount: counts.open,
    }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

export interface RestaurantDietaryMeta {
  dishCount: number;
  hasVeg: boolean;
  hasJain: boolean;
  hasEgg: boolean;
  hasNonVeg: boolean;
  minPrice: number;
  minPrepMinutes: number;
}

export interface TrendingDishItem {
  dish: DatasetDish;
  restaurant: Pick<DatasetRestaurant, "id" | "name" | "city" | "cuisine" | "rating" | "is_open">;
}

export function getRestaurantDietaryMetaMap(): Record<string, RestaurantDietaryMeta> {
  const index = getDishesIndex();
  const out: Record<string, RestaurantDietaryMeta> = {};
  for (const [restaurantId, dishes] of index.entries()) {
    let hasVeg = false;
    let hasJain = false;
    let hasEgg = false;
    let hasNonVeg = false;
    let minPrice = Number.POSITIVE_INFINITY;
    let minPrepMinutes = Number.POSITIVE_INFINITY;
    for (const d of dishes) {
      if (d.veg_type === "veg") hasVeg = true;
      if (d.veg_type === "egg") hasEgg = true;
      if (d.veg_type === "nonveg") hasNonVeg = true;
      if (d.jain_friendly) hasJain = true;
      if (d.price < minPrice) minPrice = d.price;
      if (d.prep_minutes < minPrepMinutes) minPrepMinutes = d.prep_minutes;
    }
    out[restaurantId] = {
      dishCount: dishes.length,
      hasVeg,
      hasJain,
      hasEgg,
      hasNonVeg,
      minPrice: Number.isFinite(minPrice) ? minPrice : 0,
      minPrepMinutes: Number.isFinite(minPrepMinutes) ? minPrepMinutes : 0,
    };
  }
  return out;
}

export function getTrendingDishes(limit = 8): TrendingDishItem[] {
  const openRestaurants = getAllRestaurants().filter((r) => r.is_open);
  const index = getDishesIndex();
  const bestPerRestaurant: TrendingDishItem[] = [];
  for (const r of openRestaurants) {
    const dishes = index.get(r.id) ?? [];
    if (dishes.length === 0) continue;
    const top = [...dishes].sort((a, b) => b.rating - a.rating || a.price - b.price)[0]!;
    bestPerRestaurant.push({
      dish: top,
      restaurant: {
        id: r.id,
        name: r.name,
        city: r.city,
        cuisine: r.cuisine,
        rating: r.rating,
        is_open: r.is_open,
      },
    });
  }
  bestPerRestaurant.sort(
    (a, b) =>
      b.dish.rating - a.dish.rating ||
      b.restaurant.rating - a.restaurant.rating ||
      a.dish.price - b.dish.price,
  );
  // Spread across distinct cuisines first for visual & culinary variety
  const picked: TrendingDishItem[] = [];
  const usedCuisines = new Set<string>();
  for (const item of bestPerRestaurant) {
    if (!usedCuisines.has(item.restaurant.cuisine)) {
      picked.push(item);
      usedCuisines.add(item.restaurant.cuisine);
    }
    if (picked.length >= limit) break;
  }
  if (picked.length < limit) {
    const pickedIds = new Set(picked.map((p) => p.dish.id));
    for (const item of bestPerRestaurant) {
      if (!pickedIds.has(item.dish.id)) {
        picked.push(item);
        pickedIds.add(item.dish.id);
      }
      if (picked.length >= limit) break;
    }
  }
  return picked;
}

export function getFeaturedOfferDishes(limit = 4): TrendingDishItem[] {
  const openRestaurants = getAllRestaurants().filter((r) => r.is_open);
  const index = getDishesIndex();
  const candidates: TrendingDishItem[] = [];
  for (const r of openRestaurants) {
    const dishes = index.get(r.id) ?? [];
    for (const dish of dishes) {
      if (dish.price >= 299 && dish.rating >= 4.5) {
        candidates.push({
          dish,
          restaurant: {
            id: r.id,
            name: r.name,
            city: r.city,
            cuisine: r.cuisine,
            rating: r.rating,
            is_open: r.is_open,
          },
        });
      }
    }
  }
  candidates.sort(
    (a, b) =>
      b.dish.rating - a.dish.rating ||
      b.restaurant.rating - a.restaurant.rating ||
      b.dish.price - a.dish.price,
  );
  const picked: TrendingDishItem[] = [];
  const usedCuisines = new Set<string>();
  const usedRestaurants = new Set<string>();
  const usedBaseNames = new Set<string>();
  for (const item of candidates) {
    const base = item.dish.name.replace(/\s*\([^)]+\)\s*$/, "").trim().toLowerCase();
    if (
      usedCuisines.has(item.restaurant.cuisine) ||
      usedRestaurants.has(item.restaurant.id) ||
      usedBaseNames.has(base)
    ) {
      continue;
    }
    // Prefer visually distinct exact dishes on the homepage showcase
    if (
      base === "hyderabadi chicken biryani" ||
      base === "dal makhani" ||
      base === "chilli paneer" ||
      base === "chole bhature" ||
      base === "paneer butter masala" ||
      base === "gulab jamun" ||
      base === "aloo paratha" ||
      base === "veg dum biryani" ||
      base === "egg biryani" ||
      base === "chocolate brownie" ||
      base === "prawn curry"
    ) {
      picked.push(item);
      usedCuisines.add(item.restaurant.cuisine);
      usedRestaurants.add(item.restaurant.id);
      usedBaseNames.add(base);
    }
    if (picked.length >= limit) break;
  }
  if (picked.length < limit) {
    for (const item of candidates) {
      if (usedRestaurants.has(item.restaurant.id)) continue;
      picked.push(item);
      usedRestaurants.add(item.restaurant.id);
      if (picked.length >= limit) break;
    }
  }
  return picked;
}

export function getCatalogStats(): {
  totalRestaurants: number;
  openRestaurants: number;
  closedRestaurants: number;
  totalDishes: number;
  totalCities: number;
  totalCuisines: number;
} {
  const restaurants = getAllRestaurants();
  getDishesIndex();
  const openRestaurants = restaurants.filter((r) => r.is_open).length;
  return {
    totalRestaurants: restaurants.length,
    openRestaurants,
    closedRestaurants: restaurants.length - openRestaurants,
    totalDishes: cachedDishCount,
    totalCities: new Set(restaurants.map((r) => r.city)).size,
    totalCuisines: new Set(restaurants.map((r) => r.cuisine)).size,
  };
}
