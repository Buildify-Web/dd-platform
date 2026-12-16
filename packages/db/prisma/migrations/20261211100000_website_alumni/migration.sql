-- Former students shown on the website's Alumni page (website-only; separate from the real students).
-- CreateTable
CREATE TABLE "WebsiteAlumnus" (
    "id" UUID NOT NULL,
    "name" VARCHAR(100) NOT NULL,
    "headline" VARCHAR(200) NOT NULL,
    "tags" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "path" JSONB NOT NULL,
    "photoId" UUID,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "published" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "WebsiteAlumnus_pkey" PRIMARY KEY ("id")
);

-- AddForeignKey
ALTER TABLE "WebsiteAlumnus" ADD CONSTRAINT "WebsiteAlumnus_photoId_fkey" FOREIGN KEY ("photoId") REFERENCES "WebsitePhoto"("id") ON DELETE SET NULL ON UPDATE CASCADE;
