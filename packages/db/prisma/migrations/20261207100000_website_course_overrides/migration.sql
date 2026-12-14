-- The website's own fee and subject text per course. Changing it on the website does not change the course in Academics.
-- CreateTable
CREATE TABLE "WebsiteCourseOverride" (
    "courseId" UUID NOT NULL,
    "monthlyFee" INTEGER,
    "gradeSubjects" JSONB,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "WebsiteCourseOverride_pkey" PRIMARY KEY ("courseId")
);

-- AddForeignKey
ALTER TABLE "WebsiteCourseOverride" ADD CONSTRAINT "WebsiteCourseOverride_courseId_fkey" FOREIGN KEY ("courseId") REFERENCES "Course"("id") ON DELETE CASCADE ON UPDATE CASCADE;
