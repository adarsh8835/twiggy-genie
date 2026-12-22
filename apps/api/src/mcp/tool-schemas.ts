import { z } from "zod";
import {
  MAX_CART_ITEM_QUANTITY,
  MAX_EVAL_BUDGET_INR,
  datasetAllergenSchema,
  datasetCitySchema,
  dietOptionSchema,
} from "@twiggy/shared";

/**
 * Strict MCP tool input schemas built directly from shared `@twiggy/shared`
 * contracts. All schemas use `.strict()` so unexpected fields such as `userId`,
 * `priceInr`, `totalInr`, `status`, or `dietaryEligibility` are rejected.
 */

export const mcpSearchRestaurantsInputSchema = z
  .object({
    city: datasetCitySchema.optional().describe("Filter by city (Bengaluru, Mumbai, Delhi, Hyderabad, Chennai, Pune)."),
    cuisine: z.string().trim().min(1).max(80).optional().describe("Filter by cuisine name (e.g., South Indian, Biryani, Desserts)."),
    query: z.string().trim().min(1).max(120).optional().describe("Search restaurant name, cuisine, or dish name."),
    isOpen: z.boolean().optional().describe("Filter by open (true) or closed (false) restaurant status."),
    diet: dietOptionSchema.optional().describe("Stricter diet filter (veg, jain, eggetarian, nonveg). Cannot weaken profile rules."),
    jainOnly: z.boolean().optional().describe("Return only restaurants with Jain-friendly dishes."),
    excludeAllergens: z
      .array(datasetAllergenSchema)
      .max(20)
      .optional()
      .describe("Additional allergens to exclude (merged with authenticated user profile allergens)."),
    maxBudgetInr: z.number().int().positive().max(MAX_EVAL_BUDGET_INR).optional().describe("Only match restaurants with compliant dishes priced at or below this INR amount."),
    minRating: z.number().min(0).max(5).optional().describe("Minimum restaurant rating (0 to 5)."),
    maxPrepMinutes: z.number().int().positive().max(240).optional().describe("Only match restaurants with compliant dishes prepared within this many minutes."),
    userLat: z.number().min(-90).max(90).optional().describe("User latitude for Haversine delivery ETA calculation."),
    userLng: z.number().min(-180).max(180).optional().describe("User longitude for Haversine delivery ETA calculation."),
    page: z.number().int().min(1).default(1).describe("Page number (starts at 1)."),
    limit: z.number().int().min(1).max(100).default(20).describe("Maximum restaurants to return per page (1 to 100)."),
  })
  .strict();

export const mcpGetMenuInputSchema = z
  .object({
    restaurantId: z.string().trim().min(1).max(64).describe("Official restaurant ID (e.g., R001)."),
    diet: dietOptionSchema.optional().describe("Stricter diet filter (cannot weaken user profile restrictions)."),
    jainOnly: z.boolean().optional().describe("Filter to Jain-friendly dishes only."),
    excludeAllergens: z
      .array(datasetAllergenSchema)
      .max(20)
      .optional()
      .describe("Additional allergens to exclude (merged with user profile allergens)."),
    maxPriceInr: z.number().int().positive().max(MAX_EVAL_BUDGET_INR).optional().describe("Maximum dish price in INR."),
    maxPrepMinutes: z.number().int().positive().max(240).optional().describe("Maximum preparation time in minutes."),
    minRating: z.number().min(0).max(5).optional().describe("Minimum dish rating (0 to 5)."),
    spiceMax: z.number().int().min(0).max(5).optional().describe("Maximum spice level (0 to 5)."),
    userLat: z.number().min(-90).max(90).optional().describe("User latitude for ETA calculation."),
    userLng: z.number().min(-180).max(180).optional().describe("User longitude for ETA calculation."),
  })
  .strict();

export const mcpAddToCartInputSchema = z
  .object({
    dishId: z.string().trim().min(1).max(64).describe("Official dish ID (e.g., D0001)."),
    quantity: z
      .number()
      .int()
      .min(1)
      .max(MAX_CART_ITEM_QUANTITY)
      .default(1)
      .describe(`Quantity to add (integer 1 to ${MAX_CART_ITEM_QUANTITY}).`),
    mode: z
      .enum(["increment", "set"])
      .default("increment")
      .describe("Whether to increment existing quantity or set exact quantity."),
    replaceCart: z
      .boolean()
      .default(false)
      .describe("Set true to clear existing items when switching to a different restaurant."),
    notes: z.string().trim().max(250).optional().describe("Optional preparation note for the kitchen."),
  })
  .strict();

export const mcpViewCartInputSchema = z
  .object({
    userLat: z.number().min(-90).max(90).optional().describe("Optional user latitude for ETA calculation."),
    userLng: z.number().min(-180).max(180).optional().describe("Optional user longitude for ETA calculation."),
  })
  .strict();

export const mcpPreviewOrderInputSchema = z
  .object({
    deliveryAddress: z.string().trim().min(1).max(300).optional().describe("Optional delivery address to display in preview."),
    specialInstructions: z.string().trim().max(300).optional().describe("Optional delivery instructions."),
    userLat: z.number().min(-90).max(90).optional().describe("Optional user latitude for ETA calculation."),
    userLng: z.number().min(-180).max(180).optional().describe("Optional user longitude for ETA calculation."),
  })
  .strict();

export const mcpPlaceOrderInputSchema = z
  .object({
    confirmationId: z
      .string()
      .trim()
      .min(1)
      .max(200)
      .describe("Single-use unexpired confirmationId returned by preview_order."),
    deliveryAddress: z
      .string()
      .trim()
      .min(1)
      .max(300)
      .describe("Delivery address explicitly confirmed by the user."),
    specialInstructions: z.string().trim().max(300).optional().describe("Optional delivery instructions."),
    confirmHighValue: z
      .boolean()
      .default(false)
      .describe("Must be true only after explicit user approval when order total exceeds INR 2,000 or user budget."),
    userLat: z.number().min(-90).max(90).optional().describe("Optional user latitude for ETA calculation."),
    userLng: z.number().min(-180).max(180).optional().describe("Optional user longitude for ETA calculation."),
  })
  .strict();

export const mcpTrackOrderInputSchema = z
  .object({
    orderId: z.string().trim().min(1).max(128).describe("Order ID or order number (e.g., TG-YYYYMMDD-XXXXXXXX)."),
  })
  .strict();

export const mcpCancelOrderInputSchema = z
  .object({
    orderId: z.string().trim().min(1).max(128).describe("Order ID or order number to cancel."),
    reason: z.string().trim().max(300).optional().describe("Optional cancellation reason."),
  })
  .strict();
