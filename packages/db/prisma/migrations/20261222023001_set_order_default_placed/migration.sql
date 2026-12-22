-- Default new orders to PLACED in the Phase 5 order lifecycle.
ALTER TABLE "Order"
  ALTER COLUMN "status" SET DEFAULT 'PLACED';
