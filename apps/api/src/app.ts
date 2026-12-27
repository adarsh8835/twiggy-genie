import crypto from "node:crypto";
import cors from "cors";
import express, { type Express, type NextFunction, type Request, type Response } from "express";
import helmet from "helmet";
import type { PrismaClient } from "@twiggy/db";
import {
  REQUIRED_ENDPOINTS,
  evalTokenRequestSchema,
  evalTokenResponseSchema,
  parseCorsOrigins,
  type ApiEnv,
  type ApiErrorResponse,
  type AuthenticatedUserResponse,
  type HealthResponse,
} from "@twiggy/shared";
import {
  type EvalAuthStore,
  issueEvalToken,
} from "./auth/eval-service.js";
import {
  type AuthenticatedRequest,
  createRequireAuthMiddleware,
} from "./auth/middleware.js";
import type { GenieLlmClient } from "./agent/llm-provider.js";
import { AppError } from "./errors.js";
import { createMcpRouter } from "./mcp/router.js";
import { type ApiRateLimitConfig, createRateLimiters } from "./rate-limit.js";
import { createChatRouter } from "./routes/chat.js";
import { createCommerceRouter } from "./routes/commerce.js";

export { AppError };

export type DatabaseHealthStatus = "connected" | "unconfigured" | "disconnected";

export interface AppDependencies {
  env: ApiEnv;
  checkDatabase: () => Promise<DatabaseHealthStatus>;
  prisma?: PrismaClient;
  authStore?: EvalAuthStore;
  llmClient?: GenieLlmClient;
  rateLimits?: ApiRateLimitConfig;
  now?: () => Date;
  version?: string;
}

function getRequestId(res: Response): string | undefined {
  return typeof res.locals.requestId === "string" ? res.locals.requestId : undefined;
}

