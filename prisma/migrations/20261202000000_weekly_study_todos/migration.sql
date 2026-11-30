-- AlterTable
ALTER TABLE "StudySection" ADD COLUMN "startDate" TIMESTAMP(3),
ADD COLUMN "targetEasy" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN "targetMedium" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN "targetHard" INTEGER NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE "StudyTask" (
    "id" TEXT NOT NULL,
    "sectionId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "target" INTEGER NOT NULL DEFAULT 1,

    CONSTRAINT "StudyTask_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StudyTaskProgress" (
    "taskId" TEXT NOT NULL,
    "friendId" TEXT NOT NULL,
    "count" INTEGER NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "StudyTaskProgress_pkey" PRIMARY KEY ("taskId","friendId")
);

-- AddForeignKey
ALTER TABLE "StudyTask" ADD CONSTRAINT "StudyTask_sectionId_fkey" FOREIGN KEY ("sectionId") REFERENCES "StudySection"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StudyTaskProgress" ADD CONSTRAINT "StudyTaskProgress_taskId_fkey" FOREIGN KEY ("taskId") REFERENCES "StudyTask"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StudyTaskProgress" ADD CONSTRAINT "StudyTaskProgress_friendId_fkey" FOREIGN KEY ("friendId") REFERENCES "Friend"("id") ON DELETE CASCADE ON UPDATE CASCADE;
