-- AlterTable PlatformSetting: scoped settings (PLATFORM / ORGANIZATION / BRANCH)
-- Old single-key PK replaced with composite unique(scope, scopeId, key)

DROP TABLE IF EXISTS "PlatformSetting";

CREATE TABLE "PlatformSetting" (
    "id" TEXT NOT NULL,
    "scope" TEXT NOT NULL DEFAULT 'PLATFORM',
    "scopeId" TEXT NOT NULL DEFAULT '',
    "key" TEXT NOT NULL,
    "value" TEXT NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "updatedBy" TEXT,

    CONSTRAINT "PlatformSetting_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "PlatformSetting_scope_scopeId_key_key" ON "PlatformSetting"("scope", "scopeId", "key");
CREATE INDEX "PlatformSetting_scope_scopeId_idx" ON "PlatformSetting"("scope", "scopeId");
