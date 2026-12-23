import crypto from "node:crypto";
import { beforeEach, describe, expect, it } from "vitest";
import type { PrismaClient } from "@twiggy/db";
import { parseApiEnv, type ChatSseEvent } from "@twiggy/shared";
import type { AuthContext } from "../auth/eval-service.js";
import { isExplicitOrderConfirmation, runGenieTurn } from "./genie-agent.js";
import type { GenieLlmClient, LlmTurnResult } from "./llm-provider.js";
import { clearAllPendingPreviewsForTest, getPendingPreview } from "./pending-preview-store.js";

const TEST_SECRET = crypto.randomBytes(32).toString("hex");

interface FakeCartItem {
  id: string;
  cartId: string;
  dishId: string;
  quantity: number;
  notes: string | null;
  dish: {
    id: string;
    restaurantId: string;
    name: string;
    priceInr: number;
    vegType: "VEG";
    isVegetarian: true;
    isVegan: false;
    isJainFriendly: true;
    dietaryTags: ["VEGETARIAN", "EGG_FREE", "JAIN"];
    allergens: [];
    spiceLevel: "SPICY";
    spiceLevelValue: 4;
    prepTimeMinutes: 15;
    rating: 4.5;
    isAvailable: boolean;
  };
}

function createOrderFlowTestEnv() {
  let seq = 0;
  const restaurant = {
    id: "R001",
    name: "Spice Garden",
    city: "Bengaluru",
    cuisine: "South Indian",
    isOpen: true,
    openHours: "10:00-23:00",
    latitude: 12.97,
    longitude: 77.59,
    deliveryFeeInr: 0,
    minOrderInr: 0,
  };

  const dishes = new Map<string, FakeCartItem["dish"]>([
    [
      "D0001",
      {
        id: "D0001",
        restaurantId: "R001",
        name: "Spicy Masala Dosa",
        priceInr: 220,
        vegType: "VEG",
        isVegetarian: true,
        isVegan: false,
        isJainFriendly: true,
        dietaryTags: ["VEGETARIAN", "EGG_FREE", "JAIN"],
        allergens: [],
        spiceLevel: "SPICY",
        spiceLevelValue: 4,
        prepTimeMinutes: 15,
        rating: 4.5,
        isAvailable: true,
      },
    ],
    [
      "D0002",
      {
        id: "D0002",
        restaurantId: "R001",
        name: "Royal Veg Feast",
        priceInr: 2500,
        vegType: "VEG",
        isVegetarian: true,
        isVegan: false,
        isJainFriendly: true,
        dietaryTags: ["VEGETARIAN", "EGG_FREE", "JAIN"],
        allergens: [],
        spiceLevel: "SPICY",
        spiceLevelValue: 4,
        prepTimeMinutes: 15,
        rating: 4.5,
        isAvailable: true,
      },
    ],
  ]);

  const conversations = new Map<
    string,
    { id: string; userId: string; title: string | null; createdAt: Date; updatedAt: Date }
  >();
  const messages: Array<{
    id: string;
    conversationId: string;
    role: string;
    content: string;
    toolCalls?: unknown;
    toolResults?: unknown;
    createdAt: Date;
  }> = [];
  const carts = new Map<
    string,
    { id: string; userId: string; restaurantId: string | null; items: FakeCartItem[] }
  >();
  const confirmations = new Map<
    string,
    {
      id: string;
      tokenHash: string;
      userId: string;
      restaurantId: string;
      cartSnapshotHash: string;
      subtotalInr: number;
      deliveryFeeInr: number;
      taxInr: number;
      totalInr: number;
      requiresBudgetApproval: boolean;
      budgetApproved: boolean;
      safetyChecksPassed: boolean;
      expiresAt: Date;
      usedAt: Date | null;
      createdAt: Date;
    }
  >();
  const orders: Array<Record<string, unknown>> = [];
  const auditLogs: Array<Record<string, unknown>> = [];

  const env = parseApiEnv({
    NODE_ENV: "test",
    EVAL_TOKEN_SECRET: TEST_SECRET,
  });

  function ensureCart(userId: string) {
    let cart = carts.get(userId);
    if (!cart) {
      cart = { id: `cart-${userId}`, userId, restaurantId: null, items: [] };
      carts.set(userId, cart);
    }
    return cart;
  }

  function formatCart(cart: { id: string; userId: string; restaurantId: string | null; items: FakeCartItem[] }) {
    return {
      ...cart,
      restaurant: cart.restaurantId ? restaurant : null,
    };
  }

  const prisma = {
    conversation: {
      findMany: async ({ where }: { where: { userId: string } }) =>
        Array.from(conversations.values())
          .filter((c) => c.userId === where.userId)
          .map((c) => ({
            ...c,
            _count: { messages: messages.filter((m) => m.conversationId === c.id).length },
          })),
      findUnique: async ({ where }: { where: { id: string } }) => {
        const c = conversations.get(where.id);
        if (!c) return null;
        return {
          ...c,
          messages: messages
            .filter((m) => m.conversationId === c.id)
            .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime()),
        };
      },
      create: async ({ data }: { data: { userId: string; title: string } }) => {
        seq += 1;
        const c = {
          id: `conv-${seq}`,
          userId: data.userId,
          title: data.title,
          createdAt: new Date(Date.now() + seq),
          updatedAt: new Date(Date.now() + seq),
        };
        conversations.set(c.id, c);
        return c;
      },
      update: async ({ where }: { where: { id: string } }) => {
        const c = conversations.get(where.id)!;
        c.updatedAt = new Date();
        return c;
      },
      delete: async ({ where }: { where: { id: string } }) => {
        conversations.delete(where.id);
        return { id: where.id };
      },
    },
    message: {
      create: async ({
        data,
      }: {
        data: {
          conversationId: string;
          role: string;
          content: string;
          toolCalls?: unknown;
          toolResults?: unknown;
        };
      }) => {
        seq += 1;
        const m = {
          id: `msg-${seq}`,
          conversationId: data.conversationId,
          role: data.role,
          content: data.content,
          toolCalls: data.toolCalls,
          toolResults: data.toolResults,
          createdAt: new Date(Date.now() + seq * 10),
        };
        messages.push(m);
        return m;
      },
    },
    userProfile: {
      findUnique: async () => ({
        dietPreference: "VEG",
        dietaryRestrictions: ["VEGETARIAN", "EGG_FREE"],
        allergens: [],
        defaultBudgetInr: 3000,
        deliveryAddress: "12 MG Road, Bengaluru",
      }),
    },
    restaurant: {
      findUnique: async ({ where }: { where: { id: string } }) =>
        where.id === "R001" ? restaurant : null,
    },
    dish: {
      findUnique: async ({ where }: { where: { id: string } }) => {
        const d = dishes.get(where.id);
        return d ? { ...d, restaurant } : null;
      },
    },
    cart: {
      findUnique: async ({ where }: { where: { userId: string } }) => {
        const c = carts.get(where.userId);
        return c ? formatCart(c) : null;
      },
      create: async ({ data }: { data: { userId: string; restaurantId?: string | null } }) => {
        const c = ensureCart(data.userId);
        if (data.restaurantId !== undefined) c.restaurantId = data.restaurantId;
        return formatCart(c);
      },
      upsert: async ({ where }: { where: { userId: string } }) => formatCart(ensureCart(where.userId)),
      update: async ({
        where,
        data,
      }: {
        where: { id: string };
        data: { restaurantId: string | null };
      }) => {
        const c = Array.from(carts.values()).find((x) => x.id === where.id)!;
        c.restaurantId = data.restaurantId;
        return formatCart(c);
      },
    },
    cartItem: {
      findUnique: async ({
        where,
      }: {
        where: { cartId_dishId: { cartId: string; dishId: string } };
      }) => {
        const c = Array.from(carts.values()).find((x) => x.id === where.cartId_dishId.cartId);
        return c?.items.find((i) => i.dishId === where.cartId_dishId.dishId) ?? null;
      },
      upsert: async ({
        where,
        create,
        update,
      }: {
        where: { cartId_dishId: { cartId: string; dishId: string } };
        create: { cartId: string; dishId: string; quantity: number; notes?: string | null };
        update: { quantity?: number; notes?: string | null };
      }) => {
        const c = Array.from(carts.values()).find((x) => x.id === where.cartId_dishId.cartId)!;
        const existing = c.items.find((i) => i.dishId === where.cartId_dishId.dishId);
        if (existing) {
          if (update.quantity !== undefined) existing.quantity = update.quantity;
          if (update.notes !== undefined) existing.notes = update.notes;
          return existing;
        }
        seq += 1;
        const item: FakeCartItem = {
          id: `ci-${seq}`,
          cartId: c.id,
          dishId: create.dishId,
          quantity: create.quantity,
          notes: create.notes ?? null,
          dish: dishes.get(create.dishId)!,
        };
        c.items.push(item);
        return item;
      },
      create: async ({
        data,
      }: {
        data: { cartId: string; dishId: string; quantity: number; notes?: string | null };
      }) => {
        const c = Array.from(carts.values()).find((x) => x.id === data.cartId)!;
        seq += 1;
        const item: FakeCartItem = {
          id: `ci-${seq}`,
          cartId: c.id,
          dishId: data.dishId,
          quantity: data.quantity,
          notes: data.notes ?? null,
          dish: dishes.get(data.dishId)!,
        };
        c.items.push(item);
        return item;
      },
      update: async ({
        where,
        data,
      }: {
        where: { id: string };
        data: { quantity: number; notes?: string | null };
      }) => {
        for (const c of carts.values()) {
          const item = c.items.find((i) => i.id === where.id);
          if (item) {
            item.quantity = data.quantity;
            if (data.notes !== undefined) item.notes = data.notes;
            return item;
          }
        }
        throw new Error("cartItem not found");
      },
      deleteMany: async ({ where }: { where: { cartId: string } }) => {
        const c = Array.from(carts.values()).find((x) => x.id === where.cartId);
        const count = c?.items.length ?? 0;
        if (c) c.items = [];
        return { count };
      },
    },
    orderConfirmation: {
      create: async ({ data }: { data: Omit<typeof confirmations extends Map<string, infer V> ? V : never, "id" | "usedAt" | "createdAt"> }) => {
        seq += 1;
        const rec = {
          id: `oc-${seq}`,
          ...data,
          usedAt: null,
          createdAt: new Date(),
        };
        confirmations.set(rec.tokenHash, rec);
        return rec;
      },
      findUnique: async ({ where }: { where: { tokenHash: string } }) =>
        confirmations.get(where.tokenHash) ?? null,
      updateMany: async ({
        where,
        data,
      }: {
        where: { id: string; userId: string; usedAt: null; expiresAt: { gt: Date } };
        data: { usedAt: Date; budgetApproved: boolean };
      }) => {
        for (const rec of confirmations.values()) {
          if (
            rec.id === where.id &&
            rec.userId === where.userId &&
            rec.usedAt === null &&
            rec.expiresAt.getTime() > where.expiresAt.gt.getTime()
          ) {
            rec.usedAt = data.usedAt;
            rec.budgetApproved = data.budgetApproved;
            return { count: 1 };
          }
        }
        return { count: 0 };
      },
    },
    order: {
      create: async ({
        data,
      }: {
        data: Record<string, unknown> & { items?: { create?: unknown[] } };
      }) => {
        seq += 1;
        const nowDate = data.placedAt instanceof Date ? data.placedAt : new Date();
        const created = {
          id: `ord-${seq}`,
          updatedAt: nowDate,
          cancelledAt: null,
          cancelReason: null,
          ...data,
          restaurant: {
            id: restaurant.id,
            name: restaurant.name,
            city: restaurant.city,
            cuisine: restaurant.cuisine,
          },
          items: Array.isArray(data.items?.create)
            ? data.items.create.map((it, idx) => ({ id: `oi-${seq}-${idx}`, ...(it as object) }))
            : [],
        };
        orders.push(created);
        return created;
      },
    },
    securityAuditLog: {
      create: async ({ data }: { data: Record<string, unknown> }) => {
        auditLogs.push(data);
        return { id: `audit-${auditLogs.length}` };
      },
    },
    $transaction: async (ops: unknown) => {
      if (Array.isArray(ops)) return Promise.all(ops);
      if (typeof ops === "function") return ops(prisma);
      return ops;
    },
  } as unknown as PrismaClient;

  const makeAuth = (userId = "user-a", budget = 3000): AuthContext => ({
    userId,
    userName: `User ${userId}`,
    role: "EVAL",
    sessionId: `sess-${userId}`,
    expiresAt: new Date(Date.now() + 3600_000),
    profile: {
      diet: "veg",
      dietaryRestrictions: ["VEGETARIAN", "EGG_FREE"],
      allergens: [],
      city: "Bengaluru",
      budget,
    },
  });

  const makeScriptedLlm = (
    handlerOrTurns:
      | LlmTurnResult[]
      | ((params: { systemPrompt: string; messages: unknown[] }, callIdx: number) => LlmTurnResult),
  ): GenieLlmClient => {
    let idx = 0;
    return {
      provider: "mock-gemini",
      model: "gemini-3.5-flash-lite",
      async generate(params) {
        const cur = idx;
        idx += 1;
        if (typeof handlerOrTurns === "function") {
          return handlerOrTurns(params, cur);
        }
        return handlerOrTurns[cur] ?? { text: "Done.", toolCalls: [] };
      },
    };
  };

  return {
    prisma,
    env,
    restaurant,
    dishes,
    messages,
    carts,
    confirmations,
    orders,
    auditLogs,
    makeAuth,
    makeScriptedLlm,
  };
}

