import type { NextFunction, Request, RequestHandler, Response } from "express";
import type { ApiEnv } from "@twiggy/shared";
import { AppError } from "../errors.js";
import {
  type AuthContext,
  type EvalAuthStore,
  verifyEvalBearerToken,
} from "./eval-service.js";
import { extractBearerToken } from "./tokens.js";

export interface AuthenticatedRequest extends Request {
  auth?: AuthContext;
}

export interface AuthMiddlewareOptions {
  env: Pick<ApiEnv, "EVAL_TOKEN_SECRET">;
  authStore: EvalAuthStore | undefined;
  now?: () => Date;
}

/**
 * Express middleware that authenticates requests using Bearer tokens backed
 * by hashed EvalSession records. Attaches `req.auth` on success.
 */
export function createRequireAuthMiddleware({
  env,
  authStore,
  now,
}: AuthMiddlewareOptions): RequestHandler {
  return async (req: AuthenticatedRequest, _res: Response, next: NextFunction) => {
    try {
      const token = extractBearerToken(req.header("authorization"));
      if (!token) {
        throw new AppError(
          401,
          "MISSING_AUTH_TOKEN",
          "Authorization header with a Bearer token is required",
        );
      }

      if (!authStore) {
        throw new AppError(
          503,
          "DATABASE_UNAVAILABLE",
          "Database is not configured for authentication",
        );
      }

      req.auth = await verifyEvalBearerToken({
        env,
        authStore,
        token,
        now,
      });
      next();
    } catch (error) {
      next(error);
    }
  };
}
