-- Add Phase 5 lifecycle statuses to OrderStatus enum.
-- Kept separate from the default-column change because PostgreSQL requires
-- newly added enum values to be committed before they are referenced.
ALTER TYPE "OrderStatus" ADD VALUE IF NOT EXISTS 'PLACED';
ALTER TYPE "OrderStatus" ADD VALUE IF NOT EXISTS 'ACCEPTED';