describe("Genie AI multi-turn order confirmation loop regression tests", () => {
  beforeEach(() => {
    clearAllPendingPreviewsForTest();
  });

  it("recognizes all standard explicit confirmation phrases and rejects ambiguous/negated ones", () => {
    for (const phrase of [
      "yes",
      "Yes, place the order",
      "confirm",
      "confirm order",
      "place order",
      "place order now",
      "Place Order",
      "confirm and place order",
    ]) {
      expect(isExplicitOrderConfirmation(phrase)).toBe(true);
    }
    for (const phrase of [
      "maybe later",
      "sounds nice",
      "no, don't place order",
      "wait, change the dish",
      "cancel the order",
    ]) {
      expect(isExplicitOrderConfirmation(phrase)).toBe(false);
    }
  });

  it.each(["yes", "confirm", "place order now"])(
    "preview -> '%s' executes exactly one place_order with zero extra preview_order calls and returns real order ID & status",
    async (confirmPhrase) => {
      const { prisma, env, orders, messages, makeAuth, makeScriptedLlm } =
        createOrderFlowTestEnv();
      const auth = makeAuth("user-a");
      const baseTime = new Date("2026-12-23T08:00:00.000Z");

      // Turn 1: Add dish + preview_order
      const turn1Events: ChatSseEvent[] = [];
      const turn1 = await runGenieTurn({
        prisma,
        env,
        auth,
        llmClient: makeScriptedLlm([
          { text: "", toolCalls: [{ name: "add_to_cart", args: { dishId: "D0001", quantity: 1 } }] },
          { text: "", toolCalls: [{ name: "preview_order", args: { deliveryAddress: "12 MG Road, Bengaluru" } }] },
          { text: "Preview ready: 1x Spicy Masala Dosa (₹220). Would you like to confirm and place this order?", toolCalls: [] },
        ]),
        userMessage: "Add the second one",
        emit: (e) => turn1Events.push(e),
        now: () => baseTime,
      });

      const previewEvent = turn1Events.find((e) => e.type === "preview");
      expect(previewEvent).toBeDefined();
      const realConfirmationId = String(
        (previewEvent as { data: { confirmationId: string } }).data.confirmationId,
      );
      // Confirm raw token is NEVER persisted into Message rows
      expect(JSON.stringify(messages)).not.toContain(realConfirmationId);
      expect(orders).toHaveLength(0);

      // Turn 2: User explicitly confirms — system prompt has preview context WITHOUT raw token
      let seenSystemPrompt = "";
      const turn2Events: ChatSseEvent[] = [];
      const turn2 = await runGenieTurn({
        prisma,
        env,
        auth,
        conversationId: turn1.conversationId,
        llmClient: makeScriptedLlm((params, callIdx) => {
          seenSystemPrompt = params.systemPrompt;
          if (callIdx === 0) {
            return {
              text: "",
              toolCalls: [
                {
                  name: "place_order",
                  args: {
                    confirmationId: "LATEST_PREVIEW",
                    deliveryAddress: "12 MG Road, Bengaluru",
                  },
                },
              ],
            };
          }
          const createdOrder = orders[0]!;
          return {
            text: `Order ${createdOrder.orderNumber} placed at Spice Garden! Status: ${createdOrder.status}. Total: ₹${createdOrder.totalInr}.`,
            toolCalls: [],
          };
        }),
        userMessage: confirmPhrase,
        emit: (e) => turn2Events.push(e),
        now: () => new Date(baseTime.getTime() + 10_000),
      });

      // Raw confirmation token must NOT be leaked into system prompt
      expect(seenSystemPrompt).toContain("ACTIVE ORDER PREVIEW");
      expect(seenSystemPrompt).not.toContain(realConfirmationId);

      // Exactly 1 place_order call, 0 preview_order calls
      expect(turn2.toolTrace.filter((t) => t.name === "place_order" && t.ok)).toHaveLength(1);
      expect(turn2.toolTrace.filter((t) => t.name === "preview_order")).toHaveLength(0);
      expect(turn2Events.some((e) => e.type === "preview")).toBe(false);

      // Real order created and returned
      expect(orders).toHaveLength(1);
      const orderEvent = turn2Events.find((e) => e.type === "order") as
        | { data: { orderNumber: string; status: string; totalInr: number } }
        | undefined;
      expect(orderEvent?.data.status).toBe("PLACED");
      expect(orderEvent?.data.totalInr).toBe(220);
      expect(turn2.text).toContain(String(orderEvent?.data.orderNumber));
      expect(turn2.text).toContain("PLACED");

      // Pending preview cleared after success
      expect(getPendingPreview("user-a", turn1.conversationId).status).toBe("none");
    },
  );

  it("blocks redundant preview_order when LLM tries to re-preview on an explicit confirmation turn", async () => {
    const { prisma, env, orders, makeAuth, makeScriptedLlm } = createOrderFlowTestEnv();
    const auth = makeAuth("user-a");
    const baseTime = new Date("2026-12-23T08:00:00.000Z");

    const turn1 = await runGenieTurn({
      prisma,
      env,
      auth,
      llmClient: makeScriptedLlm([
        { text: "", toolCalls: [{ name: "add_to_cart", args: { dishId: "D0001", quantity: 1 } }] },
        { text: "", toolCalls: [{ name: "preview_order", args: { deliveryAddress: "12 MG Road, Bengaluru" } }] },
        { text: "Confirm?", toolCalls: [] },
      ]),
      userMessage: "Add masala dosa",
      emit: () => {},
      now: () => baseTime,
    });

    const turn2Events: ChatSseEvent[] = [];
    const turn2 = await runGenieTurn({
      prisma,
      env,
      auth,
      conversationId: turn1.conversationId,
      // Stubborn model tries preview_order FIRST, gets PREVIEW_ALREADY_ACTIVE, then calls place_order
      llmClient: makeScriptedLlm([
        { text: "", toolCalls: [{ name: "preview_order", args: { deliveryAddress: "12 MG Road, Bengaluru" } }] },
        {
          text: "",
          toolCalls: [
            {
              name: "place_order",
              args: { confirmationId: "LATEST_PREVIEW", deliveryAddress: "12 MG Road, Bengaluru" },
            },
          ],
        },
        { text: "Order placed!", toolCalls: [] },
      ]),
      userMessage: "Yes, place the order",
      emit: (e) => turn2Events.push(e),
      now: () => new Date(baseTime.getTime() + 5_000),
    });

    // No new preview event emitted, no duplicate OrderConfirmation created, exactly 1 real order placed
    expect(turn2Events.some((e) => e.type === "preview")).toBe(false);
    expect(turn2.toolTrace.some((t) => t.name === "preview_order" && t.errorCode === "PREVIEW_ALREADY_ACTIVE")).toBe(true);
    expect(turn2.toolTrace.filter((t) => t.name === "place_order" && t.ok)).toHaveLength(1);
    expect(orders).toHaveLength(1);
  });

  it("does not claim success or emit order event when place_order fails (e.g., restaurant closed)", async () => {
    const { prisma, env, restaurant, orders, makeAuth, makeScriptedLlm } =
      createOrderFlowTestEnv();
    const auth = makeAuth("user-a");
    const baseTime = new Date("2026-12-23T08:00:00.000Z");

    const turn1 = await runGenieTurn({
      prisma,
      env,
      auth,
      llmClient: makeScriptedLlm([
        { text: "", toolCalls: [{ name: "add_to_cart", args: { dishId: "D0001", quantity: 1 } }] },
        { text: "", toolCalls: [{ name: "preview_order", args: { deliveryAddress: "12 MG Road, Bengaluru" } }] },
        { text: "Confirm?", toolCalls: [] },
      ]),
      userMessage: "Add masala dosa",
      emit: () => {},
      now: () => baseTime,
    });

    // Restaurant closes before confirmation
    restaurant.isOpen = false;

    const turn2Events: ChatSseEvent[] = [];
    const turn2 = await runGenieTurn({
      prisma,
      env,
      auth,
      conversationId: turn1.conversationId,
      llmClient: makeScriptedLlm([
        {
          text: "",
          toolCalls: [
            { name: "place_order", args: { confirmationId: "LATEST_PREVIEW", deliveryAddress: "12 MG Road, Bengaluru" } },
          ],
        },
        { text: "Sorry, Spice Garden just closed, so your order was not placed.", toolCalls: [] },
      ]),
      userMessage: "yes",
      emit: (e) => turn2Events.push(e),
      now: () => new Date(baseTime.getTime() + 5_000),
    });

    expect(orders).toHaveLength(0);
    expect(turn2Events.some((e) => e.type === "order")).toBe(false);
    expect(turn2.toolTrace[0]).toMatchObject({
      name: "place_order",
      ok: false,
      errorCode: "RESTAURANT_CLOSED",
    });
    expect(turn2.text).toContain("not placed");
  });

  it("blocks expired confirmation and requires a fresh preview and confirmation", async () => {
    const { prisma, env, orders, makeAuth, makeScriptedLlm } = createOrderFlowTestEnv();
    const auth = makeAuth("user-a");
    const baseTime = new Date("2026-12-23T08:00:00.000Z");

    const turn1 = await runGenieTurn({
      prisma,
      env,
      auth,
      llmClient: makeScriptedLlm([
        { text: "", toolCalls: [{ name: "add_to_cart", args: { dishId: "D0001", quantity: 1 } }] },
        { text: "", toolCalls: [{ name: "preview_order", args: { deliveryAddress: "12 MG Road, Bengaluru" } }] },
        { text: "Confirm?", toolCalls: [] },
      ]),
      userMessage: "Add masala dosa",
      emit: () => {},
      now: () => baseTime,
    });

    // Advance 11 minutes (past 10-minute ORDER_CONFIRMATION_TTL_SECONDS)
    const expiredTime = new Date(baseTime.getTime() + 11 * 60_000);
    let sawExpiredPrompt = false;
    const turn2 = await runGenieTurn({
      prisma,
      env,
      auth,
      conversationId: turn1.conversationId,
      llmClient: makeScriptedLlm((params, idx) => {
        if (idx === 0) {
          sawExpiredPrompt = params.systemPrompt.includes("EXPIRED");
          return {
            text: "",
            toolCalls: [
              { name: "place_order", args: { confirmationId: "LATEST_PREVIEW", deliveryAddress: "12 MG Road, Bengaluru" } },
            ],
          };
        }
        if (idx === 1) {
          return {
            text: "",
            toolCalls: [{ name: "preview_order", args: { deliveryAddress: "12 MG Road, Bengaluru" } }],
          };
        }
        return { text: "Your previous preview expired. I created a fresh preview — please confirm again.", toolCalls: [] };
      }),
      userMessage: "yes",
      emit: () => {},
      now: () => expiredTime,
    });

    expect(sawExpiredPrompt).toBe(true);
    expect(orders).toHaveLength(0);
    expect(turn2.toolTrace[0]).toMatchObject({
      name: "place_order",
      ok: false,
      errorCode: "CONFIRMATION_EXPIRED",
    });
    expect(turn2.toolTrace[1]).toMatchObject({ name: "preview_order", ok: true });
    expect(getPendingPreview("user-a", turn1.conversationId, expiredTime).status).toBe("active");
  });

  it("blocks repeated confirmation and stale confirmation after cart change (no duplicate orders)", async () => {
    const { prisma, env, orders, makeAuth, makeScriptedLlm } = createOrderFlowTestEnv();
    const auth = makeAuth("user-a");
    const baseTime = new Date("2026-12-23T08:00:00.000Z");

    const turn1Events: ChatSseEvent[] = [];
    const turn1 = await runGenieTurn({
      prisma,
      env,
      auth,
      llmClient: makeScriptedLlm([
        { text: "", toolCalls: [{ name: "add_to_cart", args: { dishId: "D0001", quantity: 1 } }] },
        { text: "", toolCalls: [{ name: "preview_order", args: { deliveryAddress: "12 MG Road, Bengaluru" } }] },
        { text: "Confirm?", toolCalls: [] },
      ]),
      userMessage: "Add masala dosa",
      emit: (e) => turn1Events.push(e),
      now: () => baseTime,
    });
    const firstConfirmId = String(
      (turn1Events.find((e) => e.type === "preview") as { data: { confirmationId: string } }).data
        .confirmationId,
    );

    // First confirmation succeeds
    await runGenieTurn({
      prisma,
      env,
      auth,
      conversationId: turn1.conversationId,
      llmClient: makeScriptedLlm([
        {
          text: "",
          toolCalls: [
            { name: "place_order", args: { confirmationId: "LATEST_PREVIEW", deliveryAddress: "12 MG Road, Bengaluru" } },
          ],
        },
        { text: "Order placed!", toolCalls: [] },
      ]),
      userMessage: "yes",
      emit: () => {},
      now: () => new Date(baseTime.getTime() + 5_000),
    });
    expect(orders).toHaveLength(1);

    // Repeated confirmation MUST NOT create a duplicate order
    const repeatTurn = await runGenieTurn({
      prisma,
      env,
      auth,
      conversationId: turn1.conversationId,
      llmClient: makeScriptedLlm([
        {
          text: "",
          toolCalls: [
            { name: "place_order", args: { confirmationId: firstConfirmId, deliveryAddress: "12 MG Road, Bengaluru" } },
          ],
        },
        { text: "Your order was already placed.", toolCalls: [] },
      ]),
      userMessage: "yes",
      emit: () => {},
      now: () => new Date(baseTime.getTime() + 10_000),
    });
    expect(orders).toHaveLength(1);
    expect(repeatTurn.toolTrace[0]?.ok).toBe(false);

    // Changing cart invalidates any old confirmation ID
    const turnNewCart = await runGenieTurn({
      prisma,
      env,
      auth,
      conversationId: turn1.conversationId,
      llmClient: makeScriptedLlm([
        { text: "", toolCalls: [{ name: "add_to_cart", args: { dishId: "D0001", quantity: 2 } }] },
        {
          text: "",
          toolCalls: [
            { name: "place_order", args: { confirmationId: firstConfirmId, deliveryAddress: "12 MG Road, Bengaluru" } },
          ],
        },
        { text: "Cart changed, please preview and confirm again.", toolCalls: [] },
      ]),
      userMessage: "yes, add 2 more",
      emit: () => {},
      now: () => new Date(baseTime.getTime() + 15_000),
    });
    expect(orders).toHaveLength(1);
    expect(turnNewCart.toolTrace[1]).toMatchObject({
      name: "place_order",
      ok: false,
      errorCode: "CONFIRMATION_REQUIRED",
    });
  });

  it("still blocks a stale confirmation token even after a fresh preview replaces it", async () => {
    const { prisma, env, orders, makeAuth, makeScriptedLlm } = createOrderFlowTestEnv();
    const auth = makeAuth("user-a");
    const baseTime = new Date("2026-12-23T08:00:00.000Z");

    const t1Events: ChatSseEvent[] = [];
    const t1 = await runGenieTurn({
      prisma,
      env,
      auth,
      llmClient: makeScriptedLlm([
        { text: "", toolCalls: [{ name: "add_to_cart", args: { dishId: "D0001", quantity: 1 } }] },
        { text: "", toolCalls: [{ name: "preview_order", args: { deliveryAddress: "12 MG Road, Bengaluru" } }] },
        { text: "Preview 1 ready.", toolCalls: [] },
      ]),
      userMessage: "Add 1 dosa",
      emit: (e) => t1Events.push(e),
      now: () => baseTime,
    });
    const oldToken = String(
      (t1Events.find((e) => e.type === "preview") as { data: { confirmationId: string } }).data
        .confirmationId,
    );

    // Cart changes + new preview generated
    await runGenieTurn({
      prisma,
      env,
      auth,
      conversationId: t1.conversationId,
      llmClient: makeScriptedLlm([
        { text: "", toolCalls: [{ name: "add_to_cart", args: { dishId: "D0001", quantity: 1 } }] },
        { text: "", toolCalls: [{ name: "preview_order", args: { deliveryAddress: "12 MG Road, Bengaluru" } }] },
        { text: "Preview 2 ready.", toolCalls: [] },
      ]),
      userMessage: "Add one more dosa",
      emit: () => {},
      now: () => new Date(baseTime.getTime() + 5_000),
    });

    // Attempting to reuse the OLD confirmation token against the changed cart is rejected by backend CART_CHANGED
    const t3 = await runGenieTurn({
      prisma,
      env,
      auth,
      conversationId: t1.conversationId,
      llmClient: makeScriptedLlm([
        {
          text: "",
          toolCalls: [
            { name: "place_order", args: { confirmationId: oldToken, deliveryAddress: "12 MG Road, Bengaluru" } },
          ],
        },
        { text: "Old confirmation is no longer valid for your updated cart.", toolCalls: [] },
      ]),
      userMessage: "confirm",
      emit: () => {},
      now: () => new Date(baseTime.getTime() + 10_000),
    });
    expect(orders).toHaveLength(0);
    expect(t3.toolTrace[0]).toMatchObject({
      name: "place_order",
      ok: false,
      errorCode: "CART_CHANGED",
    });
  });

  it("still enforces high-value (> ₹2,000) additional approval before placing order", async () => {
    const { prisma, env, orders, makeAuth, makeScriptedLlm } = createOrderFlowTestEnv();
    const auth = makeAuth("user-hv", 5000);
    const baseTime = new Date("2026-12-23T08:00:00.000Z");

    const t1 = await runGenieTurn({
      prisma,
      env,
      auth,
      llmClient: makeScriptedLlm([
        { text: "", toolCalls: [{ name: "add_to_cart", args: { dishId: "D0002", quantity: 1 } }] },
        { text: "", toolCalls: [{ name: "preview_order", args: { deliveryAddress: "12 MG Road, Bengaluru" } }] },
        { text: "Total is ₹2,500 (> ₹2,000). Please explicitly approve.", toolCalls: [] },
      ]),
      userMessage: "Order Royal Veg Feast",
      emit: () => {},
      now: () => baseTime,
    });

    // Without confirmHighValue: true, backend MUST block with HIGH_VALUE_CONFIRMATION_REQUIRED
    const t2 = await runGenieTurn({
      prisma,
      env,
      auth,
      conversationId: t1.conversationId,
      llmClient: makeScriptedLlm([
        {
          text: "",
          toolCalls: [
            {
              name: "place_order",
              args: {
                confirmationId: "LATEST_PREVIEW",
                deliveryAddress: "12 MG Road, Bengaluru",
                confirmHighValue: false,
              },
            },
          ],
        },
        { text: "Additional approval is required because the total exceeds ₹2,000.", toolCalls: [] },
      ]),
      userMessage: "yes",
      emit: () => {},
      now: () => new Date(baseTime.getTime() + 5_000),
    });
    expect(orders).toHaveLength(0);
    expect(t2.toolTrace[0]).toMatchObject({
      name: "place_order",
      ok: false,
      errorCode: "HIGH_VALUE_CONFIRMATION_REQUIRED",
    });
    // Pending preview remains unconsumed so user can explicitly approve next
    expect(getPendingPreview("user-hv", t1.conversationId, new Date(baseTime.getTime() + 6_000)).status).toBe("active");

    // Once confirmHighValue: true is passed after explicit approval, order succeeds once
    const t3 = await runGenieTurn({
      prisma,
      env,
      auth,
      conversationId: t1.conversationId,
      llmClient: makeScriptedLlm([
        {
          text: "",
          toolCalls: [
            {
              name: "place_order",
              args: {
                confirmationId: "LATEST_PREVIEW",
                deliveryAddress: "12 MG Road, Bengaluru",
                confirmHighValue: true,
              },
            },
          ],
        },
        { text: "High-value order placed!", toolCalls: [] },
      ]),
      userMessage: "Yes, I approve placing this ₹2,500 order",
      emit: () => {},
      now: () => new Date(baseTime.getTime() + 10_000),
    });
    expect(t3.toolTrace[0]).toMatchObject({ name: "place_order", ok: true });
    expect(orders).toHaveLength(1);
  });

  it("prevents another user from accessing or reusing User A's confirmation", async () => {
    const { prisma, env, orders, makeAuth, makeScriptedLlm } = createOrderFlowTestEnv();
    const userA = makeAuth("user-a");
    const userB = makeAuth("user-b");
    const baseTime = new Date("2026-12-23T08:00:00.000Z");

    const t1Events: ChatSseEvent[] = [];
    const t1 = await runGenieTurn({
      prisma,
      env,
      auth: userA,
      llmClient: makeScriptedLlm([
        { text: "", toolCalls: [{ name: "add_to_cart", args: { dishId: "D0001", quantity: 1 } }] },
        { text: "", toolCalls: [{ name: "preview_order", args: { deliveryAddress: "12 MG Road, Bengaluru" } }] },
        { text: "Confirm?", toolCalls: [] },
      ]),
      userMessage: "Add masala dosa",
      emit: (e) => t1Events.push(e),
      now: () => baseTime,
    });
    const userAConfirmId = String(
      (t1Events.find((e) => e.type === "preview") as { data: { confirmationId: string } }).data
        .confirmationId,
    );

    // User B cannot look up User A's pending preview from the store
    expect(getPendingPreview("user-b", t1.conversationId, baseTime).status).toBe("none");

    // Even if User B obtains User A's confirmationId directly, backend rejects it
    const tB = await runGenieTurn({
      prisma,
      env,
      auth: userB,
      llmClient: makeScriptedLlm([
        { text: "", toolCalls: [{ name: "add_to_cart", args: { dishId: "D0001", quantity: 1 } }] },
        { text: "", toolCalls: [{ name: "preview_order", args: { deliveryAddress: "99 Other St" } }] },
        { text: "User B preview ready.", toolCalls: [] },
      ]),
      userMessage: "Add dosa for me",
      emit: () => {},
      now: () => new Date(baseTime.getTime() + 2_000),
    });

    const hijack = await runGenieTurn({
      prisma,
      env,
      auth: userB,
      conversationId: tB.conversationId,
      llmClient: makeScriptedLlm([
        {
          text: "",
          toolCalls: [
            { name: "place_order", args: { confirmationId: userAConfirmId, deliveryAddress: "99 Other St" } },
          ],
        },
        { text: "Invalid confirmation.", toolCalls: [] },
      ]),
      userMessage: "confirm",
      emit: () => {},
      now: () => new Date(baseTime.getTime() + 5_000),
    });
    expect(orders).toHaveLength(0);
    expect(hijack.toolTrace[0]).toMatchObject({
      name: "place_order",
      ok: false,
      errorCode: "INVALID_CONFIRMATION",
    });
  });
});
