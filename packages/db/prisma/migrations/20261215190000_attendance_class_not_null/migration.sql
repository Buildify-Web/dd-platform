-- Whole-day records (RFID taps, approved leave) and legacy rows have no class: they use the empty key ''.
-- The class key and start are required so the unique index treats them as one value (PostgreSQL treats NULLs as distinct).
UPDATE "AttendanceRecord" SET "classKey" = '' WHERE "classKey" IS NULL;
UPDATE "AttendanceRecord" SET "classStart" = '' WHERE "classStart" IS NULL;
ALTER TABLE "AttendanceRecord"
  ALTER COLUMN "classKey" SET DEFAULT '',
  ALTER COLUMN "classKey" SET NOT NULL,
  ALTER COLUMN "classStart" SET DEFAULT '',
  ALTER COLUMN "classStart" SET NOT NULL;
