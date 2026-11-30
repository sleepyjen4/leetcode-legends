import { prisma } from "./db";
import {
  addDays,
  dayKey,
  dayKeyToStr,
  deadlineFor,
  formatDateLabel,
  formatDuration,
  localHour,
  todayInTimezone,
} from "./date";
import {
  GROUP_TIMEZONE,
  friendTimezone,
  type FriendSync,
} from "./scoring";
import { DEBT_PER_MISSED_DAY, DAILY_GOAL_POINTS } from "./leetcode";

interface DailyOutcome {
  friend: string;
  discordId?: string | null;
  pointsEarned?: number;
  metGoal?: boolean;
  dayOff?: boolean;
  error?: string;
}

// Only remind people once it's at least this hour in *their* timezone. Unset
// = remind whoever's behind whenever the reminder cron runs. Pair it with an
// hourly reminder cron so everyone gets nudged in their own evening.
const REMINDER_LOCAL_HOUR = process.env.REMINDER_LOCAL_HOUR
  ? Number(process.env.REMINDER_LOCAL_HOUR)
  : null;

function webhooksConfigured(): boolean {
  return Boolean(process.env.DISCORD_WEBHOOK_URL);
}

export function formatDailyMessage(
  dateStr: string,
  results: DailyOutcome[],
): string {
  const nameWidth = Math.max(...results.map((r) => r.friend.length), 4);

  const lines = results.map((r) => {
    const name = r.friend.padEnd(nameWidth);
    if (r.error) return `${name}  sync failed`;
    const pts = `${r.pointsEarned} pt${r.pointsEarned === 1 ? "" : "s"}`.padEnd(
      6,
    );
    const status = r.metGoal
      ? "done"
      : r.dayOff
        ? "day off"
        : `missed, owes $${DEBT_PER_MISSED_DAY}`;
    return `${name}  ${pts}${status}`;
  });

  const missedCount = results.filter(
    (r) => !r.error && !r.metGoal && !r.dayOff,
  ).length;
  const errorCount = results.filter((r) => r.error).length;

  const parts: string[] = [];
  if (missedCount > 0) parts.push(`${missedCount} missed`);
  if (errorCount > 0)
    parts.push(`${errorCount} sync error${errorCount === 1 ? "" : "s"}`);
  const summary =
    parts.length === 0
      ? "Everyone cleared today!!! 🎉"
      : `${parts.join(", ")} today.`;

  return [
    `### Here are the results from ${dateStr} 🔥 `,
    "```",
    ...lines,
    "```",
    summary,
  ].join("\n");
}

interface ReminderLine {
  friend: string;
  discordId?: string | null;
  pointsEarned: number;
  msLeft: number;
}

export function formatReminderMessage(behind: ReminderLine[]): string | null {
  if (behind.length === 0) return null;

  const nameWidth = Math.max(...behind.map((r) => r.friend.length + 1), 4);
  const lines = behind.map((r) => {
    const name = `${r.friend}:`.padEnd(nameWidth);
    const remaining = DAILY_GOAL_POINTS - r.pointsEarned;
    return `💩 ${name}  ${r.pointsEarned} pt${r.pointsEarned === 1 ? "" : "s"} — ${remaining} more to go, ${formatDuration(r.msLeft)} left`;
  });

  const mentions = behind
    .map((r) => r.discordId)
    .filter((id): id is string => Boolean(id))
    .map((id) => `<@${id}>`)
    .join(" ");

  const footer = ["Get to coding!!", mentions].filter(Boolean).join(" ");

  return ["### Still need today's points 🥺🙏", ...lines, footer].join("\n");
}

async function postToWebhooks(text: string): Promise<void> {
  const discordUrl = process.env.DISCORD_WEBHOOK_URL;
  if (!discordUrl) return;
  await fetch(discordUrl, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ content: text }),
  }).catch(() => undefined);
}

// Records that a notification went out; false if it already had.
async function claim(dateStr: string, type: string): Promise<boolean> {
  try {
    await prisma.notificationLog.create({
      data: { date: dayKey(dateStr), type },
    });
    return true;
  } catch {
    return false; // already handled
  }
}

async function daysOffOn(dateStrs: string[]): Promise<Set<string>> {
  const rows = await prisma.dayOff.findMany({
    where: { date: { in: dateStrs.map(dayKey) } },
  });
  return new Set(rows.map((r) => `${r.friendId}:${dayKeyToStr(r.date)}`));
}

