-- Huquqlar: aniq ro'yxat rejimi va o'zgarishlar jurnali.
-- Mavjud xodimlar uchun permissionsExplicit = false, ya'ni amaldagi huquqlari o'zgarmaydi.
ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "permissionsExplicit" BOOLEAN NOT NULL DEFAULT false;

CREATE TABLE IF NOT EXISTS "PermissionAudit" (
  "id" TEXT NOT NULL,
  "organizationId" TEXT,
  "actorId" TEXT,
  "targetId" TEXT NOT NULL,
  "action" TEXT NOT NULL,
  "before" JSONB,
  "after" JSONB,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "PermissionAudit_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "PermissionAudit_organizationId_createdAt_idx" ON "PermissionAudit"("organizationId", "createdAt");
CREATE INDEX IF NOT EXISTS "PermissionAudit_targetId_createdAt_idx" ON "PermissionAudit"("targetId", "createdAt");
