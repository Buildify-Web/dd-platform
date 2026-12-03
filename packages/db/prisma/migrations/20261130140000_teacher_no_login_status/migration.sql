-- Teachers from the roster can exist before they have a sign-in: a status with no login, and no email.
-- (Its own migration: PostgreSQL needs a new enum value committed before it can be used.)
ALTER TYPE "AccountStatus" ADD VALUE 'NO_LOGIN';

ALTER TABLE "User" ALTER COLUMN "email" DROP NOT NULL;
