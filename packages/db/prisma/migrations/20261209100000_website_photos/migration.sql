-- Website-only photos, in their own table (separate from the shared file table).
-- CreateTable
CREATE TABLE "WebsitePhoto" (
    "id" UUID NOT NULL,
    "originalName" VARCHAR(200) NOT NULL,
    "mimeType" VARCHAR(100) NOT NULL,
    "size" INTEGER NOT NULL,
    "storageKey" VARCHAR(200) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "WebsitePhoto_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "WebsitePhoto_storageKey_key" ON "WebsitePhoto"("storageKey");

-- Tutors now point at a WebsitePhoto. The earlier photo links pointed at shared files, so they are
-- cleared here and re-attached by the one-off import that moves the photos into the website's table.
ALTER TABLE "WebsiteTutor" RENAME COLUMN "photoFileId" TO "photoId";
UPDATE "WebsiteTutor" SET "photoId" = NULL;

-- AddForeignKey
ALTER TABLE "WebsiteTutor" ADD CONSTRAINT "WebsiteTutor_photoId_fkey" FOREIGN KEY ("photoId") REFERENCES "WebsitePhoto"("id") ON DELETE SET NULL ON UPDATE CASCADE;
