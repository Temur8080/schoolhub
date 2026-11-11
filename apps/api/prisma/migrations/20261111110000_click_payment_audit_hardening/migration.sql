-- Keep financial history when student/walk-in is removed
ALTER TABLE "Payment" DROP CONSTRAINT IF EXISTS "Payment_studentId_fkey";
ALTER TABLE "Payment" ADD CONSTRAINT "Payment_studentId_fkey"
  FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "Payment" DROP CONSTRAINT IF EXISTS "Payment_walkInId_fkey";
ALTER TABLE "Payment" ADD CONSTRAINT "Payment_walkInId_fkey"
  FOREIGN KEY ("walkInId") REFERENCES "PracticalWalkIn"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Idempotent Click txn identity
CREATE UNIQUE INDEX IF NOT EXISTS "PaymentClickTxn_clickTransId_key" ON "PaymentClickTxn"("clickTransId");

-- Callback audit log
CREATE TABLE IF NOT EXISTS "PaymentClickEvent" (
  "id" TEXT NOT NULL,
  "organizationId" TEXT,
  "slug" TEXT NOT NULL,
  "action" INTEGER,
  "clickTransId" TEXT,
  "clickPaydocId" TEXT,
  "merchantTransId" TEXT,
  "merchantPrepareId" INTEGER,
  "amount" DECIMAL(12,2),
  "requestError" INTEGER,
  "responseError" INTEGER,
  "responseNote" TEXT,
  "paymentId" TEXT,
  "rawBody" JSONB NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "PaymentClickEvent_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "PaymentClickEvent_slug_createdAt_idx" ON "PaymentClickEvent"("slug", "createdAt");
CREATE INDEX IF NOT EXISTS "PaymentClickEvent_clickTransId_idx" ON "PaymentClickEvent"("clickTransId");
CREATE INDEX IF NOT EXISTS "PaymentClickEvent_merchantTransId_idx" ON "PaymentClickEvent"("merchantTransId");
CREATE INDEX IF NOT EXISTS "PaymentClickEvent_paymentId_idx" ON "PaymentClickEvent"("paymentId");
