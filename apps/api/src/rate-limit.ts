import type { Request, RequestHandler, Response } from "express";
import { ipKeyGenerator, rateLimit } from "express-rate-limit";
import type { ApiErrorResponse } from "@twiggy/shared";
import type { AuthenticatedRequest } from "./auth/middleware.js";

export interface RateLimitRule {
  windowMs: number;
  max: number;
}

export interface ApiRateLimitConfig {
  global?: Partial<RateLimitRule>;
  evalToken?: Partial<RateLimitRule>;
  chat?: Partial<RateLimitRule>;
  mcp?: Partial<RateLimitRule>;
}

export const DEFAULT_RATE_LIMITS: Record<keyof ApiRateLimitConfig, RateLimitRule> = {
  // Broad IP safety cap ahead of auth lookups (skips /health).
  global: { windowMs: 60_000, max: 300 },
  // Public user-creation endpoint: generous for 40-intent eval runs (~3.6/min), blocks spam.
  evalToken: { windowMs: 60_000, max: 60 },
  // Authenticated Gemini chat endpoint: keyed by userId to prevent quota abuse.
  chat: { windowMs: 60_000, max: 30 },
  // Authenticated Streamable HTTP MCP endpoint: allows rapid tool calls & SSE reconnects.
  mcp: { windowMs: 60_000, max: 120 },
};

function getRequestId(res: Response): string | undefined {
  return typeof res.locals.requestId === "string" ? res.locals.requestId : undefined;
}

function sendRateLimited(
  _req: Request,
  res: Response,
  message: string,
  windowMs: number,
): void {
  const retryAfterHeader = res.getHeader("Retry-After");
  const parsedRetry = Number(retryAfterHeader);
  const retryAfterSeconds =
    Number.isFinite(parsedRetry) && parsedRetry > 0
      ? Math.ceil(parsedRetry)
      : Math.max(1, Math.ceil(windowMs / 1000));

  const body: ApiErrorResponse = {
    error: {
      code: "RATE_LIMITED",
      message,
      requestId: getRequestId(res),
      details: { retryAfterSeconds },
    },
  };
  res.setHeader("Cache-Control", "no-store");
  res.status(429).json(body);
}

function userOrIpKey(req: Request): string {
  const authReq = req as AuthenticatedRequest;
  if (authReq.auth?.userId) {
    return `user:${authReq.auth.userId}`;
  }
  return `ip:${ipKeyGenerator(req.ip ?? "")}`;
}

export interface ApiRateLimiters {
  global: RequestHandler;
  evalToken: RequestHandler;
  chat: RequestHandler;
  mcp: RequestHandler;
}

/**
 * Creates standardized express-rate-limit middleware using draft-7 RateLimit
 * headers and sanitized JSON 429 responses. Never keys on raw bearer tokens.
 */
export function createRateLimiters(config?: ApiRateLimitConfig): ApiRateLimiters {
  const globalRule: RateLimitRule = {
    ...DEFAULT_RATE_LIMITS.global,
    ...config?.global,
  };
  const evalTokenRule: RateLimitRule = {
    ...DEFAULT_RATE_LIMITS.evalToken,
    ...config?.evalToken,
  };
  const chatRule: RateLimitRule = {
    ...DEFAULT_RATE_LIMITS.chat,
    ...config?.chat,
  };
  const mcpRule: RateLimitRule = {
    ...DEFAULT_RATE_LIMITS.mcp,
    ...config?.mcp,
  };

  return {
    global: rateLimit({
      windowMs: globalRule.windowMs,
      limit: globalRule.max,
      standardHeaders: "draft-7",
      legacyHeaders: false,
      skip: (req) => req.path === "/health",
      handler: (req, res) =>
        sendRateLimited(
          req,
          res,
          "Too many requests. Please slow down and try again shortly.",
          globalRule.windowMs,
        ),
    }),

    evalToken: rateLimit({
      windowMs: evalTokenRule.windowMs,
      limit: evalTokenRule.max,
      standardHeaders: "draft-7",
      legacyHeaders: false,
      handler: (req, res) =>
        sendRateLimited(
          req,
          res,
          "Too many token creation requests. Please wait before trying again.",
          evalTokenRule.windowMs,
        ),
    }),

    chat: rateLimit({
      windowMs: chatRule.windowMs,
      limit: chatRule.max,
      standardHeaders: "draft-7",
      legacyHeaders: false,
      keyGenerator: userOrIpKey,
      handler: (req, res) =>
        sendRateLimited(
          req,
          res,
          "Chat rate limit reached. Please wait a moment before sending another message.",
          chatRule.windowMs,
        ),
    }),

    mcp: rateLimit({
      windowMs: mcpRule.windowMs,
      limit: mcpRule.max,
      standardHeaders: "draft-7",
      legacyHeaders: false,
      keyGenerator: userOrIpKey,
      handler: (req, res) =>
        sendRateLimited(
          req,
          res,
          "MCP request rate limit reached. Please retry after a short pause.",
          mcpRule.windowMs,
        ),
    }),
  };
}
