import { Prisma } from "@prisma/client";
import { prisma } from "./db";
import {
  fetchProblemDifficulties,
  fetchRecentAcSubmissions,
  POINTS_BY_DIFFICULTY,
  DAILY_GOAL_POINTS,
  DEBT_PER_MISSED_DAY,
  type RecentAcSubmission,
  type ProblemDifficulty,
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

// Stores the earliest accepted timestamp seen per problem. On conflict we keep
// the older timestamp, so a later re-submission never overwrites it.
async function recordFirstAccepted(
  friendId: string,
  submissions: RecentAcSubmission[],
): Promise<void> {
  const earliest = new Map<string, Date>();
  for (const s of submissions) {
    const ts = new Date(Number(s.timestamp) * 1000);
    const prev = earliest.get(s.titleSlug);
    if (!prev || ts < prev) earliest.set(s.titleSlug, ts);
  }
  if (earliest.size === 0) return;

  const rows = Prisma.join(
    Array.from(earliest.entries()).map(
      ([titleSlug, ts]) => Prisma.sql`(${friendId}, ${titleSlug}, ${ts})`,
    ),
  );
  await prisma.$executeRaw`
    INSERT INTO "SolvedProblem" ("friendId", "titleSlug", "firstAcceptedAt")
    VALUES ${rows}
    ON CONFLICT ("friendId", "titleSlug")
    DO UPDATE SET "firstAcceptedAt" = LEAST("SolvedProblem"."firstAcceptedAt", EXCLUDED."firstAcceptedAt")
  `;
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
  // so re-solving an old problem never moves it to a new day.
  const solvedToday = await prisma.solvedProblem.findMany({
    where: {
      friendId: friend.id,
      firstAcceptedAt: { gte: dayStart, lt: dayEnd },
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
    if (!difficulty) {
      throw new Error(`No difficulty found for problem "${slug}"`);
    }
    pointsEarned += POINTS_BY_DIFFICULTY[difficulty] ?? 1;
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
  await recordFirstAccepted(friend.id, submissions);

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
      out.push({ friend, today, days: new Map(), error: (err as Error).message });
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

  // Days off neither extend nor break a streak.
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
