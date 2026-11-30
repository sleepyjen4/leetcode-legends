-- Per-friend timezones.
--
-- DailyResult.date and NotificationLog.date used to hold "local midnight in
-- GROUP_TIMEZONE, as a UTC instant" (e.g. 2026-11-30T13:00Z for Dec 1 in
-- Sydney). Now that friends can each have their own timezone, that's ambiguous,
-- so they become plain calendar-day keys: the day at 00:00 UTC.
--
-- Converting: a local midnight in any zone between UTC-11:59 and UTC+12:00 is
-- within 12 hours of the same calendar day's UTC midnight, so adding 12 hours
-- and truncating to the day lands on the right date. Rows already at UTC
-- midnight (GROUP_TIMEZONE=UTC) are unchanged.

-- AlterTable
ALTER TABLE "Friend" ADD COLUMN "timezone" TEXT,
ADD COLUMN "inDailyChallenge" BOOLEAN NOT NULL DEFAULT true;

-- AlterTable
ALTER TABLE "DailyResult" ADD COLUMN "inChallenge" BOOLEAN NOT NULL DEFAULT true;

-- Data: if an old timezone bug left two rows for the same friend on the same
-- calendar day, keep the most recently created one (it's the corrected one),
-- carrying over a "paid" mark if the other had it.
UPDATE "DailyResult" keep
SET "debtPaid" = true
FROM "DailyResult" dup
WHERE keep."friendId" = dup."friendId"
  AND keep."id" <> dup."id"
  AND date_trunc('day', keep."date" + INTERVAL '12 hours') = date_trunc('day', dup."date" + INTERVAL '12 hours')
  AND (keep."createdAt", keep."id") > (dup."createdAt", dup."id")
  AND dup."debtPaid";

DELETE FROM "DailyResult" dup
USING "DailyResult" keep
WHERE keep."friendId" = dup."friendId"
  AND keep."id" <> dup."id"
  AND date_trunc('day', keep."date" + INTERVAL '12 hours') = date_trunc('day', dup."date" + INTERVAL '12 hours')
  AND (keep."createdAt", keep."id") > (dup."createdAt", dup."id");

UPDATE "DailyResult" SET "date" = date_trunc('day', "date" + INTERVAL '12 hours');

DELETE FROM "NotificationLog" dup
USING "NotificationLog" keep
WHERE keep."type" = dup."type"
  AND keep."date" <> dup."date"
  AND date_trunc('day', keep."date" + INTERVAL '12 hours') = date_trunc('day', dup."date" + INTERVAL '12 hours')
  AND (keep."sentAt", keep."date") > (dup."sentAt", dup."date");

UPDATE "NotificationLog" SET "date" = date_trunc('day', "date" + INTERVAL '12 hours');

-- CreateTable
CREATE TABLE "DayOff" (
    "friendId" TEXT NOT NULL,
    "date" TIMESTAMP(3) NOT NULL,
    "reason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DayOff_pkey" PRIMARY KEY ("friendId","date")
);

-- CreateTable
CREATE TABLE "StudyPlan" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StudyPlan_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StudySection" (
    "id" TEXT NOT NULL,
    "planId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "notes" TEXT,
    "position" INTEGER NOT NULL,
    "dueDate" TIMESTAMP(3),

    CONSTRAINT "StudySection_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StudyProblem" (
    "id" TEXT NOT NULL,
    "sectionId" TEXT NOT NULL,
    "titleSlug" TEXT NOT NULL,
    "position" INTEGER NOT NULL,

    CONSTRAINT "StudyProblem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StudyPlanMember" (
    "planId" TEXT NOT NULL,
    "friendId" TEXT NOT NULL,
    "joinedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StudyPlanMember_pkey" PRIMARY KEY ("planId","friendId")
);

-- CreateIndex
CREATE UNIQUE INDEX "StudyProblem_sectionId_titleSlug_key" ON "StudyProblem"("sectionId", "titleSlug");

-- AddForeignKey
ALTER TABLE "DayOff" ADD CONSTRAINT "DayOff_friendId_fkey" FOREIGN KEY ("friendId") REFERENCES "Friend"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StudySection" ADD CONSTRAINT "StudySection_planId_fkey" FOREIGN KEY ("planId") REFERENCES "StudyPlan"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StudyProblem" ADD CONSTRAINT "StudyProblem_sectionId_fkey" FOREIGN KEY ("sectionId") REFERENCES "StudySection"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StudyPlanMember" ADD CONSTRAINT "StudyPlanMember_planId_fkey" FOREIGN KEY ("planId") REFERENCES "StudyPlan"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StudyPlanMember" ADD CONSTRAINT "StudyPlanMember_friendId_fkey" FOREIGN KEY ("friendId") REFERENCES "Friend"("id") ON DELETE CASCADE ON UPDATE CASCADE;
