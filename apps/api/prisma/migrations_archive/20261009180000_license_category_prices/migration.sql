-- AlterTable
ALTER TABLE "Organization" ADD COLUMN IF NOT EXISTS "licenseCategoryPrices" JSONB NOT NULL DEFAULT '{}';
