-- Hours attended are kept per month (a new month starts empty), so they move out of the enrolment.
-- CreateTable
CREATE TABLE "CourseHours" (
    "id" UUID NOT NULL,
    "enrolmentId" UUID NOT NULL,
    "month" VARCHAR(7) NOT NULL,
    "hours" INTEGER NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CourseHours_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "CourseHours_enrolmentId_month_key" ON "CourseHours"("enrolmentId", "month");

-- AddForeignKey
ALTER TABLE "CourseHours" ADD CONSTRAINT "CourseHours_enrolmentId_fkey" FOREIGN KEY ("enrolmentId") REFERENCES "Enrolment"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- The single shared value is replaced by the per-month rows above.
ALTER TABLE "Enrolment" DROP COLUMN "hours";
