-- Ish haqqi hisoblash sozlamalari (Restocontrol uslubi)
ALTER TABLE "Organization"
  ADD COLUMN IF NOT EXISTS "salaryCalcDefaultConfig" JSONB,
  ADD COLUMN IF NOT EXISTS "salaryCalcConfigsByBranch" JSONB NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS "salaryPolicy" JSONB,
  ADD COLUMN IF NOT EXISTS "salaryPolicyEmployeeOverrides" JSONB NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS "terminalTimezoneOffsetHours" INTEGER NOT NULL DEFAULT 5;
