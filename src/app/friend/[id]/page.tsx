import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/db";
import {
  computeFriendStats,
  currentPause,
  friendTimezone,
  pausedDates,
  MAX_DAYS_OFF_PER_MONTH,
} from "@/lib/scoring";
import {
  todayInTimezone,
  formatDateLabel,
  dayKeyToStr,
  isDayKey,
  deadlineFor,
  addMonths,
  daysInMonth,
  isMonthStr,
  monthOf,
  localTimeLabel,
  utcOffsetLabel,
} from "@/lib/date";
import {
  DAILY_GOAL_POINTS,
  DEBT_PER_MISSED_DAY,
  leetcodeProblemUrl,
  slugToTitle,
} from "@/lib/leetcode";
import {
  markDebtPaid,
  addDayOff,
  removeDayOff,
  pauseBet,
  updatePause,
  resumeBet,
} from "@/lib/actions";
import { StreakFlame } from "@/components/StreakFlame";
import { Countdown } from "@/components/Countdown";
import {
  ProgressCalendar,
  type CalendarDay,
} from "@/components/ProgressCalendar";
import { WeekProgress } from "@/components/StudyTodo";
import { loadPlan, pct } from "@/lib/plans";

export const dynamic = "force-dynamic";

const DAYS_PER_PAGE = 7;

const DIFFICULTY_TAG_CLASSES: Record<string, string> = {
  Easy: "border-legend/40 bg-legend-dim text-legend",
  Medium: "border-medium/40 bg-medium-dim text-medium",
  Hard: "border-bounty/40 bg-bounty-dim text-bounty",
};

