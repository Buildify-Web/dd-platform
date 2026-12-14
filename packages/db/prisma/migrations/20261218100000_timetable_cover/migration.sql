-- A tutor can cover a timetable slot on one specific date (for example, when the usual tutor is on leave).
CREATE TABLE "TimetableCover" (
    "id" UUID NOT NULL,
    "slotId" UUID NOT NULL,
    "date" DATE NOT NULL,
    "staffId" UUID NOT NULL,
    "createdById" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TimetableCover_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "TimetableCover_slotId_date_key" ON "TimetableCover"("slotId", "date");
CREATE INDEX "TimetableCover_staffId_date_idx" ON "TimetableCover"("staffId", "date");

ALTER TABLE "TimetableCover" ADD CONSTRAINT "TimetableCover_slotId_fkey" FOREIGN KEY ("slotId") REFERENCES "TimetableSlot"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "TimetableCover" ADD CONSTRAINT "TimetableCover_staffId_fkey" FOREIGN KEY ("staffId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
