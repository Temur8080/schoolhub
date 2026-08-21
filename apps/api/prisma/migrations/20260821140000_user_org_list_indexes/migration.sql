-- Speed up staff / attendance / payroll list filters by organization
CREATE INDEX IF NOT EXISTS "User_organizationId_role_idx" ON "User"("organizationId", "role");
CREATE INDEX IF NOT EXISTS "User_organizationId_branchId_idx" ON "User"("organizationId", "branchId");
CREATE INDEX IF NOT EXISTS "User_organizationId_isActive_onboardingStatus_idx" ON "User"("organizationId", "isActive", "onboardingStatus");
