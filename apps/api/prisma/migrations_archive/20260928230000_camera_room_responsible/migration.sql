-- AlterTable
ALTER TABLE "CameraRoom" ADD COLUMN IF NOT EXISTS "responsibleStaffId" TEXT;

-- CreateIndex
CREATE INDEX IF NOT EXISTS "CameraRoom_responsibleStaffId_idx" ON "CameraRoom"("responsibleStaffId");

-- AddForeignKey
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'CameraRoom_responsibleStaffId_fkey'
  ) THEN
    ALTER TABLE "CameraRoom"
      ADD CONSTRAINT "CameraRoom_responsibleStaffId_fkey"
      FOREIGN KEY ("responsibleStaffId") REFERENCES "User"("id")
      ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;
