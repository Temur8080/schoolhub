-- OTP brute-force himoyasi
ALTER TABLE "OtpCode" ADD COLUMN "attempts" INTEGER NOT NULL DEFAULT 0;

-- Eski (ochiq matnli) kodlarni yaroqsiz qilish
UPDATE "OtpCode" SET "used" = true WHERE "used" = false;

-- CreateIndex
CREATE INDEX "OtpCode_phone_createdAt_idx" ON "OtpCode"("phone", "createdAt");
