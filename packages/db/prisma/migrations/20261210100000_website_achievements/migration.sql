-- Olympiad achievement cards for the website's Achievements page (separate from the shared achievements).
-- CreateTable
CREATE TABLE "WebsiteAchievement" (
    "id" UUID NOT NULL,
    "category" VARCHAR(60) NOT NULL,
    "award" VARCHAR(120) NOT NULL,
    "student" VARCHAR(100) NOT NULL,
    "grade" VARCHAR(20) NOT NULL,
    "year" INTEGER NOT NULL,
    "photoId" UUID,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "published" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "WebsiteAchievement_pkey" PRIMARY KEY ("id")
);

-- AddForeignKey
ALTER TABLE "WebsiteAchievement" ADD CONSTRAINT "WebsiteAchievement_photoId_fkey" FOREIGN KEY ("photoId") REFERENCES "WebsitePhoto"("id") ON DELETE SET NULL ON UPDATE CASCADE;
