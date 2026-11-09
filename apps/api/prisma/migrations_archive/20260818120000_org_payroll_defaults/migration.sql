-- AlterTable
ALTER TABLE "Organization" ADD COLUMN     "defaultBaseSalary" DECIMAL(12,2) NOT NULL DEFAULT 0,
ADD COLUMN     "defaultSalaryPeriod" "StaffSalaryPeriod" NOT NULL DEFAULT 'MONTH',
ADD COLUMN     "defaultLatePenaltyPerMinute" DECIMAL(12,2) NOT NULL DEFAULT 0,
ADD COLUMN     "defaultLateGraceMinutes" INTEGER NOT NULL DEFAULT 5,
ADD COLUMN     "defaultMaxLatePenalty" DECIMAL(12,2) NOT NULL DEFAULT 0,
ADD COLUMN     "defaultOvertimeBonusPerMinute" DECIMAL(12,2) NOT NULL DEFAULT 0,
ADD COLUMN     "defaultOvertimeGraceMinutes" INTEGER NOT NULL DEFAULT 0;
