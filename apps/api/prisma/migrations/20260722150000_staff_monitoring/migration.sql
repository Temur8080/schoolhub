-- Staff monitoring settings + daily activity + vehicle event types
DO $$ BEGIN
  ALTER TYPE "VehicleEventType" ADD VALUE 'SPEEDING';
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TYPE "VehicleEventType" ADD VALUE 'IN_VEHICLE';
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS "StaffMonitoringSettings" (
    "userId" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "inVehicleSpeedKmh" DOUBLE PRECISION NOT NULL DEFAULT 10,
    "speedLimitKmh" DOUBLE PRECISION NOT NULL DEFAULT 80,
    "trackDuringWorkHoursOnly" BOOLEAN NOT NULL DEFAULT false,
    "notifyOnSpeeding" BOOLEAN NOT NULL DEFAULT true,
    "notifyOnFuelVisit" BOOLEAN NOT NULL DEFAULT true,
    "notifyOnOffRoute" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StaffMonitoringSettings_pkey" PRIMARY KEY ("userId")
);

CREATE TABLE IF NOT EXISTS "StaffDailyActivity" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "distanceM" INTEGER NOT NULL DEFAULT 0,
    "inVehicleDistanceM" INTEGER NOT NULL DEFAULT 0,
    "inVehicleSeconds" INTEGER NOT NULL DEFAULT 0,
    "maxSpeedKmh" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "avgSpeedKmh" DOUBLE PRECISION,
    "pointCount" INTEGER NOT NULL DEFAULT 0,
    "fuelVisitCount" INTEGER NOT NULL DEFAULT 0,
    "speedingCount" INTEGER NOT NULL DEFAULT 0,
    "offRouteCount" INTEGER NOT NULL DEFAULT 0,
    "routeIds" JSONB NOT NULL DEFAULT '[]',
    "routeNames" JSONB NOT NULL DEFAULT '[]',
    "lastLat" DOUBLE PRECISION,
    "lastLng" DOUBLE PRECISION,
    "lastVehicleId" TEXT,
    "lastSpeedKmh" DOUBLE PRECISION,
    "inVehicleNow" BOOLEAN NOT NULL DEFAULT false,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StaffDailyActivity_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "StaffDailyActivity_userId_date_key" ON "StaffDailyActivity"("userId", "date");
CREATE INDEX IF NOT EXISTS "StaffDailyActivity_organizationId_date_idx" ON "StaffDailyActivity"("organizationId", "date");
CREATE INDEX IF NOT EXISTS "StaffDailyActivity_organizationId_userId_date_idx" ON "StaffDailyActivity"("organizationId", "userId", "date");
CREATE INDEX IF NOT EXISTS "StaffMonitoringSettings_organizationId_idx" ON "StaffMonitoringSettings"("organizationId");

DO $$ BEGIN
  ALTER TABLE "StaffMonitoringSettings" ADD CONSTRAINT "StaffMonitoringSettings_userId_fkey"
    FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "StaffMonitoringSettings" ADD CONSTRAINT "StaffMonitoringSettings_organizationId_fkey"
    FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "StaffDailyActivity" ADD CONSTRAINT "StaffDailyActivity_userId_fkey"
    FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "StaffDailyActivity" ADD CONSTRAINT "StaffDailyActivity_organizationId_fkey"
    FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
