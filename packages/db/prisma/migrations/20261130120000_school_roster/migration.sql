-- CreateEnum
CREATE TYPE "Board" AS ENUM ('CBSE', 'STATE_BOARD', 'NIOS', 'IGCSE', 'IB');

-- CreateEnum
CREATE TYPE "CoursePricing" AS ENUM ('FLAT', 'PER_SUBJECT');

-- AlterTable
ALTER TABLE "Course" ADD COLUMN     "boards" "Board"[] DEFAULT ARRAY[]::"Board"[],
ADD COLUMN     "learningMode" "LearningMode" NOT NULL DEFAULT 'GROUP',
ADD COLUMN     "pricing" "CoursePricing" NOT NULL DEFAULT 'FLAT',
ADD COLUMN     "sourceKey" VARCHAR(20);

-- AlterTable
ALTER TABLE "Enrolment" ADD COLUMN     "units" INTEGER NOT NULL DEFAULT 1;

-- AlterTable
ALTER TABLE "Student" ADD COLUMN     "board" "Board",
ADD COLUMN     "importRef" VARCHAR(40),
ALTER COLUMN "mobile" SET DATA TYPE VARCHAR(16);

-- CreateTable
CREATE TABLE "Tutor" (
    "id" UUID NOT NULL,
    "name" VARCHAR(100) NOT NULL,
    "userId" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Tutor_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StudentSubject" (
    "id" UUID NOT NULL,
    "studentId" UUID NOT NULL,
    "subject" VARCHAR(60) NOT NULL,
    "tutorId" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "StudentSubject_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Tutor_name_key" ON "Tutor"("name");

-- CreateIndex
CREATE UNIQUE INDEX "Tutor_userId_key" ON "Tutor"("userId");

-- CreateIndex
CREATE INDEX "StudentSubject_tutorId_idx" ON "StudentSubject"("tutorId");

-- CreateIndex
CREATE UNIQUE INDEX "StudentSubject_studentId_subject_key" ON "StudentSubject"("studentId", "subject");

-- CreateIndex
CREATE UNIQUE INDEX "Course_sourceKey_key" ON "Course"("sourceKey");

-- CreateIndex
CREATE UNIQUE INDEX "Student_importRef_key" ON "Student"("importRef");

-- AddForeignKey
ALTER TABLE "Tutor" ADD CONSTRAINT "Tutor_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StudentSubject" ADD CONSTRAINT "StudentSubject_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StudentSubject" ADD CONSTRAINT "StudentSubject_tutorId_fkey" FOREIGN KEY ("tutorId") REFERENCES "Tutor"("id") ON DELETE SET NULL ON UPDATE CASCADE;

