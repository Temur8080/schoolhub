-- Maktab rollari:
--   THEORY_TEACHER -> TEACHER (o'qituvchi), GROUP_LEADER -> CLASS_TEACHER (sinf rahbari),
--   INSTRUCTOR -> DRIVER (avtobus haydovchisi), PRACTICE_DESK olib tashlandi, HEAD_TEACHER qo'shildi.
-- Avval qiymatlar qayta nomlanadi — mavjud xodimlarning roli saqlanadi; keyin tur qayta yaratiladi.
ALTER TYPE "UserRole" RENAME VALUE 'THEORY_TEACHER' TO 'TEACHER';
ALTER TYPE "UserRole" RENAME VALUE 'GROUP_LEADER' TO 'CLASS_TEACHER';
ALTER TYPE "UserRole" RENAME VALUE 'INSTRUCTOR' TO 'DRIVER';
-- Poligon operatorlari (agar bo'lsa) moderator bo'ladi; huquqlari direktor tomonidan qayta ko'riladi.
UPDATE "User" SET "role" = 'MODERATOR' WHERE "role" = 'PRACTICE_DESK';

-- Lavozim bo'yicha stavkalar (rol kodi kalit) ham yangi nomga o'tadi.
UPDATE "Organization" SET "positionSalaryRates" = ("positionSalaryRates" - 'THEORY_TEACHER') || jsonb_build_object('TEACHER', "positionSalaryRates"->'THEORY_TEACHER')
  WHERE jsonb_typeof("positionSalaryRates") = 'object' AND "positionSalaryRates" ? 'THEORY_TEACHER';
UPDATE "Organization" SET "positionSalaryRates" = ("positionSalaryRates" - 'GROUP_LEADER') || jsonb_build_object('CLASS_TEACHER', "positionSalaryRates"->'GROUP_LEADER')
  WHERE jsonb_typeof("positionSalaryRates") = 'object' AND "positionSalaryRates" ? 'GROUP_LEADER';
UPDATE "Organization" SET "positionSalaryRates" = ("positionSalaryRates" - 'INSTRUCTOR') || jsonb_build_object('DRIVER', "positionSalaryRates"->'INSTRUCTOR')
  WHERE jsonb_typeof("positionSalaryRates") = 'object' AND "positionSalaryRates" ? 'INSTRUCTOR';
UPDATE "Organization" SET "positionSalaryRates" = "positionSalaryRates" - 'PRACTICE_DESK'
  WHERE jsonb_typeof("positionSalaryRates") = 'object';
-- Tashqi amaliy huquqi olib tashlandi.
UPDATE "User" SET "permissions" = "permissions" - 'WALK_IN_MANAGE' WHERE jsonb_typeof("permissions") = 'array';
UPDATE "Organization" SET "lockedPermissions" = "lockedPermissions" - 'WALK_IN_MANAGE' WHERE jsonb_typeof("lockedPermissions") = 'array';

-- AlterEnum
BEGIN;
CREATE TYPE "UserRole_new" AS ENUM ('SUPER_ADMIN', 'SUPPORT', 'DIRECTOR', 'REGISTRAR', 'CLASS_TEACHER', 'ACCOUNTANT', 'TEACHER', 'DRIVER', 'MECHANIC', 'MARKETOLOG', 'MODERATOR', 'HEAD_TEACHER', 'STUDENT', 'PARENT');
ALTER TABLE "User" ALTER COLUMN "role" TYPE "UserRole_new" USING ("role"::text::"UserRole_new");
ALTER TYPE "UserRole" RENAME TO "UserRole_old";
ALTER TYPE "UserRole_new" RENAME TO "UserRole";
DROP TYPE "public"."UserRole_old";
COMMIT;

