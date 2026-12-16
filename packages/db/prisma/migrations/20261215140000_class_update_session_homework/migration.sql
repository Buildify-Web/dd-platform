-- Class updates: the session the update is for, and the homework status the teacher reports.
CREATE TYPE "ClassHomeworkStatus" AS ENUM ('GIVEN', 'CHECKED', 'NONE');

ALTER TABLE "ClassUpdate"
  ADD COLUMN "session" "AttendanceSession" NOT NULL DEFAULT 'DAY',
  ADD COLUMN "homeworkStatus" "ClassHomeworkStatus" NOT NULL DEFAULT 'NONE';
