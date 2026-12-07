import { Prisma } from "@prisma/client";
import { prisma } from "./db";
import {
  fetchProblemDifficulties,
  fetchRecentAcSubmissions,
  fetchSolvedCounts,
  POINTS_BY_DIFFICULTY,
  DAILY_GOAL_POINTS,
  DEBT_PER_MISSED_DAY,
  type RecentAcSubmission,
  type ProblemDifficulty,
  type SolvedCounts,
} from "./leetcode";
import {
  zonedMidnightUtc,
  addDays,
  dayKey,
  dayKeyToStr,
  isDayKey,
  todayInTimezone,
  isValidTimezone,
} from "./date";

export const GROUP_TIMEZONE = process.env.GROUP_TIMEZONE || "UTC";

// How many day-off passes each person gets per calendar month. 0 turns them off.
export const MAX_DAYS_OFF_PER_MONTH = Math.max(
  0,
  Number(process.env.MAX_DAYS_OFF_PER_MONTH ?? 2) || 0,
);

// Each friend's day runs midnight-to-midnight in their own timezone, so the
// deadline is always 12am wherever they are.
export function friendTimezone(friend: { timezone?: string | null }): string {
  return friend.timezone && isValidTimezone(friend.timezone)
    ? friend.timezone
    : GROUP_TIMEZONE;
}

export function friendToday(friend: { timezone?: string | null }): string {
  return todayInTimezone(friendTimezone(friend));
}

export async function difficultiesFor(
  titleSlugs: string[],
): Promise<Map<string, ProblemDifficulty>> {
  const uniqueSlugs = [...new Set(titleSlugs)];
  const cached = await prisma.problemCache.findMany({
    where: { titleSlug: { in: uniqueSlugs } },
  });
  const difficulties = new Map<string, ProblemDifficulty>(
    cached
      .filter(
        (problem) =>
          problem.difficulty === "Easy" ||
          problem.difficulty === "Medium" ||
          problem.difficulty === "Hard",
      )
      .map((problem) => [
        problem.titleSlug,
        problem.difficulty as ProblemDifficulty,
      ]),
  );
  const missing = uniqueSlugs.filter((slug) => !difficulties.has(slug));
  if (missing.length === 0) return difficulties;

  const fetched = await fetchProblemDifficulties(missing);
  const rows = [...fetched].map(
    ([titleSlug, difficulty]) =>
      Prisma.sql`(${titleSlug}, ${difficulty}, now())`,
  );
  if (rows.length > 0) {
    await prisma.$executeRaw`
      INSERT INTO "ProblemCache" ("titleSlug", "difficulty", "updatedAt")
      VALUES ${Prisma.join(rows)}
      ON CONFLICT ("titleSlug")
      DO UPDATE SET "difficulty" = EXCLUDED."difficulty", "updatedAt" = now()
    `;
  }
  for (const [slug, difficulty] of fetched) difficulties.set(slug, difficulty);
  return difficulties;
}

const DIFFICULTIES: ProblemDifficulty[] = ["Easy", "Medium", "Hard"];

export interface JudgedSolve {
  titleSlug: string;
  at: Date;
  difficulty: ProblemDifficulty;
}

export interface SolveAllocation {
  notNew: Set<string>; // problems that were claimed as new but weren't (e.g. re-solves)
  restore: Set<string>; // problems that were previously marked as not new but now can be counted again
  credited: SolvedCounts;
}

export function allocateNewSolves(
  credited: SolvedCounts,
  current: SolvedCounts,
  fresh: JudgedSolve[],
  excluded: JudgedSolve[],
): SolveAllocation {
  const notNew = new Set<string>();
  const restore = new Set<string>();
  const next = { ...credited };
  for (const d of DIFFICULTIES) {
    const budget = current[d] - credited[d];
    const claims = fresh
      .filter((s) => s.difficulty === d)
      .sort((a, b) => a.at.getTime() - b.at.getTime());
    if (budget < 0) {
      // The profile count went down (LeetCode removed a problem?): start
      // counting again from here.
      next[d] = current[d];
      continue;
    }
    const used = Math.min(claims.length, budget);
    for (const s of claims.slice(used)) notNew.add(s.titleSlug);
    const giveBack = excluded
      .filter((s) => s.difficulty === d)
      .sort((a, b) => b.at.getTime() - a.at.getTime())
      .slice(0, budget - used);
    for (const s of giveBack) restore.add(s.titleSlug);
    next[d] = credited[d] + used + giveBack.length;
  }
  return { notNew, restore, credited: next };
}

