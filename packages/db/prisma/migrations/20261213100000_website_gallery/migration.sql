-- Gallery photos for the website ("Gallery test" screen). Website-only; separate from the shared gallery.
-- CreateTable
CREATE TABLE "WebsiteGalleryItem" (
    "id" UUID NOT NULL,
    "caption" VARCHAR(200) NOT NULL,
    "album" VARCHAR(40) NOT NULL,
    "photoId" UUID NOT NULL,
    "width" INTEGER NOT NULL,
    "height" INTEGER NOT NULL,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "published" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "WebsiteGalleryItem_pkey" PRIMARY KEY ("id")
);

-- AddForeignKey
ALTER TABLE "WebsiteGalleryItem" ADD CONSTRAINT "WebsiteGalleryItem_photoId_fkey" FOREIGN KEY ("photoId") REFERENCES "WebsitePhoto"("id") ON DELETE CASCADE ON UPDATE CASCADE;
