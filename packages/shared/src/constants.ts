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

export const SPICE_LEVELS = ["NONE", "MILD", "MEDIUM", "SPICY", "EXTRA_SPICY"] as const;

export type SpiceLevel = (typeof SPICE_LEVELS)[number];

export const ORDER_STATUSES = [
  "CONFIRMED",
  "PREPARING",
  "OUT_FOR_DELIVERY",
  "DELIVERED",
  "CANCELLED",
] as const;

export type OrderStatus = (typeof ORDER_STATUSES)[number];

export const USER_ROLES = ["CUSTOMER", "ADMIN", "EVAL"] as const;

export type UserRole = (typeof USER_ROLES)[number];

export const MESSAGE_ROLES = ["USER", "ASSISTANT", "SYSTEM", "TOOL"] as const;

export type MessageRole = (typeof MESSAGE_ROLES)[number];

export const REQUIRED_ENDPOINTS = {
  evalToken: "/api/eval/token",
  mcp: "/mcp",
  health: "/health",
} as const;
