-- Kamera paroli shifrlangan (passwordEnc) holda saqlanadi; rtspUrl ichida ochiq parol qolmasin.
-- Parol o'rnatilgan kameralar uchun URL kerak bo'lganda passwordEnc dan qayta quriladi.
UPDATE "SecurityCamera"
SET "rtspUrl" = NULL
WHERE "credentialsSet" = true
  AND "passwordEnc" IS NOT NULL
  AND "rtspUrl" LIKE '%@%';