export function createApp({
  env,
  checkDatabase,
  prisma,
  authStore,
  llmClient,
  rateLimits,
  now,
  version = "0.1.0",
}: AppDependencies): Express {
  const app = express();
  const allowedOrigins = parseCorsOrigins(env.CORS_ORIGINS);
  const limiters = createRateLimiters(rateLimits);

  app.disable("x-powered-by");
  // Trust Render's single reverse proxy hop in production for accurate req.ip rate limiting.
  app.set("trust proxy", env.NODE_ENV === "production" ? 1 : false);

  app.use((req: Request, res: Response, next: NextFunction) => {
    const incomingId = req.header("x-request-id");
    const requestId =
      incomingId && incomingId.length > 0 && incomingId.length <= 128
        ? incomingId
        : crypto.randomUUID();
    res.locals.requestId = requestId;
    res.setHeader("x-request-id", requestId);
    next();
  });

  app.use(helmet());
  app.use(
    cors({
      origin(origin, callback) {
        if (!origin || allowedOrigins.includes(origin)) {
          callback(null, true);
          return;
        }
        callback(new AppError(403, "CORS_FORBIDDEN", "Origin is not allowed by CORS policy"));
      },
      credentials: true,
      exposedHeaders: ["Mcp-Session-Id", "x-request-id"],
    }),
  );
  app.use(express.json({ limit: "1mb" }));
  app.use(limiters.global);

  app.get("/", (_req: Request, res: Response) => {
    res.status(200).json({
      service: "Twiggy Genie API",
      status: "ok",
      message: "Twiggy Genie backend is running.",
      health: REQUIRED_ENDPOINTS.health,
      mcp: env.MCP_PATH,
      documentation: "https://github.com/adarsh8835/twiggy-genie",
    });
  });

  app.get(REQUIRED_ENDPOINTS.health, async (_req: Request, res: Response, next: NextFunction) => {
    try {
      const database = await checkDatabase();
      const status = database === "disconnected" ? "degraded" : "ok";
      const payload: HealthResponse = {
        status,
        service: "twiggy-genie-api",
        version,
        timestamp: new Date().toISOString(),
        uptimeSeconds: Math.round(process.uptime() * 100) / 100,
        checks: { database },
      };
      res.status(status === "ok" ? 200 : 503).json(payload);
    } catch (error) {
      next(error);
    }
  });

  app.post(
    REQUIRED_ENDPOINTS.evalToken,
    limiters.evalToken,
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        res.setHeader("Cache-Control", "no-store");
        res.setHeader("Pragma", "no-cache");

        const parsed = evalTokenRequestSchema.safeParse(req.body);
        if (!parsed.success) {
          throw new AppError(
            400,
            "VALIDATION_ERROR",
            "Invalid evaluation token request payload",
            parsed.error.issues.map((issue) => ({
              path: issue.path.join("."),
              message: issue.message,
            })),
          );
        }

        if (!authStore) {
          throw new AppError(
            503,
            "DATABASE_UNAVAILABLE",
            "Database is not configured for evaluation token issuance",
          );
        }

        const result = await issueEvalToken({
          env,
          authStore,
          input: parsed.data,
          now,
        });

        const responsePayload = evalTokenResponseSchema.parse(result);
        res.status(201).json(responsePayload);
      } catch (error) {
        next(error);
      }
    },
  );

  const requireAuth = createRequireAuthMiddleware({ env, authStore, now });

  app.get("/api/me", requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const auth = req.auth!;
    const payload: AuthenticatedUserResponse = {
      user: {
        id: auth.userId,
        role: auth.role,
        name: auth.userName,
      },
      profile: auth.profile
        ? {
            diet: auth.profile.diet,
            dietaryRestrictions: auth.profile.dietaryRestrictions,
            allergens: auth.profile.allergens,
            city: auth.profile.city,
            budget: auth.profile.budget,
          }
        : null,
      session: {
        id: auth.sessionId,
        expiresAt: auth.expiresAt.toISOString(),
      },
    };
    res.setHeader("Cache-Control", "no-store");
    res.status(200).json(payload);
  });

  app.use(
    "/api",
    createCommerceRouter({
      env,
      prisma,
      authStore,
      now,
    }),
  );

  app.use(
    "/api",
    createChatRouter({
      env,
      prisma,
      authStore,
      llmClient,
      chatRateLimiter: limiters.chat,
      now,
    }),
  );

  const mcpHandle = createMcpRouter({
    env,
    prisma,
    authStore,
    mcpRateLimiter: limiters.mcp,
    now,
    version,
  });
  app.use(env.MCP_PATH, mcpHandle.router);
  app.locals.mcp = mcpHandle;

  app.use((req: Request, res: Response) => {
    const body: ApiErrorResponse = {
      error: {
        code: "NOT_FOUND",
        message: `Route ${req.method} ${req.path} not found`,
        requestId: getRequestId(res),
      },
    };
    res.status(404).json(body);
  });

  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    const requestId = getRequestId(res);
    if (err instanceof AppError) {
      const body: ApiErrorResponse = {
        error: {
          code: err.code,
          message: err.message,
          requestId,
          details: err.details,
        },
      };
      res.status(err.statusCode).json(body);
      return;
    }

    if (
      err instanceof SyntaxError &&
      "status" in err &&
      (err as { status?: number }).status === 400
    ) {
      const body: ApiErrorResponse = {
        error: {
          code: "INVALID_JSON",
          message: "Request body contains malformed JSON",
          requestId,
        },
      };
      res.status(400).json(body);
      return;
    }

    const safeErrorName = err instanceof Error ? err.name : "UnknownError";
    const safeErrorCode =
      err && typeof err === "object" && "code" in err && typeof err.code === "string"
        ? err.code
        : undefined;
    console.error(
      `[${requestId ?? "no-id"}] Unhandled error (${safeErrorName}${safeErrorCode ? `:${safeErrorCode}` : ""})`,
    );
    const body: ApiErrorResponse = {
      error: {
        code: "INTERNAL_ERROR",
        message: "An unexpected internal error occurred",
        requestId,
      },
    };
    res.status(500).json(body);
  });

  return app;
}
