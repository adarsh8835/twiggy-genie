-- CreateEnum
CREATE TYPE "DietPreference" AS ENUM ('VEG', 'JAIN', 'EGGETARIAN', 'NONVEG');

-- AlterTable
ALTER TABLE "UserProfile"
  ADD COLUMN "dietPreference" "DietPreference",
  ADD COLUMN "city" TEXT;

-- Enforce positive INR budget when specified
ALTER TABLE "UserProfile"
  ADD CONSTRAINT "UserProfile_defaultBudgetInr_check"
  CHECK ("defaultBudgetInr" IS NULL OR "defaultBudgetInr" > 0);
