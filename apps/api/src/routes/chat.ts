import { Router, type NextFunction, type RequestHandler, type Response } from "express";
import type { PrismaClient } from "@twiggy/db";
import { chatRequestSchema, type ApiEnv, type ChatSseEvent } from "@twiggy/shared";
import type { EvalAuthStore } from "../auth/eval-service.js";
import {
  type AuthenticatedRequest,
  createRequireAuthMiddleware,
} from "../auth/middleware.js";
import {
  deleteUserConversation,
  getUserConversation,
  listUserConversations,
} from "../agent/conversation-service.js";
import { runGenieTurn } from "../agent/genie-agent.js";
import { createGeminiLlmClient, type GenieLlmClient } from "../agent/llm-provider.js";
import { AppError } from "../errors.js";

export interface ChatRouterOptions {
  env: ApiEnv;
  prisma: PrismaClient | undefined;
  authStore: EvalAuthStore | undefined;
  llmClient?: GenieLlmClient;
  chatRateLimiter?: RequestHandler;
  now?: () => Date;
}

function requirePrisma(prisma: PrismaClient | undefined): PrismaClient {
  if (!prisma) {
    throw new AppError(
      503,
      "DATABASE_UNAVAILABLE",
      "Database is not configured for Genie chat",
    );
  }
  return prisma;
}

function writeSseEvent(res: Response, event: ChatSseEvent): void {
  if (res.writableEnded || res.destroyed) return;
  res.write(`event: ${event.type}\n`);
  res.write(`data: ${JSON.stringify(event)}\n\n`);
}

export function createChatRouter({
  env,
  prisma,
  authStore,
  llmClient,
  chatRateLimiter,
  now,
}: ChatRouterOptions): Router {
  const router = Router();
  const requireAuth = createRequireAuthMiddleware({ env, authStore, now });

  router.use(requireAuth);

  router.get(
    "/conversations",
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const db = requirePrisma(prisma);
        const conversations = await listUserConversations(db, req.auth!.userId);
        res.setHeader("Cache-Control", "no-store");
        res.status(200).json({ conversations });
      } catch (error) {
        next(error);
      }
    },
  );

  router.get(
    "/conversations/:id",
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const db = requirePrisma(prisma);
        const conversationId = String(req.params.id ?? "");
        const conversation = await getUserConversation(db, req.auth!.userId, conversationId);
        res.setHeader("Cache-Control", "no-store");
        res.status(200).json(conversation);
      } catch (error) {
        next(error);
      }
    },
  );

  router.delete(
    "/conversations/:id",
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const db = requirePrisma(prisma);
        const conversationId = String(req.params.id ?? "");
        const result = await deleteUserConversation(db, req.auth!.userId, conversationId);
        res.status(200).json(result);
      } catch (error) {
        next(error);
      }
    },
  );

  const chatLimiterHandlers: RequestHandler[] = chatRateLimiter ? [chatRateLimiter] : [];

  router.post(
    "/chat",
    ...chatLimiterHandlers,
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      const abortController = new AbortController();
      let clientDisconnected = false;

      const onClose = () => {
        if (!res.writableEnded) {
          clientDisconnected = true;
          abortController.abort();
        }
      };
      req.on("close", onClose);

      try {
        const db = requirePrisma(prisma);

        const parsed = chatRequestSchema.safeParse(req.body);
        if (!parsed.success) {
          throw new AppError(
            400,
            "VALIDATION_ERROR",
            "Invalid chat request payload",
            parsed.error.issues.map((issue) => ({
              path: issue.path.join("."),
              message: issue.message,
            })),
          );
        }

        // Resolve LLM client BEFORE starting SSE stream so missing API key
        // returns a crisp HTTP 503 AI_NOT_CONFIGURED response.
        const activeClient =
          llmClient ??
          createGeminiLlmClient({
            apiKey: env.GEMINI_API_KEY,
            model: env.GEMINI_MODEL,
          });

        // Pre-validate conversation ownership before opening SSE stream
        if (parsed.data.conversationId) {
          await getUserConversation(db, req.auth!.userId, parsed.data.conversationId, 1);
        }

        res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
        res.setHeader("Cache-Control", "no-cache, no-store, no-transform");
        res.setHeader("Connection", "keep-alive");
        res.setHeader("X-Accel-Buffering", "no");
        res.flushHeaders?.();

        await runGenieTurn({
          prisma: db,
          env,
          auth: req.auth!,
          llmClient: activeClient,
          conversationId: parsed.data.conversationId,
          userMessage: parsed.data.message,
          userCoords:
            parsed.data.userLat !== undefined || parsed.data.userLng !== undefined
              ? { userLat: parsed.data.userLat, userLng: parsed.data.userLng }
              : undefined,
          emit: (event) => {
            if (!clientDisconnected) {
              writeSseEvent(res, event);
            }
          },
          signal: abortController.signal,
          now,
        });

        if (!res.writableEnded) {
          res.end();
        }
      } catch (error) {
        if (clientDisconnected) {
          if (!res.writableEnded) res.end();
          return;
        }
        if (res.headersSent) {
          const code = error instanceof AppError ? error.code : "INTERNAL_ERROR";
          const message =
            error instanceof AppError
              ? error.message
              : "An unexpected error occurred during chat streaming";
          writeSseEvent(res, { type: "error", code, message });
          if (!res.writableEnded) res.end();
          return;
        }
        next(error);
      } finally {
        req.off("close", onClose);
      }
    },
  );

  return router;
}
