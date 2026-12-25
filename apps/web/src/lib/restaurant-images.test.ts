import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { slugifyCuisine } from "./catalog-utils";
import {
  CUISINE_IMAGE_VARIANTS,
  RESTAURANT_IMAGE_MAP,
  getCuisineImageSrc,
  getRestaurantImageSrc,
} from "./restaurant-images";

const currentDir = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(currentDir, "../../../..");
const publicDir = path.resolve(currentDir, "../../public");
const imagesDir = path.join(publicDir, "images");
const restaurantsPath = path.join(repoRoot, "data", "restaurants.json");

interface RawRestaurant {
  id: string;
  city: string;
  cuisine: string;
  rating: number;
  is_open: boolean;
}

describe("restaurant-images mapping & asset uniqueness", () => {
  const restaurants = JSON.parse(fs.readFileSync(restaurantsPath, "utf8")) as RawRestaurant[];

  it("maps every single restaurant (R001-R120) to an existing cuisine-matched image", () => {
    expect(restaurants).toHaveLength(120);
    expect(Object.keys(RESTAURANT_IMAGE_MAP)).toHaveLength(120);

    for (const r of restaurants) {
      const src = getRestaurantImageSrc(r.id, r.cuisine);
      expect(src).toBe(RESTAURANT_IMAGE_MAP[r.id]);
      expect(src.startsWith("/images/")).toBe(true);

      const diskPath = path.join(publicDir, src.replace(/^\//, ""));
      expect(fs.existsSync(diskPath)).toBe(true);

      const pool = CUISINE_IMAGE_VARIANTS[slugifyCuisine(r.cuisine)];
      expect(pool).toBeDefined();
      expect(pool).toContain(src);
    }
  });

  it("has zero exact duplicate image files (SHA-256) in public/images", () => {
    const files = fs
      .readdirSync(imagesDir, { withFileTypes: true })
      .filter((entry) => entry.isFile())
      .map((entry) => entry.name)
      .sort();
    expect(files.length).toBe(22); // hero-feast + 8 originals + 13 new cuisine variants

    const hashes = new Map<string, string>();
    for (const file of files) {
      const buf = fs.readFileSync(path.join(imagesDir, file));
      const hash = crypto.createHash("sha256").update(buf).digest("hex");
      expect(hashes.has(hash)).toBe(false);
      hashes.set(hash, file);
    }

    const dishesDir = path.join(imagesDir, "dishes");
    if (fs.existsSync(dishesDir)) {
      const dishFiles = fs
        .readdirSync(dishesDir, { withFileTypes: true })
        .filter((entry) => entry.isFile())
        .map((entry) => entry.name)
        .sort();
      for (const file of dishFiles) {
        const buf = fs.readFileSync(path.join(dishesDir, file));
        const hash = crypto.createHash("sha256").update(buf).digest("hex");
        expect(hashes.has(hash)).toBe(false);
        hashes.set(hash, `dishes/${file}`);
      }
    }
  });

  it("uses multiple distinct images per cuisine and gives all 6 featured homepage restaurants unique images", () => {
    for (const [slug, pool] of Object.entries(CUISINE_IMAGE_VARIANTS)) {
      expect(pool.length).toBeGreaterThanOrEqual(2);
      const usedForCuisine = new Set(
        restaurants
          .filter((r) => slugifyCuisine(r.cuisine) === slug)
          .map((r) => getRestaurantImageSrc(r.id, r.cuisine)),
      );
      expect(usedForCuisine.size).toBe(pool.length);
    }

    const openByRating = restaurants
      .filter((r) => r.is_open)
      .sort((a, b) => b.rating - a.rating || a.id.localeCompare(b.id));
    const featured: RawRestaurant[] = [];
    const seenCities = new Set<string>();
    for (const r of openByRating) {
      if (!seenCities.has(r.city)) {
        featured.push(r);
        seenCities.add(r.city);
      }
      if (featured.length === 6) break;
    }
    const featuredImages = featured.map((r) => getRestaurantImageSrc(r.id, r.cuisine));
    expect(new Set(featuredImages).size).toBe(6);
  });

  it("falls back safely to the cuisine representative image for unknown restaurant IDs", () => {
    expect(getRestaurantImageSrc("UNKNOWN_ID", "South Indian")).toBe(
      getCuisineImageSrc("South Indian"),
    );
    expect(getRestaurantImageSrc("UNKNOWN_ID", "Unknown Cuisine")).toBe("/images/biryani.jpg");
  });
});
