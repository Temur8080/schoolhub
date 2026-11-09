-- AlterTable Organization: Click + Payme merchant credentials
ALTER TABLE "Organization" ADD COLUMN IF NOT EXISTS "clickMerchantId" TEXT;
ALTER TABLE "Organization" ADD COLUMN IF NOT EXISTS "clickServiceId" TEXT;
ALTER TABLE "Organization" ADD COLUMN IF NOT EXISTS "clickMerchantUserId" TEXT;
ALTER TABLE "Organization" ADD COLUMN IF NOT EXISTS "clickSecretKey" TEXT;
ALTER TABLE "Organization" ADD COLUMN IF NOT EXISTS "paymeMerchantId" TEXT;
ALTER TABLE "Organization" ADD COLUMN IF NOT EXISTS "paymeUsername" TEXT;
ALTER TABLE "Organization" ADD COLUMN IF NOT EXISTS "paymePassword" TEXT;

-- CreateTable PaymentClickTxn
CREATE TABLE IF NOT EXISTS "PaymentClickTxn" (
    "id" SERIAL NOT NULL,
    "paymentId" TEXT NOT NULL,
    "clickTransId" TEXT NOT NULL,
    "clickPaydocId" TEXT,
    "amount" DECIMAL(12,2) NOT NULL,
    "status" INTEGER NOT NULL DEFAULT 0,
    "prepareTime" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completeTime" TIMESTAMP(3),

    CONSTRAINT "PaymentClickTxn_pkey" PRIMARY KEY ("id")
);

-- CreateTable PaymentPaymeTxn
CREATE TABLE IF NOT EXISTS "PaymentPaymeTxn" (
    "id" SERIAL NOT NULL,
    "paymentId" TEXT NOT NULL,
    "paymeId" TEXT NOT NULL,
    "amount" DECIMAL(12,2) NOT NULL,
    "state" INTEGER NOT NULL DEFAULT 1,
    "reason" INTEGER,
    "createTime" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "performTime" TIMESTAMP(3),
    "cancelTime" TIMESTAMP(3),

    CONSTRAINT "PaymentPaymeTxn_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "PaymentPaymeTxn_paymeId_key" ON "PaymentPaymeTxn"("paymeId");
CREATE INDEX IF NOT EXISTS "PaymentClickTxn_paymentId_status_idx" ON "PaymentClickTxn"("paymentId", "status");
CREATE INDEX IF NOT EXISTS "PaymentClickTxn_clickTransId_idx" ON "PaymentClickTxn"("clickTransId");
CREATE INDEX IF NOT EXISTS "PaymentPaymeTxn_paymentId_state_idx" ON "PaymentPaymeTxn"("paymentId", "state");

DO $$ BEGIN
  ALTER TABLE "PaymentClickTxn" ADD CONSTRAINT "PaymentClickTxn_paymentId_fkey"
    FOREIGN KEY ("paymentId") REFERENCES "Payment"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "PaymentPaymeTxn" ADD CONSTRAINT "PaymentPaymeTxn_paymentId_fkey"
    FOREIGN KEY ("paymentId") REFERENCES "Payment"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
