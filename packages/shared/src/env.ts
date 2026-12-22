import { z } from "zod";

const optionalNonEmptyString = z
  .string()
  .trim()
  .transform((value) => (value.length === 0 ? undefined : value))
  .optional();

const optionalPort = z.preprocess(
  (value) => (value === "" || value === undefined ? undefined : value),
  z.coerce.number().int().min(1).max(65535).optional(),
);

/**
 * Runtime environment schema for `apps/api`.
 * Phase 1 allows DATABASE_URL / AI / JWT secrets to remain unset until their
 * respective phases, while still validating format whenever provided.
 */
export const apiEnvSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: optionalPort,
  API_PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  CORS_ORIGINS: z.string().default("http://localhost:3000"),
  DATABASE_URL: optionalNonEmptyString.refine(
    (value) => !value || /^postgres(ql)?:\/\//.test(value),
    "DATABASE_URL must be a valid PostgreSQL connection string",
  ),
  DIRECT_URL: optionalNonEmptyString.refine(
    (value) => !value || /^postgres(ql)?:\/\//.test(value),
    "DIRECT_URL must be a valid PostgreSQL connection string",
  ),
  JWT_SECRET: optionalNonEmptyString.refine(
    (value) => !value || value.length >= 32,
    "JWT_SECRET must be at least 32 characters long",
  ),
  EVAL_TOKEN_SECRET: optionalNonEmptyString.refine(
    (value) => !value || value.length >= 32,
    "EVAL_TOKEN_SECRET must be at least 32 characters long",
  ),
  EVAL_TOKEN_TTL_SECONDS: z.coerce
    .number()
    .int()
    .min(60, "EVAL_TOKEN_TTL_SECONDS must be at least 60 seconds")
    .max(604800, "EVAL_TOKEN_TTL_SECONDS must be at most 604800 seconds (7 days)")
    .default(3600),
  GEMINI_API_KEY: optionalNonEmptyString,
  GEMINI_MODEL: z.string().trim().min(1).default("gemini-3.5-flash-lite"),
  MCP_PATH: z
    .string()
    .trim()
    .startsWith("/")
    .default("/mcp"),
});

export type ApiEnv = z.infer<typeof apiEnvSchema>;

export function parseApiEnv(source: Record<string, string | undefined>): ApiEnv {
  const result = apiEnvSchema.safeParse(source);
  if (!result.success) {
    const formatted = result.error.issues
      .map((issue) => `${issue.path.join(".") || "env"}: ${issue.message}`)
      .join("; ");
    throw new Error(`Invalid API environment configuration: ${formatted}`);
  }
  return result.data;
}

export function parseCorsOrigins(raw: string): string[] {
  return raw
    .split(",")
    .map((origin) => origin.trim().replace(/\/+$/, ""))
    .filter((origin) => origin.length > 0);
}

/**
 * Resolves the HTTP listen port: prefers Render/host-injected `PORT`,
 * falling back to `API_PORT` for local development.
 */
export function resolveApiPort(env: Pick<ApiEnv, "PORT" | "API_PORT">): number {
  return env.PORT ?? env.API_PORT;
}

/**
 * Normalizes a public API base URL by trimming whitespace and removing trailing slashes.
 */
export function normalizeApiBaseUrl(
  raw: string | undefined,
  fallback = "http://localhost:4000",
): string {
  const candidate = raw?.trim();
  if (!candidate) return fallback;
  return candidate.replace(/\/+$/, "");
}
