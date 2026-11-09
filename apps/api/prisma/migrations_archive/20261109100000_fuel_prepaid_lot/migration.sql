-- CreateTable
CREATE TABLE "FuelPrepaidLot" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "branchId" TEXT,
    "expenseId" TEXT NOT NULL,
    "fuelLocationId" TEXT,
    "purchasedM3" DOUBLE PRECISION NOT NULL,
    "usedM3" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "amount" DECIMAL(14,2) NOT NULL,
    "notifiedEmptyAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "FuelPrepaidLot_pkey" PRIMARY KEY ("id")
);

-- AlterTable
ALTER TABLE "VehicleServiceRecord" ADD COLUMN "fuelPrepaidLotId" TEXT;
ALTER TABLE "VehicleServiceRecord" ADD COLUMN "prepaidAllocations" JSONB;

-- CreateIndex
CREATE UNIQUE INDEX "FuelPrepaidLot_expenseId_key" ON "FuelPrepaidLot"("expenseId");
CREATE INDEX "FuelPrepaidLot_organizationId_createdAt_idx" ON "FuelPrepaidLot"("organizationId", "createdAt");
CREATE INDEX "FuelPrepaidLot_organizationId_branchId_createdAt_idx" ON "FuelPrepaidLot"("organizationId", "branchId", "createdAt");
CREATE INDEX "FuelPrepaidLot_organizationId_usedM3_purchasedM3_idx" ON "FuelPrepaidLot"("organizationId", "usedM3", "purchasedM3");
CREATE INDEX "VehicleServiceRecord_fuelPrepaidLotId_idx" ON "VehicleServiceRecord"("fuelPrepaidLotId");

-- AddForeignKey
ALTER TABLE "FuelPrepaidLot" ADD CONSTRAINT "FuelPrepaidLot_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "FuelPrepaidLot" ADD CONSTRAINT "FuelPrepaidLot_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "FuelPrepaidLot" ADD CONSTRAINT "FuelPrepaidLot_expenseId_fkey" FOREIGN KEY ("expenseId") REFERENCES "Expense"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "FuelPrepaidLot" ADD CONSTRAINT "FuelPrepaidLot_fuelLocationId_fkey" FOREIGN KEY ("fuelLocationId") REFERENCES "FuelLocation"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "VehicleServiceRecord" ADD CONSTRAINT "VehicleServiceRecord_fuelPrepaidLotId_fkey" FOREIGN KEY ("fuelPrepaidLotId") REFERENCES "FuelPrepaidLot"("id") ON DELETE SET NULL ON UPDATE CASCADE;