// Looks up what allocateNewSolves needs for one friend. `fresh` are problems
// we're seeing for the first time this sync.
async function judgeFreshSolves(
  friendId: string,
  fresh: [titleSlug: string, at: Date][],
  current: SolvedCounts,
): Promise<SolveAllocation> {
  const friend = await prisma.friend.findUnique({
    where: { id: friendId },
    select: { solvedEasy: true, solvedMedium: true, solvedHard: true },
  });
  if (
    friend?.solvedEasy == null ||
    friend.solvedMedium == null ||
    friend.solvedHard == null
  ) {
    return { notNew: new Set(), restore: new Set(), credited: current };
  }
  const credited: SolvedCounts = {
    Easy: friend.solvedEasy,
    Medium: friend.solvedMedium,
    Hard: friend.solvedHard,
  };

  const withDifficulty = async (rows: [string, Date][]) => {
    const difficulties = await difficultiesFor(rows.map(([slug]) => slug));
    // A problem with no known difficulty can't be checked, so it just counts.
    return rows.flatMap(([titleSlug, at]) => {
      const difficulty = difficulties.get(titleSlug);
      return difficulty ? [{ titleSlug, at, difficulty }] : [];
    });
  };
  const freshSolves = await withDifficulty(fresh);

  // Earlier re-solves only matter when there's leftover budget to give back.
  const leftover = DIFFICULTIES.some(
    (d) =>
      current[d] - credited[d] >
      freshSolves.filter((s) => s.difficulty === d).length,
  );
  const excluded = leftover
    ? await withDifficulty(
        (
          await prisma.solvedProblem.findMany({
            where: { friendId, countsAsNew: false },
            orderBy: { firstAcceptedAt: "desc" },
            take: 50,
          })
        ).map((r) => [r.titleSlug, r.firstAcceptedAt]),
      )
    : [];

  return allocateNewSolves(credited, current, freshSolves, excluded);
}

// Stores the earliest accepted timestamp seen per problem. On conflict we keep
// the older timestamp, so a later re-submission never overwrites it. With the
// friend's profile counts, problems seen for the first time are also checked
// for re-solves; without them (that query failed) they're trusted.
async function recordFirstAccepted(
  friendId: string,
  submissions: RecentAcSubmission[],
  counts: SolvedCounts | null,
): Promise<void> {
  const earliest = new Map<string, Date>();
  for (const s of submissions) {
    const ts = new Date(Number(s.timestamp) * 1000);
    const prev = earliest.get(s.titleSlug);
    if (!prev || ts < prev) earliest.set(s.titleSlug, ts);
  }

  let allocation: SolveAllocation | null = null;
  if (counts) {
    const known = new Set(
      (
        await prisma.solvedProblem.findMany({
          where: { friendId, titleSlug: { in: [...earliest.keys()] } },
          select: { titleSlug: true },
        })
      ).map((r) => r.titleSlug),
    );
    const fresh = [...earliest].filter(([slug]) => !known.has(slug));
    allocation = await judgeFreshSolves(friendId, fresh, counts);
  }

  const writes: Prisma.PrismaPromise<unknown>[] = [];
  if (earliest.size > 0) {
    const rows = Prisma.join(
      Array.from(earliest.entries()).map(
        ([titleSlug, ts]) =>
          Prisma.sql`(${friendId}, ${titleSlug}, ${ts}, ${!allocation?.notNew.has(titleSlug)})`,
      ),
    );
    // countsAsNew is only set on insert: a known problem keeps its verdict.
    writes.push(prisma.$executeRaw`
      INSERT INTO "SolvedProblem" ("friendId", "titleSlug", "firstAcceptedAt", "countsAsNew")
      VALUES ${rows}
      ON CONFLICT ("friendId", "titleSlug")
      DO UPDATE SET "firstAcceptedAt" = LEAST("SolvedProblem"."firstAcceptedAt", EXCLUDED."firstAcceptedAt")
    `);
  }
  if (allocation) {
    if (allocation.restore.size > 0) {
      writes.push(
        prisma.solvedProblem.updateMany({
          where: { friendId, titleSlug: { in: [...allocation.restore] } },
          data: { countsAsNew: true },
        }),
      );
    }
    writes.push(
      prisma.friend.update({
        where: { id: friendId },
        data: {
          solvedEasy: allocation.credited.Easy,
          solvedMedium: allocation.credited.Medium,
          solvedHard: allocation.credited.Hard,
        },
      }),
    );
  }
  if (writes.length > 0) await prisma.$transaction(writes);
}

export interface SyncResult {
  pointsEarned: number;
  metGoal: boolean;
  problemSlugs: string[];
}

type SyncableFriend = {
  id: string;
  leetcodeUsername: string;
  timezone: string | null;
  inDailyChallenge: boolean;
};

