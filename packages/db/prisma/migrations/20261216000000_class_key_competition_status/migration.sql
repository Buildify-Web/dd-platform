-- Class updates and question papers are keyed by class (grade, course, subject) and date only. No session.

-- One update per class per day: where a class has more than one class-wide update on the same day (one per session
-- before this change), keep the newest and delete the rest. Updates for one student are not affected.
DELETE FROM "ClassUpdate" a
USING "ClassUpdate" b
WHERE a."studentId" IS NULL
  AND b."studentId" IS NULL
  AND a."grade" = b."grade"
  AND a."courseId" = b."courseId"
  AND a."subject" = b."subject"
  AND a."date" = b."date"
  AND (a."createdAt" < b."createdAt" OR (a."createdAt" = b."createdAt" AND a."id" < b."id"));

ALTER TABLE "ClassUpdate" DROP COLUMN "session";
ALTER TABLE "QuestionPaper" DROP COLUMN "session";

-- Competition sign-ups need admin approval. Sign-ups that already exist were made before approvals, so they are approved.
CREATE TYPE "CompetitionSignupStatus" AS ENUM ('PENDING', 'APPROVED', 'DECLINED');
ALTER TABLE "CompetitionRegistration"
  ADD COLUMN "status" "CompetitionSignupStatus" NOT NULL DEFAULT 'APPROVED',
  ADD COLUMN "decisionNote" VARCHAR(500),
  ADD COLUMN "reviewedAt" TIMESTAMP(3),
  ADD COLUMN "reviewedById" UUID;
ALTER TABLE "CompetitionRegistration" ALTER COLUMN "status" SET DEFAULT 'PENDING';
CREATE INDEX "CompetitionRegistration_status_idx" ON "CompetitionRegistration"("status");
