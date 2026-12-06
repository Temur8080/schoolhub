-- CreateEnum
CREATE TYPE "InvoiceStatus" AS ENUM ('UNPAID', 'PARTIAL', 'PAID', 'CANCELLED');

-- AlterTable
ALTER TABLE "Group" ADD COLUMN     "monthlyFee" DECIMAL(12,2);

-- AlterTable
ALTER TABLE "Organization" ADD COLUMN     "billingAutoGenerate" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "invoiceDueDay" INTEGER NOT NULL DEFAULT 10,
ADD COLUMN     "siblingDiscountPercent" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "Student" ADD COLUMN     "monthlyFee" DECIMAL(12,2);

-- AlterTable
ALTER TABLE "StudentDisciplineEvent" ADD COLUMN     "invoiceId" TEXT;

-- CreateTable
CREATE TABLE "Invoice" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "groupId" TEXT,
    "period" TEXT NOT NULL,
    "baseAmount" DECIMAL(12,2) NOT NULL,
    "discountAmount" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "discountReason" TEXT,
    "amount" DECIMAL(12,2) NOT NULL,
    "paidAmount" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "status" "InvoiceStatus" NOT NULL DEFAULT 'UNPAID',
    "dueDate" DATE NOT NULL,
    "paidAt" TIMESTAMP(3),
    "note" TEXT,
    "cancelledAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Invoice_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Invoice_organizationId_period_status_idx" ON "Invoice"("organizationId", "period", "status");

-- CreateIndex
CREATE INDEX "Invoice_groupId_period_idx" ON "Invoice"("groupId", "period");

-- CreateIndex
CREATE INDEX "Invoice_status_dueDate_idx" ON "Invoice"("status", "dueDate");

-- CreateIndex
CREATE UNIQUE INDEX "Invoice_studentId_period_key" ON "Invoice"("studentId", "period");

-- AddForeignKey
ALTER TABLE "Invoice" ADD CONSTRAINT "Invoice_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Invoice" ADD CONSTRAINT "Invoice_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Invoice" ADD CONSTRAINT "Invoice_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "Group"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- Oylik billing: Student.totalFee endi oylik hisoblar yig‘indisi (kesh). Avtomaktabdan qolgan bir martalik
-- kurs narxi ma’nosini yo‘qotadi — nolga tushiriladi; to‘langan summa (paidAmount) saqlanadi va
-- keyingi hisoblarga avans sifatida taqsimlanadi.
UPDATE "Student" SET "totalFee" = 0;
