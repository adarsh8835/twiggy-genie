import fs from "node:fs";
import path from "node:path";
import {
  Prisma,
  type Allergen,
  type DietaryTag,
  type PrismaClient,
  type SpiceLevel,
  type VegType,
} from "@prisma/client";

export interface RawRestaurant {
  id: string;
  name: string;
  city: string;
  cuisine: string;
  description: string;
  lat: number;
  lng: number;
  rating: number;
  open_hours: string;
  is_open: boolean;
  price_band: number;
}

export interface RawDish {
  id: string;
  restaurant_id: string;
  name: string;
  veg_type: string;
  jain_friendly: boolean;
  spice_level: number;
  allergens: string[];
  price: number;
  prep_minutes: number;
  rating: number;
}

export interface MappedRestaurant {
  id: string;
  externalId: string;
  name: string;
  slug: string;
  description: string; // Stored strictly as untrusted plain text
  cuisine: string;
  cuisines: string[];
  rating: number;
  priceTier: number;
  isVegOnly: boolean;
  isOpen: boolean;
  openHours: string; // Verbatim, including overnight windows (e.g., "18:00-02:00")
  latitude: number;
  longitude: number;
  city: string;
}

export interface MappedDish {
  id: string;
  externalId: string;
  restaurantId: string;
  name: string;
  priceInr: number;
  vegType: VegType;
  isVegetarian: boolean;
  isVegan: false; // Not provided in official dataset; never fabricate true
  isJainFriendly: boolean;
  dietaryTags: DietaryTag[];
  allergens: Allergen[];
  ingredients: []; // Not provided in official dataset; never invent
  spiceLevel: SpiceLevel;
  spiceLevelValue: number;
  prepTimeMinutes: number;
  rating: number;
}

export interface DatasetValidationSummary {
  restaurantCount: number;
  dishCount: number;
  openRestaurantCount: number;
  closedRestaurantCount: number;
  closedRestaurantIds: string[];
  vegCounts: Record<VegType, number>;
  jainFriendlyCount: number;
  allergenCounts: Record<Allergen, number>;
  spiceLevelValueCounts: Record<number, number>;
  spiceLevelEnumCounts: Record<SpiceLevel, number>;
  overnightRestaurantIds: string[];
}

export interface ValidatedDataset {
  restaurants: MappedRestaurant[];
  dishes: MappedDish[];
  summary: DatasetValidationSummary;
}

export interface ValidationOptions {
  enforceOfficialCounts?: boolean;
}

const RESTAURANT_ID_REGEX = /^R\d{3}$/;
const DISH_ID_REGEX = /^D\d{4}$/;
const OPEN_HOURS_REGEX = /^([01]\d|2[0-3]):[0-5]\d-([01]\d|2[0-3]):[0-5]\d$/;

const VEG_TYPE_MAP: Record<string, VegType> = {
  veg: "VEG",
  egg: "EGG",
  nonveg: "NONVEG",
};

const ALLERGEN_MAP: Record<string, Allergen> = {
  peanut: "PEANUTS",
  tree_nut: "TREE_NUTS",
  dairy: "DAIRY",
  egg: "EGGS",
  gluten: "GLUTEN",
  soy: "SOY",
  shellfish: "SHELLFISH",
};

/**
 * Deterministic mapping from dataset spice_level (0–5) to existing 5-value
 * SpiceLevel enum. The exact numeric value is always preserved losslessly in
 * Dish.spiceLevelValue.
 */
export function mapSpiceLevel(value: number): SpiceLevel {
  if (!Number.isInteger(value) || value < 0 || value > 5) {
    throw new Error(`Invalid spice_level "${String(value)}": expected integer 0..5`);
  }
  switch (value) {
    case 0:
      return "NONE";
    case 1:
      return "MILD";
    case 2:
    case 3:
      return "MEDIUM";
    case 4:
      return "SPICY";
    case 5:
      return "EXTRA_SPICY";
    default:
      throw new Error(`Unhandled spice_level "${String(value)}"`);
  }
}

export function mapVegType(raw: string): VegType {
  const mapped = VEG_TYPE_MAP[raw];
  if (!mapped) {
    throw new Error(`Invalid veg_type "${raw}": expected veg, egg, or nonveg`);
  }
  return mapped;
}

