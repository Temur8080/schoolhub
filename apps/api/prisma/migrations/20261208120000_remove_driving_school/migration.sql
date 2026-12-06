-- Avtomaktabga tegishli barcha qismlarni olib tashlash: toifalar, kurslar, GAI imtihonlari va testlari,
-- qayta tayyorlash, nazariy/amaliy darslar (Schedule/Attendance), instruktor bog‘lanishlari, dars baholari.
-- Avtobus (Vehicle) va GPS qoladi: instruktor → haydovchi.

-- Eski hujjat turi (083 — haydovchilik tibbiy ma’lumotnomasi) → 086
UPDATE "Document" SET "type" = 'MEDICAL_086' WHERE "type" = 'MEDICAL_083';

-- AlterEnum
BEGIN;
CREATE TYPE "DocumentType_new" AS ENUM ('PASSPORT', 'BIRTH_CERTIFICATE', 'MEDICAL_086', 'PREV_SCHOOL_REPORT', 'PHOTO', 'EDUCATION', 'CONTRACT', 'OTHER');
ALTER TABLE "Document" ALTER COLUMN "type" TYPE "DocumentType_new" USING ("type"::text::"DocumentType_new");
ALTER TYPE "DocumentType" RENAME TO "DocumentType_old";
ALTER TYPE "DocumentType_new" RENAME TO "DocumentType";
DROP TYPE "public"."DocumentType_old";
COMMIT;

-- DropForeignKey
ALTER TABLE "Attendance" DROP CONSTRAINT "Attendance_markedById_fkey";

-- DropForeignKey
ALTER TABLE "Attendance" DROP CONSTRAINT "Attendance_scheduleId_fkey";

-- DropForeignKey
ALTER TABLE "Attendance" DROP CONSTRAINT "Attendance_studentId_fkey";

-- DropForeignKey
ALTER TABLE "Certificate" DROP CONSTRAINT "Certificate_examResultId_fkey";

-- DropForeignKey
ALTER TABLE "Certificate" DROP CONSTRAINT "Certificate_studentId_fkey";

-- DropForeignKey
ALTER TABLE "Course" DROP CONSTRAINT "Course_organizationId_fkey";

-- DropForeignKey
ALTER TABLE "CourseModule" DROP CONSTRAINT "CourseModule_courseId_fkey";

-- DropForeignKey
ALTER TABLE "ExamResult" DROP CONSTRAINT "ExamResult_groupId_fkey";

-- DropForeignKey
ALTER TABLE "ExamResult" DROP CONSTRAINT "ExamResult_organizationId_fkey";

-- DropForeignKey
ALTER TABLE "ExamResult" DROP CONSTRAINT "ExamResult_recordedById_fkey";

-- DropForeignKey
ALTER TABLE "ExamResult" DROP CONSTRAINT "ExamResult_studentId_fkey";

-- DropForeignKey
ALTER TABLE "GpsAlert" DROP CONSTRAINT "GpsAlert_scheduleId_fkey";

-- DropForeignKey
ALTER TABLE "Group" DROP CONSTRAINT "Group_courseId_fkey";

-- DropForeignKey
ALTER TABLE "Group" DROP CONSTRAINT "Group_theoryTeacherId_fkey";

-- DropForeignKey
ALTER TABLE "GroupInstructor" DROP CONSTRAINT "GroupInstructor_groupId_fkey";

-- DropForeignKey
ALTER TABLE "GroupInstructor" DROP CONSTRAINT "GroupInstructor_instructorId_fkey";

-- DropForeignKey
ALTER TABLE "InstructorLiveLocation" DROP CONSTRAINT "InstructorLiveLocation_userId_fkey";

-- DropForeignKey
ALTER TABLE "LessonProgress" DROP CONSTRAINT "LessonProgress_moduleId_fkey";

-- DropForeignKey
ALTER TABLE "LessonProgress" DROP CONSTRAINT "LessonProgress_studentId_fkey";

-- DropForeignKey
ALTER TABLE "LessonReview" DROP CONSTRAINT "LessonReview_instructorId_fkey";

-- DropForeignKey
ALTER TABLE "LessonReview" DROP CONSTRAINT "LessonReview_organizationId_fkey";

-- DropForeignKey
ALTER TABLE "LessonReview" DROP CONSTRAINT "LessonReview_scheduleId_fkey";

