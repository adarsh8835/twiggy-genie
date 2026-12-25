import { z } from "zod";
import {
  ALLERGENS,
  CHAT_MAX_MESSAGE_LENGTH,
  DATASET_ALLERGENS,
  DATASET_CITIES,
  DIETARY_TAGS,
  DIET_OPTIONS,
  MAX_CART_ITEM_QUANTITY,
  MESSAGE_ROLES,
  ORDER_STATUSES,
  SPICE_LEVELS,
  USER_ROLES,
  type DatasetCity,
} from "./constants.js";

export const healthResponseSchema = z.object({
  status: z.enum(["ok", "degraded"]),
  service: z.string(),
  version: z.string(),
  timestamp: z.string().datetime(),
  uptimeSeconds: z.number().nonnegative(),
  checks: z.object({
    database: z.enum(["connected", "unconfigured", "disconnected"]),
  }),
});

export type HealthResponse = z.infer<typeof healthResponseSchema>;

export const apiErrorSchema = z.object({
  error: z.object({
    code: z.string(),
    message: z.string(),
    requestId: z.string().optional(),
    details: z.unknown().optional(),
  }),
});

export type ApiErrorResponse = z.infer<typeof apiErrorSchema>;

export const paginationQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export type PaginationQuery = z.infer<typeof paginationQuerySchema>;

export const dietaryTagSchema = z.enum(DIETARY_TAGS);
export const allergenSchema = z.enum(ALLERGENS);
export const spiceLevelSchema = z.enum(SPICE_LEVELS);
export const orderStatusSchema = z.enum(ORDER_STATUSES);

export const currencyInrSchema = z.number().int().nonnegative();

export const MAX_EVAL_BUDGET_INR = 1_000_000;

export const dietOptionSchema = z.enum(DIET_OPTIONS);

export const datasetAllergenSchema = z.enum(DATASET_ALLERGENS);

const CITY_LOOKUP = new Map<string, DatasetCity>(
  DATASET_CITIES.map((city) => [city.toLowerCase(), city]),
);

export const datasetCitySchema = z
  .string()
  .trim()
  .min(1, "city is required")
  .transform((value, ctx) => {
    const canonical = CITY_LOOKUP.get(value.toLowerCase());
    if (!canonical) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: `Unsupported city "${value}". Expected one of: ${DATASET_CITIES.join(", ")}`,
      });
      return z.NEVER;
    }
    return canonical;
  });

export const evalTokenRequestSchema = z
  .object({
    diet: dietOptionSchema,
    allergens: z
      .array(datasetAllergenSchema)
      .max(20, "allergens cannot exceed 20 entries")
      .default([])
      .transform((items) => Array.from(new Set(items))),
    city: datasetCitySchema,
    budget: z
      .number({ invalid_type_error: "budget must be a positive integer in INR" })
      .int("budget must be a whole INR amount")
      .positive("budget must be greater than 0")
      .max(MAX_EVAL_BUDGET_INR, `budget must not exceed ${MAX_EVAL_BUDGET_INR} INR`),
  })
  .strict();

export type EvalTokenRequest = z.infer<typeof evalTokenRequestSchema>;

export const evalTokenResponseSchema = z
  .object({
    token: z.string().min(1),
  })
  .strict();

export type EvalTokenResponse = z.infer<typeof evalTokenResponseSchema>;

export const authenticatedUserResponseSchema = z.object({
  user: z.object({
    id: z.string(),
    role: z.enum(USER_ROLES),
    name: z.string(),
  }),
  profile: z
    .object({
      diet: dietOptionSchema.nullable(),
      dietaryRestrictions: z.array(dietaryTagSchema),
      allergens: z.array(datasetAllergenSchema),
      city: z.string().nullable(),
      budget: z.number().int().positive().nullable(),
    })
    .nullable(),
  session: z.object({
    id: z.string(),
    expiresAt: z.string().datetime(),
  }),
});

export type AuthenticatedUserResponse = z.infer<typeof authenticatedUserResponseSchema>;

