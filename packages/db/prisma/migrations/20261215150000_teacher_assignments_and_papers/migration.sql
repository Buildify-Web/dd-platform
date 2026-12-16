-- Teacher assignments (instructions, due date) and question papers (session).
ALTER TABLE "Assignment"
  ADD COLUMN "instructions" VARCHAR(500) NOT NULL DEFAULT '',
  ADD COLUMN "dueOn" DATE;

ALTER TABLE "QuestionPaper"
  ADD COLUMN "session" "AttendanceSession" NOT NULL DEFAULT 'DAY';
