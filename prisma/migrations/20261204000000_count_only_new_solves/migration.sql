-- Stops re-solves of problems solved before someone was added from scoring as
-- new. The sync compares newly seen solves with the person's LeetCode profile
-- counts (distinct problems solved per difficulty) and marks the extras.
-- Existing rows keep counting; tracking starts from each person's next sync.

-- AlterTable
ALTER TABLE "Friend" ADD COLUMN     "solvedEasy" INTEGER,
ADD COLUMN     "solvedHard" INTEGER,
ADD COLUMN     "solvedMedium" INTEGER;

-- AlterTable
ALTER TABLE "SolvedProblem" ADD COLUMN     "countsAsNew" BOOLEAN NOT NULL DEFAULT true;
