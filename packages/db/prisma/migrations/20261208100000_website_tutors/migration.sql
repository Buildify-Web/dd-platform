-- The tutors shown on the website's Tutors page, managed from Website content.
-- CreateTable
CREATE TABLE "WebsiteTutor" (
    "id" UUID NOT NULL,
    "name" VARCHAR(100) NOT NULL,
    "headline" VARCHAR(200) NOT NULL,
    "tags" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "teaches" JSONB,
    "path" JSONB NOT NULL,
    "photoFileId" UUID,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "published" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "WebsiteTutor_pkey" PRIMARY KEY ("id")
);
