-- A cancel request is answered either as a holiday, or by an alternative tutor who takes the class.
CREATE TYPE "ClassDayResolution" AS ENUM ('HOLIDAY', 'COVERED');

ALTER TABLE "ClassDayRequest" ADD COLUMN "resolution" "ClassDayResolution";

-- Cancel requests approved before this change were holidays.
UPDATE "ClassDayRequest" SET "resolution" = 'HOLIDAY' WHERE "kind" = 'CANCEL' AND "status" = 'APPROVED';
