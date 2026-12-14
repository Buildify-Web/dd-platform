-- Staff ask to postpone, prepone or cancel one class on one date. Admin approves or rejects.
CREATE TYPE "ClassDayRequestKind" AS ENUM ('POSTPONE', 'PREPONE', 'CANCEL');

CREATE TABLE "ClassDayRequest" (
    "id" UUID NOT NULL,
    "kind" "ClassDayRequestKind" NOT NULL,
    "staffId" UUID NOT NULL,
    "slotId" UUID NOT NULL,
    "date" DATE NOT NULL,
    "newDate" DATE,
    "newStart" VARCHAR(5),
    "newEnd" VARCHAR(5),
    "reason" VARCHAR(500) NOT NULL,
    "status" "RequestStatus" NOT NULL DEFAULT 'PENDING',
    "requestedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "reviewedAt" TIMESTAMP(3),
    "reviewedById" UUID,
    "decisionNote" VARCHAR(500),

    CONSTRAINT "ClassDayRequest_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "ClassDayRequest_status_date_idx" ON "ClassDayRequest"("status", "date");
CREATE INDEX "ClassDayRequest_staffId_date_idx" ON "ClassDayRequest"("staffId", "date");

ALTER TABLE "ClassDayRequest" ADD CONSTRAINT "ClassDayRequest_staffId_fkey" FOREIGN KEY ("staffId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ClassDayRequest" ADD CONSTRAINT "ClassDayRequest_slotId_fkey" FOREIGN KEY ("slotId") REFERENCES "TimetableSlot"("id") ON DELETE CASCADE ON UPDATE CASCADE;