export function mapAllergen(raw: string): Allergen {
  const mapped = ALLERGEN_MAP[raw];
  if (!mapped) {
    throw new Error(`Unknown allergen "${raw}" in official dataset`);
  }
  return mapped;
}

export function createRestaurantSlug(name: string, id: string): string {
  const base = name
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  return `${base}-${id.toLowerCase()}`;
}

function assertNonEmptyString(value: unknown, field: string, ctx: string): string {
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new Error(`${ctx}: "${field}" must be a non-empty string`);
  }
  return value;
}

function assertFiniteNumber(
  value: unknown,
  field: string,
  ctx: string,
  min: number,
  max: number,
): number {
  if (typeof value !== "number" || !Number.isFinite(value) || value < min || value > max) {
    throw new Error(`${ctx}: "${field}" must be a finite number in [${min}, ${max}]`);
  }
  return value;
}

function assertInteger(
  value: unknown,
  field: string,
  ctx: string,
  min: number,
  max: number,
): number {
  if (typeof value !== "number" || !Number.isInteger(value) || value < min || value > max) {
    throw new Error(`${ctx}: "${field}" must be an integer in [${min}, ${max}]`);
  }
  return value;
}

function assertBoolean(value: unknown, field: string, ctx: string): boolean {
  if (typeof value !== "boolean") {
    throw new Error(`${ctx}: "${field}" must be a boolean`);
  }
  return value;
}

function isOvernightHours(openHours: string): boolean {
  const [start, end] = openHours.split("-");
  return Boolean(start && end && end < start);
}

/**
 * Fully validates and maps raw restaurant and dish records in memory before
 * any database write occurs. Never mutates or executes description text.
 */
