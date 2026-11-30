import { prisma } from "./db";
import { dayKeyToStr } from "./date";
import { friendToday } from "./scoring";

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

export async function loadPlan(planId: string) {
  const plan = await prisma.studyPlan.findUnique({
    where: { id: planId },
    include: {
      sections: {
        orderBy: { position: "asc" },
        include: { problems: { orderBy: { position: "asc" } } },
      },
      members: {
        include: { friend: true },
        orderBy: { friend: { name: "asc" } },
      },
    },
  });
  if (!plan) return null;

  const slugs = [
    ...new Set(plan.sections.flatMap((s) => s.problems.map((p) => p.titleSlug))),
  ];
  const memberIds = plan.members.map((m) => m.friendId);

  const [solvedRows, difficulties] = await Promise.all([
    prisma.solvedProblem.findMany({
      where: { friendId: { in: memberIds }, titleSlug: { in: slugs } },
    }),
    prisma.problemCache.findMany({ where: { titleSlug: { in: slugs } } }),
  ]);

  // friendId -> slug -> first accepted
  const solved = new Map<string, Map<string, Date>>();
  for (const row of solvedRows) {
    if (!solved.has(row.friendId)) solved.set(row.friendId, new Map());
    solved.get(row.friendId)!.set(row.titleSlug, row.firstAcceptedAt);
  }
  const difficultyBySlug = new Map(
    difficulties.map((d) => [d.titleSlug, d.difficulty]),
  );

  const members = plan.members.map(({ friend }) => {
    const mine = solved.get(friend.id) ?? new Map<string, Date>();
    const today = friendToday(friend);
    const solvedCount = slugs.filter((s) => mine.has(s)).length;
    // Next up: first unsolved problem in plan order.
    let nextUp: string | null = null;
    let overdue = 0;
    for (const section of plan.sections) {
      const due = section.dueDate ? dayKeyToStr(section.dueDate) : null;
      for (const p of section.problems) {
        if (mine.has(p.titleSlug)) continue;
        nextUp ??= p.titleSlug;
        if (due && due < today) overdue++;
      }
    }
    return { friend, today, solved: mine, solvedCount, nextUp, overdue };
  });

  return { plan, slugs, members, difficultyBySlug };
}

export type LoadedPlan = NonNullable<Awaited<ReturnType<typeof loadPlan>>>;
