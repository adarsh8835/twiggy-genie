import crypto from "node:crypto";
import cors from "cors";
import express, { type Express, type NextFunction, type Request, type Response } from "express";
import helmet from "helmet";
import {
  REQUIRED_ENDPOINTS,
  parseCorsOrigins,
  type ApiEnv,
  type ApiErrorResponse,
  type HealthResponse,
} from "@twiggy/shared";

export type DatabaseHealthStatus = "connected" | "unconfigured" | "disconnected";

export interface AppDependencies {
  env: ApiEnv;
  checkDatabase: () => Promise<DatabaseHealthStatus>;
  version?: string;
}

function getRequestId(res: Response): string | undefined {
  return typeof res.locals.requestId === "string" ? res.locals.requestId : undefined;
}

export class AppError extends Error {
  public readonly statusCode: number;
  public readonly code: string;
  public readonly details?: unknown;

  constructor(statusCode: number, code: string, message: string, details?: unknown) {
    super(message);
    this.name = "AppError";
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
  }
}

export function createApp({
  env,
  checkDatabase,
  version = "0.1.0",
}: AppDependencies): Express {
  const app = express();
  const allowedOrigins = parseCorsOrigins(env.CORS_ORIGINS);

  app.disable("x-powered-by");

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
    }),
  );
  app.use(express.json({ limit: "1mb" }));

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

    console.error(`[${requestId ?? "no-id"}] Unhandled error:`, err);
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