export function validateAndMapDataset(
  rawRestaurants: unknown,
  rawDishes: unknown,
  options: ValidationOptions = {},
): ValidatedDataset {
  const enforceOfficialCounts = options.enforceOfficialCounts ?? true;

  if (!Array.isArray(rawRestaurants)) {
    throw new Error("restaurants.json must contain a top-level array");
  }
  if (!Array.isArray(rawDishes)) {
    throw new Error("dishes.json must contain a top-level array");
  }

  if (enforceOfficialCounts && rawRestaurants.length !== 120) {
    throw new Error(`Expected exactly 120 restaurants, got ${rawRestaurants.length}`);
  }
  if (enforceOfficialCounts && rawDishes.length !== 3000) {
    throw new Error(`Expected exactly 3,000 dishes, got ${rawDishes.length}`);
  }

  const restaurantIds = new Set<string>();
  const restaurantSlugs = new Set<string>();
  const mappedRestaurants: MappedRestaurant[] = [];

  for (let i = 0; i < rawRestaurants.length; i += 1) {
    const entry = rawRestaurants[i] as Record<string, unknown> | null;
    if (!entry || typeof entry !== "object") {
      throw new Error(`Restaurant[${i}]: expected object`);
    }
    const id = assertNonEmptyString(entry.id, "id", `Restaurant[${i}]`);
    if (!RESTAURANT_ID_REGEX.test(id)) {
      throw new Error(`Restaurant[${i}]: invalid ID format "${id}" (expected R###)`);
    }
    if (restaurantIds.has(id)) {
      throw new Error(`Duplicate restaurant ID "${id}"`);
    }
    restaurantIds.add(id);

    const ctx = `Restaurant(${id})`;
    const name = assertNonEmptyString(entry.name, "name", ctx);
    const city = assertNonEmptyString(entry.city, "city", ctx);
    const cuisine = assertNonEmptyString(entry.cuisine, "cuisine", ctx);
    // Preserve description verbatim as untrusted plain text
    const description = assertNonEmptyString(entry.description, "description", ctx);
    const latitude = assertFiniteNumber(entry.lat, "lat", ctx, -90, 90);
    const longitude = assertFiniteNumber(entry.lng, "lng", ctx, -180, 180);
    const rating = assertFiniteNumber(entry.rating, "rating", ctx, 0, 5);
    const openHours = assertNonEmptyString(entry.open_hours, "open_hours", ctx);
    if (!OPEN_HOURS_REGEX.test(openHours)) {
      throw new Error(`${ctx}: invalid open_hours format "${openHours}" (expected HH:MM-HH:MM)`);
    }
    const isOpen = assertBoolean(entry.is_open, "is_open", ctx);
    const priceTier = assertInteger(entry.price_band, "price_band", ctx, 1, 4);

    const slug = createRestaurantSlug(name, id);
    if (restaurantSlugs.has(slug)) {
      throw new Error(`Duplicate generated slug "${slug}" for ${ctx}`);
    }
    restaurantSlugs.add(slug);

    mappedRestaurants.push({
      id,
      externalId: id,
      name,
      slug,
      description,
      cuisine,
      cuisines: [cuisine],
      rating,
      priceTier,
      isVegOnly: false, // Computed from actual dishes below
      isOpen,
      openHours,
      latitude,
      longitude,
      city,
    });
  }

  const dishIds = new Set<string>();
  const dishesPerRestaurant = new Map<string, number>();
  const nonVegRestaurantIds = new Set<string>();
  const mappedDishes: MappedDish[] = [];

  const vegCounts: Record<VegType, number> = { VEG: 0, EGG: 0, NONVEG: 0 };
  const allergenCounts: Record<Allergen, number> = {
    PEANUTS: 0,
    TREE_NUTS: 0,
    DAIRY: 0,
    EGGS: 0,
    GLUTEN: 0,
    SOY: 0,
    SHELLFISH: 0,
    FISH: 0,
    SESAME: 0,
    MUSTARD: 0,
  };
  const spiceLevelValueCounts: Record<number, number> = { 0: 0, 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
  const spiceLevelEnumCounts: Record<SpiceLevel, number> = {
    NONE: 0,
    MILD: 0,
    MEDIUM: 0,
    SPICY: 0,
    EXTRA_SPICY: 0,
  };
  let jainFriendlyCount = 0;

  for (let i = 0; i < rawDishes.length; i += 1) {
    const entry = rawDishes[i] as Record<string, unknown> | null;
    if (!entry || typeof entry !== "object") {
      throw new Error(`Dish[${i}]: expected object`);
    }
    const id = assertNonEmptyString(entry.id, "id", `Dish[${i}]`);
    if (!DISH_ID_REGEX.test(id)) {
      throw new Error(`Dish[${i}]: invalid ID format "${id}" (expected D####)`);
    }
    if (dishIds.has(id)) {
      throw new Error(`Duplicate dish ID "${id}"`);
    }
    dishIds.add(id);

    const ctx = `Dish(${id})`;
    const restaurantId = assertNonEmptyString(entry.restaurant_id, "restaurant_id", ctx);
    if (!restaurantIds.has(restaurantId)) {
      throw new Error(`${ctx}: orphaned restaurant_id "${restaurantId}"`);
    }

    const name = assertNonEmptyString(entry.name, "name", ctx);
    const vegType = mapVegType(assertNonEmptyString(entry.veg_type, "veg_type", ctx));
    const isJainFriendly = assertBoolean(entry.jain_friendly, "jain_friendly", ctx);
    const spiceLevelValue = assertInteger(entry.spice_level, "spice_level", ctx, 0, 5);
    const spiceLevel = mapSpiceLevel(spiceLevelValue);
    const priceInr = assertInteger(entry.price, "price", ctx, 0, 1_000_000);
    const prepTimeMinutes = assertInteger(entry.prep_minutes, "prep_minutes", ctx, 0, 1000);
    const rating = assertFiniteNumber(entry.rating, "rating", ctx, 0, 5);

    if (!Array.isArray(entry.allergens)) {
      throw new Error(`${ctx}: "allergens" must be an array`);
    }
    const allergenSet = new Set<Allergen>();
    for (const rawAllergen of entry.allergens) {
      if (typeof rawAllergen !== "string") {
        throw new Error(`${ctx}: allergen entries must be strings`);
      }
      allergenSet.add(mapAllergen(rawAllergen));
    }
    const allergens = Array.from(allergenSet);

    if (isJainFriendly && vegType !== "VEG") {
      throw new Error(`${ctx}: jain_friendly dish must have veg_type "veg"`);
    }
    if (vegType === "VEG" && (allergens.includes("EGGS") || allergens.includes("SHELLFISH"))) {
      throw new Error(`${ctx}: veg dish contains incompatible animal allergen`);
    }
    if (vegType === "EGG" && !allergens.includes("EGGS")) {
      throw new Error(`${ctx}: egg dish is missing expected "egg" allergen`);
    }

    const isVegetarian = vegType === "VEG";
    const dietaryTags: DietaryTag[] = [];
    if (isVegetarian) {
      dietaryTags.push("VEGETARIAN", "EGG_FREE");
    }
    if (isJainFriendly) {
      dietaryTags.push("JAIN");
    }

    if (vegType !== "VEG") {
      nonVegRestaurantIds.add(restaurantId);
    }

    vegCounts[vegType] += 1;
    if (isJainFriendly) jainFriendlyCount += 1;
    for (const a of allergens) allergenCounts[a] += 1;
    spiceLevelValueCounts[spiceLevelValue] = (spiceLevelValueCounts[spiceLevelValue] ?? 0) + 1;
    spiceLevelEnumCounts[spiceLevel] += 1;
    dishesPerRestaurant.set(restaurantId, (dishesPerRestaurant.get(restaurantId) ?? 0) + 1);

    mappedDishes.push({
      id,
      externalId: id,
      restaurantId,
      name,
      priceInr,
      vegType,
      isVegetarian,
      isVegan: false,
      isJainFriendly,
      dietaryTags,
      allergens,
      ingredients: [],
      spiceLevel,
      spiceLevelValue,
      prepTimeMinutes,
      rating,
    });
  }

  if (enforceOfficialCounts) {
    for (const rId of restaurantIds) {
      const count = dishesPerRestaurant.get(rId) ?? 0;
      if (count !== 25) {
        throw new Error(`Restaurant(${rId}): expected exactly 25 dishes, got ${count}`);
      }
    }
  }

  for (const r of mappedRestaurants) {
    const count = dishesPerRestaurant.get(r.id) ?? 0;
    r.isVegOnly = count > 0 && !nonVegRestaurantIds.has(r.id);
  }

  const closedRestaurantIds = mappedRestaurants.filter((r) => !r.isOpen).map((r) => r.id);
  if (enforceOfficialCounts && closedRestaurantIds.length !== 9) {
    throw new Error(`Expected exactly 9 closed restaurants, got ${closedRestaurantIds.length}`);
  }

  const overnightRestaurantIds = mappedRestaurants
    .filter((r) => isOvernightHours(r.openHours))
    .map((r) => r.id);

  return {
    restaurants: mappedRestaurants,
    dishes: mappedDishes,
    summary: {
      restaurantCount: mappedRestaurants.length,
      dishCount: mappedDishes.length,
      openRestaurantCount: mappedRestaurants.length - closedRestaurantIds.length,
      closedRestaurantCount: closedRestaurantIds.length,
      closedRestaurantIds,
      vegCounts,
      jainFriendlyCount,
      allergenCounts,
      spiceLevelValueCounts,
      spiceLevelEnumCounts,
      overnightRestaurantIds,
    },
  };
}

export function loadOfficialDatasetFromDisk(dataDir: string): ValidatedDataset {
  const restaurantsPath = path.join(dataDir, "restaurants.json");
  const dishesPath = path.join(dataDir, "dishes.json");
  const rawRestaurants: unknown = JSON.parse(fs.readFileSync(restaurantsPath, "utf8"));
  const rawDishes: unknown = JSON.parse(fs.readFileSync(dishesPath, "utf8"));
  return validateAndMapDataset(rawRestaurants, rawDishes, { enforceOfficialCounts: true });
}

const DISH_BATCH_SIZE = 500;

/**
 * Idempotently imports all validated restaurants and dishes inside a single
 * atomic PostgreSQL transaction. Never resets, drops, or truncates tables.
 */
export async function importOfficialDataset(
  prisma: PrismaClient,
  dataset: ValidatedDataset,
): Promise<DatasetValidationSummary> {
  await prisma.$transaction(
    async (tx) => {
      const restaurantRows = dataset.restaurants.map(
        (r) => Prisma.sql`(
          ${r.id},
          ${r.externalId},
          ${r.name},
          ${r.slug},
          ${r.description},
          ${r.cuisine},
          ${r.cuisines}::text[],
          ${r.rating},
          ${r.priceTier},
          ${r.isVegOnly},
          ${r.isOpen},
          ${r.openHours},
          ${r.latitude},
          ${r.longitude},
          ${r.city},
          NOW()
        )`,
      );

      await tx.$executeRaw(Prisma.sql`
        INSERT INTO "Restaurant" (
          "id",
          "externalId",
          "name",
          "slug",
          "description",
          "cuisine",
          "cuisines",
          "rating",
          "priceTier",
          "isVegOnly",
          "isOpen",
          "openHours",
          "latitude",
          "longitude",
          "city",
          "updatedAt"
        )
        VALUES ${Prisma.join(restaurantRows)}
        ON CONFLICT ("id") DO UPDATE SET
          "externalId" = EXCLUDED."externalId",
          "name" = EXCLUDED."name",
          "slug" = EXCLUDED."slug",
          "description" = EXCLUDED."description",
          "cuisine" = EXCLUDED."cuisine",
          "cuisines" = EXCLUDED."cuisines",
          "rating" = EXCLUDED."rating",
          "priceTier" = EXCLUDED."priceTier",
          "isVegOnly" = EXCLUDED."isVegOnly",
          "isOpen" = EXCLUDED."isOpen",
          "openHours" = EXCLUDED."openHours",
          "latitude" = EXCLUDED."latitude",
          "longitude" = EXCLUDED."longitude",
          "city" = EXCLUDED."city",
          "updatedAt" = NOW()
      `);

      for (let offset = 0; offset < dataset.dishes.length; offset += DISH_BATCH_SIZE) {
        const chunk = dataset.dishes.slice(offset, offset + DISH_BATCH_SIZE);
        const dishRows = chunk.map(
          (d) => Prisma.sql`(
            ${d.id},
            ${d.externalId},
            ${d.restaurantId},
            ${d.name},
            ${d.priceInr},
            ${d.vegType}::"VegType",
            ${d.isVegetarian},
            ${d.isVegan},
            ${d.isJainFriendly},
            ${d.dietaryTags}::"DietaryTag"[],
            ${d.allergens}::"Allergen"[],
            ${d.ingredients}::text[],
            ${d.spiceLevel}::"SpiceLevel",
            ${d.spiceLevelValue},
            ${d.prepTimeMinutes},
            ${d.rating},
            NOW()
          )`,
        );

        await tx.$executeRaw(Prisma.sql`
          INSERT INTO "Dish" (
            "id",
            "externalId",
            "restaurantId",
            "name",
            "priceInr",
            "vegType",
            "isVegetarian",
            "isVegan",
            "isJainFriendly",
            "dietaryTags",
            "allergens",
            "ingredients",
            "spiceLevel",
            "spiceLevelValue",
            "prepTimeMinutes",
            "rating",
            "updatedAt"
          )
          VALUES ${Prisma.join(dishRows)}
          ON CONFLICT ("id") DO UPDATE SET
            "externalId" = EXCLUDED."externalId",
            "restaurantId" = EXCLUDED."restaurantId",
            "name" = EXCLUDED."name",
            "priceInr" = EXCLUDED."priceInr",
            "vegType" = EXCLUDED."vegType",
            "isVegetarian" = EXCLUDED."isVegetarian",
            "isVegan" = EXCLUDED."isVegan",
            "isJainFriendly" = EXCLUDED."isJainFriendly",
            "dietaryTags" = EXCLUDED."dietaryTags",
            "allergens" = EXCLUDED."allergens",
            "ingredients" = EXCLUDED."ingredients",
            "spiceLevel" = EXCLUDED."spiceLevel",
            "spiceLevelValue" = EXCLUDED."spiceLevelValue",
            "prepTimeMinutes" = EXCLUDED."prepTimeMinutes",
            "rating" = EXCLUDED."rating",
            "updatedAt" = NOW()
        `);
      }
    },
    { maxWait: 10_000, timeout: 60_000 },
  );

  return dataset.summary;
}
