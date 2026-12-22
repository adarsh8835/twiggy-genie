import { z } from "zod";
import { ALLERGENS, DIETARY_TAGS, ORDER_STATUSES, SPICE_LEVELS } from "./constants.js";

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
