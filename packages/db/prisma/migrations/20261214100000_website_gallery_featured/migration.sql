-- Up to 10 gallery photos are featured: they show first on the website gallery.
ALTER TABLE "WebsiteGalleryItem" ADD COLUMN "featured" BOOLEAN NOT NULL DEFAULT false;
