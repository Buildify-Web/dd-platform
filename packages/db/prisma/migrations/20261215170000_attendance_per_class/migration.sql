-- Attendance is recorded per class: one mark per student, per class, per day.
-- A class is a teaching assignment at one start time. Existing rows keep NULL here (legacy, not per class).
ALTER TABLE "AttendanceRecord"
  ADD COLUMN "classId" UUID,
  ADD COLUMN "classStart" VARCHAR(5);

ALTER TABLE "AttendanceRecord"
  ADD CONSTRAINT "AttendanceRecord_classId_fkey" FOREIGN KEY ("classId") REFERENCES "TeachingAssignment"("id") ON DELETE SET NULL ON UPDATE CASCADE;

DROP INDEX "AttendanceRecord_studentId_date_session_key";

CREATE UNIQUE INDEX "AttendanceRecord_studentId_date_classId_classStart_key" ON "AttendanceRecord"("studentId", "date", "classId", "classStart");

CREATE INDEX "AttendanceRecord_classId_date_idx" ON "AttendanceRecord"("classId", "date");