-- DropForeignKey
ALTER TABLE "LessonReview" DROP CONSTRAINT "LessonReview_studentId_fkey";

-- DropForeignKey
ALTER TABLE "Schedule" DROP CONSTRAINT "Schedule_branchId_fkey";

-- DropForeignKey
ALTER TABLE "Schedule" DROP CONSTRAINT "Schedule_groupId_fkey";

-- DropForeignKey
ALTER TABLE "Schedule" DROP CONSTRAINT "Schedule_instructorId_fkey";

-- DropForeignKey
ALTER TABLE "Schedule" DROP CONSTRAINT "Schedule_routeId_fkey";

-- DropForeignKey
ALTER TABLE "Schedule" DROP CONSTRAINT "Schedule_studentId_fkey";

-- DropForeignKey
ALTER TABLE "Schedule" DROP CONSTRAINT "Schedule_vehicleId_fkey";

-- DropForeignKey
ALTER TABLE "TestAttempt" DROP CONSTRAINT "TestAttempt_studentId_fkey";

-- DropForeignKey
ALTER TABLE "Vehicle" DROP CONSTRAINT "Vehicle_assignedInstructorId_fkey";

-- DropIndex
DROP INDEX "Group_kind_idx";

-- AlterTable
ALTER TABLE "CrmLead" DROP COLUMN "category";

-- AlterTable
ALTER TABLE "GpsAlert" DROP COLUMN "scheduleId";

-- AlterTable
ALTER TABLE "Group" DROP COLUMN "category",
DROP COLUMN "courseId",
DROP COLUMN "kind",
DROP COLUMN "theoryTeacherId";

-- AlterTable
ALTER TABLE "Organization" DROP COLUMN "licenseCategories",
DROP COLUMN "licenseCategoryPrices",
DROP COLUMN "practicalCreateDeadline";

-- AlterTable
ALTER TABLE "Student" DROP COLUMN "category",
DROP COLUMN "preferredDriverGender",
DROP COLUMN "preferredFuelType",
DROP COLUMN "preferredTransmission";

-- AlterTable
ALTER TABLE "StudentDisciplineEvent" DROP COLUMN "scheduleId";

-- AlterTable
ALTER TABLE "Vehicle" RENAME COLUMN "assignedInstructorId" TO "assignedDriverId";
ALTER TABLE "Vehicle" DROP COLUMN "category",
ALTER COLUMN "studentCapacity" SET DEFAULT 30;

-- DropTable
DROP TABLE "Attendance";

-- DropTable
DROP TABLE "Certificate";

-- DropTable
DROP TABLE "Course";

-- DropTable
DROP TABLE "CourseModule";

-- DropTable
DROP TABLE "ExamResult";

-- DropTable
DROP TABLE "GroupInstructor";

-- DropTable
DROP TABLE "InstructorLiveLocation";

-- DropTable
DROP TABLE "LessonProgress";

-- DropTable
DROP TABLE "LessonReview";

-- DropTable
DROP TABLE "Schedule";

-- DropTable
DROP TABLE "TestAttempt";

-- DropTable
DROP TABLE "TestQuestion";

-- DropEnum
DROP TYPE "CertificateStatus";

-- DropEnum
DROP TYPE "ContentType";

-- DropEnum
DROP TYPE "DriverGenderPreference";

-- DropEnum
DROP TYPE "FuelType";

-- DropEnum
DROP TYPE "GroupKind";

-- DropEnum
DROP TYPE "LessonType";

-- DropEnum
DROP TYPE "OfficialExamStatus";

-- DropEnum
DROP TYPE "OfficialExamType";

-- DropEnum
DROP TYPE "TransmissionType";

-- CreateTable
CREATE TABLE "StaffLiveLocation" (
    "userId" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "lat" DOUBLE PRECISION NOT NULL,
    "lng" DOUBLE PRECISION NOT NULL,
    "accuracyMeters" DOUBLE PRECISION,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "StaffLiveLocation_pkey" PRIMARY KEY ("userId")
);

-- CreateIndex
CREATE INDEX "StaffLiveLocation_organizationId_updatedAt_idx" ON "StaffLiveLocation"("organizationId", "updatedAt");

-- AddForeignKey
ALTER TABLE "Vehicle" ADD CONSTRAINT "Vehicle_assignedDriverId_fkey" FOREIGN KEY ("assignedDriverId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StaffLiveLocation" ADD CONSTRAINT "StaffLiveLocation_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

