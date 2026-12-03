-- Timetable: one row per day and time block (was one window per teacher class on TeachingAssignment).

-- CreateTable
CREATE TABLE "TimetableSlot" (
    "id" UUID NOT NULL,
    "teachingAssignmentId" UUID NOT NULL,
    "day" INTEGER NOT NULL,
    "startTime" VARCHAR(5) NOT NULL,
    "endTime" VARCHAR(5) NOT NULL,
    "room" VARCHAR(30),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TimetableSlot_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "TimetableSlot_teachingAssignmentId_day_idx" ON "TimetableSlot"("teachingAssignmentId", "day");

-- AddForeignKey
ALTER TABLE "TimetableSlot" ADD CONSTRAINT "TimetableSlot_teachingAssignmentId_fkey" FOREIGN KEY ("teachingAssignmentId") REFERENCES "TeachingAssignment"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Keep every existing window: one slot for each weekday it was set on. Rows without both times had no timetable.
INSERT INTO "TimetableSlot" ("id", "teachingAssignmentId", "day", "startTime", "endTime", "room")
SELECT gen_random_uuid(), ta."id", d.day, ta."startTime", ta."endTime", ta."room"
FROM "TeachingAssignment" ta
CROSS JOIN LATERAL unnest(ta."days") AS d(day)
WHERE ta."startTime" IS NOT NULL AND ta."endTime" IS NOT NULL AND ta."endTime" > ta."startTime";

-- AlterTable
ALTER TABLE "TeachingAssignment" DROP COLUMN "days",
DROP COLUMN "startTime",
DROP COLUMN "endTime",
DROP COLUMN "room";
