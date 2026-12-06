-- Poligon (mashq maydoni) ogohlantirish turi endi yo'q.
DELETE FROM "GpsAlert" WHERE "alertType" = 'PRACTICE_AREA_ENTER';

-- AlterEnum
BEGIN;
CREATE TYPE "GpsAlertType_new" AS ENUM ('OFF_ROUTE', 'PERSONAL_USE', 'SPEEDING', 'DEVICE_OFFLINE', 'GEOFENCE_EXIT', 'FUEL_VISIT');
ALTER TABLE "GpsAlert" ALTER COLUMN "alertType" TYPE "GpsAlertType_new" USING ("alertType"::text::"GpsAlertType_new");
ALTER TYPE "GpsAlertType" RENAME TO "GpsAlertType_old";
ALTER TYPE "GpsAlertType_new" RENAME TO "GpsAlertType";
DROP TYPE "public"."GpsAlertType_old";
COMMIT;

