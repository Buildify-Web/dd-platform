-- Student feedback videos for the website (website-only; separate from the real student records).
-- CreateTable
CREATE TABLE "WebsiteVideo" (
    "id" UUID NOT NULL,
    "originalName" VARCHAR(200) NOT NULL,
    "mimeType" VARCHAR(100) NOT NULL,
    "size" INTEGER NOT NULL,
    "storageKey" VARCHAR(200) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "WebsiteVideo_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "WebsiteVideo_storageKey_key" ON "WebsiteVideo"("storageKey");

-- CreateTable
CREATE TABLE "WebsiteFeedbackVideo" (
    "id" UUID NOT NULL,
    "student" VARCHAR(100) NOT NULL,
    "headline" VARCHAR(200) NOT NULL,
    "points" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "rating" INTEGER NOT NULL DEFAULT 5,
    "videoId" UUID,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "published" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "WebsiteFeedbackVideo_pkey" PRIMARY KEY ("id")
);

-- AddForeignKey
ALTER TABLE "WebsiteFeedbackVideo" ADD CONSTRAINT "WebsiteFeedbackVideo_videoId_fkey" FOREIGN KEY ("videoId") REFERENCES "WebsiteVideo"("id") ON DELETE SET NULL ON UPDATE CASCADE;
