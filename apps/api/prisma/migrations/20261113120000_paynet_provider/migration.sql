-- Paynet provider
ALTER TYPE "PaymentProvider" ADD VALUE IF NOT EXISTS 'PAYNET';

CREATE TABLE IF NOT EXISTS "PaymentPaynetTxn" (
  "id" SERIAL NOT NULL,
  "organizationId" TEXT NOT NULL,
  "paymentId" TEXT NOT NULL,
  "paynetTrnId" TEXT NOT NULL,
  "serviceId" INTEGER,
  "amount" DECIMAL(12,2) NOT NULL,
  "state" INTEGER NOT NULL DEFAULT 1,
  "transactionTime" TIMESTAMP(3),
  "createTime" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "cancelTime" TIMESTAMP(3),
  CONSTRAINT "PaymentPaynetTxn_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "PaymentPaynetTxn_organizationId_paynetTrnId_key"
  ON "PaymentPaynetTxn"("organizationId", "paynetTrnId");
CREATE INDEX IF NOT EXISTS "PaymentPaynetTxn_organizationId_createTime_idx"
  ON "PaymentPaynetTxn"("organizationId", "createTime");
CREATE INDEX IF NOT EXISTS "PaymentPaynetTxn_paymentId_idx"
  ON "PaymentPaynetTxn"("paymentId");

DO $$ BEGIN
  ALTER TABLE "PaymentPaynetTxn" ADD CONSTRAINT "PaymentPaynetTxn_paymentId_fkey"
    FOREIGN KEY ("paymentId") REFERENCES "Payment"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
