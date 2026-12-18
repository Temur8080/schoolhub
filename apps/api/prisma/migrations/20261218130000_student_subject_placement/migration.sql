-- CreateTable
CREATE TABLE "StudentSubjectPlacement" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "academicYearId" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "subjectId" TEXT NOT NULL,
    "groupId" TEXT NOT NULL,
    "note" TEXT,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "StudentSubjectPlacement_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "StudentSubjectPlacement_groupId_subjectId_idx" ON "StudentSubjectPlacement"("groupId", "subjectId");

-- CreateIndex
CREATE INDEX "StudentSubjectPlacement_organizationId_academicYearId_idx" ON "StudentSubjectPlacement"("organizationId", "academicYearId");

-- CreateIndex
CREATE UNIQUE INDEX "StudentSubjectPlacement_studentId_subjectId_academicYearId_key" ON "StudentSubjectPlacement"("studentId", "subjectId", "academicYearId");

-- AddForeignKey
ALTER TABLE "StudentSubjectPlacement" ADD CONSTRAINT "StudentSubjectPlacement_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StudentSubjectPlacement" ADD CONSTRAINT "StudentSubjectPlacement_academicYearId_fkey" FOREIGN KEY ("academicYearId") REFERENCES "AcademicYear"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StudentSubjectPlacement" ADD CONSTRAINT "StudentSubjectPlacement_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StudentSubjectPlacement" ADD CONSTRAINT "StudentSubjectPlacement_subjectId_fkey" FOREIGN KEY ("subjectId") REFERENCES "Subject"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StudentSubjectPlacement" ADD CONSTRAINT "StudentSubjectPlacement_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "Group"("id") ON DELETE CASCADE ON UPDATE CASCADE;

