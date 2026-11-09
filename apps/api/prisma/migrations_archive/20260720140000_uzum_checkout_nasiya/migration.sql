-- PaymentProvider: UZUM_NASIYA
DO $$ BEGIN
  ALTER TYPE "PaymentProvider" ADD VALUE IF NOT EXISTS 'UZUM_NASIYA';
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

ALTER TABLE "Organization" ADD COLUMN IF NOT EXISTS "uzumTerminalId" TEXT;
ALTER TABLE "Organization" ADD COLUMN IF NOT EXISTS "uzumApiKey" TEXT;
ALTER TABLE "Organization" ADD COLUMN IF NOT EXISTS "uzumBaseUrl" TEXT;
ALTER TABLE "Organization" ADD COLUMN IF NOT EXISTS "nasiyaToken" TEXT;
ALTER TABLE "Organization" ADD COLUMN IF NOT EXISTS "nasiyaBaseUrl" TEXT;

CREATE TABLE IF NOT EXISTS "PaymentUzumTxn" (
    "id" SERIAL NOT NULL,
    "paymentId" TEXT NOT NULL,
    "uzumOrderId" TEXT,
    "orderNumber" TEXT NOT NULL,
    "amount" DECIMAL(12,2) NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'REGISTERED',
    "redirectUrl" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completedAt" TIMESTAMP(3),
    CONSTRAINT "PaymentUzumTxn_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "PaymentNasiyaTxn" (
    "id" SERIAL NOT NULL,
    "paymentId" TEXT NOT NULL,
    "buyerId" INTEGER,
    "contractId" INTEGER,
    "orderId" INTEGER,
    "period" TEXT,
    "amount" DECIMAL(12,2) NOT NULL,
    "webviewPath" TEXT,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "confirmedAt" TIMESTAMP(3),
    CONSTRAINT "PaymentNasiyaTxn_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "PaymentUzumTxn_orderNumber_key" ON "PaymentUzumTxn"("orderNumber");
CREATE INDEX IF NOT EXISTS "PaymentUzumTxn_uzumOrderId_idx" ON "PaymentUzumTxn"("uzumOrderId");
CREATE INDEX IF NOT EXISTS "PaymentUzumTxn_paymentId_status_idx" ON "PaymentUzumTxn"("paymentId", "status");
CREATE INDEX IF NOT EXISTS "PaymentNasiyaTxn_paymentId_status_idx" ON "PaymentNasiyaTxn"("paymentId", "status");
CREATE INDEX IF NOT EXISTS "PaymentNasiyaTxn_contractId_idx" ON "PaymentNasiyaTxn"("contractId");

DO $$ BEGIN
  ALTER TABLE "PaymentUzumTxn" ADD CONSTRAINT "PaymentUzumTxn_paymentId_fkey"
    FOREIGN KEY ("paymentId") REFERENCES "Payment"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "PaymentNasiyaTxn" ADD CONSTRAINT "PaymentNasiyaTxn_paymentId_fkey"
    FOREIGN KEY ("paymentId") REFERENCES "Payment"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
