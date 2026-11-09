-- CreateEnum
DO $$ BEGIN
  CREATE TYPE "TransmissionType" AS ENUM ('AUTOMATIC', 'MANUAL');
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
  CREATE TYPE "FuelType" AS ENUM ('PETROL', 'ELECTRIC');
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
  CREATE TYPE "DriverGenderPreference" AS ENUM ('FEMALE', 'MALE');
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;

-- AlterTable
ALTER TABLE "Student" ADD COLUMN IF NOT EXISTS "preferredTransmission" "TransmissionType";
ALTER TABLE "Student" ADD COLUMN IF NOT EXISTS "preferredFuelType" "FuelType";
ALTER TABLE "Student" ADD COLUMN IF NOT EXISTS "preferredDriverGender" "DriverGenderPreference";
