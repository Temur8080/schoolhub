-- Mavjud guruhlar «Guruhlar» katalogida qolishi uchun tasdiqlangan deb belgilanadi.
-- Yangi yaratilgan guruhlar confirmedAt = NULL (Guruh yig‘ish) bo‘lib qoladi.
UPDATE "Group"
SET "confirmedAt" = COALESCE("confirmedAt", "createdAt")
WHERE "confirmedAt" IS NULL;
