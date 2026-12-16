-- Homework can carry one attached file (PDF, Word or image), and has its own file purpose.
ALTER TYPE "FilePurpose" ADD VALUE 'HOMEWORK_ATTACHMENT';

ALTER TABLE "Homework" ADD COLUMN "attachmentFileId" UUID;
