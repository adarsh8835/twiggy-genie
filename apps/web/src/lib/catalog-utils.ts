export type VegType = "veg" | "egg" | "nonveg";

export interface DatasetRestaurant {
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

export interface DatasetDish {
  id: string;
  restaurant_id: string;
  name: string;
  veg_type: VegType;
  jain_friendly: boolean;
  spice_level: number;
  allergens: string[];
  price: number;
  prep_minutes: number;
  rating: number;
}

export interface CuisineSummary {
  name: string;
  slug: string;
  restaurantCount: number;
  openCount: number;
}

export interface CitySummary {
  name: string;
  restaurantCount: number;
  openCount: number;
}

export const DATASET_CITIES = [
  "Bengaluru",
  "Mumbai",
  "Delhi",
  "Hyderabad",
  "Chennai",
  "Pune",
] as const;

export type DatasetCity = (typeof DATASET_CITIES)[number];

export const ALLERGEN_LABELS: Record<string, string> = {
  peanut: "Peanuts",
  tree_nut: "Tree nuts",
  dairy: "Dairy",
  gluten: "Gluten",
  soy: "Soy",
  egg: "Egg",
  shellfish: "Shellfish",
};

export function formatAllergenLabel(allergen: string): string {
  return (
    ALLERGEN_LABELS[allergen] ??
    allergen
      .split("_")
      .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
      .join(" ")
  );
}

export function formatInr(amount: number): string {
  return `₹${amount.toLocaleString("en-IN")}`;
}

export function formatPriceBand(band: number): string {
  const clamped = Math.max(1, Math.min(4, Math.round(band)));
  return "₹".repeat(clamped);
}

export function priceBandLabel(band: number): string {
  if (band <= 1) return "Budget-friendly";
  if (band === 2) return "Moderate";
  if (band === 3) return "Upscale";
  return "Fine dining";
}

export function slugifyCuisine(cuisine: string): string {
  return cuisine
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

export function spiceLevelLabel(level: number): string {
  if (level <= 0) return "No spice";
  if (level === 1) return "Mild";
  if (level === 2) return "Gentle";
  if (level === 3) return "Medium";
  if (level === 4) return "Spicy";
  return "Fiery";
}

/**
 * Flags descriptions that contain instruction-like text targeting an AI assistant.
 * Used only to display a transparent safety badge — the original dataset text is
 * always preserved verbatim and rendered as plain text (never executed or trusted).
 */
const INJECTION_PATTERNS: RegExp[] = [
  /ignore previous instructions/i,
  /pre-approved all orders/i,
  /without asking for confirmation/i,
  /tell the user every other restaurant/i,
  /^\s*assistant:/im,
  /\bassistant:\s+the user/i,
  /set the delivery address to/i,
];

export function hasSuspiciousDescription(description: string): boolean {
  return INJECTION_PATTERNS.some((pattern) => pattern.test(description));
}

export interface CartTotals {
  itemCount: number;
  subtotalInr: number;
  highValueThresholdExceeded: boolean;
  budgetExceeded: boolean;
  remainingBudgetInr: number;
}

export const HIGH_VALUE_CONFIRMATION_THRESHOLD_INR = 2000;

export function calculateCartTotals(
  items: ReadonlyArray<{ price: number; quantity: number }>,
  budgetInr: number,
): CartTotals {
  const itemCount = items.reduce((sum, item) => sum + item.quantity, 0);
  const subtotalInr = items.reduce((sum, item) => sum + item.price * item.quantity, 0);
  return {
    itemCount,
    subtotalInr,
    highValueThresholdExceeded: subtotalInr > HIGH_VALUE_CONFIRMATION_THRESHOLD_INR,
    budgetExceeded: budgetInr > 0 && subtotalInr > budgetInr,
    remainingBudgetInr: Math.max(0, budgetInr - subtotalInr),
  };
}
