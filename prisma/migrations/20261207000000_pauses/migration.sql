-- CreateTable
CREATE TABLE "Pause" (
    "id" TEXT NOT NULL,
    "friendId" TEXT NOT NULL,
    "startDate" TIMESTAMP(3) NOT NULL,
    "endDate" TIMESTAMP(3),
    "reason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Pause_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Pause_friendId_idx" ON "Pause"("friendId");

-- AddForeignKey
ALTER TABLE "Pause" ADD CONSTRAINT "Pause_friendId_fkey" FOREIGN KEY ("friendId") REFERENCES "Friend"("id") ON DELETE CASCADE ON UPDATE CASCADE;

