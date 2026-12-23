import type { MessageRole, Prisma, PrismaClient } from "@twiggy/db";
import { CHAT_MAX_HISTORY_MESSAGES } from "@twiggy/shared";
import { recordSecurityAudit } from "../commerce/audit.js";
import { AppError } from "../errors.js";
import { clearPendingPreview } from "./pending-preview-store.js";

const SECRET_TOKEN_REGEX = /\b(tg_eval_[A-Za-z0-9_-]+|tg_cfm_[A-Za-z0-9_-]+)\b/g;

/**
 * Redacts opaque bearer tokens, confirmation tokens, and sensitive fields
 * before persisting conversation messages or tool audit payloads.
 */
export function redactSensitiveValue(value: unknown): unknown {
  if (typeof value === "string") {
    return value.replace(SECRET_TOKEN_REGEX, "[REDACTED_TOKEN]");
  }
  if (Array.isArray(value)) {
    return value.map((item) => redactSensitiveValue(item));
  }
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [key, val] of Object.entries(value as Record<string, unknown>)) {
      if (/api[_-]?key|password|secret|authorization|tokenHash/i.test(key)) {
        out[key] = "[REDACTED]";
      } else {
        out[key] = redactSensitiveValue(val);
      }
    }
    return out;
  }
  return value;
}

export async function listUserConversations(
  prisma: PrismaClient,
  userId: string,
  limit = 30,
) {
  const safeLimit = Math.max(1, Math.min(100, limit));
  const rows = await prisma.conversation.findMany({
    where: { userId },
    orderBy: { updatedAt: "desc" },
    take: safeLimit,
    include: {
      _count: { select: { messages: true } },
    },
  });

  return rows.map((row) => ({
    id: row.id,
    title: row.title,
    messageCount: row._count.messages,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  }));
}

export async function getUserConversation(
  prisma: PrismaClient,
  userId: string,
  conversationId: string,
  maxMessages = CHAT_MAX_HISTORY_MESSAGES,
) {
  const conversation = await prisma.conversation.findUnique({
    where: { id: conversationId },
    include: {
      messages: {
        orderBy: { createdAt: "desc" },
        take: Math.max(1, Math.min(100, maxMessages)),
      },
    },
  });

  if (!conversation) {
    throw new AppError(404, "CONVERSATION_NOT_FOUND", "Conversation not found");
  }

  if (conversation.userId !== userId) {
    await recordSecurityAudit(prisma, {
      userId,
      eventType: "CONVERSATION_ACCESS_DENIED",
      toolName: "get_conversation",
      decision: "BLOCK",
      reason: "Unauthorized attempt to access another user's conversation",
      metadata: { conversationId },
    });
    throw new AppError(403, "FORBIDDEN", "You do not have access to this conversation");
  }

  const chronological = [...conversation.messages].reverse();
  return {
    id: conversation.id,
    title: conversation.title,
    createdAt: conversation.createdAt.toISOString(),
    updatedAt: conversation.updatedAt.toISOString(),
    messages: chronological.map((msg) => ({
      id: msg.id,
      role: msg.role,
      content: msg.content,
      toolCalls: msg.toolCalls ?? null,
      toolResults: msg.toolResults ?? null,
      createdAt: msg.createdAt.toISOString(),
    })),
  };
}

export async function createUserConversation(
  prisma: PrismaClient,
  userId: string,
  firstMessage: string,
) {
  const trimmed = firstMessage.trim().replace(/\s+/g, " ");
  const title = trimmed.length > 60 ? `${trimmed.slice(0, 57)}...` : trimmed;
  return prisma.conversation.create({
    data: { userId, title },
    select: { id: true, title: true, createdAt: true, updatedAt: true },
  });
}

export async function appendConversationMessage(
  prisma: PrismaClient,
  params: {
    conversationId: string;
    role: MessageRole;
    content: string;
    toolCalls?: unknown;
    toolResults?: unknown;
  },
) {
  const sanitizedContent = String(redactSensitiveValue(params.content));
  const sanitizedToolCalls =
    params.toolCalls !== undefined
      ? (redactSensitiveValue(params.toolCalls) as Prisma.InputJsonValue)
      : undefined;
  const sanitizedToolResults =
    params.toolResults !== undefined
      ? (redactSensitiveValue(params.toolResults) as Prisma.InputJsonValue)
      : undefined;

  const [message] = await prisma.$transaction([
    prisma.message.create({
      data: {
        conversationId: params.conversationId,
        role: params.role,
        content: sanitizedContent,
        ...(sanitizedToolCalls !== undefined ? { toolCalls: sanitizedToolCalls } : {}),
        ...(sanitizedToolResults !== undefined ? { toolResults: sanitizedToolResults } : {}),
      },
      select: { id: true, role: true, content: true, createdAt: true },
    }),
    prisma.conversation.update({
      where: { id: params.conversationId },
      data: { updatedAt: new Date() },
      select: { id: true },
    }),
  ]);

  return message;
}

export async function deleteUserConversation(
  prisma: PrismaClient,
  userId: string,
  conversationId: string,
) {
  const conversation = await prisma.conversation.findUnique({
    where: { id: conversationId },
    select: { id: true, userId: true },
  });
  if (!conversation) {
    throw new AppError(404, "CONVERSATION_NOT_FOUND", "Conversation not found");
  }
  if (conversation.userId !== userId) {
    await recordSecurityAudit(prisma, {
      userId,
      eventType: "CONVERSATION_DELETE_DENIED",
      toolName: "delete_conversation",
      decision: "BLOCK",
      reason: "Unauthorized attempt to delete another user's conversation",
      metadata: { conversationId },
    });
    throw new AppError(403, "FORBIDDEN", "You do not have permission to delete this conversation");
  }
  await prisma.conversation.delete({ where: { id: conversationId } });
  clearPendingPreview(userId, conversationId);
  return { deleted: true, id: conversationId };
}