export default async function FriendPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const { id } = await params;
  const {
    page: pageParam,
    month: monthParam,
    notice: noticeParam,
  } = await searchParams;
  const first = (v: string | string[] | undefined) =>
    Array.isArray(v) ? v[0] : v;

  const friend = await prisma.friend.findUnique({
    where: { id },
    include: {
      results: { orderBy: { date: "desc" } },
      daysOff: { orderBy: { date: "asc" } },
      pauses: { orderBy: { startDate: "asc" } },
      studyPlans: { select: { planId: true } },
    },
  });

  if (!friend) notFound();

  // Everything on this page is in the friend's own timezone.
  const tz = friendTimezone(friend);
  const todayStr = todayInTimezone(tz);
  const daysOffMap = new Map(
    friend.daysOff.map((d) => [dayKeyToStr(d.date), d.reason]),
  );
  const daysOff = new Set(daysOffMap.keys());
  const paused = pausedDates(friend.pauses, todayStr);
  const pausedToday = paused.has(todayStr);
  const pause = currentPause(friend.pauses, todayStr);
  const pauseStarted = pause ? dayKeyToStr(pause.startDate) <= todayStr : false;
  // Days off and paused days are both excused: no $, streak kept.
  const excused = new Set([...daysOff, ...paused]);

  // Days up to today only, and only proper day keys (see isDayKey).
  const results = friend.results.filter(
    (r) => isDayKey(r.date) && dayKeyToStr(r.date) <= todayStr,
  );
  const stats = computeFriendStats(results, todayStr, excused);
  const { owed, currentStreak } = stats;
  const doneToday = stats.todayResult?.metGoal ?? false;

  const allSlugs = results.flatMap((r) => r.problemSlugs);
  const allDifficulties = await prisma.problemCache.findMany({
    where: { titleSlug: { in: [...new Set(allSlugs)] } },
  });
  const difficultyBySlug = new Map(
    allDifficulties.map((p) => [p.titleSlug, p.difficulty]),
  );
  const byDifficulty = { Easy: 0, Medium: 0, Hard: 0 } as Record<
    string,
    number
  >;
  for (const slug of allSlugs) {
    const d = difficultyBySlug.get(slug);
    if (d) byDifficulty[d] = (byDifficulty[d] ?? 0) + 1;
  }
  const hitRate = stats.daysCounted
    ? Math.round((stats.daysMet / stats.daysCounted) * 100)
    : null;

  // Calendar month
  const currentMonth = monthOf(todayStr);
  const requestedMonth = first(monthParam);
  const monthStr =
    isMonthStr(requestedMonth) && requestedMonth <= currentMonth
      ? requestedMonth
      : currentMonth;
  const calendarDays = new Map<string, CalendarDay>(
    results.map((r) => [dayKeyToStr(r.date), r]),
  );
  // Show upcoming paused days in the viewed month too.
  const calendarPaused = pausedDates(
    friend.pauses,
    daysInMonth(monthStr).at(-1)!,
  );

  // Study plan progress
  const plans = (
    await Promise.all(friend.studyPlans.map(({ planId }) => loadPlan(planId)))
  ).flatMap((loaded) => {
    const mine = loaded?.members.find((m) => m.friend.id === friend.id);
    if (!loaded || !mine) return [];
    const week = loaded.current
      ? mine.sections.get(loaded.current.id)
      : undefined;
    return [
      {
        id: loaded.plan.id,
        name: loaded.plan.name,
        weekTitle: loaded.current?.title ?? null,
        week,
        overall: mine.overall,
        overdueWeeks: mine.overdueWeeks,
      },
    ];
  });

  const upcomingDaysOff = friend.daysOff.filter(
    (d) => dayKeyToStr(d.date) >= todayStr,
  );
  const notice = first(noticeParam);

  const pageNum = Number(first(pageParam));
  const href = (next: { month?: string; page?: number }) => {
    const q = new URLSearchParams();
    const m = next.month ?? (monthStr !== currentMonth ? monthStr : undefined);
    const p =
      next.page ??
      (Number.isInteger(pageNum) && pageNum > 1 ? pageNum : undefined);
    if (m && m !== currentMonth) q.set("month", m);
    if (p && p > 1) q.set("page", String(p));
    const qs = q.toString();
    return qs ? `?${qs}` : `/friend/${friend.id}`;
  };

  const totalPages = Math.max(1, Math.ceil(results.length / DAYS_PER_PAGE));
  const page = Number.isInteger(pageNum)
    ? Math.min(Math.max(pageNum, 1), totalPages)
    : 1;
  const pageResults = results.slice(
    (page - 1) * DAYS_PER_PAGE,
    page * DAYS_PER_PAGE,
  );

  return (
    <main className="relative z-10 mx-auto w-full max-w-2xl flex-1 px-5 py-14 sm:py-20">
      <Link
        href="/"
        className="rise-in inline-block font-mono text-xs tracking-widest text-text-muted uppercase transition-colors hover:text-legend"
      >
        ◂ back to standings
      </Link>

      <div
        className="rise-in mt-5 mb-10 flex items-end justify-between gap-4"
        style={{ animationDelay: "60ms" }}
      >
        <div>
          <h1 className="flex items-center gap-2.5 font-display text-3xl font-bold uppercase tracking-tight text-text-primary">
            {friend.name}
            {currentStreak >= 2 && <StreakFlame streak={currentStreak} />}
          </h1>
          <p className="mt-1 font-mono text-xs text-text-faint">
            @{friend.leetcodeUsername}
          </p>
          <p className="mt-1 font-mono text-xs text-text-muted">
            {tz.replaceAll("_", " ")} ({utcOffsetLabel(tz)}) ·{" "}
            {localTimeLabel(tz)} local
            {friend.inDailyChallenge &&
              !doneToday &&
              !daysOff.has(todayStr) &&
              !pausedToday && (
                <>
                  {" · "}
                  <Countdown
                    deadline={deadlineFor(todayStr, tz).toISOString()}
                  />
                </>
              )}
          </p>
          {!friend.inDailyChallenge && (
            <p className="mt-1 font-mono text-[10px] tracking-widest text-text-faint uppercase">
              not in the daily $ challenge
            </p>
          )}
          {friend.inDailyChallenge && pausedToday && pause && (
            <p className="mt-1 font-mono text-xs text-rest">
              ⏸ bet paused
              {pause.endDate ? ` till ${formatDateLabel(pause.endDate)}` : ""}
              {pause.reason && ` — ${pause.reason}`}
            </p>
          )}
        </div>
        <div className="flex gap-3">
          <div className="border border-border bg-surface px-4 py-2.5 text-right">
            <p className="font-mono text-[10px] tracking-widest text-text-muted uppercase">
              Total owed
            </p>
            <p
              className={`font-display text-2xl font-bold ${
                owed > 0 ? "text-bounty" : "text-legend"
              }`}
            >
              ${owed}
            </p>
          </div>
        </div>
      </div>

      {notice && (
        <p className="mb-6 border border-pending/40 bg-pending-dim px-4 py-2.5 font-mono text-xs text-pending">
          {notice}
        </p>
      )}

      <dl
        className="rise-in mb-6 grid grid-cols-2 gap-2 sm:grid-cols-4"
        style={{ animationDelay: "90ms" }}
      >
        <StatTile label="Current streak" value={`${currentStreak}d`} />
        <StatTile label="Longest streak" value={`${stats.longestStreak}d`} />
        <StatTile
          label="Solved"
          value={String(allSlugs.length)}
          sub={
            <>
              <span className="text-legend">{byDifficulty.Easy}E</span>{" "}
              <span className="text-medium">{byDifficulty.Medium}M</span>{" "}
              <span className="text-bounty">{byDifficulty.Hard}H</span>
            </>
          }
        />
        <StatTile
          label="Goal hit rate"
          value={hitRate === null ? "—" : `${hitRate}%`}
          sub={`${stats.daysMet}/${stats.daysCounted} days`}
        />
      </dl>

      <div className="rise-in mb-6" style={{ animationDelay: "110ms" }}>
        <ProgressCalendar
          monthStr={monthStr}
          todayStr={todayStr}
          days={calendarDays}
          daysOff={daysOffMap}
          paused={calendarPaused}
          difficultyBySlug={difficultyBySlug}
          prevHref={href({ month: addMonths(monthStr, -1), page: 1 })}
          nextHref={
            monthStr < currentMonth
              ? href({ month: addMonths(monthStr, 1), page: 1 })
              : null
          }
          maxDaysOff={MAX_DAYS_OFF_PER_MONTH}
        />
      </div>

      {plans.length > 0 && (
        <section className="mb-6 border border-border bg-surface p-4">
          <h2 className="mb-3 font-display text-sm font-semibold tracking-[0.2em] text-text-muted uppercase">
            Study plans
          </h2>
          <ul className="flex flex-col gap-3">
            {plans.map((p) => (
              <li key={p.id}>
                <Link
                  href={`/plans/${p.id}?as=${friend.id}`}
                  className="flex items-baseline justify-between gap-3 font-mono text-xs text-text-primary hover:text-legend"
                >
                  <span>{p.name}</span>
                  <span className="text-text-muted">
                    overall {pct(p.overall.done, p.overall.total)}%
                    {p.overdueWeeks > 0 && (
                      <span className="text-bounty">
                        {" "}
                        · {p.overdueWeeks} behind
                      </span>
                    )}
                  </span>
                </Link>
                {p.week && p.weekTitle && (
                  <div className="mt-1.5">
                    <p className="font-mono text-[10px] text-text-faint">
                      {p.weekTitle}
                    </p>
                    <WeekProgress
                      done={p.week.done}
                      total={p.week.total}
                      className="mt-1"
                    />
                  </div>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      {friend.inDailyChallenge && (
        <details
          className={`group border border-border bg-surface ${
            MAX_DAYS_OFF_PER_MONTH > 0 ? "mb-3" : "mb-8"
          }`}
          open={Boolean(pause)}
        >
          <summary className="cursor-pointer list-none px-4 py-3 font-display text-sm font-semibold tracking-[0.2em] text-text-muted uppercase transition-colors hover:text-rest">
            <span className="mr-1.5 inline-block transition-transform group-open:rotate-90">
              ▸
            </span>
            Pause the bet
            <span className="ml-2 font-mono text-[10px] tracking-normal normal-case text-text-faint">
              no ${DEBT_PER_MISSED_DAY} · no countdown · solves still tracked ·
              streak kept
            </span>
          </summary>
          <div className="border-t border-border px-4 py-4">
            {pause ? (
              <div className="flex flex-col gap-3">
                <p className="font-mono text-xs text-text-muted">
                  <span className="text-rest">
                    {pauseStarted ? "Paused" : "Pausing"}{" "}
                    {formatDateLabel(pause.startDate)} →{" "}
                    {pause.endDate
                      ? formatDateLabel(pause.endDate)
                      : "until you resume"}
                  </span>
                  {pause.reason && ` — ${pause.reason}`}
                </p>
                <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
                  <form
                    action={async (formData: FormData) => {
                      "use server";
                      await updatePause(friend.id, pause.id, formData);
                    }}
                    className="flex flex-1 flex-col gap-2 sm:flex-row sm:items-end"
                  >
                    <label className="flex flex-col gap-1 font-mono text-[10px] tracking-widest text-text-muted uppercase">
                      Until (blank = until you resume)
                      <input
                        type="date"
                        name="end"
                        min={
                          pauseStarted ? todayStr : dayKeyToStr(pause.startDate)
                        }
                        defaultValue={
                          pause.endDate ? dayKeyToStr(pause.endDate) : ""
                        }
                        className="border border-border bg-bg px-2 py-1.5 font-mono text-xs text-text-primary outline-none focus:border-rest"
                      />
                    </label>
                    <label className="flex flex-1 flex-col gap-1 font-mono text-[10px] tracking-widest text-text-muted uppercase">
                      Reason (optional)
                      <input
                        name="reason"
                        maxLength={120}
                        defaultValue={pause.reason ?? ""}
                        placeholder="Exams, travelling…"
                        className="border border-border bg-bg px-2 py-1.5 font-mono text-xs text-text-primary outline-none placeholder:text-text-faint focus:border-rest"
                      />
                    </label>
                    <button
                      type="submit"
                      className="cursor-pointer border border-rest/40 bg-rest-dim px-4 py-1.5 font-mono text-[10px] font-bold tracking-widest text-rest uppercase"
                    >
                      save
                    </button>
                  </form>
                  <form
                    action={async () => {
                      "use server";
                      await resumeBet(friend.id, pause.id);
                    }}
                  >
                    <button
                      type="submit"
                      title={
                        pauseStarted
                          ? "Today stays paused; the bet is back on from tomorrow"
                          : "Cancel this pause before it starts"
                      }
                      className="cursor-pointer border border-border-strong px-4 py-1.5 font-mono text-[10px] font-bold tracking-widest text-text-muted uppercase transition-colors hover:text-legend"
                    >
                      {pauseStarted ? "resume from tomorrow" : "cancel pause"}
                    </button>
                  </form>
                </div>
              </div>
            ) : (
              <form
                action={async (formData: FormData) => {
                  "use server";
                  await pauseBet(friend.id, formData);
                }}
                className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-end"
              >
                <label className="flex flex-col gap-1 font-mono text-[10px] tracking-widest text-text-muted uppercase">
                  From
                  <input
                    type="date"
                    name="start"
                    required
                    min={todayStr}
                    defaultValue={todayStr}
                    className="border border-border bg-bg px-2 py-1.5 font-mono text-xs text-text-primary outline-none focus:border-rest"
                  />
                </label>
                <label className="flex flex-col gap-1 font-mono text-[10px] tracking-widest text-text-muted uppercase">
                  Until (optional)
                  <input
                    type="date"
                    name="end"
                    min={todayStr}
                    className="border border-border bg-bg px-2 py-1.5 font-mono text-xs text-text-primary outline-none focus:border-rest"
                  />
                </label>
                <label className="flex flex-1 flex-col gap-1 font-mono text-[10px] tracking-widest text-text-muted uppercase">
                  Reason (optional)
                  <input
                    name="reason"
                    maxLength={120}
                    placeholder="RSP, exams, travelling…"
                    className="border border-border bg-bg px-2 py-1.5 font-mono text-xs text-text-primary outline-none placeholder:text-text-faint focus:border-rest"
                  />
                </label>
                <button
                  type="submit"
                  className="cursor-pointer border border-rest/40 bg-rest-dim px-4 py-1.5 font-mono text-[10px] font-bold tracking-widest text-rest uppercase"
                >
                  pause
                </button>
              </form>
            )}
            <p className="mt-3 font-mono text-[10px] text-text-faint">
              Leave &quot;until&quot; blank to resume by hand. Paused days
              can&apos;t be undone once they&apos;ve passed.
            </p>
          </div>
        </details>
      )}

      {friend.inDailyChallenge && MAX_DAYS_OFF_PER_MONTH > 0 && (
        <details className="group mb-8 border border-border bg-surface">
          <summary className="cursor-pointer list-none px-4 py-3 font-display text-sm font-semibold tracking-[0.2em] text-text-muted uppercase transition-colors hover:text-rest">
            <span className="mr-1.5 inline-block transition-transform group-open:rotate-90">
              ▸
            </span>
            Days off
            <span className="ml-2 font-mono text-[10px] tracking-normal normal-case text-text-faint">
              {MAX_DAYS_OFF_PER_MONTH} per month · no ${DEBT_PER_MISSED_DAY},
              streak kept
            </span>
          </summary>
          <div className="border-t border-border px-4 py-4">
            <form
              action={async (formData: FormData) => {
                "use server";
                await addDayOff(friend.id, formData);
              }}
              className="flex flex-col gap-2 sm:flex-row sm:items-end"
            >
              <label className="flex flex-col gap-1 font-mono text-[10px] tracking-widest text-text-muted uppercase">
                Date
                <input
                  type="date"
                  name="date"
                  required
                  min={todayStr}
                  defaultValue={todayStr}
                  className="border border-border bg-bg px-2 py-1.5 font-mono text-xs text-text-primary outline-none focus:border-rest"
                />
              </label>
              <label className="flex flex-1 flex-col gap-1 font-mono text-[10px] tracking-widest text-text-muted uppercase">
                Reason (optional)
                <input
                  name="reason"
                  maxLength={120}
                  placeholder="exam, travelling, sick…"
                  className="border border-border bg-bg px-2 py-1.5 font-mono text-xs text-text-primary outline-none placeholder:text-text-faint focus:border-rest"
                />
              </label>
              <button
                type="submit"
                className="cursor-pointer border border-rest/40 bg-rest-dim px-4 py-1.5 font-mono text-[10px] font-bold tracking-widest text-rest uppercase"
              >
                take day off
              </button>
            </form>
            {upcomingDaysOff.length > 0 && (
              <ul className="mt-3 flex flex-col gap-1.5">
                {upcomingDaysOff.map((d) => {
                  const ds = dayKeyToStr(d.date);
                  return (
                    <li
                      key={ds}
                      className="flex items-center justify-between font-mono text-xs text-text-muted"
                    >
                      <span>
                        <span className="text-rest">
                          {formatDateLabel(d.date)}
                        </span>
                        {d.reason && ` — ${d.reason}`}
                      </span>
                      <form
                        action={async () => {
                          "use server";
                          await removeDayOff(friend.id, ds);
                        }}
                      >
                        <button
                          type="submit"
                          className="cursor-pointer text-[10px] tracking-widest text-text-faint uppercase hover:text-bounty"
                        >
                          cancel
                        </button>
                      </form>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </details>
      )}

      <h2 className="mb-3 font-display text-sm font-semibold tracking-[0.25em] text-text-muted uppercase">
        Day log
      </h2>

      {results.length === 0 ? (
        <p
          className="rise-in font-mono text-sm text-text-muted"
          style={{ animationDelay: "120ms" }}
        >
          <span className="blink-cursor text-legend">
            &gt; no synced days yet
          </span>
          <br />
          Hit &quot;Sync now&quot; on the dashboard.
        </p>
      ) : (
        <ul className="flex flex-col gap-2.5">
          {pageResults.map((result, i) => {
            const resultDay = dayKeyToStr(result.date);
            const isToday = resultDay === todayStr;
            const isOff = daysOff.has(resultDay);
            const isPaused = paused.has(resultDay);
            return (
              <li
                key={result.id}
                className="rise-in flex items-start justify-between gap-4 border border-border bg-surface px-4 py-3.5"
                style={{ animationDelay: `${120 + i * 50}ms` }}
              >
                <div className="min-w-0 flex-1">
                  <p className="font-display text-sm font-semibold text-text-primary">
                    {formatDateLabel(result.date)}
                  </p>
                  <p className="font-mono text-xs text-text-faint">
                    {result.pointsEarned} pt
                    {result.pointsEarned === 1 ? "" : "s"}
                  </p>

                  {result.problemSlugs.length > 0 && (
                    <details className="group mt-1.5">
                      <summary className="cursor-pointer list-none font-mono text-xs text-text-muted transition-colors hover:text-legend">
                        <span className="mr-1 inline-block transition-transform duration-200 group-open:rotate-90">
                          ▸
                        </span>
                        {result.problemSlugs.length} problem
                        {result.problemSlugs.length === 1 ? "" : "s"}
                      </summary>
                      <ul className="mt-2 flex flex-col gap-1.5 border-l border-border pl-3">
                        {result.problemSlugs.map((slug: string) => {
                          const difficulty = difficultyBySlug.get(slug);
                          return (
                            <li key={slug} className="flex items-center gap-2">
                              {difficulty && (
                                <span
                                  className={`border px-1.5 py-px font-mono text-[9px] font-bold tracking-widest uppercase ${DIFFICULTY_TAG_CLASSES[difficulty] ?? ""}`}
                                >
                                  {difficulty}
                                </span>
                              )}
                              <a
                                href={leetcodeProblemUrl(slug)}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="font-mono text-xs text-legend underline-offset-2 hover:underline"
                              >
                                {slugToTitle(slug)} ↗
                              </a>
                            </li>
                          );
                        })}
                      </ul>
                    </details>
                  )}
                </div>
                <div className="flex shrink-0 items-center gap-3">
                  {result.metGoal ? (
                    <span className="border border-legend/40 bg-legend-dim px-2 py-1 font-mono text-[10px] font-bold tracking-widest text-legend uppercase">
                      done
                    </span>
                  ) : isOff ? (
                    <span className="border border-rest/40 bg-rest-dim px-2 py-1 font-mono text-[10px] font-bold tracking-widest text-rest uppercase">
                      day off
                    </span>
                  ) : isPaused ? (
                    <span className="border border-dashed border-rest/40 bg-rest-dim px-2 py-1 font-mono text-[10px] font-bold tracking-widest text-rest uppercase">
                      paused
                    </span>
                  ) : isToday ? (
                    <span className="pulse-pending border border-pending/40 bg-pending-dim px-2 py-1 font-mono text-[10px] font-bold tracking-widest text-pending uppercase">
                      in progress
                    </span>
                  ) : !result.inChallenge ? (
                    <span className="border border-border px-2 py-1 font-mono text-[10px] font-bold tracking-widest text-text-faint uppercase">
                      tracked
                    </span>
                  ) : (
                    <>
                      <span className="border border-bounty/40 bg-bounty-dim px-2 py-1 font-mono text-[10px] font-bold tracking-widest text-bounty uppercase">
                        missed
                      </span>
                      <form
                        action={async () => {
                          "use server";
                          await markDebtPaid(result.id, !result.debtPaid);
                        }}
                      >
                        <button
                          type="submit"
                          className={`font-mono text-[10px] font-bold tracking-widest uppercase underline-offset-4 hover:underline ${
                            result.debtPaid
                              ? "text-text-faint"
                              : "text-text-primary"
                          }`}
                        >
                          {result.debtPaid
                            ? "paid ✓ (undo)"
                            : `mark $${DEBT_PER_MISSED_DAY} paid`}
                        </button>
                      </form>
                    </>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {totalPages > 1 && (
        <nav
          aria-label="Day log pages"
          className="mt-5 flex items-center justify-end gap-1.5"
        >
          {page > 1 && (
            <Link
              href={href({ page: page - 1 })}
              aria-label="Previous page"
              className="border border-border bg-surface px-2.5 py-1 font-mono text-xs text-text-muted transition-colors hover:border-border-strong hover:text-legend"
            >
              ◂
            </Link>
          )}
          {Array.from({ length: totalPages }, (_, i) => i + 1).map((n) =>
            n === page ? (
              <span
                key={n}
                aria-current="page"
                className="border border-legend/40 bg-legend-dim px-2.5 py-1 font-mono text-xs font-bold text-legend"
              >
                {n}
              </span>
            ) : (
              <Link
                key={n}
                href={href({ page: n })}
                className="border border-border bg-surface px-2.5 py-1 font-mono text-xs text-text-muted transition-colors hover:border-border-strong hover:text-legend"
              >
                {n}
              </Link>
            ),
          )}
          {page < totalPages && (
            <Link
              href={href({ page: page + 1 })}
              aria-label="Next page"
              className="border border-border bg-surface px-2.5 py-1 font-mono text-xs text-text-muted transition-colors hover:border-border-strong hover:text-legend"
            >
              ▸
            </Link>
          )}
        </nav>
      )}

      <p className="mt-8 font-mono text-xs text-text-faint">
        Goal is {DAILY_GOAL_POINTS}+ points/day (easy=1, medium=2, hard=3).
      </p>
    </main>
  );
}

function StatTile({
  label,
  value,
  sub,
}: {
  label: string;
  value: string;
  sub?: React.ReactNode;
}) {
  return (
    <div className="border border-border bg-surface px-3 py-2.5">
      <dt className="font-mono text-[9px] tracking-widest text-text-muted uppercase">
        {label}
      </dt>
      <dd className="font-display text-xl font-bold text-text-primary">
        {value}
      </dd>
      {sub && <dd className="font-mono text-[10px] text-text-faint">{sub}</dd>}
    </div>
  );
}
