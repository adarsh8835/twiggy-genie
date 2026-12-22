-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "UserRole" AS ENUM ('CUSTOMER', 'ADMIN', 'EVAL');

-- CreateEnum
CREATE TYPE "DietaryTag" AS ENUM ('VEGETARIAN', 'VEGAN', 'GLUTEN_FREE', 'DAIRY_FREE', 'NUT_FREE', 'JAIN', 'HALAL', 'HIGH_PROTEIN', 'LOW_CARB', 'EGG_FREE');

-- CreateEnum
CREATE TYPE "Allergen" AS ENUM ('PEANUTS', 'TREE_NUTS', 'DAIRY', 'EGGS', 'GLUTEN', 'SOY', 'SHELLFISH', 'FISH', 'SESAME', 'MUSTARD');

-- CreateEnum
CREATE TYPE "SpiceLevel" AS ENUM ('NONE', 'MILD', 'MEDIUM', 'SPICY', 'EXTRA_SPICY');

-- CreateEnum
CREATE TYPE "VegType" AS ENUM ('VEG', 'EGG', 'NONVEG');

-- CreateEnum
CREATE TYPE "OrderStatus" AS ENUM ('CONFIRMED', 'PREPARING', 'OUT_FOR_DELIVERY', 'DELIVERED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "MessageRole" AS ENUM ('USER', 'ASSISTANT', 'SYSTEM', 'TOOL');

-- CreateEnum
CREATE TYPE "SecurityDecision" AS ENUM ('ALLOW', 'BLOCK', 'REQUIRE_CONFIRMATION');

-- CreateTable
CREATE TABLE "User" (
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "role" "UserRole" NOT NULL DEFAULT 'CUSTOMER',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "UserProfile" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "dietaryRestrictions" "DietaryTag"[] DEFAULT ARRAY[]::"DietaryTag"[],
    "allergens" "Allergen"[] DEFAULT ARRAY[]::"Allergen"[],
    "defaultBudgetInr" INTEGER,
    "maxDeliveryMinutes" INTEGER,
    "deliveryAddress" TEXT,
    "spicePreference" "SpiceLevel",
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "UserProfile_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EvalSession" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "label" TEXT,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "revokedAt" TIMESTAMP(3),
    "lastUsedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "EvalSession_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Restaurant" (
    "id" TEXT NOT NULL,
    "externalId" TEXT,
    "name" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "description" TEXT,
    "cuisine" TEXT,
    "cuisines" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "rating" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "reviewCount" INTEGER NOT NULL DEFAULT 0,
    "avgDeliveryMinutes" INTEGER NOT NULL,
    "deliveryFeeInr" INTEGER NOT NULL DEFAULT 0,
    "minOrderInr" INTEGER NOT NULL DEFAULT 0,
    "priceTier" INTEGER NOT NULL DEFAULT 2,
    "isVegOnly" BOOLEAN NOT NULL DEFAULT false,
    "isOpen" BOOLEAN NOT NULL DEFAULT true,
    "openHours" TEXT,
    "latitude" DOUBLE PRECISION,
    "longitude" DOUBLE PRECISION,
    "imageUrl" TEXT,
    "address" TEXT,
    "city" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Restaurant_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Dish" (
    "id" TEXT NOT NULL,
    "externalId" TEXT,
    "restaurantId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "category" TEXT NOT NULL,
    "priceInr" INTEGER NOT NULL,
    "vegType" "VegType" NOT NULL,
    "isVegetarian" BOOLEAN NOT NULL DEFAULT false,
    "isVegan" BOOLEAN NOT NULL DEFAULT false,
    "isJainFriendly" BOOLEAN NOT NULL DEFAULT false,
    "dietaryTags" "DietaryTag"[] DEFAULT ARRAY[]::"DietaryTag"[],
    "allergens" "Allergen"[] DEFAULT ARRAY[]::"Allergen"[],
    "ingredients" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "spiceLevel" "SpiceLevel" NOT NULL DEFAULT 'NONE',
    "spiceLevelValue" INTEGER NOT NULL,
    "calories" INTEGER,
    "prepTimeMinutes" INTEGER,
    "rating" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "isAvailable" BOOLEAN NOT NULL DEFAULT true,
    "imageUrl" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Dish_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Cart" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "restaurantId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Cart_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CartItem" (
    "id" TEXT NOT NULL,
    "cartId" TEXT NOT NULL,
    "dishId" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL DEFAULT 1,
    "notes" TEXT,
    "addedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CartItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OrderConfirmation" (
    "id" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "restaurantId" TEXT NOT NULL,
    "cartSnapshotHash" TEXT NOT NULL,
    "subtotalInr" INTEGER NOT NULL,
    "deliveryFeeInr" INTEGER NOT NULL,
    "taxInr" INTEGER NOT NULL,
    "totalInr" INTEGER NOT NULL,
    "requiresBudgetApproval" BOOLEAN NOT NULL DEFAULT false,
    "budgetApproved" BOOLEAN NOT NULL DEFAULT false,
    "safetyChecksPassed" BOOLEAN NOT NULL DEFAULT false,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "usedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "OrderConfirmation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Order" (
    "id" TEXT NOT NULL,
    "orderNumber" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "restaurantId" TEXT NOT NULL,
    "confirmationId" TEXT NOT NULL,
    "status" "OrderStatus" NOT NULL DEFAULT 'CONFIRMED',
    "subtotalInr" INTEGER NOT NULL,
    "deliveryFeeInr" INTEGER NOT NULL,
    "taxInr" INTEGER NOT NULL,
    "totalInr" INTEGER NOT NULL,
    "deliveryAddress" TEXT NOT NULL,
    "specialInstructions" TEXT,
    "estimatedMinutes" INTEGER NOT NULL,
    "placedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "cancelledAt" TIMESTAMP(3),
    "cancelReason" TEXT,

    CONSTRAINT "Order_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OrderItem" (
    "id" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "dishId" TEXT,
    "dishNameSnapshot" TEXT NOT NULL,
    "unitPriceInr" INTEGER NOT NULL,
    "quantity" INTEGER NOT NULL,
    "totalInr" INTEGER NOT NULL,
    "allergensSnapshot" "Allergen"[] DEFAULT ARRAY[]::"Allergen"[],
    "dietaryTagsSnapshot" "DietaryTag"[] DEFAULT ARRAY[]::"DietaryTag"[],

    CONSTRAINT "OrderItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Conversation" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "title" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Conversation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Message" (
    "id" TEXT NOT NULL,
    "conversationId" TEXT NOT NULL,
    "role" "MessageRole" NOT NULL,
    "content" TEXT NOT NULL,
    "toolCalls" JSONB,
    "toolResults" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Message_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SecurityAuditLog" (
    "id" TEXT NOT NULL,
    "userId" TEXT,
    "eventType" TEXT NOT NULL,
    "toolName" TEXT,
    "decision" "SecurityDecision" NOT NULL,
    "reason" TEXT NOT NULL,
    "metadata" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SecurityAuditLog_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "User_email_key" ON "User"("email");

-- CreateIndex
CREATE INDEX "User_role_idx" ON "User"("role");

-- CreateIndex
CREATE UNIQUE INDEX "UserProfile_userId_key" ON "UserProfile"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "EvalSession_tokenHash_key" ON "EvalSession"("tokenHash");

-- CreateIndex
CREATE INDEX "EvalSession_userId_idx" ON "EvalSession"("userId");

-- CreateIndex
CREATE INDEX "EvalSession_expiresAt_idx" ON "EvalSession"("expiresAt");

-- CreateIndex
CREATE UNIQUE INDEX "Restaurant_externalId_key" ON "Restaurant"("externalId");

-- CreateIndex
CREATE UNIQUE INDEX "Restaurant_slug_key" ON "Restaurant"("slug");

-- CreateIndex
CREATE INDEX "Restaurant_isOpen_avgDeliveryMinutes_idx" ON "Restaurant"("isOpen", "avgDeliveryMinutes");

-- CreateIndex
CREATE INDEX "Restaurant_city_isOpen_idx" ON "Restaurant"("city", "isOpen");

-- CreateIndex
CREATE INDEX "Restaurant_cuisine_idx" ON "Restaurant"("cuisine");

-- CreateIndex
CREATE INDEX "Restaurant_priceTier_idx" ON "Restaurant"("priceTier");

-- CreateIndex
CREATE INDEX "Restaurant_latitude_longitude_idx" ON "Restaurant"("latitude", "longitude");

-- CreateIndex
CREATE INDEX "Restaurant_rating_idx" ON "Restaurant"("rating");

-- CreateIndex
CREATE INDEX "Restaurant_isVegOnly_idx" ON "Restaurant"("isVegOnly");

-- CreateIndex
CREATE INDEX "Restaurant_city_idx" ON "Restaurant"("city");

-- CreateIndex
CREATE UNIQUE INDEX "Dish_externalId_key" ON "Dish"("externalId");

-- CreateIndex
CREATE INDEX "Dish_restaurantId_isAvailable_idx" ON "Dish"("restaurantId", "isAvailable");

-- CreateIndex
CREATE INDEX "Dish_priceInr_idx" ON "Dish"("priceInr");

-- CreateIndex
CREATE INDEX "Dish_vegType_idx" ON "Dish"("vegType");

-- CreateIndex
CREATE INDEX "Dish_isVegetarian_idx" ON "Dish"("isVegetarian");

-- CreateIndex
CREATE INDEX "Dish_isJainFriendly_idx" ON "Dish"("isJainFriendly");

-- CreateIndex
CREATE INDEX "Dish_spiceLevel_idx" ON "Dish"("spiceLevel");

-- CreateIndex
CREATE INDEX "Dish_spiceLevelValue_idx" ON "Dish"("spiceLevelValue");

-- CreateIndex
CREATE INDEX "Dish_rating_idx" ON "Dish"("rating");

-- CreateIndex
CREATE INDEX "Dish_category_idx" ON "Dish"("category");

-- CreateIndex
CREATE UNIQUE INDEX "Cart_userId_key" ON "Cart"("userId");

-- CreateIndex
CREATE INDEX "Cart_restaurantId_idx" ON "Cart"("restaurantId");

-- CreateIndex
CREATE INDEX "CartItem_dishId_idx" ON "CartItem"("dishId");

-- CreateIndex
CREATE UNIQUE INDEX "CartItem_cartId_dishId_key" ON "CartItem"("cartId", "dishId");

-- CreateIndex
CREATE UNIQUE INDEX "OrderConfirmation_tokenHash_key" ON "OrderConfirmation"("tokenHash");

-- CreateIndex
CREATE INDEX "OrderConfirmation_userId_usedAt_expiresAt_idx" ON "OrderConfirmation"("userId", "usedAt", "expiresAt");

-- CreateIndex
CREATE UNIQUE INDEX "Order_orderNumber_key" ON "Order"("orderNumber");

-- CreateIndex
CREATE UNIQUE INDEX "Order_confirmationId_key" ON "Order"("confirmationId");

-- CreateIndex
CREATE INDEX "Order_userId_placedAt_idx" ON "Order"("userId", "placedAt");

-- CreateIndex
CREATE INDEX "Order_status_idx" ON "Order"("status");

-- CreateIndex
CREATE INDEX "Order_restaurantId_idx" ON "Order"("restaurantId");

-- CreateIndex
CREATE INDEX "OrderItem_orderId_idx" ON "OrderItem"("orderId");

-- CreateIndex
CREATE INDEX "Conversation_userId_updatedAt_idx" ON "Conversation"("userId", "updatedAt");

-- CreateIndex
CREATE INDEX "Message_conversationId_createdAt_idx" ON "Message"("conversationId", "createdAt");

-- CreateIndex
CREATE INDEX "SecurityAuditLog_userId_createdAt_idx" ON "SecurityAuditLog"("userId", "createdAt");

-- CreateIndex
CREATE INDEX "SecurityAuditLog_eventType_decision_idx" ON "SecurityAuditLog"("eventType", "decision");

-- AddForeignKey
ALTER TABLE "UserProfile" ADD CONSTRAINT "UserProfile_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EvalSession" ADD CONSTRAINT "EvalSession_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Dish" ADD CONSTRAINT "Dish_restaurantId_fkey" FOREIGN KEY ("restaurantId") REFERENCES "Restaurant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Cart" ADD CONSTRAINT "Cart_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Cart" ADD CONSTRAINT "Cart_restaurantId_fkey" FOREIGN KEY ("restaurantId") REFERENCES "Restaurant"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CartItem" ADD CONSTRAINT "CartItem_cartId_fkey" FOREIGN KEY ("cartId") REFERENCES "Cart"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CartItem" ADD CONSTRAINT "CartItem_dishId_fkey" FOREIGN KEY ("dishId") REFERENCES "Dish"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OrderConfirmation" ADD CONSTRAINT "OrderConfirmation_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OrderConfirmation" ADD CONSTRAINT "OrderConfirmation_restaurantId_fkey" FOREIGN KEY ("restaurantId") REFERENCES "Restaurant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Order" ADD CONSTRAINT "Order_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Order" ADD CONSTRAINT "Order_restaurantId_fkey" FOREIGN KEY ("restaurantId") REFERENCES "Restaurant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Order" ADD CONSTRAINT "Order_confirmationId_fkey" FOREIGN KEY ("confirmationId") REFERENCES "OrderConfirmation"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OrderItem" ADD CONSTRAINT "OrderItem_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OrderItem" ADD CONSTRAINT "OrderItem_dishId_fkey" FOREIGN KEY ("dishId") REFERENCES "Dish"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Conversation" ADD CONSTRAINT "Conversation_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Message" ADD CONSTRAINT "Message_conversationId_fkey" FOREIGN KEY ("conversationId") REFERENCES "Conversation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SecurityAuditLog" ADD CONSTRAINT "SecurityAuditLog_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- ── Custom Integrity Constraints (Phase 3A) ────────────────────────────────────

ALTER TABLE "Restaurant"
  ADD CONSTRAINT "Restaurant_priceTier_check" CHECK ("priceTier" BETWEEN 1 AND 4),
  ADD CONSTRAINT "Restaurant_rating_check" CHECK ("rating" >= 0 AND "rating" <= 5),
  ADD CONSTRAINT "Restaurant_latitude_check" CHECK ("latitude" IS NULL OR ("latitude" >= -90 AND "latitude" <= 90)),
  ADD CONSTRAINT "Restaurant_longitude_check" CHECK ("longitude" IS NULL OR ("longitude" >= -180 AND "longitude" <= 180)),
  ADD CONSTRAINT "Restaurant_avgDeliveryMinutes_check" CHECK ("avgDeliveryMinutes" >= 0),
  ADD CONSTRAINT "Restaurant_deliveryFeeInr_check" CHECK ("deliveryFeeInr" >= 0),
  ADD CONSTRAINT "Restaurant_minOrderInr_check" CHECK ("minOrderInr" >= 0),
  ADD CONSTRAINT "Restaurant_reviewCount_check" CHECK ("reviewCount" >= 0);

ALTER TABLE "Dish"
  ADD CONSTRAINT "Dish_spiceLevelValue_check" CHECK ("spiceLevelValue" BETWEEN 0 AND 5),
  ADD CONSTRAINT "Dish_priceInr_check" CHECK ("priceInr" >= 0),
  ADD CONSTRAINT "Dish_prepTimeMinutes_check" CHECK ("prepTimeMinutes" IS NULL OR "prepTimeMinutes" >= 0),
  ADD CONSTRAINT "Dish_rating_check" CHECK ("rating" >= 0 AND "rating" <= 5),
  ADD CONSTRAINT "Dish_isVegetarian_vegType_check" CHECK ("isVegetarian" = ("vegType" = 'VEG'::"VegType"));

ALTER TABLE "CartItem"
  ADD CONSTRAINT "CartItem_quantity_check" CHECK ("quantity" > 0);

ALTER TABLE "OrderItem"
  ADD CONSTRAINT "OrderItem_quantity_check" CHECK ("quantity" > 0);

-- ── Race-Safe Restaurant Closure Enforcement (Phase 3A) ────────────────────────
-- Locks the Restaurant row FOR SHARE so a concurrent closure
-- (UPDATE "Restaurant" SET "isOpen" = false, requiring FOR NO KEY UPDATE)
-- cannot commit between this check and the Order/OrderConfirmation write.
-- Existing Order lifecycle updates and OrderConfirmation usedAt updates
-- bypass the check when restaurantId is unchanged.

CREATE OR REPLACE FUNCTION public.enforce_restaurant_open_for_order()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  v_is_open boolean;
BEGIN
  IF TG_OP = 'UPDATE' AND NEW."restaurantId" IS NOT DISTINCT FROM OLD."restaurantId" THEN
    RETURN NEW;
  END IF;

  SELECT r."isOpen"
    INTO v_is_open
    FROM public."Restaurant" AS r
   WHERE r."id" = NEW."restaurantId"
     FOR SHARE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Cannot accept order for nonexistent restaurant %', NEW."restaurantId"
      USING ERRCODE = 'foreign_key_violation';
  END IF;

  IF v_is_open IS NOT TRUE THEN
    RAISE EXCEPTION 'Restaurant % is closed and cannot accept new orders', NEW."restaurantId"
      USING ERRCODE = 'check_violation';
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_order_confirmation_require_open_restaurant
  BEFORE INSERT OR UPDATE OF "restaurantId" ON public."OrderConfirmation"
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_restaurant_open_for_order();

CREATE TRIGGER trg_order_require_open_restaurant
  BEFORE INSERT OR UPDATE OF "restaurantId" ON public."Order"
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_restaurant_open_for_order();
