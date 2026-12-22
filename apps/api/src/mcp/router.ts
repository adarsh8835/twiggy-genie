import { randomUUID } from "node:crypto";
import type { IncomingMessage } from "node:http";
import { Router, type NextFunction, type RequestHandler, type Response } from "express";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { isInitializeRequest } from "@modelcontextprotocol/sdk/types.js";
import type { PrismaClient } from "@twiggy/db";
import type { ApiEnv } from "@twiggy/shared";
import type { AuthContext, EvalAuthStore } from "../auth/eval-service.js";
import {
  type AuthenticatedRequest,
  createRequireAuthMiddleware,
} from "../auth/middleware.js";
import { recordSecurityAudit } from "../commerce/audit.js";
import { createTwiggyMcpServer } from "./server.js";

const SESSION_IDLE_TTL_MS = 30 * 60 * 1000; // 30 minutes
const MAX_ACTIVE_SESSIONS = 1000;

interface ManagedMcpSession {
  transport: StreamableHTTPServerTransport;
  userId: string;
  currentAuth: AuthContext;
  currentRequestId: string | undefined;
  lastSeenAt: number;
}

export interface McpRouterOptions {
  env: ApiEnv;
  prisma: PrismaClient | undefined;
  authStore: EvalAuthStore | undefined;
  mcpRateLimiter?: RequestHandler;
  now?: () => Date;
  version?: string;
}

export interface McpRouterHandle {
  router: Router;
  getActiveSessionCount: () => number;
  closeAllSessions: () => Promise<void>;
}

function sendJsonRpcError(
  res: Response,
  status: number,
  code: number,
  message: string,
  requestId?: string,
): void {
  res.setHeader("Cache-Control", "no-store");
  res.status(status).json({
    jsonrpc: "2.0",
    error: {
      code,
      message,
      ...(requestId ? { data: { requestId } } : {}),
    },
    id: null,
  });
}

function getRequestId(res: Response): string | undefined {
  return typeof res.locals.requestId === "string" ? res.locals.requestId : undefined;
}

/**
 * Casts Express AuthenticatedRequest to plain Node IncomingMessage without
 * forwarding our internal `req.auth` object into the SDK's OAuth `AuthInfo` slot.
 */
function asNodeRequest(req: AuthenticatedRequest): IncomingMessage {
  return req as unknown as IncomingMessage;
}

/**
 * Creates the remote Streamable HTTP MCP Express router mounted at `/mcp`.
 *
 * Security model:
 * - Every POST / GET / DELETE request must pass Phase 3B Bearer-token auth.
 * - Each MCP session is bound to a single authenticated `userId`; cross-user
 *   session access is rejected with HTTP 403 and recorded in SecurityAuditLog.
 * - Re-binds `currentAuth` on every request so profile/expiry/revocation checks
 *   always reflect live verification.
 * - Supports full session initialization, streaming SSE GET, and DELETE close.
 */
