-- List/filter by organization + status (students page default excludes DROPPED)
CREATE INDEX IF NOT EXISTS "Student_organizationId_status_idx" ON "Student"("organizationId", "status");
