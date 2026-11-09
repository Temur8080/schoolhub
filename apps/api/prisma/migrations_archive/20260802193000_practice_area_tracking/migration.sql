-- AlterEnum
ALTER TYPE "GpsAlertType" ADD VALUE 'PRACTICE_AREA_ENTER';

-- AlterTable
ALTER TABLE "GpsDevice" ADD COLUMN "lastInsidePracticeAreaId" TEXT;

-- CreateTable
CREATE TABLE "PracticeArea" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "branchId" TEXT,
    "name" TEXT NOT NULL,
    "polygon" JSONB NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PracticeArea_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PracticalLessonMetric" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "scheduleId" TEXT NOT NULL,
    "vehicleId" TEXT,
    "instructorId" TEXT,
    "totalDistanceM" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PracticalLessonMetric_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PracticalVisit" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "scheduleId" TEXT NOT NULL,
    "practiceAreaId" TEXT NOT NULL,
    "vehicleId" TEXT NOT NULL,
    "instructorId" TEXT,
    "enteredAt" TIMESTAMP(3),
    "exitedAt" TIMESTAMP(3),
    "dwellSeconds" INTEGER NOT NULL DEFAULT 0,
    "inAreaDistanceM" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PracticalVisit_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "PracticeArea_organizationId_isActive_idx" ON "PracticeArea"("organizationId", "isActive");

-- CreateIndex
CREATE UNIQUE INDEX "PracticalLessonMetric_scheduleId_key" ON "PracticalLessonMetric"("scheduleId");

-- CreateIndex
CREATE INDEX "PracticalLessonMetric_organizationId_updatedAt_idx" ON "PracticalLessonMetric"("organizationId", "updatedAt");

-- CreateIndex
CREATE INDEX "PracticalVisit_organizationId_scheduleId_idx" ON "PracticalVisit"("organizationId", "scheduleId");

-- CreateIndex
CREATE INDEX "PracticalVisit_vehicleId_createdAt_idx" ON "PracticalVisit"("vehicleId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "PracticalVisit_scheduleId_practiceAreaId_key" ON "PracticalVisit"("scheduleId", "practiceAreaId");

-- AddForeignKey
ALTER TABLE "PracticeArea" ADD CONSTRAINT "PracticeArea_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PracticalLessonMetric" ADD CONSTRAINT "PracticalLessonMetric_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PracticalLessonMetric" ADD CONSTRAINT "PracticalLessonMetric_scheduleId_fkey" FOREIGN KEY ("scheduleId") REFERENCES "Schedule"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PracticalVisit" ADD CONSTRAINT "PracticalVisit_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PracticalVisit" ADD CONSTRAINT "PracticalVisit_scheduleId_fkey" FOREIGN KEY ("scheduleId") REFERENCES "Schedule"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PracticalVisit" ADD CONSTRAINT "PracticalVisit_practiceAreaId_fkey" FOREIGN KEY ("practiceAreaId") REFERENCES "PracticeArea"("id") ON DELETE CASCADE ON UPDATE CASCADE;
