-- One teacher record instead of two. The roster "Tutor" was the same person as a staff account:
--   1. A tutor already linked to a login keeps that login.
--   2. An unlinked tutor with the same name as a staff member is merged into that member.
--   3. Every other tutor becomes a staff member with no login yet (status NO_LOGIN).
-- Subject lines then point at the staff member, and the Tutor table is dropped.

ALTER TABLE "Tutor" ADD COLUMN "staffId" UUID;

UPDATE "Tutor" SET "staffId" = "userId" WHERE "userId" IS NOT NULL;

UPDATE "Tutor" t
SET "staffId" = u.id
FROM "User" u
WHERE t."staffId" IS NULL AND u.role = 'STAFF' AND u.name = t.name;

WITH created AS (
  INSERT INTO "User" (id, name, role, status, "isMainAdmin", "failedLoginCount", "createdAt", "updatedAt")
  SELECT gen_random_uuid(), t.name, 'STAFF', 'NO_LOGIN', false, 0, now(), now()
  FROM "Tutor" t
  WHERE t."staffId" IS NULL
  RETURNING id, name
)
UPDATE "Tutor" t
SET "staffId" = c.id
FROM created c
WHERE t.name = c.name AND t."staffId" IS NULL;

ALTER TABLE "StudentSubject" ADD COLUMN "staffId" UUID;

UPDATE "StudentSubject" ss
SET "staffId" = t."staffId"
FROM "Tutor" t
WHERE ss."tutorId" = t.id;

ALTER TABLE "StudentSubject" DROP CONSTRAINT "StudentSubject_tutorId_fkey";
DROP INDEX "StudentSubject_tutorId_idx";
ALTER TABLE "StudentSubject" DROP COLUMN "tutorId";

CREATE INDEX "StudentSubject_staffId_idx" ON "StudentSubject"("staffId");
ALTER TABLE "StudentSubject" ADD CONSTRAINT "StudentSubject_staffId_fkey" FOREIGN KEY ("staffId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

DROP TABLE "Tutor";
