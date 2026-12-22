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
