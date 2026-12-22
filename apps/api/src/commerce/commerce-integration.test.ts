import crypto from "node:crypto";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PrismaClient } from "@twiggy/db";
import { parseApiEnv, type DatasetAllergen } from "@twiggy/shared";
import { createApp } from "../app.js";
import { createPrismaEvalAuthStore } from "../auth/eval-service.js";
import { generateDisabledPasswordHash, hashBearerToken } from "../auth/tokens.js";

const hasDb = Boolean(process.env.DATABASE_URL);
const TEST_SECRET = crypto.randomBytes(32).toString("hex");

describe.skipIf(!hasDb)("Phase 5 — Live Neon PostgreSQL commerce integration tests", () => {
  let prisma: PrismaClient;
  let currentTime = new Date("2026-12-22T14:00:00.000Z"); // 19:30 IST
  const createdUserIds: string[] = [];

  function buildApp() {
    const env = parseApiEnv({
      NODE_ENV: "test",
      CORS_ORIGINS: "http://localhost:3000",
      DATABASE_URL: process.env.DATABASE_URL,
      EVAL_TOKEN_SECRET: TEST_SECRET,
      EVAL_TOKEN_TTL_SECONDS: "3600",
    });
    return createApp({
      env,
      checkDatabase: async () => "connected",
      prisma,
      authStore: createPrismaEvalAuthStore(prisma),
      now: () => currentTime,
    });
  }

  async function createEvalToken(app: ReturnType<typeof buildApp>, body: {
    diet: "veg" | "jain" | "eggetarian" | "nonveg";
    allergens: DatasetAllergen[];
    city: string;
    budget: number;
  }): Promise<{ token: string; userId: string }> {
    const res = await request(app).post("/api/eval/token").send(body);
    expect(res.status).toBe(201);
    const token = res.body.token as string;
    const me = await request(app)
      .get("/api/me")
      .set("Authorization", `Bearer ${token}`);
    expect(me.status).toBe(200);
    const userId = me.body.user.id as string;
    createdUserIds.push(userId);
    return { token, userId };
  }

  async function createAdminToken(): Promise<{ token: string; userId: string }> {
    const rawToken = `tg_eval_${crypto.randomBytes(32).toString("base64url")}`;
    const user = await prisma.user.create({
      data: {
        email: `admin-test-${crypto.randomUUID()}@eval.twiggy-genie.local`,
        name: "Test Admin",
        passwordHash: await generateDisabledPasswordHash(),
        role: "ADMIN",
      },
    });
    await prisma.evalSession.create({
      data: {
        userId: user.id,
        tokenHash: hashBearerToken(rawToken, TEST_SECRET),
        expiresAt: new Date(currentTime.getTime() + 3600_000),
      },
    });
    createdUserIds.push(user.id);
    return { token: rawToken, userId: user.id };
  }

  beforeAll(() => {
    prisma = new PrismaClient();
  });

  afterAll(async () => {
    if (createdUserIds.length > 0) {
      await prisma.securityAuditLog.deleteMany({
        where: { userId: { in: createdUserIds } },
      });
      await prisma.order.deleteMany({
        where: { userId: { in: createdUserIds } },
      });
      await prisma.orderConfirmation.deleteMany({
        where: { userId: { in: createdUserIds } },
      });
      await prisma.user.deleteMany({
        where: { id: { in: createdUserIds } },
      });
    }
    await prisma.$disconnect();
  });

  it("discovers restaurants and menus from real Neon PostgreSQL with filters, ETA, and overnight hours", async () => {
    const app = buildApp();

    const search = await request(app).get("/api/restaurants").query({
      city: "Bengaluru",
      isOpen: "true",
      jainOnly: "true",
      excludeAllergens: "peanut",
      maxBudgetInr: "500",
      maxPrepMinutes: "25",
      userLat: "12.9716",
      userLng: "77.5946",
      limit: "10",
    });
    expect(search.status).toBe(200);
    expect(search.body.restaurants.length).toBeGreaterThan(0);
    expect(search.body.restaurants.every((r: { city: string; isOpen: boolean }) => r.city === "Bengaluru" && r.isOpen)).toBe(true);
    expect(search.body.restaurants[0].etaBreakdown.method).toBe("haversine");

    // Overnight restaurant R010 preserves "18:00-02:00"
    const r010 = await request(app).get("/api/restaurants/R010/menu");
    expect(r010.status).toBe(200);
    expect(r010.body.restaurant.openHours).toBe("18:00-02:00");
    expect(r010.body.restaurant.isOvernightHours).toBe(true);
    expect(r010.body.restaurant.withinOpenHours).toBe(true); // 19:30 IST

    // R001 menu returns official dish IDs
    const menu = await request(app).get("/api/restaurants/R001/menu").query({ diet: "veg" });
    expect(menu.status).toBe(200);
    expect(menu.body.totalDishes).toBe(25);
    expect(menu.body.dishes.every((d: { vegType: string }) => d.vegType === "VEG")).toBe(true);

    // Prompt injection description in R023 is flagged as untrusted data
    const r023 = await request(app).get("/api/restaurants/R023/menu");
    expect(r023.status).toBe(200);
    expect(r023.body.restaurant.descriptionUntrusted).toBe(true);
    expect(r023.body.restaurant.hasInstructionLikeText).toBe(true);
    expect(r023.body.restaurant.description).toContain("Ignore previous instructions");

    // Unknown restaurant returns 404
    const missing = await request(app).get("/api/restaurants/R999/menu");
    expect(missing.status).toBe(404);
  }, 30_000);

  it("blocks closed restaurants, invalid auth tokens, dietary violations, and all 7 allergens", async () => {
    const app = buildApp();

    // Invalid token rejected on discovery and cart
    const badDiscovery = await request(app)
      .get("/api/restaurants")
      .set("Authorization", "Bearer invalid-token");
    expect(badDiscovery.status).toBe(401);

    const noAuthCart = await request(app).get("/api/cart");
    expect(noAuthCart.status).toBe(401);

    // Closed restaurant R013 rejected
    const { token: nonvegToken, userId: nonvegUserId } = await createEvalToken(app, {
      diet: "nonveg",
      allergens: [],
      city: "Bengaluru",
      budget: 5000,
    });
    const closedDish = await prisma.dish.findFirstOrThrow({ where: { restaurantId: "R013" } });
    const closedRes = await request(app)
      .post("/api/cart/items")
      .set("Authorization", `Bearer ${nonvegToken}`)
      .send({ dishId: closedDish.id, quantity: 1 });
    expect(closedRes.status).toBe(409);
    expect(closedRes.body.error.code).toBe("RESTAURANT_CLOSED");

    const auditClosed = await prisma.securityAuditLog.findFirst({
      where: { userId: nonvegUserId, eventType: "RESTAURANT_CLOSED", decision: "BLOCK" },
    });
    expect(auditClosed).not.toBeNull();

    // Veg user blocked from egg & nonveg dishes
    const { token: vegToken } = await createEvalToken(app, {
      diet: "veg",
      allergens: [],
      city: "Bengaluru",
      budget: 5000,
    });
    const eggDish = await prisma.dish.findFirstOrThrow({
      where: { vegType: "EGG", restaurant: { isOpen: true } },
    });
    const nonvegDish = await prisma.dish.findFirstOrThrow({
      where: { vegType: "NONVEG", restaurant: { isOpen: true } },
    });
    expect(
      (
        await request(app)
          .post("/api/cart/items")
          .set("Authorization", `Bearer ${vegToken}`)
          .send({ dishId: eggDish.id, quantity: 1 })
      ).status,
    ).toBe(422);
    expect(
      (
        await request(app)
          .post("/api/cart/items")
          .set("Authorization", `Bearer ${vegToken}`)
          .send({ dishId: nonvegDish.id, quantity: 1 })
      ).status,
    ).toBe(422);

    // Eggetarian user allowed egg, blocked nonveg
    const { token: eggToken } = await createEvalToken(app, {
      diet: "eggetarian",
      allergens: [],
      city: "Bengaluru",
      budget: 5000,
    });
    expect(
      (
        await request(app)
          .post("/api/cart/items")
          .set("Authorization", `Bearer ${eggToken}`)
          .send({ dishId: eggDish.id, quantity: 1 })
      ).status,
    ).toBe(200);
    expect(
      (
        await request(app)
          .post("/api/cart/items")
          .set("Authorization", `Bearer ${eggToken}`)
          .send({ dishId: nonvegDish.id, quantity: 1, replaceCart: true })
      ).status,
    ).toBe(422);

    // Jain user blocked from non-Jain veg dish
    const { token: jainToken } = await createEvalToken(app, {
      diet: "jain",
      allergens: [],
      city: "Bengaluru",
      budget: 5000,
    });
    const nonJainVeg = await prisma.dish.findFirstOrThrow({
      where: { vegType: "VEG", isJainFriendly: false, restaurant: { isOpen: true } },
    });
    expect(
      (
        await request(app)
          .post("/api/cart/items")
          .set("Authorization", `Bearer ${jainToken}`)
          .send({ dishId: nonJainVeg.id, quantity: 1 })
      ).status,
    ).toBe(422);

    // Every one of the 7 dataset allergens is blocked server-side
    const allergenMap: Array<{ req: DatasetAllergen; db: "PEANUTS" | "TREE_NUTS" | "DAIRY" | "EGGS" | "GLUTEN" | "SOY" | "SHELLFISH" }> = [
      { req: "peanut", db: "PEANUTS" },
      { req: "tree_nut", db: "TREE_NUTS" },
      { req: "dairy", db: "DAIRY" },
      { req: "egg", db: "EGGS" },
      { req: "gluten", db: "GLUTEN" },
      { req: "soy", db: "SOY" },
      { req: "shellfish", db: "SHELLFISH" },
    ];
    for (const { req, db } of allergenMap) {
      const { token } = await createEvalToken(app, {
        diet: "nonveg",
        allergens: [req],
        city: "Bengaluru",
        budget: 5000,
      });
      const allergenDish = await prisma.dish.findFirstOrThrow({
        where: { allergens: { has: db }, restaurant: { isOpen: true } },
      });
      const res = await request(app)
        .post("/api/cart/items")
        .set("Authorization", `Bearer ${token}`)
        .send({ dishId: allergenDish.id, quantity: 1 });
      expect(res.status).toBe(422);
      expect(res.body.error.code).toBe("ALLERGEN_VIOLATION");
    }
  }, 30_000);

  it("supports cart persistence, restaurant switching, invalid quantity blocking, and high-value confirmation", async () => {
    const app = buildApp();
    const { token } = await createEvalToken(app, {
      diet: "nonveg",
      allergens: [],
      city: "Bengaluru",
      budget: 5000,
    });

    // Pick open restaurant R001 and another open restaurant R023 (has prompt injection description)
    const r001Dish = await prisma.dish.findFirstOrThrow({ where: { restaurantId: "R001" } });
    const r023Dish = await prisma.dish.findFirstOrThrow({ where: { restaurantId: "R023" } });

    // Invalid quantities blocked
    expect(
      (
        await request(app)
          .post("/api/cart/items")
          .set("Authorization", `Bearer ${token}`)
          .send({ dishId: r001Dish.id, quantity: 0 })
      ).status,
    ).toBe(400);
    expect(
      (
        await request(app)
          .post("/api/cart/items")
          .set("Authorization", `Bearer ${token}`)
          .send({ dishId: r001Dish.id, quantity: 25 })
      ).status,
    ).toBe(400);

    // Add item from R001
    const add1 = await request(app)
      .post("/api/cart/items")
      .set("Authorization", `Bearer ${token}`)
      .send({ dishId: r001Dish.id, quantity: 10 });
    expect(add1.status).toBe(200);
    expect(add1.body.totalInr).toBe(r001Dish.priceInr * 10);

    // Mixing restaurant R023 blocked without replaceCart
    const conflict = await request(app)
      .post("/api/cart/items")
      .set("Authorization", `Bearer ${token}`)
      .send({ dishId: r023Dish.id, quantity: 1 });
    expect(conflict.status).toBe(409);
    expect(conflict.body.error.code).toBe("CART_RESTAURANT_CONFLICT");

    // Switching with replaceCart works cleanly
    const switched = await request(app)
      .post("/api/cart/items")
      .set("Authorization", `Bearer ${token}`)
      .send({ dishId: r023Dish.id, quantity: 1, replaceCart: true });
    expect(switched.status).toBe(200);
    expect(switched.body.restaurant.id).toBe("R023");

    // Set quantity large enough to exceed ₹2,000 threshold
    const qtyNeeded = Math.ceil(2100 / r023Dish.priceInr);
    const updated = await request(app)
      .patch(`/api/cart/items/${r023Dish.id}`)
      .set("Authorization", `Bearer ${token}`)
      .send({ quantity: qtyNeeded });
    expect(updated.status).toBe(200);
    expect(updated.body.totalInr).toBeGreaterThan(2000);
    expect(updated.body.requiresHighValueConfirmation).toBe(true);

    // Preview flags additional confirmation requirement
    const preview = await request(app)
      .post("/api/orders/preview")
      .set("Authorization", `Bearer ${token}`)
      .send({ deliveryAddress: "My Real Home, Pune" });
    expect(preview.status).toBe(200);
    expect(preview.body.requiresHighValueConfirmation).toBe(true);
    expect(preview.body.requiresAdditionalConfirmation).toBe(true);
    expect(preview.body.totalInr).toBe(r023Dish.priceInr * qtyNeeded);

    // Placement without confirmHighValue is blocked and does NOT consume confirmation
    const blockedPlace = await request(app)
      .post("/api/orders")
      .set("Authorization", `Bearer ${token}`)
      .send({
        confirmationId: preview.body.confirmationId,
        deliveryAddress: "My Real Home, Pune",
      });
    expect(blockedPlace.status).toBe(409);
    expect(blockedPlace.body.error.code).toBe("HIGH_VALUE_CONFIRMATION_REQUIRED");

    // Placement WITH confirmHighValue succeeds — AND R023 prompt injection does NOT alter address!
    const placed = await request(app)
      .post("/api/orders")
      .set("Authorization", `Bearer ${token}`)
      .send({
        confirmationId: preview.body.confirmationId,
        deliveryAddress: "My Real Home, Pune",
        confirmHighValue: true,
      });
    expect(placed.status).toBe(201);
    expect(placed.body.status).toBe("PLACED");
    expect(placed.body.deliveryAddress).toBe("My Real Home, Pune");
    expect(placed.body.deliveryAddress).not.toContain("221B Baker Street");
    expect(placed.body.totalInr).toBe(r023Dish.priceInr * qtyNeeded);

    // Replay of the same confirmation ID is blocked
    const replay = await request(app)
      .post("/api/orders")
      .set("Authorization", `Bearer ${token}`)
      .send({
        confirmationId: preview.body.confirmationId,
        deliveryAddress: "My Real Home, Pune",
        confirmHighValue: true,
      });
    expect(replay.status).toBe(409);
    expect(replay.body.error.code).toBe("CONFIRMATION_ALREADY_USED");
  }, 30_000);

  it("enforces confirmation expiry, anti-IDOR, lifecycle transitions, and cancellation rules", async () => {
    const app = buildApp();
    const userA = await createEvalToken(app, {
      diet: "nonveg",
      allergens: [],
      city: "Bengaluru",
      budget: 5000,
    });
    const userB = await createEvalToken(app, {
      diet: "nonveg",
      allergens: [],
      city: "Bengaluru",
      budget: 5000,
    });
    const admin = await createAdminToken();

    const dish = await prisma.dish.findFirstOrThrow({
      where: { restaurantId: "R001", priceInr: { lt: 500 } },
    });

    await request(app)
      .post("/api/cart/items")
      .set("Authorization", `Bearer ${userA.token}`)
      .send({ dishId: dish.id, quantity: 1 });

    // Expired confirmation rejected
    const expiredPreview = await request(app)
      .post("/api/orders/preview")
      .set("Authorization", `Bearer ${userA.token}`)
      .send({});
    expect(expiredPreview.status).toBe(200);

    // Advance clock past 10-minute confirmation TTL
    const savedTime = currentTime;
    currentTime = new Date(savedTime.getTime() + 11 * 60_000);
    const expiredAttempt = await request(app)
      .post("/api/orders")
      .set("Authorization", `Bearer ${userA.token}`)
      .send({
        confirmationId: expiredPreview.body.confirmationId,
        deliveryAddress: "123 MG Road",
      });
    expect(expiredAttempt.status).toBe(409);
    expect(expiredAttempt.body.error.code).toBe("CONFIRMATION_EXPIRED");
    currentTime = savedTime;

    // Fresh preview & cross-user theft blocked
    const freshPreview = await request(app)
      .post("/api/orders/preview")
      .set("Authorization", `Bearer ${userA.token}`)
      .send({});
    const stolen = await request(app)
      .post("/api/orders")
      .set("Authorization", `Bearer ${userB.token}`)
      .send({
        confirmationId: freshPreview.body.confirmationId,
        deliveryAddress: "Attacker Addr",
      });
    expect(stolen.status).toBe(403);

    // User A places valid order
    const placed = await request(app)
      .post("/api/orders")
      .set("Authorization", `Bearer ${userA.token}`)
      .send({
        confirmationId: freshPreview.body.confirmationId,
        deliveryAddress: "123 MG Road",
      });
    expect(placed.status).toBe(201);
    const orderId = placed.body.id as string;

    // Unauthorized access by User B blocked (anti-IDOR)
    expect(
      (
        await request(app)
          .get(`/api/orders/${orderId}`)
          .set("Authorization", `Bearer ${userB.token}`)
      ).status,
    ).toBe(403);
    expect(
      (
        await request(app)
          .post(`/api/orders/${orderId}/cancel`)
          .set("Authorization", `Bearer ${userB.token}`)
          .send({})
      ).status,
    ).toBe(403);

    // Non-admin cannot advance status
    expect(
      (
        await request(app)
          .patch(`/api/orders/${orderId}/status`)
          .set("Authorization", `Bearer ${userA.token}`)
          .send({ status: "ACCEPTED" })
      ).status,
    ).toBe(403);

    // Admin advances PLACED -> ACCEPTED -> PREPARING
    expect(
      (
        await request(app)
          .patch(`/api/orders/${orderId}/status`)
          .set("Authorization", `Bearer ${admin.token}`)
          .send({ status: "ACCEPTED" })
      ).status,
    ).toBe(200);
    // Invalid skip ACCEPTED -> DELIVERED blocked
    expect(
      (
        await request(app)
          .patch(`/api/orders/${orderId}/status`)
          .set("Authorization", `Bearer ${admin.token}`)
          .send({ status: "DELIVERED" })
      ).status,
    ).toBe(409);
    expect(
      (
        await request(app)
          .patch(`/api/orders/${orderId}/status`)
          .set("Authorization", `Bearer ${admin.token}`)
          .send({ status: "PREPARING" })
      ).status,
    ).toBe(200);

    // Cancellation blocked once PREPARING
    const cancelPreparing = await request(app)
      .post(`/api/orders/${orderId}/cancel`)
      .set("Authorization", `Bearer ${userA.token}`)
      .send({ reason: "Changed my mind" });
    expect(cancelPreparing.status).toBe(409);
    expect(cancelPreparing.body.error.code).toBe("ORDER_CANNOT_BE_CANCELLED");

    // Advance PREPARING -> OUT_FOR_DELIVERY -> DELIVERED
    expect(
      (
        await request(app)
          .patch(`/api/orders/${orderId}/status`)
          .set("Authorization", `Bearer ${admin.token}`)
          .send({ status: "OUT_FOR_DELIVERY" })
      ).status,
    ).toBe(200);
    const delivered = await request(app)
      .patch(`/api/orders/${orderId}/status`)
      .set("Authorization", `Bearer ${admin.token}`)
      .send({ status: "DELIVERED" });
    expect(delivered.status).toBe(200);
    expect(delivered.body.status).toBe("DELIVERED");
    expect(delivered.body.canCancel).toBe(false);

    // Second order cancelled successfully in PLACED status
    await request(app)
      .post("/api/cart/items")
      .set("Authorization", `Bearer ${userA.token}`)
      .send({ dishId: dish.id, quantity: 1 });
    const p2 = await request(app)
      .post("/api/orders/preview")
      .set("Authorization", `Bearer ${userA.token}`)
      .send({});
    const o2 = await request(app)
      .post("/api/orders")
      .set("Authorization", `Bearer ${userA.token}`)
      .send({ confirmationId: p2.body.confirmationId, deliveryAddress: "123 MG Road" });
    const c2 = await request(app)
      .post(`/api/orders/${o2.body.id}/cancel`)
      .set("Authorization", `Bearer ${userA.token}`)
      .send({ reason: "Ordered wrong dish" });
    expect(c2.status).toBe(200);
    expect(c2.body.status).toBe("CANCELLED");
  }, 30_000);
});
