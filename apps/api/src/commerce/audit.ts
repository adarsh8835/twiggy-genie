import type { Prisma, PrismaClient, SecurityDecision } from "@twiggy/db";

export interface SecurityAuditEntry {
  userId?: string | null;
  eventType: string;
  toolName?: string | null;
  decision: SecurityDecision;
  reason: string;
  metadata?: Record<string, unknown>;
}

const SENSITIVE_KEY_PATTERN = /token|secret|password|authorization|hash|confirmation/i;

function sanitizeMetadata(
  metadata: Record<string, unknown> | undefined,
): Prisma.InputJsonValue | undefined {
  if (!metadata) return undefined;
  const cleaned: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(metadata)) {
    if (SENSITIVE_KEY_PATTERN.test(key)) {
      continue;
    }
    cleaned[key] = value;
  }
  return cleaned as Prisma.InputJsonValue;
}

/**
 * Persists a sanitized SecurityAuditLog entry outside any failed business
 * transaction so blocked attempts are durably recorded. Never throws to mask
 * the original domain/security error and never records tokens or secrets.
 */
export async function recordSecurityAudit(
  prisma: PrismaClient,
  entry: SecurityAuditEntry,
): Promise<void> {
  try {
    await prisma.securityAuditLog.create({
      data: {
        userId: entry.userId ?? null,
        eventType: entry.eventType,
        toolName: entry.toolName ?? null,
        decision: entry.decision,
        reason: entry.reason.slice(0, 500),
        metadata: sanitizeMetadata(entry.metadata),
      },
      select: { id: true },
    });
  } catch {
    // Audit write failure must never obscure the primary security rejection
    // or log sensitive request data.
  }
}
