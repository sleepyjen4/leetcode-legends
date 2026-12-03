import { prisma } from "./db";
import {
  addDays,
  dayKey,
  dayKeyToStr,
  todayInTimezone,
  zonedMidnightUtc,
} from "./date";
import { GROUP_TIMEZONE, friendTimezone, friendToday } from "./scoring";

// Accepts anything people paste, one problem per line: problem URLs (with
// /description/, query strings, etc.), bare slugs (comma-separated is fine),
// or titles like "1. Two Sum" / "Pow(x, n)".
export function parseProblemSlugs(text: string): string[] {
  const slugs: string[] = [];
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;

    const urls = [...line.matchAll(/leetcode\.(?:com|cn)\/problems\/([a-z0-9-]+)/gi)];
    if (urls.length > 0) {
      slugs.push(...urls.map((m) => m[1]));
      continue;
    }
    if (/^[a-z0-9-]+(?:\s*[,\s]\s*[a-z0-9-]+)*$/.test(line)) {
      slugs.push(...line.split(/[\s,]+/)); // lowercase slugs, maybe several
      continue;
    }
    // A title: drop a leading "123." and slugify the way LeetCode does.
    const slug = line
      .replace(/^\d+\.\s*/, "")
      .toLowerCase()
      .replace(/[^a-z0-9\s-]/g, "")
      .trim()
      .replace(/[\s-]+/g, "-");
    if (slug) slugs.push(slug);
  }
  return [...new Set(slugs.map((s) => s.toLowerCase()).filter(Boolean))];
}

type Difficulty = "Easy" | "Medium" | "Hard";
export const DIFFICULTIES: Difficulty[] = ["Easy", "Medium", "Hard"];

export interface SectionMeta {
  startStr: string | null;
  dueStr: string | null;
  status: "past" | "current" | "upcoming" | "undated";
}

export interface MemberSectionProgress {
  done: number; // items done; partial counters/targets count fractionally
  total: number; // items in the section's to-do list
  taskCounts: Map<string, number>; // taskId -> count ticked
  solvedInWeek: Record<Difficulty, number>; // new problems solved in the window
  overdue: boolean;
}

export function pct(done: number, total: number): number {
  return total > 0 ? Math.round((done / total) * 100) : 0;
}

function sectionTargets(s: {
  targetEasy: number;
  targetMedium: number;
  targetHard: number;
}): Record<Difficulty, number> {
  return { Easy: s.targetEasy, Medium: s.targetMedium, Hard: s.targetHard };
}

