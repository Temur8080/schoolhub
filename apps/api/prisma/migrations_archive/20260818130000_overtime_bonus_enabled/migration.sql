-- Add overtimeBonusEnabled flag to Organization (org-wide default) and User (per-staff)
ALTER TABLE "Organization" ADD COLUMN "overtimeBonusEnabled" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "User" ADD COLUMN "overtimeBonusEnabled" BOOLEAN NOT NULL DEFAULT false;
