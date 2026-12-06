-- Kamera xonalari (CameraRoom) o'quv xonalari (Room) bilan birlashtiriladi:
-- bitta maktab xonasi endi bitta yozuv — sig'im/tur, kamera, mas'ul va jihozlar birga.

-- AlterTable
ALTER TABLE "Room" ADD COLUMN     "cameraId" TEXT,
ADD COLUMN     "equipment" JSONB,
ADD COLUMN     "responsibleStaffId" TEXT;

-- 1) Nomi mos keladigan mavjud xonaga kamera ma'lumotlarini qo'shish
UPDATE "Room" r
SET "cameraId"           = COALESCE(r."cameraId", cr."cameraId"),
    "responsibleStaffId" = COALESCE(r."responsibleStaffId", cr."responsibleStaffId"),
    "equipment"          = COALESCE(r."equipment", cr."equipment"),
    "branchId"           = COALESCE(r."branchId", cr."branchId")
FROM "CameraRoom" cr
WHERE cr."organizationId" = r."organizationId"
  AND lower(trim(cr."name")) = lower(trim(r."name"));

-- 2) Mosi yo'q kamera xonalarini yangi xona sifatida ko'chirish (id saqlanadi).
--    Bir tashkilotda bir xil nomli bir nechta kamera xonasi bo'lsa — keyingilariga qo'shimcha qo'yiladi.
INSERT INTO "Room" ("id", "organizationId", "branchId", "name", "kind", "cameraId", "responsibleStaffId", "equipment", "isActive", "createdAt", "updatedAt")
SELECT x."id", x."organizationId", x."branchId",
       CASE WHEN x.rn = 1 THEN trim(x."name") ELSE trim(x."name") || ' (' || x.rn || ')' END,
       'CLASSROOM', x."cameraId", x."responsibleStaffId", x."equipment", x."isActive", x."createdAt", NOW()
FROM (
    SELECT cr.*, row_number() OVER (PARTITION BY cr."organizationId", lower(trim(cr."name")) ORDER BY cr."sortOrder", cr."createdAt") AS rn
    FROM "CameraRoom" cr
    WHERE NOT EXISTS (
        SELECT 1 FROM "Room" r
        WHERE r."organizationId" = cr."organizationId" AND lower(trim(r."name")) = lower(trim(cr."name"))
    )
) x;

-- 3) Kamera xonasidagi sinf bog'lanishi — sinfning xonasi (Group.roomId), agar sinfda xona hali yo'q bo'lsa
UPDATE "Group" g
SET "roomId" = r."id"
FROM "CameraRoom" cr
JOIN "Room" r ON r."organizationId" = cr."organizationId"
             AND (r."id" = cr."id"
                  OR (NOT EXISTS (SELECT 1 FROM "Room" r2 WHERE r2."id" = cr."id")
                      AND lower(trim(r."name")) = lower(trim(cr."name"))))
WHERE cr."groupId" = g."id" AND g."roomId" IS NULL;

-- DropTable
DROP TABLE "CameraRoom";

-- CreateIndex
CREATE UNIQUE INDEX "Room_cameraId_key" ON "Room"("cameraId");

-- CreateIndex
CREATE INDEX "Room_responsibleStaffId_idx" ON "Room"("responsibleStaffId");

-- AddForeignKey
ALTER TABLE "Room" ADD CONSTRAINT "Room_cameraId_fkey" FOREIGN KEY ("cameraId") REFERENCES "SecurityCamera"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Room" ADD CONSTRAINT "Room_responsibleStaffId_fkey" FOREIGN KEY ("responsibleStaffId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
