-- Attendance per class: the class is keyed by its class key (grade.courseId.subject), not a teaching
-- assignment row, because classes come from the roster as well as from the timetable.
ALTER TABLE "AttendanceRecord" DROP CONSTRAINT IF EXISTS "AttendanceRecord_classId_fkey";
DROP INDEX IF EXISTS "AttendanceRecord_studentId_date_classId_classStart_key";
DROP INDEX IF EXISTS "AttendanceRecord_classId_date_idx";
ALTER TABLE "AttendanceRecord" DROP COLUMN IF EXISTS "classId";
ALTER TABLE "AttendanceRecord" ADD COLUMN "classKey" VARCHAR(160);
CREATE UNIQUE INDEX "AttendanceRecord_studentId_date_classKey_classStart_key" ON "AttendanceRecord"("studentId", "date", "classKey", "classStart");
CREATE INDEX "AttendanceRecord_classKey_date_idx" ON "AttendanceRecord"("classKey", "date");