// Scores one calendar day for a friend from what's already in SolvedProblem.
async function scoreFriendDay(
  friend: SyncableFriend,
  dateStr: string,
): Promise<SyncResult> {
  const tz = friendTimezone(friend);
  const dayStart = zonedMidnightUtc(dateStr, tz);
  const dayEnd = zonedMidnightUtc(addDays(dateStr, 1), tz);

  // Only problems whose *first* accepted submission fell on this day count,
  // so re-solving an old problem never moves it to a new day, and re-solves
  // of problems from before we tracked them don't count at all.
  const solvedToday = await prisma.solvedProblem.findMany({
    where: {
      friendId: friend.id,
      firstAcceptedAt: { gte: dayStart, lt: dayEnd },
      countsAsNew: true,
    },
    orderBy: { firstAcceptedAt: "asc" },
  });

  const difficulties = await difficultiesFor(
    solvedToday.map(({ titleSlug }) => titleSlug),
  );
  let pointsEarned = 0;
  const problemSlugs: string[] = [];
  for (const { titleSlug: slug } of solvedToday) {
    const difficulty = difficulties.get(slug);
    // A slug LeetCode can't resolve (e.g. a renamed or removed problem) scores
    // as an Easy instead of blocking the person's whole day. It isn't cached,
    // so it's looked up again next sync.
    if (!difficulty) {
      console.warn(`No difficulty for "${slug}"; scoring it as 1 point`);
    }
    pointsEarned += difficulty ? POINTS_BY_DIFFICULTY[difficulty] : 1;
    problemSlugs.push(slug);
  }

  const metGoal = pointsEarned >= DAILY_GOAL_POINTS;
  const date = dayKey(dateStr);
  const inChallenge = friend.inDailyChallenge;

  await prisma.dailyResult.upsert({
    where: { friendId_date: { friendId: friend.id, date } },
    update: { pointsEarned, problemSlugs, metGoal, inChallenge },
    create: {
      friendId: friend.id,
      date,
      pointsEarned,
      problemSlugs,
      metGoal,
      inChallenge,
    },
  });

  return { pointsEarned, metGoal, problemSlugs };
}

// Pulls a friend's recent accepted submissions once, then scores each day.
export async function syncFriend(
  friend: SyncableFriend,
  dateStrs: string[],
): Promise<Map<string, SyncResult>> {
  const submissions = await fetchRecentAcSubmissions(
    friend.leetcodeUsername,
    50,
  );
  // Fetched after the submissions, so anything in that list is already in
  // these counts (see allocateNewSolves). If this fails, scoring still goes
  // ahead, just without the re-solve check this time.
  const counts = await fetchSolvedCounts(friend.leetcodeUsername).catch(
    (err: Error) => {
      console.warn(
        `Skipping re-solve check for ${friend.leetcodeUsername}: ${err.message}`,
      );
      return null;
    },
  );
  await recordFirstAccepted(friend.id, submissions, counts);

  const days = new Map<string, SyncResult>();
  for (const dateStr of [...new Set(dateStrs)].sort()) {
    days.set(dateStr, await scoreFriendDay(friend, dateStr));
  }
  return days;
}

export async function syncFriendForDate(
  friend: SyncableFriend,
  dateStr: string,
): Promise<SyncResult> {
  const days = await syncFriend(friend, [dateStr]);
  return days.get(dateStr)!;
}

type FriendRecord = Awaited<ReturnType<typeof prisma.friend.findMany>>[number];

export interface FriendSync {
  friend: FriendRecord;
  today: string; // the friend's own current date
  days: Map<string, SyncResult>;
  error?: string;
}

// Syncs every friend for their own "today" and "yesterday" (in their own
// timezone), plus any `extraDates`. Yesterday is re-checked because a sync
// may have run before their day actually ended.
export async function syncRecentDays(
  extraDates: string[] = [],
): Promise<FriendSync[]> {
  const friends = await prisma.friend.findMany({ orderBy: { name: "asc" } });
  const out: FriendSync[] = [];
  for (const friend of friends) {
    const today = friendToday(friend);
    try {
      await clearFutureDays(friend.id, today);
      // Never score a day that hasn't started yet for this friend.
      const days = await syncFriend(
        friend,
        [addDays(today, -1), today, ...extraDates].filter((d) => d <= today),
      );
      out.push({ friend, today, days });
    } catch (err) {
      out.push({
        friend,
        today,
        days: new Map(),
        error: (err as Error).message,
      });
    }
  }
  return out;
}

