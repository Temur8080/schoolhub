-- AlterTable
ALTER TABLE "StudentSubjectPlacement" ADD COLUMN "replacesSubjectId" TEXT;

-- AddForeignKey
ALTER TABLE "StudentSubjectPlacement" ADD CONSTRAINT "StudentSubjectPlacement_replacesSubjectId_fkey" FOREIGN KEY ("replacesSubjectId") REFERENCES "Subject"("id") ON DELETE CASCADE ON UPDATE CASCADE;