export async function loadPlan(planId: string) {
  const plan = await prisma.studyPlan.findUnique({
    where: { id: planId },
    include: {
      sections: {
        orderBy: { position: "asc" },
        include: {
          problems: { orderBy: { position: "asc" } },
          tasks: { orderBy: { position: "asc" }, include: { progress: true } },
        },
      },
      members: {
        include: { friend: true },
        orderBy: { friend: { name: "asc" } },
      },
    },
  });
  if (!plan) return null;

  const groupToday = todayInTimezone(GROUP_TIMEZONE);
  const slugs = [
    ...new Set(plan.sections.flatMap((s) => s.problems.map((p) => p.titleSlug))),
  ];
  const memberIds = plan.members.map((m) => m.friendId);

  // Each section's window. No start date = the 7 days ending on the due date.
  const meta = new Map<string, SectionMeta>();
  for (const s of plan.sections) {
    const dueStr = s.dueDate ? dayKeyToStr(s.dueDate) : null;
    const startStr = s.startDate
      ? dayKeyToStr(s.startDate)
      : dueStr
        ? addDays(dueStr, -6)
        : null;
    const status: SectionMeta["status"] = !dueStr
      ? "undated"
      : dueStr < groupToday
        ? "past"
        : startStr && startStr > groupToday
          ? "upcoming"
          : "current";
    meta.set(s.id, { startStr, dueStr, status });
  }
  const current =
    plan.sections.find((s) => meta.get(s.id)!.status === "current") ??
    plan.sections.find((s) => meta.get(s.id)!.status === "upcoming") ??
    plan.sections.at(-1) ??
    null;

  // Problems solved inside any section window (padded a day either side for
  // timezones), for the weekly LeetCode targets.
  const starts = [...meta.values()].map((m) => m.startStr).filter(Boolean) as string[];
  const dues = [...meta.values()].map((m) => m.dueStr).filter(Boolean) as string[];
  const hasTargets = plan.sections.some(
    (s) => s.targetEasy + s.targetMedium + s.targetHard > 0,
  );
  const [planSolves, windowSolves] = await Promise.all([
    prisma.solvedProblem.findMany({
      where: { friendId: { in: memberIds }, titleSlug: { in: slugs } },
    }),
    hasTargets && starts.length && dues.length
      ? prisma.solvedProblem.findMany({
          where: {
            friendId: { in: memberIds },
            countsAsNew: true, // weekly targets are for *new* problems
            firstAcceptedAt: {
              gte: dayKey(addDays(starts.sort()[0], -1)),
              lt: dayKey(addDays(dues.sort().at(-1)!, 2)),
            },
          },
        })
      : Promise.resolve([]),
  ]);

  const difficulties = await prisma.problemCache.findMany({
    where: {
      titleSlug: { in: [...new Set([...slugs, ...windowSolves.map((s) => s.titleSlug)])] },
    },
  });
  const difficultyBySlug = new Map(
    difficulties.map((d) => [d.titleSlug, d.difficulty]),
  );

  const members = plan.members.map(({ friend }) => {
    const tz = friendTimezone(friend);
    const today = friendToday(friend);
    const solved = new Map<string, Date>();
    for (const row of planSolves)
      if (row.friendId === friend.id) solved.set(row.titleSlug, row.firstAcceptedAt);
    const mySolves = windowSolves.filter((r) => r.friendId === friend.id);

    const sections = new Map<string, MemberSectionProgress>();
    let overallDone = 0;
    let overallTotal = 0;
    let overdueWeeks = 0;
    for (const section of plan.sections) {
      const { startStr, dueStr } = meta.get(section.id)!;
      const solvedInWeek: Record<Difficulty, number> = { Easy: 0, Medium: 0, Hard: 0 };
      if (startStr && dueStr) {
        const from = zonedMidnightUtc(startStr, tz).getTime();
        const to = zonedMidnightUtc(addDays(dueStr, 1), tz).getTime();
        for (const r of mySolves) {
          const t = r.firstAcceptedAt.getTime();
          const d = difficultyBySlug.get(r.titleSlug) as Difficulty | undefined;
          if (t >= from && t < to && d) solvedInWeek[d]++;
        }
      }

      let done = 0;
      let total = 0;
      const taskCounts = new Map<string, number>();
      for (const task of section.tasks) {
        const count = task.progress.find((p) => p.friendId === friend.id)?.count ?? 0;
        taskCounts.set(task.id, count);
        done += Math.min(count, task.target) / task.target;
        total++;
      }
      const targets = sectionTargets(section);
      for (const d of DIFFICULTIES) {
        if (targets[d] <= 0) continue;
        done += Math.min(solvedInWeek[d], targets[d]) / targets[d];
        total++;
      }
      for (const p of section.problems) {
        if (solved.has(p.titleSlug)) done++;
        total++;
      }

      const overdue = !!dueStr && dueStr < today && done < total;
      if (overdue) overdueWeeks++;
      sections.set(section.id, { done, total, taskCounts, solvedInWeek, overdue });
      overallDone += done;
      overallTotal += total;
    }

    const solvedCount = slugs.filter((s) => solved.has(s)).length;
    let nextUp: string | null = null;
    for (const section of plan.sections) {
      for (const p of section.problems) {
        if (!solved.has(p.titleSlug)) {
          nextUp ??= p.titleSlug;
        }
      }
    }

    return {
      friend,
      tz,
      today,
      solved,
      solvedCount,
      nextUp,
      sections,
      overall: { done: overallDone, total: overallTotal },
      overdueWeeks,
    };
  });

  return {
    plan,
    slugs,
    members,
    difficultyBySlug,
    meta,
    current,
    targetsOf: sectionTargets,
  };
}

export type LoadedPlan = NonNullable<Awaited<ReturnType<typeof loadPlan>>>;
export type PlanMember = LoadedPlan["members"][number];

const SHORT_MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function shortDay(dateStr: string): string {
  return `${SHORT_MONTHS[Number(dateStr.slice(5, 7)) - 1]} ${Number(dateStr.slice(8))}`;
}

// "Nov 30 – Dec 6"
export function weekRangeLabel(meta: SectionMeta): string {
  if (meta.startStr && meta.dueStr)
    return meta.startStr === meta.dueStr
      ? shortDay(meta.dueStr)
      : `${shortDay(meta.startStr)} – ${shortDay(meta.dueStr)}`;
  return meta.dueStr ? `due ${shortDay(meta.dueStr)}` : "no dates";
}

export function dueLabel(
  dueStr: string,
  today: string,
): { text: string; className: string } {
  const diff = Math.round(
    (dayKey(dueStr).getTime() - dayKey(today).getTime()) / 86_400_000,
  );
  if (diff < 0) return { text: "past due", className: "text-text-faint" };
  if (diff === 0) return { text: "due today", className: "text-bounty" };
  if (diff === 1) return { text: "due tomorrow", className: "text-pending" };
  return {
    text: `due in ${diff} days`,
    className: diff <= 3 ? "text-pending" : "text-text-muted",
  };
}
