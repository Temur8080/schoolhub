-- CreateEnum
CREATE TYPE "DisciplineEventType" AS ENUM ('ABSENCE', 'LATE_BATCH', 'LATE_PAYMENT_WARNING', 'LATE_PAYMENT', 'MANUAL_WARNING', 'MANUAL_PENALTY', 'EXPULSION');

-- AlterEnum
ALTER TYPE "AppNotificationType" ADD VALUE 'DISCIPLINE';

-- AlterTable
ALTER TABLE "Student" ADD COLUMN "disciplineScore" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "Student" ADD COLUMN "expelledAt" TIMESTAMP(3);
ALTER TABLE "Student" ADD COLUMN "expelReason" TEXT;

-- CreateTable
CREATE TABLE "StudentDisciplineEvent" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "type" "DisciplineEventType" NOT NULL,
    "points" INTEGER NOT NULL DEFAULT 0,
    "reason" TEXT NOT NULL,
    "sourceKey" TEXT NOT NULL,
    "scheduleId" TEXT,
    "installmentId" TEXT,
    "issuedById" TEXT,
    "revokedAt" TIMESTAMP(3),
    "revokedById" TEXT,
    "revokeReason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StudentDisciplineEvent_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "StudentDisciplineEvent_studentId_sourceKey_key" ON "StudentDisciplineEvent"("studentId", "sourceKey");
CREATE INDEX "StudentDisciplineEvent_organizationId_createdAt_idx" ON "StudentDisciplineEvent"("organizationId", "createdAt");
CREATE INDEX "StudentDisciplineEvent_studentId_revokedAt_idx" ON "StudentDisciplineEvent"("studentId", "revokedAt");

ALTER TABLE "StudentDisciplineEvent" ADD CONSTRAINT "StudentDisciplineEvent_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "StudentDisciplineEvent" ADD CONSTRAINT "StudentDisciplineEvent_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "StudentDisciplineEvent" ADD CONSTRAINT "StudentDisciplineEvent_issuedById_fkey" FOREIGN KEY ("issuedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "StudentDisciplineEvent" ADD CONSTRAINT "StudentDisciplineEvent_revokedById_fkey" FOREIGN KEY ("revokedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
