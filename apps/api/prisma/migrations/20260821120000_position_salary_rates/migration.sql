-- Lavozim bo‘yicha ish haqqi stavkalari + hodim maxsus stavka belgisini
ALTER TABLE "Organization"
  ADD COLUMN IF NOT EXISTS "positionSalaryRates" JSONB NOT NULL DEFAULT '{}';

ALTER TABLE "User"
  ADD COLUMN IF NOT EXISTS "hasCustomSalaryRate" BOOLEAN NOT NULL DEFAULT false;
