import { Router, type NextFunction, type Response } from "express";
import type { PrismaClient } from "@twiggy/db";
import {
  addToCartRequestSchema,
  cancelOrderRequestSchema,
  cartQuerySchema,
  getMenuQuerySchema,
  placeOrderRequestSchema,
  previewOrderRequestSchema,
  searchRestaurantsQuerySchema,
  updateCartItemQuantitySchema,
  updateOrderStatusRequestSchema,
  type ApiEnv,
} from "@twiggy/shared";
import type { EvalAuthStore } from "../auth/eval-service.js";
import {
  type AuthenticatedRequest,
  createRequireAuthMiddleware,
} from "../auth/middleware.js";
import { getMenu, searchRestaurants } from "../commerce/catalog-service.js";
import {
  addToCart,
  advanceOrderStatus,
  cancelOrder,
  placeOrder,
  previewOrder,
  trackOrder,
  updateCartItemQuantity,
  viewCart,
} from "../commerce/commerce-service.js";
import { AppError } from "../errors.js";

function parseOrThrow<T>(
  schema: { safeParse(input: unknown): { success: true; data: T } | { success: false; error: { issues: Array<{ path: (string | number)[]; message: string }> } } },
  input: unknown,
  message: string,
): T {
  const parsed = schema.safeParse(input);
  if (!parsed.success) {
    throw new AppError(
      400,
      "VALIDATION_ERROR",
      message,
      parsed.error.issues.map((issue) => ({
        path: issue.path.join("."),
        message: issue.message,
      })),
    );
  }
  return parsed.data;
}

export interface CommerceRouterOptions {
  env: ApiEnv;
  prisma: PrismaClient | undefined;
  authStore: EvalAuthStore | undefined;
  now?: () => Date;
}

function requirePrisma(prisma: PrismaClient | undefined): PrismaClient {
  if (!prisma) {
    throw new AppError(
      503,
      "DATABASE_UNAVAILABLE",
      "Database is not configured for commerce operations",
    );
  }
  return prisma;
}