// ── Phase 5 — Commerce Discovery, Cart & Orders Schemas ────────────────────────

const queryBooleanSchema = z
  .union([z.boolean(), z.enum(["true", "false"])])
  .transform((val) => (typeof val === "boolean" ? val : val === "true"));

const queryAllergensSchema = z
  .union([z.string(), z.array(z.string())])
  .transform((raw) => {
    const items = Array.isArray(raw) ? raw : raw.split(",");
    return items
      .map((item) => item.trim())
      .filter((item) => item.length > 0);
  })
  .pipe(z.array(datasetAllergenSchema).max(20))
  .transform((items) => Array.from(new Set(items)));

export const searchRestaurantsQuerySchema = z.object({
  city: datasetCitySchema.optional(),
  cuisine: z.string().trim().min(1).max(80).optional(),
  query: z.string().trim().min(1).max(120).optional(),
  isOpen: queryBooleanSchema.optional(),
  diet: dietOptionSchema.optional(),
  jainOnly: queryBooleanSchema.optional(),
  excludeAllergens: queryAllergensSchema.optional(),
  maxBudgetInr: z.coerce.number().int().positive().max(MAX_EVAL_BUDGET_INR).optional(),
  minRating: z.coerce.number().min(0).max(5).optional(),
  maxPrepMinutes: z.coerce.number().int().positive().max(240).optional(),
  userLat: z.coerce.number().min(-90).max(90).optional(),
  userLng: z.coerce.number().min(-180).max(180).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export type SearchRestaurantsQuery = z.infer<typeof searchRestaurantsQuerySchema>;

export const getMenuQuerySchema = z.object({
  diet: dietOptionSchema.optional(),
  jainOnly: queryBooleanSchema.optional(),
  excludeAllergens: queryAllergensSchema.optional(),
  maxPriceInr: z.coerce.number().int().positive().max(MAX_EVAL_BUDGET_INR).optional(),
  maxPrepMinutes: z.coerce.number().int().positive().max(240).optional(),
  minRating: z.coerce.number().min(0).max(5).optional(),
  spiceMax: z.coerce.number().int().min(0).max(5).optional(),
  userLat: z.coerce.number().min(-90).max(90).optional(),
  userLng: z.coerce.number().min(-180).max(180).optional(),
});

export type GetMenuQuery = z.infer<typeof getMenuQuerySchema>;

export const addToCartRequestSchema = z
  .object({
    dishId: z.string().trim().min(1).max(64),
    quantity: z
      .number({ invalid_type_error: "quantity must be a positive integer" })
      .int("quantity must be an integer")
      .min(1, "quantity must be at least 1")
      .max(MAX_CART_ITEM_QUANTITY, `quantity cannot exceed ${MAX_CART_ITEM_QUANTITY}`)
      .default(1),
    mode: z.enum(["increment", "set"]).default("increment"),
    replaceCart: z.boolean().default(false),
    notes: z.string().trim().max(250).optional(),
  })
  .strict();

export type AddToCartRequest = z.infer<typeof addToCartRequestSchema>;

export const updateCartItemQuantitySchema = z
  .object({
    quantity: z
      .number({ invalid_type_error: "quantity must be an integer between 0 and 20" })
      .int("quantity must be an integer")
      .min(0, "quantity must be 0 or greater")
      .max(MAX_CART_ITEM_QUANTITY, `quantity cannot exceed ${MAX_CART_ITEM_QUANTITY}`),
    notes: z.string().trim().max(250).optional(),
  })
  .strict();

export type UpdateCartItemQuantityRequest = z.infer<typeof updateCartItemQuantitySchema>;

export const promoCodeSchema = z
  .string()
  .trim()
  .min(1)
  .max(32)
  .regex(/^[A-Za-z0-9_-]+$/, "promoCode may only contain letters, numbers, hyphens, and underscores")
  .transform((val) => val.toUpperCase());

export const cartQuerySchema = z.object({
  promoCode: promoCodeSchema.optional(),
});

export type CartQuery = z.infer<typeof cartQuerySchema>;

export const previewOrderRequestSchema = z
  .object({
    deliveryAddress: z.string().trim().min(1).max(300).optional(),
    specialInstructions: z.string().trim().max(300).optional(),
    promoCode: promoCodeSchema.optional(),
    userLat: z.number().min(-90).max(90).optional(),
    userLng: z.number().min(-180).max(180).optional(),
  })
  .strict();

export type PreviewOrderRequest = z.infer<typeof previewOrderRequestSchema>;

export const placeOrderRequestSchema = z
  .object({
    confirmationId: z.string().trim().min(1).max(200),
    deliveryAddress: z.string().trim().min(1, "deliveryAddress is required").max(300),
    specialInstructions: z.string().trim().max(300).optional(),
    promoCode: promoCodeSchema.optional(),
    confirmHighValue: z.boolean().default(false),
    userLat: z.number().min(-90).max(90).optional(),
    userLng: z.number().min(-180).max(180).optional(),
  })
  .strict();

export type PlaceOrderRequest = z.infer<typeof placeOrderRequestSchema>;

export const cancelOrderRequestSchema = z
  .object({
    reason: z.string().trim().max(300).optional(),
  })
  .strict();

export type CancelOrderRequest = z.infer<typeof cancelOrderRequestSchema>;

export const updateOrderStatusRequestSchema = z
  .object({
    status: orderStatusSchema,
    reason: z.string().trim().max(300).optional(),
  })
  .strict();

export type UpdateOrderStatusRequest = z.infer<typeof updateOrderStatusRequestSchema>;

// ── Phase 7 — Genie Conversational Agent & Conversations Schemas ───────────────

export const chatRequestSchema = z
  .object({
    conversationId: z.string().trim().min(1).max(128).optional(),
    message: z
      .string()
      .trim()
      .min(1, "message cannot be empty")
      .max(CHAT_MAX_MESSAGE_LENGTH, `message cannot exceed ${CHAT_MAX_MESSAGE_LENGTH} characters`),
    userLat: z.number().min(-90).max(90).optional(),
    userLng: z.number().min(-180).max(180).optional(),
  })
  .strict();

export type ChatRequest = z.infer<typeof chatRequestSchema>;

export const conversationSummarySchema = z.object({
  id: z.string(),
  title: z.string().nullable(),
  messageCount: z.number().int().nonnegative(),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
});

export type ConversationSummary = z.infer<typeof conversationSummarySchema>;

export const conversationMessageSchema = z.object({
  id: z.string(),
  role: z.enum(MESSAGE_ROLES),
  content: z.string(),
  toolCalls: z.unknown().nullable(),
  toolResults: z.unknown().nullable(),
  createdAt: z.string().datetime(),
});

export type ConversationMessage = z.infer<typeof conversationMessageSchema>;

export const conversationDetailSchema = z.object({
  id: z.string(),
  title: z.string().nullable(),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
  messages: z.array(conversationMessageSchema),
});

export type ConversationDetail = z.infer<typeof conversationDetailSchema>;

export type ChatSseEvent =
  | { type: "conversation"; conversationId: string; title: string | null }
  | { type: "tool_call"; toolName: string; argsSummary: Record<string, unknown> }
  | { type: "tool_result"; toolName: string; ok: boolean; errorCode?: string }
  | { type: "restaurants"; data: Record<string, unknown> }
  | { type: "menu"; data: Record<string, unknown> }
  | { type: "cart"; data: Record<string, unknown> }
  | { type: "preview"; data: Record<string, unknown> }
  | { type: "order"; data: Record<string, unknown> }
  | { type: "delta"; text: string }
  | {
      type: "done";
      conversationId: string;
      messageId: string;
      toolCallsCount: number;
      usage?: { promptTokens: number; completionTokens: number; totalTokens: number };
    }
  | { type: "error"; code: string; message: string };
