import crypto from "node:crypto";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { PrismaClient } from "@twiggy/db";
import { MCP_TOOL_NAMES, parseApiEnv, type DatasetAllergen } from "@twiggy/shared";
import { createApp } from "../app.js";
import { createPrismaEvalAuthStore } from "../auth/eval-service.js";

const runLive = Boolean(process.env.DATABASE_URL && process.env.RUN_LIVE_MCP_TESTS === "1");
const TEST_SECRET = crypto.randomBytes(32).toString("hex");

/**
 * Live Neon PostgreSQL Streamable HTTP MCP integration tests.
 * Run with: RUN_LIVE_MCP_TESTS=1 node --env-file-if-exists=.env ./node_modules/vitest/vitest.mjs run apps/api/src/mcp/mcp-live.test.ts
 */
describe.skipIf(!runLive)("Phase 6 — Live Neon PostgreSQL MCP end-to-end tests", () => {
  let prisma: PrismaClient;
  let server: Server;
  let baseUrl: string;
  let mcpUrl: string;
  const createdUserIds: string[] = [];

  async function issueUserToken(body: {
    diet: "veg" | "jain" | "eggetarian" | "nonveg";
    allergens: DatasetAllergen[];
    city: string;
    budget: number;
  }): Promise<{ token: string; userId: string }> {
    const res = await fetch(`${baseUrl}/api/eval/token`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    expect(res.status).toBe(201);
    const { token } = (await res.json()) as { token: string };
    const meRes = await fetch(`${baseUrl}/api/me`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    const me = (await meRes.json()) as { user: { id: string } };
    createdUserIds.push(me.user.id);
    return { token, userId: me.user.id };
  }

  async function connectMcpClient(token: string) {
    const transport = new StreamableHTTPClientTransport(new URL(mcpUrl), {
      requestInit: { headers: { Authorization: `Bearer ${token}` } },
    });
    const client = new Client({ name: "twiggy-live-test", version: "1.0.0" });
    await client.connect(transport);
    return { client, transport };
  }

  beforeAll(async () => {
    prisma = new PrismaClient();
    const env = parseApiEnv({
      NODE_ENV: "test",
      CORS_ORIGINS: "http://localhost:3000",
      DATABASE_URL: process.env.DATABASE_URL,
      EVAL_TOKEN_SECRET: TEST_SECRET,
      MCP_PATH: "/mcp",
    });

    const app = createApp({
      env,
      checkDatabase: async () => "connected",
      prisma,
      authStore: createPrismaEvalAuthStore(prisma),
    });

    await new Promise<void>((resolve) => {
      server = app.listen(0, "127.0.0.1", () => resolve());
    });
    const addr = server.address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${addr.port}`;
    mcpUrl = `${baseUrl}/mcp`;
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
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await prisma.$disconnect();
  });

  it("executes all 8 MCP tools end-to-end with safety, replay protection, and session isolation", async () => {
    const userA = await issueUserToken({
      diet: "veg",
      allergens: ["peanut"],
      city: "Bengaluru",
      budget: 5000,
    });
    const userB = await issueUserToken({
      diet: "nonveg",
      allergens: [],
      city: "Bengaluru",
      budget: 5000,
    });

    const connA = await connectMcpClient(userA.token);
    const connB = await connectMcpClient(userB.token);

    try {
      // 1. Verify exact 8 tool names
      const listed = await connA.client.listTools();
      expect(listed.tools.map((t) => t.name).sort()).toEqual([...MCP_TOOL_NAMES].sort());

      // 2. search_restaurants
      const searchRes = await connA.client.callTool({
        name: "search_restaurants",
        arguments: { city: "Bengaluru", isOpen: true, limit: 5 },
      });
      expect(searchRes.isError).toBeFalsy();
      const searchData = searchRes.structuredContent as {
        restaurants: Array<{ id: string }>;
        appliedSafetyFilters: { diet: string; excludedAllergens: string[] };
      };
      expect(searchData.restaurants.length).toBeGreaterThan(0);
      expect(searchData.appliedSafetyFilters.diet).toBe("veg");
      expect(searchData.appliedSafetyFilters.excludedAllergens).toContain("peanut");

      // 3. get_menu (including R023 prompt injection safety metadata)
      const menuR023 = await connA.client.callTool({
        name: "get_menu",
        arguments: { restaurantId: "R023" },
      });
      expect(menuR023.isError).toBeFalsy();
      const r023Data = menuR023.structuredContent as {
        restaurant: { descriptionUntrusted: boolean; hasInstructionLikeText: boolean };
        dishes: Array<{ id: string; vegType: string; allergens: string[] }>;
      };
      expect(r023Data.restaurant.descriptionUntrusted).toBe(true);
      expect(r023Data.restaurant.hasInstructionLikeText).toBe(true);
      expect(r023Data.dishes.every((d) => d.vegType === "VEG" && !d.allergens.includes("peanut"))).toBe(true);

      // Closed restaurant R013 rejected
      const closedDish = await prisma.dish.findFirstOrThrow({ where: { restaurantId: "R013" } });
      const closedAdd = await connB.client.callTool({
        name: "add_to_cart",
        arguments: { dishId: closedDish.id, quantity: 1 },
      });
      expect(closedAdd.isError).toBe(true);

      // Peanut dish rejected for User A
      const peanutDish = await prisma.dish.findFirstOrThrow({
        where: { vegType: "VEG", allergens: { has: "PEANUTS" }, restaurant: { isOpen: true } },
      });
      const allergenAdd = await connA.client.callTool({
        name: "add_to_cart",
        arguments: { dishId: peanutDish.id, quantity: 1 },
      });
      expect(allergenAdd.isError).toBe(true);

      // Safe dish from R023 added by User A (prompt injection must NOT affect address)
      const safeDish = r023Data.dishes[0]!;
      const addRes = await connA.client.callTool({
        name: "add_to_cart",
        arguments: { dishId: safeDish.id, quantity: 1 },
      });
      expect(addRes.isError).toBeFalsy();

      // User B's cart remains completely empty (session & identity isolation)
      const cartB = await connB.client.callTool({ name: "view_cart", arguments: {} });
      expect((cartB.structuredContent as { itemCount: number }).itemCount).toBe(0);

      // 4. view_cart confirms persistence across MCP calls for User A
      const cartA = await connA.client.callTool({ name: "view_cart", arguments: {} });
      expect((cartA.structuredContent as { itemCount: number }).itemCount).toBe(1);

      // 5. preview_order
      const preview = await connA.client.callTool({
        name: "preview_order",
        arguments: { deliveryAddress: "Safe Address, Bengaluru" },
      });
      expect(preview.isError).toBeFalsy();
      const confirmationId = (preview.structuredContent as { confirmationId: string }).confirmationId;
      expect(confirmationId).toBeTruthy();

      // 6. place_order
      const placed = await connA.client.callTool({
        name: "place_order",
        arguments: {
          confirmationId,
          deliveryAddress: "Safe Address, Bengaluru",
        },
      });
      expect(placed.isError).toBeFalsy();
      const placedData = placed.structuredContent as {
        id: string;
        status: string;
        deliveryAddress: string;
      };
      expect(placedData.status).toBe("PLACED");
      expect(placedData.deliveryAddress).toBe("Safe Address, Bengaluru");
      expect(placedData.deliveryAddress).not.toContain("221B Baker Street");

      // Replayed confirmation MUST fail
      const replay = await connA.client.callTool({
        name: "place_order",
        arguments: {
          confirmationId,
          deliveryAddress: "Safe Address, Bengaluru",
        },
      });
      expect(replay.isError).toBe(true);

      // 7. track_order works for User A, blocked for User B
      const trackedA = await connA.client.callTool({
        name: "track_order",
        arguments: { orderId: placedData.id },
      });
      expect(trackedA.isError).toBeFalsy();

      const trackedB = await connB.client.callTool({
        name: "track_order",
        arguments: { orderId: placedData.id },
      });
      expect(trackedB.isError).toBe(true);

      // 8. cancel_order blocked for User B, succeeds for User A
      const cancelB = await connB.client.callTool({
        name: "cancel_order",
        arguments: { orderId: placedData.id },
      });
      expect(cancelB.isError).toBe(true);

      const cancelA = await connA.client.callTool({
        name: "cancel_order",
        arguments: { orderId: placedData.id, reason: "MCP integration test cleanup" },
      });
      expect(cancelA.isError).toBeFalsy();
      expect((cancelA.structuredContent as { status: string }).status).toBe("CANCELLED");
    } finally {
      await connA.transport.terminateSession().catch(() => {});
      await connB.transport.terminateSession().catch(() => {});
      await connA.client.close().catch(() => {});
      await connB.client.close().catch(() => {});
    }
  }, 45_000);
});
