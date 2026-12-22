-- Make fields absent from the official dataset nullable so the importer
-- never invents missing category or delivery-time values.
ALTER TABLE "Restaurant"
  ALTER COLUMN "avgDeliveryMinutes" DROP NOT NULL,
  DROP CONSTRAINT "Restaurant_avgDeliveryMinutes_check",
  ADD CONSTRAINT "Restaurant_avgDeliveryMinutes_check"
    CHECK ("avgDeliveryMinutes" IS NULL OR "avgDeliveryMinutes" >= 0);

ALTER TABLE "Dish"
  ALTER COLUMN "category" DROP NOT NULL;
