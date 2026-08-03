ALTER TYPE "UserRole" ADD VALUE IF NOT EXISTS 'GROUP_LEADER';

ALTER TABLE "Group"
ADD COLUMN "leaderId" TEXT;

ALTER TABLE "Vehicle"
ADD COLUMN "studentCapacity" INTEGER NOT NULL DEFAULT 3;

ALTER TABLE "Group"
ADD CONSTRAINT "Group_leaderId_fkey"
FOREIGN KEY ("leaderId") REFERENCES "User"("id")
ON DELETE SET NULL ON UPDATE CASCADE;

CREATE INDEX "Group_leaderId_idx" ON "Group"("leaderId");
CREATE INDEX "Student_groupId_idx" ON "Student"("groupId");

ALTER TABLE "Vehicle"
ADD CONSTRAINT "Vehicle_studentCapacity_check"
CHECK ("studentCapacity" BETWEEN 1 AND 8);
