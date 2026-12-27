import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  DISH_IMAGE_RULES,
  getDishImageSrc,
  normalizeDishName,
  resolveDishImage,
  stripDishVariantSuffix,
} from "./dish-images";

interface RawDish {
  id: string;
  restaurant_id: string;
  name: string;
  price: number;
}

interface RawRestaurant {
  id: string;
  name: string;
  cuisine: string;
  is_open: boolean;
}

const PUBLIC_DIR = path.resolve(process.cwd(), "apps/web/public");
const DISHES_PATH = path.resolve(process.cwd(), "data/dishes.json");
const RESTAURANTS_PATH = path.resolve(process.cwd(), "data/restaurants.json");

function loadJson<T>(filePath: string): T {
  const candidates = [filePath, path.resolve(process.cwd(), "../../", path.relative(path.resolve(process.cwd()), filePath))];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return JSON.parse(fs.readFileSync(candidate, "utf-8")) as T;
    }
  }
  throw new Error(`Could not locate ${filePath}`);
}

function resolvePublicFile(src: string): string {
  const rel = src.replace(/^\//, "");
  const candidates = [
    path.join(PUBLIC_DIR, rel),
    path.resolve(process.cwd(), "public", rel),
  ];
  return candidates.find((p) => fs.existsSync(p)) ?? candidates[0]!;
}

describe("dish-images mapping registry", () => {
  it("normalizes dish names and strips variant suffixes without losing qualifiers", () => {
    expect(stripDishVariantSuffix("Butter Chicken (Special)")).toBe("Butter Chicken");
    expect(stripDishVariantSuffix("Veg Thali (Coastal) (Combo)")).toBe("Veg Thali (Coastal)");
    expect(normalizeDishName("Mysore Masala Dosa (Large)")).toBe("mysore masala dosa");
    expect(normalizeDishName("Veg Thali (Coastal) (Regular)")).toBe("veg thali coastal");
  });

  it("points every rule in DISH_IMAGE_RULES to an existing local image file", () => {
    for (const rule of DISH_IMAGE_RULES) {
      const diskPath = resolvePublicFile(rule.src);
      expect(fs.existsSync(diskPath), `Missing image ${rule.src} for rule "${rule.key}"`).toBe(true);
    }
  });

  it("maps iconic dishes to accurate, distinct matching photos", () => {
    expect(getDishImageSrc("Butter Chicken (Special)", "North Indian")).toBe(
      "/images/dishes/butter-chicken.jpg",
    );
    expect(getDishImageSrc("Dal Makhani", "North Indian")).toBe(
      "/images/dishes/dal-makhani.jpg",
    );
    expect(getDishImageSrc("Crab Masala (Large)", "Seafood")).toBe(
      "/images/dishes/crab-masala.jpg",
    );
    expect(getDishImageSrc("Millet Khichdi (Regular)", "Healthy")).toBe(
      "/images/dishes/millet-khichdi.jpg",
    );
    expect(getDishImageSrc("Chilli Paneer", "Chinese")).toBe(
      "/images/dishes/chilli-paneer.jpg",
    );
    expect(getDishImageSrc("Veg Manchurian (Regular)", "Chinese")).toBe(
      "/images/chinese-manchurian.jpg",
    );
    expect(getDishImageSrc("Hyderabadi Chicken Biryani", "Biryani")).toBe(
      "/images/biryani-hyderabadi.jpg",
    );
    expect(getDishImageSrc("Paneer Biryani (Combo)", "Biryani")).toBe(
      "/images/biryani-paneer.jpg",
    );
    expect(getDishImageSrc("Veg Dum Biryani (Large)", "Biryani")).toBe(
      "/images/dishes/veg-dum-biryani.jpg",
    );
    expect(getDishImageSrc("Egg Biryani (Special)", "Biryani")).toBe(
      "/images/dishes/egg-biryani.jpg",
    );
    expect(getDishImageSrc("Mutton Biryani", "Biryani")).toBe("/images/biryani.jpg");
    expect(getDishImageSrc("Gulab Jamun", "Desserts")).toBe("/images/desserts.jpg");
    expect(getDishImageSrc("Rasmalai (Large)", "Desserts")).toBe("/images/desserts-rasmalai.jpg");
    expect(getDishImageSrc("Chocolate Brownie (Special)", "Desserts")).toBe(
      "/images/dishes/chocolate-brownie.jpg",
    );
    expect(getDishImageSrc("Aloo Paratha (Large)", "North Indian")).toBe(
      "/images/dishes/aloo-paratha.jpg",
    );
    expect(getDishImageSrc("Pav Bhaji (Regular)", "Street Food")).toBe(
      "/images/street-food-pav-bhaji.jpg",
    );
    expect(getDishImageSrc("Pani Puri (Combo)", "Street Food")).toBe(
      "/images/dishes/pani-puri.jpg",
    );
    expect(getDishImageSrc("Vada Pav (Special)", "Street Food")).toBe(
      "/images/dishes/vada-pav.jpg",
    );
    expect(getDishImageSrc("Fish Fry (Large)", "Seafood")).toBe(
      "/images/dishes/fish-fry.jpg",
    );
    expect(getDishImageSrc("Kadai Paneer", "North Indian")).toBe(
      "/images/dishes/kadai-paneer.jpg",
    );
    expect(getDishImageSrc("Idli Sambar (Large)", "South Indian")).toBe(
      "/images/south-indian-idli.jpg",
    );
    expect(getDishImageSrc("Chettinad Chicken", "South Indian")).toBe(
      "/images/dishes/chettinad-chicken.jpg",
    );
    expect(getDishImageSrc("Chicken Kathi Roll (Regular)", "Street Food")).toBe(
      "/images/dishes/chicken-kathi-roll.jpg",
    );
    expect(getDishImageSrc("Dabeli (Special)", "Street Food")).toBe(
      "/images/dishes/dabeli.jpg",
    );
    expect(getDishImageSrc("Egg Fried Rice", "Chinese")).toBe(
      "/images/dishes/egg-fried-rice.jpg",
    );
    expect(getDishImageSrc("Fruit Custard (Regular)", "Desserts")).toBe(
      "/images/dishes/fruit-custard.jpg",
    );
    expect(getDishImageSrc("Grilled Chicken Bowl (Combo)", "Healthy")).toBe(
      "/images/dishes/grilled-chicken-bowl.jpg",
    );
    expect(getDishImageSrc("Jeera Rice (Combo)", "North Indian")).toBe(
      "/images/dishes/jeera-rice.jpg",
    );
    expect(getDishImageSrc("Kung Pao Chicken (Large)", "Chinese")).toBe(
      "/images/dishes/kung-pao-chicken.jpg",
    );
    expect(getDishImageSrc("Lemon Rice (Large)", "South Indian")).toBe(
      "/images/dishes/lemon-rice.jpg",
    );
    expect(getDishImageSrc("Quinoa Salad (Regular)", "Healthy")).toBe(
      "/images/dishes/quinoa-salad.jpg",
    );
    expect(getDishImageSrc("Rava Upma (Regular)", "South Indian")).toBe(
      "/images/dishes/rava-upma.jpg",
    );
    expect(getDishImageSrc("Rogan Josh (Special)", "North Indian")).toBe(
      "/images/dishes/rogan-josh.jpg",
    );
    expect(getDishImageSrc("Peanut Chikki", "Desserts")).toBe(
      "/images/dishes/peanut-chikki.jpg",
    );
    expect(resolveDishImage("Peanut Chikki (Regular)", "Desserts").matchType).toBe("exact");
    expect(getDishImageSrc("Veg Thali (Coastal)", "Seafood")).toBe(
      "/images/dishes/veg-thali-coastal.jpg",
    );
    expect(resolveDishImage("Veg Thali (Coastal) (Combo)", "Seafood").matchType).toBe("exact");
  });

  it("maps all 3,000 dataset dishes without falling back or mismatching cuisines", () => {
    const dishes = loadJson<RawDish[]>(DISHES_PATH);
    const restaurants = loadJson<RawRestaurant[]>(RESTAURANTS_PATH);
    const restMap = new Map(restaurants.map((r) => [r.id, r]));

    expect(dishes.length).toBe(3000);

    let exactCount = 0;
    let categoryCount = 0;
    let fallbackCount = 0;
    const verifiedPaths = new Set<string>();
    for (const dish of dishes) {
      const rest = restMap.get(dish.restaurant_id);
      const match = resolveDishImage(dish.name, rest?.cuisine);
      if (!verifiedPaths.has(match.src)) {
        expect(fs.existsSync(resolvePublicFile(match.src))).toBe(true);
        verifiedPaths.add(match.src);
      }
      if (match.matchType === "exact") exactCount += 1;
      else if (match.matchType === "category") categoryCount += 1;
      else fallbackCount += 1;

      // Guard against obvious cross-category mismatches
      const lower = dish.name.toLowerCase();
      if (lower.includes("biryani")) {
        expect(match.src).toContain("biryani");
      }
      if (lower.includes("brownie") || lower.includes("gulab jamun") || lower.includes("rasmalai")) {
        expect(match.src).toMatch(/dessert|brownie/);
      }
      if (lower.includes("crab") || lower.includes("prawn")) {
        expect(match.src).toMatch(/seafood|crab/);
      }
    }

    expect(fallbackCount).toBe(0);
    expect(categoryCount).toBe(0);
    expect(exactCount).toBe(3000);
  });
});