// Drops results dated after the friend's own today. They can only exist if the
// friend moved to a timezone further west after those days were scored
// (e.g. Sydney -> London), and would otherwise show as "missed" future days.
export async function clearFutureDays(friendId: string, today: string) {
  await prisma.dailyResult.deleteMany({
    where: { friendId, date: { gt: dayKey(today) } },
  });
}

// Backfill a specific calendar date for everyone (each in their own timezone).
export async function syncAllFriends(dateStr: string) {
  const synced = await syncRecentDays([dateStr]);
  return {
    date: dateStr,
    results: synced.map(({ friend, days, error }) => ({
      friend: friend.name,
      ...(error ? { error } : days.get(dateStr)),
    })),
  };
}

// The most recent date that has fully ended for everyone in the daily
// challenge. With friends in several timezones, a day isn't final until the
// westernmost person's midnight has passed.
export function latestFinishedDay(
  friends: { timezone: string | null; inDailyChallenge: boolean }[],
): string {
  const todays = friends
    .filter((f) => f.inDailyChallenge)
    .map((f) => friendToday(f))
    .sort();
  const earliestToday = todays[0] ?? todayInTimezone(GROUP_TIMEZONE);
  return addDays(earliestToday, -1);
}

// A pause is a run of day keys with no daily $ goal (see the Pause model).
// endDate is inclusive; null means "until they resume".
export interface PauseLike {
  startDate: Date;
  endDate: Date | null;
}

export function pauseOn<P extends PauseLike>(
  pauses: P[],
  dateStr: string,
): P | undefined {
  return pauses.find(
    (p) =>
      dayKeyToStr(p.startDate) <= dateStr &&
      (p.endDate === null || dateStr <= dayKeyToStr(p.endDate)),
  );
}

// Every paused date up to `uptoStr` (inclusive).
export function pausedDates(pauses: PauseLike[], uptoStr: string): Set<string> {
  const out = new Set<string>();
  for (const p of pauses) {
    const end =
      p.endDate === null || dayKeyToStr(p.endDate) > uptoStr
        ? uptoStr
        : dayKeyToStr(p.endDate);
    for (let d = dayKeyToStr(p.startDate); d <= end; d = addDays(d, 1)) {
      out.add(d);
    }
  }
  return out;
}

export function currentPause<P extends PauseLike>(
  pauses: P[],
  todayStr: string,
): P | undefined {
  return pauses.find(
    (p) => p.endDate === null || dayKeyToStr(p.endDate) >= todayStr,
  );
}

interface ResultLike {
  date: Date;
  metGoal: boolean;
  debtPaid: boolean;
  pointsEarned: number;
  inChallenge?: boolean;
}

export interface FriendStats<R extends ResultLike = ResultLike> {
  todayResult: R | undefined;
  owed: number;
  owedDays: number;
  currentStreak: number;
  longestStreak: number;
  daysCounted: number; // finished challenge days that weren't days off
  daysMet: number;
}

export function computeFriendStats<R extends ResultLike>(
  results: R[],
  todayStr: string,
  daysOff: Set<string> = new Set(),
): FriendStats<R> {
  // Only real day keys up to today count (see isDayKey / clearFutureDays).
  const byDate = new Map<string, R>();
  for (const r of results) {
    if (!isDayKey(r.date)) continue;
    const d = dayKeyToStr(r.date);
    if (d <= todayStr) byDate.set(d, r);
  }

  const todayResult = byDate.get(todayStr);

  let owedDays = 0;
  let daysCounted = 0;
  let daysMet = 0;
  for (const [dateStr, r] of byDate) {
    if (dateStr >= todayStr || daysOff.has(dateStr)) continue;
    if (r.inChallenge === false) continue;
    daysCounted++;
    if (r.metGoal) daysMet++;
    else if (!r.debtPaid) owedDays++;
  }

  const met = (d: string) => byDate.get(d)?.metGoal === true;

  // Days off and paused days (neither extend nor break a streak)
  let currentStreak = 0;
  let cursor = met(todayStr) ? todayStr : addDays(todayStr, -1);
  while (met(cursor) || daysOff.has(cursor)) {
    if (met(cursor)) currentStreak++;
    cursor = addDays(cursor, -1);
  }

  let longestStreak = 0;
  const dates = [...byDate.keys()].sort();
  if (dates.length > 0) {
    let run = 0;
    for (let d = dates[0]; d <= todayStr; d = addDays(d, 1)) {
      if (met(d)) {
        run++;
        longestStreak = Math.max(longestStreak, run);
      } else if (!daysOff.has(d) && d !== todayStr) {
        run = 0;
      }
    }
  }

  return {
    todayResult,
    owed: owedDays * DEBT_PER_MISSED_DAY,
    owedDays,
    currentStreak,
    longestStreak,
    daysCounted,
    daysMet,
  };
}