export function createCommerceRouter({
  env,
  prisma,
  authStore,
  now,
}: CommerceRouterOptions): Router {
  const router = Router();
  const requireAuth = createRequireAuthMiddleware({ env, authStore, now });

  // Optional authentication for catalog discovery:
  // If an Authorization header is supplied, validate it strictly (401 if bad/expired/revoked)
  // and enforce the user's profile dietary & allergen rules automatically.
  const optionalAuth = (
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction,
  ) => {
    if (!req.header("authorization")) {
      next();
      return;
    }
    void requireAuth(req, res, next);
  };

  // ── Discovery ──────────────────────────────────────────────────────────────

  router.get(
    "/restaurants",
    optionalAuth,
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const db = requirePrisma(prisma);
        const query = parseOrThrow(
          searchRestaurantsQuerySchema,
          req.query,
          "Invalid restaurant search query parameters",
        );
        const result = await searchRestaurants(
          db,
          query,
          req.auth?.profile ?? null,
          now ? now() : new Date(),
        );
        res.status(200).json(result);
      } catch (error) {
        next(error);
      }
    },
  );

  router.get(
    "/restaurants/:id/menu",
    optionalAuth,
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const db = requirePrisma(prisma);
        const restaurantId = String(req.params.id ?? "");
        const query = parseOrThrow(
          getMenuQuerySchema,
          req.query,
          "Invalid menu query parameters",
        );
        const result = await getMenu(
          db,
          restaurantId,
          query,
          req.auth?.profile ?? null,
          now ? now() : new Date(),
        );
        res.status(200).json(result);
      } catch (error) {
        next(error);
      }
    },
  );

  // ── Cart (Authenticated) ───────────────────────────────────────────────────

  router.get(
    "/cart",
    requireAuth,
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const db = requirePrisma(prisma);
        const query = parseOrThrow(
          cartQuerySchema,
          req.query,
          "Invalid cart query parameters",
        );
        const result = await viewCart(
          db,
          req.auth!,
          undefined,
          now ? now() : new Date(),
          query.promoCode ?? null,
        );
        res.setHeader("Cache-Control", "no-store");
        res.status(200).json(result);
      } catch (error) {
        next(error);
      }
    },
  );

  router.post(
    "/cart/items",
    requireAuth,
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const db = requirePrisma(prisma);
        const body = parseOrThrow(
          addToCartRequestSchema,
          req.body,
          "Invalid add-to-cart request payload",
        );
        const result = await addToCart(db, req.auth!, body, now ? now() : new Date());
        res.setHeader("Cache-Control", "no-store");
        res.status(200).json(result);
      } catch (error) {
        next(error);
      }
    },
  );

  router.patch(
    "/cart/items/:dishId",
    requireAuth,
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const db = requirePrisma(prisma);
        const dishId = String(req.params.dishId ?? "");
        const body = parseOrThrow(
          updateCartItemQuantitySchema,
          req.body,
          "Invalid cart quantity update payload",
        );
        const result = await updateCartItemQuantity(
          db,
          req.auth!,
          dishId,
          body.quantity,
          body.notes,
          now ? now() : new Date(),
        );
        res.setHeader("Cache-Control", "no-store");
        res.status(200).json(result);
      } catch (error) {
        next(error);
      }
    },
  );

  // ── Orders (Authenticated) ─────────────────────────────────────────────────

  router.post(
    "/orders/preview",
    requireAuth,
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const db = requirePrisma(prisma);
        const body = parseOrThrow(
          previewOrderRequestSchema,
          req.body ?? {},
          "Invalid order preview request payload",
        );
        const result = await previewOrder(db, env, req.auth!, body, now);
        res.setHeader("Cache-Control", "no-store");
        res.setHeader("Pragma", "no-cache");
        res.status(200).json(result);
      } catch (error) {
        next(error);
      }
    },
  );

  router.post(
    "/orders",
    requireAuth,
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const db = requirePrisma(prisma);
        const body = parseOrThrow(
          placeOrderRequestSchema,
          req.body,
          "Invalid place-order request payload",
        );
        const result = await placeOrder(db, env, req.auth!, body, now);
        res.setHeader("Cache-Control", "no-store");
        res.status(201).json(result);
      } catch (error) {
        next(error);
      }
    },
  );

  router.get(
    "/orders/:id",
    requireAuth,
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const db = requirePrisma(prisma);
        const orderId = String(req.params.id ?? "");
        const result = await trackOrder(db, req.auth!, orderId);
        res.setHeader("Cache-Control", "no-store");
        res.status(200).json(result);
      } catch (error) {
        next(error);
      }
    },
  );

  router.post(
    "/orders/:id/cancel",
    requireAuth,
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const db = requirePrisma(prisma);
        const orderId = String(req.params.id ?? "");
        const body = parseOrThrow(
          cancelOrderRequestSchema,
          req.body ?? {},
          "Invalid cancel-order request payload",
        );
        const result = await cancelOrder(
          db,
          req.auth!,
          orderId,
          body.reason,
          now ? now() : new Date(),
        );
        res.setHeader("Cache-Control", "no-store");
        res.status(200).json(result);
      } catch (error) {
        next(error);
      }
    },
  );

  router.patch(
    "/orders/:id/status",
    requireAuth,
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        const db = requirePrisma(prisma);
        const orderId = String(req.params.id ?? "");
        const body = parseOrThrow(
          updateOrderStatusRequestSchema,
          req.body,
          "Invalid order status update payload",
        );
        const result = await advanceOrderStatus(
          db,
          req.auth!,
          orderId,
          body.status,
          body.reason,
          now ? now() : new Date(),
        );
        res.setHeader("Cache-Control", "no-store");
        res.status(200).json(result);
      } catch (error) {
        next(error);
      }
    },
  );

  return router;
}
