CREATE TABLE "StudentLiveLocation" (
    "studentId" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "sharingEnabled" BOOLEAN NOT NULL DEFAULT false,
    "lat" DOUBLE PRECISION,
    "lng" DOUBLE PRECISION,
    "accuracyMeters" DOUBLE PRECISION,
    "recordedAt" TIMESTAMP(3),
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "StudentLiveLocation_pkey" PRIMARY KEY ("studentId"),
    CONSTRAINT "StudentLiveLocation_coordinate_check"
      CHECK (
        ("lat" IS NULL AND "lng" IS NULL)
        OR ("lat" BETWEEN -90 AND 90 AND "lng" BETWEEN -180 AND 180)
      ),
    CONSTRAINT "StudentLiveLocation_accuracy_check"
      CHECK ("accuracyMeters" IS NULL OR "accuracyMeters" BETWEEN 0 AND 5000)
);

CREATE INDEX "StudentLiveLocation_organizationId_updatedAt_idx"
ON "StudentLiveLocation"("organizationId", "updatedAt");

ALTER TABLE "StudentLiveLocation"
ADD CONSTRAINT "StudentLiveLocation_studentId_fkey"
FOREIGN KEY ("studentId") REFERENCES "Student"("id")
ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "StudentLiveLocation"
ADD CONSTRAINT "StudentLiveLocation_organizationId_fkey"
FOREIGN KEY ("organizationId") REFERENCES "Organization"("id")
ON DELETE CASCADE ON UPDATE CASCADE;
