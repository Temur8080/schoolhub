-- Davomat faqat yuz orqali: parol default o'chiriladi, Face ID yoqiladi
ALTER TABLE "User" ALTER COLUMN "authAllowPassword" SET DEFAULT false;
ALTER TABLE "User" ALTER COLUMN "authAllowFaceId" SET DEFAULT true;

UPDATE "User"
SET
  "authAllowPassword" = false,
  "authAllowFaceId" = true
WHERE "role" NOT IN ('STUDENT', 'PARENT', 'SUPER_ADMIN', 'SUPPORT');
