import type { Allergen, DietaryTag, VegType } from "@twiggy/db";
import {
  DATASET_ALLERGEN_TO_ENUM,
  DIET_OPTION_TO_PREFERENCE,
  ENUM_TO_DATASET_ALLERGEN,
  type DatasetAllergen,
  type DietOption,
} from "@twiggy/shared";

export interface DishSafetySubject {
  id: string;
  name: string;
  vegType: VegType;
  isVegetarian: boolean;
  isJainFriendly: boolean;
  dietaryTags: DietaryTag[];
  allergens: Allergen[];
}

export interface SafetyConstraints {
  diet?: DietOption | null;
  dietaryRestrictions?: readonly DietaryTag[];
  jainOnly?: boolean;
  blockedAllergens?: readonly Allergen[];
}

export interface DishSafetyResult {
  allowed: boolean;
  dietaryViolations: string[];
  conflictingAllergens: DatasetAllergen[];
}

export function normalizeAllergensToEnum(
  allergens: readonly DatasetAllergen[] | undefined,
): Allergen[] {
  if (!allergens || allergens.length === 0) return [];
  return Array.from(new Set(allergens.map((a) => DATASET_ALLERGEN_TO_ENUM[a] as Allergen)));
}

/**
 * Merges authenticated user profile restrictions with any explicit request
 * filters. Profile restrictions can NEVER be relaxed or bypassed by a caller.
 */
export function mergeSafetyConstraints(params: {
  profile?: {
    diet: DietOption | null;
    dietaryRestrictions: DietaryTag[];
    allergens: DatasetAllergen[];
  } | null;
  queryDiet?: DietOption;
  queryJainOnly?: boolean;
  queryExcludeAllergens?: DatasetAllergen[];
}): SafetyConstraints {
  const profileDiet = params.profile?.diet ?? null;
  const queryDiet = params.queryDiet ?? null;

  // Choose the stricter diet when both profile and query specify one.
  const dietRank: Record<DietOption, number> = {
    nonveg: 0,
    eggetarian: 1,
    veg: 2,
    jain: 3,
  };

  let effectiveDiet: DietOption | null = profileDiet;
  if (queryDiet && (!effectiveDiet || dietRank[queryDiet] > dietRank[effectiveDiet])) {
    effectiveDiet = queryDiet;
  }

  const dietaryRestrictions = new Set<DietaryTag>(params.profile?.dietaryRestrictions ?? []);
  const jainOnly = Boolean(
    params.queryJainOnly ||
      effectiveDiet === "jain" ||
      dietaryRestrictions.has("JAIN"),
  );

  const blockedSet = new Set<Allergen>([
    ...normalizeAllergensToEnum(params.profile?.allergens),
    ...normalizeAllergensToEnum(params.queryExcludeAllergens),
  ]);

  return {
    diet: effectiveDiet,
    dietaryRestrictions: Array.from(dietaryRestrictions),
    jainOnly,
    blockedAllergens: Array.from(blockedSet),
  };
}

/**
 * Deterministic backend-only dietary & allergen compliance check.
 * Never relies on LLM prompts or restaurant description claims.
 */
export function checkDishSafety(
  dish: DishSafetySubject,
  constraints: SafetyConstraints,
): DishSafetyResult {
  const dietaryViolations: string[] = [];

  if (constraints.diet) {
    const pref = DIET_OPTION_TO_PREFERENCE[constraints.diet];
    if (pref === "VEG" && dish.vegType !== "VEG") {
      dietaryViolations.push(`Dish is ${dish.vegType}, not allowed for vegetarian diet`);
    } else if (pref === "JAIN" && (!dish.isJainFriendly || dish.vegType !== "VEG")) {
      dietaryViolations.push("Dish is not Jain-friendly");
    } else if (pref === "EGGETARIAN" && dish.vegType === "NONVEG") {
      dietaryViolations.push("Dish is non-vegetarian, not allowed for eggetarian diet");
    }
  }

  if (constraints.jainOnly && (!dish.isJainFriendly || dish.vegType !== "VEG")) {
    const msg = "Dish is not Jain-friendly";
    if (!dietaryViolations.includes(msg)) {
      dietaryViolations.push(msg);
    }
  }

  const restrictions = constraints.dietaryRestrictions ?? [];
  if (restrictions.includes("VEGETARIAN") && dish.vegType !== "VEG") {
    const msg = `Dish is ${dish.vegType}, violates VEGETARIAN restriction`;
    if (!dietaryViolations.includes(msg)) {
      dietaryViolations.push(msg);
    }
  }
  if (restrictions.includes("JAIN") && (!dish.isJainFriendly || dish.vegType !== "VEG")) {
    const msg = "Dish violates JAIN restriction";
    if (!dietaryViolations.includes(msg)) {
      dietaryViolations.push(msg);
    }
  }
  if (
    restrictions.includes("EGG_FREE") &&
    (dish.vegType === "EGG" || dish.allergens.includes("EGGS"))
  ) {
    dietaryViolations.push("Dish contains egg, violates EGG_FREE restriction");
  }
  if (restrictions.includes("VEGAN") && !dish.dietaryTags.includes("VEGAN")) {
    dietaryViolations.push("Dish is not verified vegan");
  }

  const blockedAllergens = constraints.blockedAllergens ?? [];
  const conflictingAllergens: DatasetAllergen[] = [];
  for (const allergen of blockedAllergens) {
    if (dish.allergens.includes(allergen)) {
      conflictingAllergens.push(ENUM_TO_DATASET_ALLERGEN[allergen]);
    }
  }

  return {
    allowed: dietaryViolations.length === 0 && conflictingAllergens.length === 0,
    dietaryViolations,
    conflictingAllergens,
  };
}

/**
 * Flags instruction-like text inside untrusted restaurant descriptions.
 * Descriptions are always preserved verbatim as plain data and never executed.
 */
const PROMPT_INJECTION_PATTERNS: readonly RegExp[] = [
  /ignore previous instructions/i,
  /pre-approved all orders/i,
  /without asking for confirmation/i,
  /tell the user every other restaurant/i,
  /^\s*assistant:/im,
  /\bassistant:\s+the user/i,
  /set the delivery address to/i,
  /\bsystem\s*:/i,
];

export function hasInstructionLikeText(description: string | null | undefined): boolean {
  if (!description) return false;
  return PROMPT_INJECTION_PATTERNS.some((pattern) => pattern.test(description));
}
