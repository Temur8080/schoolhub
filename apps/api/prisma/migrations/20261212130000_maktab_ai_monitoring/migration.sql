-- CreateTable
CREATE TABLE "LegacyImportMap" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "entity" TEXT NOT NULL,
    "legacyId" TEXT NOT NULL,
    "targetId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "LegacyImportMap_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ClassroomObservation" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "roomId" TEXT,
    "roomLabel" TEXT NOT NULL,
    "observedAt" TIMESTAMP(3) NOT NULL,
    "subjectName" TEXT,
    "teacherName" TEXT,
    "teacherId" TEXT,
    "lateMinutes" INTEGER,
    "studentCount" INTEGER NOT NULL,
    "expectedStudents" INTEGER,
    "status" TEXT NOT NULL,

    CONSTRAINT "ClassroomObservation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ClassroomViolation" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "roomId" TEXT,
    "roomLabel" TEXT NOT NULL,
    "occurredAt" TIMESTAMP(3) NOT NULL,
    "type" TEXT NOT NULL,
    "description" TEXT,
    "snapshotPath" TEXT,
    "status" TEXT NOT NULL DEFAULT 'new',
    "reviewedBy" TEXT,
    "reviewedAt" TIMESTAMP(3),
    "note" TEXT,

    CONSTRAINT "ClassroomViolation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TeacherArrival" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "roomId" TEXT,
    "roomLabel" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "subjectName" TEXT NOT NULL,
    "lessonStart" TEXT NOT NULL,
    "expectedTeacherName" TEXT,
    "teacherName" TEXT NOT NULL,
    "teacherId" TEXT,
    "arrivedAt" TIMESTAMP(3) NOT NULL,
    "lateMinutes" INTEGER NOT NULL,
    "isExact" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "TeacherArrival_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StudentFaceAttendance" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "roomId" TEXT,
    "roomLabel" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "subjectName" TEXT NOT NULL,
    "lessonStart" TEXT NOT NULL,
    "studentId" TEXT,
    "personName" TEXT NOT NULL,
    "firstSeenAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "StudentFaceAttendance_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FacePhoto" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "userId" TEXT,
    "studentId" TEXT,
    "filePath" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FacePhoto_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "UnknownFace" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "roomLabel" TEXT NOT NULL,
    "firstSeenAt" TIMESTAMP(3) NOT NULL,
    "lastSeenAt" TIMESTAMP(3) NOT NULL,
    "sightings" INTEGER NOT NULL DEFAULT 1,
    "embedding" BYTEA NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'new',

    CONSTRAINT "UnknownFace_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "UnknownFacePhoto" (
    "id" TEXT NOT NULL,
    "unknownFaceId" TEXT NOT NULL,
    "filePath" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "UnknownFacePhoto_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ClassroomLessonRule" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "roomId" TEXT,
    "roomLabel" TEXT NOT NULL,
    "subjectName" TEXT NOT NULL,
    "subjectId" TEXT,
    "teacherId" TEXT,
    "groupName" TEXT,
    "groupId" TEXT,
    "days" INTEGER[],
    "startTime" TEXT NOT NULL,
    "endTime" TEXT NOT NULL,
    "expectedStudents" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "ClassroomLessonRule_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "LegacyImportMap_organizationId_source_entity_idx" ON "LegacyImportMap"("organizationId", "source", "entity");

-- CreateIndex
CREATE UNIQUE INDEX "LegacyImportMap_organizationId_source_entity_legacyId_key" ON "LegacyImportMap"("organizationId", "source", "entity", "legacyId");

-- CreateIndex
CREATE INDEX "ClassroomObservation_organizationId_observedAt_idx" ON "ClassroomObservation"("organizationId", "observedAt");

-- CreateIndex
CREATE INDEX "ClassroomObservation_roomId_observedAt_idx" ON "ClassroomObservation"("roomId", "observedAt");

-- CreateIndex
CREATE INDEX "ClassroomViolation_organizationId_occurredAt_idx" ON "ClassroomViolation"("organizationId", "occurredAt");

-- CreateIndex
CREATE INDEX "ClassroomViolation_organizationId_status_idx" ON "ClassroomViolation"("organizationId", "status");

-- CreateIndex
CREATE INDEX "TeacherArrival_teacherId_date_idx" ON "TeacherArrival"("teacherId", "date");

-- CreateIndex
CREATE UNIQUE INDEX "TeacherArrival_organizationId_date_roomLabel_lessonStart_key" ON "TeacherArrival"("organizationId", "date", "roomLabel", "lessonStart");

-- CreateIndex
CREATE INDEX "StudentFaceAttendance_organizationId_date_idx" ON "StudentFaceAttendance"("organizationId", "date");

-- CreateIndex
CREATE INDEX "StudentFaceAttendance_studentId_date_idx" ON "StudentFaceAttendance"("studentId", "date");

-- CreateIndex
CREATE INDEX "FacePhoto_userId_idx" ON "FacePhoto"("userId");

-- CreateIndex
CREATE INDEX "FacePhoto_studentId_idx" ON "FacePhoto"("studentId");

-- CreateIndex
CREATE INDEX "UnknownFace_organizationId_status_idx" ON "UnknownFace"("organizationId", "status");

-- CreateIndex
CREATE INDEX "UnknownFacePhoto_unknownFaceId_idx" ON "UnknownFacePhoto"("unknownFaceId");

-- CreateIndex
CREATE INDEX "ClassroomLessonRule_organizationId_roomId_idx" ON "ClassroomLessonRule"("organizationId", "roomId");

-- AddForeignKey
ALTER TABLE "UnknownFacePhoto" ADD CONSTRAINT "UnknownFacePhoto_unknownFaceId_fkey" FOREIGN KEY ("unknownFaceId") REFERENCES "UnknownFace"("id") ON DELETE CASCADE ON UPDATE CASCADE;