export function createMcpRouter({
  env,
  prisma,
  authStore,
  mcpRateLimiter,
  now,
  version,
}: McpRouterOptions): McpRouterHandle {
  const router = Router();
  const requireAuth = createRequireAuthMiddleware({ env, authStore, now });
  const sessions = new Map<string, ManagedMcpSession>();

  const currentMs = () => (now ? now().getTime() : Date.now());

  function sweepExpiredSessions(): void {
    const cutoff = currentMs() - SESSION_IDLE_TTL_MS;
    for (const [sessionId, entry] of sessions.entries()) {
      if (entry.lastSeenAt < cutoff) {
        sessions.delete(sessionId);
        void entry.transport.close().catch(() => {});
      }
    }
  }

  async function resolveOwnedSession(
    sessionId: string,
    auth: AuthContext,
    res: Response,
    requestId: string | undefined,
  ): Promise<ManagedMcpSession | null> {
    sweepExpiredSessions();
    const entry = sessions.get(sessionId);
    if (!entry) {
      sendJsonRpcError(
        res,
        404,
        -32001,
        "MCP session not found or expired",
        requestId,
      );
      return null;
    }

    if (entry.userId !== auth.userId) {
      if (prisma) {
        await recordSecurityAudit(prisma, {
          userId: auth.userId,
          eventType: "MCP_SESSION_CROSS_USER_BLOCKED",
          toolName: "mcp_transport",
          decision: "BLOCK",
          reason: "Blocked attempt to access another user's MCP session",
          metadata: { sessionIdPrefix: sessionId.slice(0, 8) },
        });
      }
      sendJsonRpcError(
        res,
        403,
        -32003,
        "Forbidden: MCP session belongs to a different user",
        requestId,
      );
      return null;
    }

    entry.currentAuth = auth;
    entry.currentRequestId = requestId;
    entry.lastSeenAt = currentMs();
    return entry;
  }

  // Enforce Bearer-token auth (and per-user rate limiting) on ALL MCP HTTP methods before session routing
  router.use(requireAuth);
  if (mcpRateLimiter) {
    router.use(mcpRateLimiter);
  }

  router.post(
    "/",
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      const requestId = getRequestId(res);
      res.setHeader("Cache-Control", "no-store");

      try {
        if (!prisma) {
          sendJsonRpcError(
            res,
            503,
            -32000,
            "Database is not configured for MCP operations",
            requestId,
          );
          return;
        }

        const auth = req.auth!;
        const incomingSessionId = req.header("mcp-session-id");

        if (incomingSessionId) {
          const session = await resolveOwnedSession(
            incomingSessionId,
            auth,
            res,
            requestId,
          );
          if (!session) return;
          await session.transport.handleRequest(asNodeRequest(req), res, req.body);
          return;
        }

        if (!isInitializeRequest(req.body)) {
          sendJsonRpcError(
            res,
            400,
            -32000,
            "Bad Request: Mcp-Session-Id header is required for non-initialize requests",
            requestId,
          );
          return;
        }

        sweepExpiredSessions();
        if (sessions.size >= MAX_ACTIVE_SESSIONS) {
          sendJsonRpcError(
            res,
            503,
            -32000,
            "MCP server has reached maximum active session capacity",
            requestId,
          );
          return;
        }

        let managed: ManagedMcpSession | undefined;

        const transport = new StreamableHTTPServerTransport({
          sessionIdGenerator: () => randomUUID(),
          onsessioninitialized: (generatedSessionId) => {
            managed = {
              transport,
              userId: auth.userId,
              currentAuth: auth,
              currentRequestId: requestId,
              lastSeenAt: currentMs(),
            };
            sessions.set(generatedSessionId, managed);
          },
          onsessionclosed: (closedSessionId) => {
            sessions.delete(closedSessionId);
          },
        });

        transport.onclose = () => {
          if (transport.sessionId) {
            sessions.delete(transport.sessionId);
          }
        };

        const mcpServer = createTwiggyMcpServer({
          env,
          prisma,
          getAuth: () => managed?.currentAuth ?? auth,
          getRequestId: () => managed?.currentRequestId ?? requestId,
          now,
          version,
        });

        await mcpServer.connect(transport);
        await transport.handleRequest(asNodeRequest(req), res, req.body);
      } catch (error) {
        if (res.headersSent) {
          const safeName = error instanceof Error ? error.name : "UnknownError";
          console.error(`[${requestId ?? "no-id"}] MCP POST stream error (${safeName})`);
          res.end();
          return;
        }
        next(error);
      }
    },
  );

  router.get(
    "/",
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      const requestId = getRequestId(res);
      res.setHeader("Cache-Control", "no-store");

      try {
        const sessionId = req.header("mcp-session-id");
        if (!sessionId) {
          sendJsonRpcError(
            res,
            400,
            -32000,
            "Bad Request: Mcp-Session-Id header is required",
            requestId,
          );
          return;
        }
        const session = await resolveOwnedSession(
          sessionId,
          req.auth!,
          res,
          requestId,
        );
        if (!session) return;
        await session.transport.handleRequest(asNodeRequest(req), res);
      } catch (error) {
        if (res.headersSent) {
          res.end();
          return;
        }
        next(error);
      }
    },
  );

  router.delete(
    "/",
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      const requestId = getRequestId(res);
      res.setHeader("Cache-Control", "no-store");

      try {
        const sessionId = req.header("mcp-session-id");
        if (!sessionId) {
          sendJsonRpcError(
            res,
            400,
            -32000,
            "Bad Request: Mcp-Session-Id header is required",
            requestId,
          );
          return;
        }
        const session = await resolveOwnedSession(
          sessionId,
          req.auth!,
          res,
          requestId,
        );
        if (!session) return;
        await session.transport.handleRequest(asNodeRequest(req), res);
      } catch (error) {
        if (res.headersSent) {
          res.end();
          return;
        }
        next(error);
      }
    },
  );

  return {
    router,
    getActiveSessionCount: () => sessions.size,
    closeAllSessions: async () => {
      const active = Array.from(sessions.values());
      sessions.clear();
      await Promise.allSettled(active.map((entry) => entry.transport.close()));
    },
  };
}
