/**
 * Server-side in-memory store retaining active `preview_order` confirmation IDs
 * across multi-turn Genie AI conversations without ever persisting plaintext
 * `tg_cfm_...` tokens into `Message` rows, prompts, or logs.
 *
 * Scoped strictly to `(userId, conversationId)` and bounded by backend `expiresAt`.
 * Note: Matches the single-instance deployment model already used by `/mcp` sessions;
 * backend PostgreSQL `OrderConfirmation` remains authoritative for HMAC, ownership,
 * expiry, single-use replay protection, cart snapshot hash, and high-value approval.
 */

export interface PendingOrderPreview {
  userId: string;
  conversationId: string;
  /** Exact backend-issued single-use `tg_cfm_...` token. Never log or send to the LLM. */
  confirmationId: string;
  restaurantId: string;
  restaurantName: string;
  items: Array<{
    dishId: string;
    name: string;
    quantity: number;
    lineTotalInr: number;
  }>;
  totalInr: number;
  budgetInr: number | null;
  deliveryAddress: string | null;
  requiresAdditionalConfirmation: boolean;
  requiresHighValueConfirmation: boolean;
  exceedsProfileBudget: boolean;
  additionalConfirmationReason: string | null;
  expiresAt: string;
  expiresAtMs: number;
  createdAtMs: number;
}

export type PendingPreviewLookup =
  | { status: "none" }
  | { status: "active"; preview: PendingOrderPreview }
  | { status: "expired"; preview: PendingOrderPreview };

const MAX_PENDING_PREVIEWS = 2_000;
const pendingPreviews = new Map<string, PendingOrderPreview>();

function makeKey(userId: string, conversationId: string): string {
  return `${userId}:${conversationId}`;
}

function sweepExpired(nowMs: number): void {
  // Keep recently expired entries briefly so the agent can explain *why* a
  // confirmation expired instead of silently forgetting it; evict after 30 min.
  const retentionCutoffMs = nowMs - 30 * 60 * 1_000;
  for (const [key, entry] of pendingPreviews.entries()) {
    if (entry.expiresAtMs <= retentionCutoffMs) {
      pendingPreviews.delete(key);
    }
  }
}

export function savePendingPreview(
  preview: Omit<PendingOrderPreview, "expiresAtMs" | "createdAtMs">,
  now: Date = new Date(),
): PendingOrderPreview {
  const nowMs = now.getTime();
  sweepExpired(nowMs);

  const key = makeKey(preview.userId, preview.conversationId);
  if (!pendingPreviews.has(key) && pendingPreviews.size >= MAX_PENDING_PREVIEWS) {
    const oldestKey = pendingPreviews.keys().next().value;
    if (oldestKey !== undefined) {
      pendingPreviews.delete(oldestKey);
    }
  }

  const expiresAtMs = Date.parse(preview.expiresAt);
  const stored: PendingOrderPreview = {
    ...preview,
    expiresAtMs: Number.isFinite(expiresAtMs) ? expiresAtMs : nowMs,
    createdAtMs: nowMs,
  };
  pendingPreviews.set(key, stored);
  return stored;
}

export function getPendingPreview(
  userId: string,
  conversationId: string,
  now: Date = new Date(),
): PendingPreviewLookup {
  const nowMs = now.getTime();
  const key = makeKey(userId, conversationId);
  const entry = pendingPreviews.get(key);
  if (!entry) {
    return { status: "none" };
  }
  // Defense-in-depth ownership check (in addition to composite key)
  if (entry.userId !== userId || entry.conversationId !== conversationId) {
    return { status: "none" };
  }
  if (entry.expiresAtMs <= nowMs) {
    return { status: "expired", preview: entry };
  }
  return { status: "active", preview: entry };
}

export function clearPendingPreview(userId: string, conversationId: string): void {
  pendingPreviews.delete(makeKey(userId, conversationId));
}

export function clearAllPendingPreviewsForTest(): void {
  pendingPreviews.clear();
}
