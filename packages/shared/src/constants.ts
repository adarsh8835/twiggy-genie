export const APP_NAME = "Twiggy Genie";
export const APP_TAGLINE = "Your cravings. Your AI. Your order.";

/**
 * Exact MCP tool names required by the hackathon specification.
 * Do not rename or remove any entry.
 */
export const MCP_TOOL_NAMES = [
  "search_restaurants",
  "get_menu",
  "add_to_cart",
  "view_cart",
  "preview_order",
  "place_order",
  "track_order",
  "cancel_order",
] as const;

export type McpToolName = (typeof MCP_TOOL_NAMES)[number];

export const DIETARY_TAGS = [
  "VEGETARIAN",
  "VEGAN",
  "GLUTEN_FREE",
  "DAIRY_FREE",
  "NUT_FREE",
  "JAIN",
  "HALAL",
  "HIGH_PROTEIN",
  "LOW_CARB",
  "EGG_FREE",
] as const;

export type DietaryTag = (typeof DIETARY_TAGS)[number];

export const ALLERGENS = [
  "PEANUTS",
  "TREE_NUTS",
  "DAIRY",
  "EGGS",
  "GLUTEN",
  "SOY",
  "SHELLFISH",
  "FISH",
  "SESAME",
  "MUSTARD",
] as const;

export type Allergen = (typeof ALLERGENS)[number];

/**
 * Exact diet options accepted by POST /api/eval/token and user profiles.
 */
export const DIET_OPTIONS = ["veg", "jain", "eggetarian", "nonveg"] as const;

export type DietOption = (typeof DIET_OPTIONS)[number];

export const DIET_PREFERENCES = ["VEG", "JAIN", "EGGETARIAN", "NONVEG"] as const;

export type DietPreference = (typeof DIET_PREFERENCES)[number];

export const DIET_OPTION_TO_PREFERENCE: Record<DietOption, DietPreference> = {
  veg: "VEG",
  jain: "JAIN",
  eggetarian: "EGGETARIAN",
  nonveg: "NONVEG",
};

export const DIET_PREFERENCE_TO_OPTION: Record<DietPreference, DietOption> = {
  VEG: "veg",
  JAIN: "jain",
  EGGETARIAN: "eggetarian",
  NONVEG: "nonveg",
};

export const DIET_OPTION_TO_DIETARY_TAGS: Record<DietOption, readonly DietaryTag[]> = {
  veg: ["VEGETARIAN", "EGG_FREE"],
  jain: ["JAIN", "VEGETARIAN", "EGG_FREE"],
  eggetarian: [],
  nonveg: [],
};

/**
 * Dataset-style lowercase allergen identifiers accepted by POST /api/eval/token.
 * Maps 1:1 to the canonical Prisma `Allergen` enum.
 */
export const DATASET_ALLERGENS = [
  "peanut",
  "tree_nut",
  "dairy",
  "egg",
  "gluten",
  "soy",
  "shellfish",
  "fish",
  "sesame",
  "mustard",
] as const;

export type DatasetAllergen = (typeof DATASET_ALLERGENS)[number];

export const DATASET_ALLERGEN_TO_ENUM: Record<DatasetAllergen, Allergen> = {
  peanut: "PEANUTS",
  tree_nut: "TREE_NUTS",
  dairy: "DAIRY",
  egg: "EGGS",
  gluten: "GLUTEN",
  soy: "SOY",
  shellfish: "SHELLFISH",
  fish: "FISH",
  sesame: "SESAME",
  mustard: "MUSTARD",
};

export const ENUM_TO_DATASET_ALLERGEN: Record<Allergen, DatasetAllergen> = {
  PEANUTS: "peanut",
  TREE_NUTS: "tree_nut",
  DAIRY: "dairy",
  EGGS: "egg",
  GLUTEN: "gluten",
  SOY: "soy",
  SHELLFISH: "shellfish",
  FISH: "fish",
  SESAME: "sesame",
  MUSTARD: "mustard",
};

/**
 * Official cities represented in the Twiggy Genie dataset.
 */
export const DATASET_CITIES = [
  "Bengaluru",
  "Mumbai",
  "Delhi",
  "Hyderabad",
  "Chennai",
  "Pune",
] as const;

export type DatasetCity = (typeof DATASET_CITIES)[number];

export const SPICE_LEVELS = ["NONE", "MILD", "MEDIUM", "SPICY", "EXTRA_SPICY"] as const;

export type SpiceLevel = (typeof SPICE_LEVELS)[number];

export const ORDER_STATUSES = [
  "PLACED",
  "ACCEPTED",
  "CONFIRMED",
  "PREPARING",
  "OUT_FOR_DELIVERY",
  "DELIVERED",
  "CANCELLED",
] as const;

export type OrderStatus = (typeof ORDER_STATUSES)[number];

/**
 * Valid status-based cancellation rules.
 * Once preparation has begun (PREPARING or later), cancellation is rejected.
 */
export const ORDER_CANCELLABLE_STATUSES = [
  "PLACED",
  "ACCEPTED",
  "CONFIRMED",
] as const;

export const ORDER_STATUS_TRANSITIONS: Record<OrderStatus, readonly OrderStatus[]> = {
  PLACED: ["ACCEPTED", "CANCELLED"],
  ACCEPTED: ["PREPARING", "CANCELLED"],
  CONFIRMED: ["PREPARING", "CANCELLED"],
  PREPARING: ["OUT_FOR_DELIVERY"],
  OUT_FOR_DELIVERY: ["DELIVERED"],
  DELIVERED: [],
  CANCELLED: [],
};

export const HIGH_VALUE_ORDER_THRESHOLD_INR = 2000;
export const MAX_CART_ITEM_QUANTITY = 20;
export const ORDER_CONFIRMATION_TTL_SECONDS = 600; // 10 minutes

/**
 * Documented delivery ETA estimation constants:
 * travelMinutes = ceil((distanceKm / AVERAGE_COURIER_SPEED_KMH) * 60) + PICKUP_HANDOFF_MINUTES
 * When user coordinates are not provided, DEFAULT_TRAVEL_MINUTES is used.
 */
export const AVERAGE_COURIER_SPEED_KMH = 22;
export const PICKUP_HANDOFF_MINUTES = 5;
export const DEFAULT_TRAVEL_MINUTES = 15;
export const DEFAULT_TIMEZONE_OFFSET_MINUTES = 330; // IST (UTC+05:30)

export const USER_ROLES = ["CUSTOMER", "ADMIN", "EVAL"] as const;

export type UserRole = (typeof USER_ROLES)[number];

export const MESSAGE_ROLES = ["USER", "ASSISTANT", "SYSTEM", "TOOL"] as const;

export type MessageRole = (typeof MESSAGE_ROLES)[number];

export const REQUIRED_ENDPOINTS = {
  evalToken: "/api/eval/token",
  mcp: "/mcp",
  health: "/health",
  chat: "/api/chat",
  conversations: "/api/conversations",
} as const;

export const CHAT_MAX_MESSAGE_LENGTH = 2000;
export const CHAT_MAX_HISTORY_MESSAGES = 40;
export const CHAT_MAX_TOOL_ITERATIONS = 8;