// Posts the final standings for `dateStr` (once). Callers pass a day that has
// already ended for everyone — see latestFinishedDay.
export async function notifySummaryIfNeeded(
  dateStr: string,
  synced: FriendSync[],
): Promise<void> {
  if (!webhooksConfigured()) return;
  const players = synced.filter((s) => s.friend.inDailyChallenge);
  if (players.length === 0) return;
  if (!(await claim(dateStr, "summary"))) return;

  const off = await daysOffOn([dateStr]);
  const results: DailyOutcome[] = players.map(({ friend, days, error }) => {
    const day = days.get(dateStr);
    return {
      friend: friend.name,
      discordId: friend.discordId,
      dayOff: off.has(`${friend.id}:${dateStr}`),
      ...(error || !day ? { error: error ?? "no result" } : day),
    };
  });
  await postToWebhooks(formatDailyMessage(dateStr, results));
}

// Nudges anyone in the daily challenge who's still short for *their* today.
// Each person is reminded at most once per day of theirs.
export async function notifyRemindersIfNeeded(
  synced: FriendSync[],
): Promise<void> {
  if (!webhooksConfigured()) return;
  const now = new Date();
  const off = await daysOffOn([...new Set(synced.map((s) => s.today))]);

  const behind: ReminderLine[] = [];
  for (const { friend, today, days, error } of synced) {
    if (!friend.inDailyChallenge || error) continue;
    const result = days.get(today);
    if (!result || result.metGoal) continue;
    if (off.has(`${friend.id}:${today}`)) continue;
    const tz = friendTimezone(friend);
    if (REMINDER_LOCAL_HOUR !== null && localHour(tz, now) < REMINDER_LOCAL_HOUR)
      continue;
    if (!(await claim(today, `reminder:${friend.id}`))) continue;
    behind.push({
      friend: friend.name,
      discordId: friend.discordId,
      pointsEarned: result.pointsEarned,
      msLeft: deadlineFor(today, tz).getTime() - now.getTime(),
    });
  }

  const message = formatReminderMessage(behind);
  if (message) await postToWebhooks(message);
}

// Study plans: for any section due today or tomorrow (group time), post who
// still has problems left. Once per section per day.
export async function notifyStudyDeadlinesIfNeeded(): Promise<void> {
  if (!webhooksConfigured()) return;
  const today = todayInTimezone(GROUP_TIMEZONE);
  const tomorrow = addDays(today, 1);

  const sections = await prisma.studySection.findMany({
    where: { dueDate: { in: [dayKey(today), dayKey(tomorrow)] } },
    include: {
      problems: true,
      plan: { include: { members: { include: { friend: true } } } },
    },
  });

  for (const section of sections) {
    const slugs = section.problems.map((p) => p.titleSlug);
    const members = section.plan.members.map((m) => m.friend);
    if (slugs.length === 0 || members.length === 0) continue;

    const solved = await prisma.solvedProblem.findMany({
      where: {
        friendId: { in: members.map((m) => m.id) },
        titleSlug: { in: slugs },
      },
    });
    const countBy = new Map<string, number>();
    for (const s of solved)
      countBy.set(s.friendId, (countBy.get(s.friendId) ?? 0) + 1);

    const lagging = members.filter((m) => (countBy.get(m.id) ?? 0) < slugs.length);
    if (lagging.length === 0) continue;
    if (!(await claim(today, `plan-due:${section.id}`))) continue;

    const dueStr = dayKeyToStr(section.dueDate!);
    const when = dueStr === today ? "due **today**" : "due tomorrow";
    const lines = members
      .map((m) => {
        const n = countBy.get(m.id) ?? 0;
        return n >= slugs.length
          ? `✅ ${m.name}  ${n}/${slugs.length}`
          : `📖 ${m.name}  ${n}/${slugs.length}`;
      })
      .join("\n");
    const mentions = lagging
      .map((m) => m.discordId)
      .filter((id): id is string => Boolean(id))
      .map((id) => `<@${id}>`)
      .join(" ");

    await postToWebhooks(
      [
        `### 📚 ${section.plan.name} — ${section.title} is ${when} (${formatDateLabel(section.dueDate!)})`,
        lines,
        mentions,
      ]
        .filter(Boolean)
        .join("\n"),
    );
  }
}
