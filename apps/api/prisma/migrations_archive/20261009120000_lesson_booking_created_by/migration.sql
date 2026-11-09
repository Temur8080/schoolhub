-- AlterTable
ALTER TABLE "LessonBooking" ADD COLUMN "createdById" TEXT;

-- CreateIndex
CREATE INDEX "LessonBooking_createdById_idx" ON "LessonBooking"("createdById");

-- AddForeignKey
ALTER TABLE "LessonBooking" ADD CONSTRAINT "LessonBooking_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
