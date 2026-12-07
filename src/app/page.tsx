import Link from "next/link";
import { prisma } from "@/lib/db";
import {
  GROUP_TIMEZONE,
  computeFriendStats,
  currentPause,
  friendTimezone,
  pausedDates,
} from "@/lib/scoring";
import {
  todayInTimezone,
  dayKeyToStr,
  deadlineFor,
  formatDateLabel,
  localTimeLabel,
} from "@/lib/date";
import { DAILY_GOAL_POINTS, DEBT_PER_MISSED_DAY } from "@/lib/leetcode";
import { triggerSyncNow } from "@/lib/actions";
import { StreakFlame } from "@/components/StreakFlame";
import { Countdown } from "@/components/Countdown";
import { WeekProgress } from "@/components/StudyTodo";
import { dueLabel, loadPlan, pct, weekRangeLabel } from "@/lib/plans";

export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  const groupToday = todayInTimezone(GROUP_TIMEZONE);

  const friendsRaw = await prisma.friend.findMany({
    include: {
      results: { orderBy: { date: "desc" } },
      daysOff: true,
      pauses: true,
    },
    orderBy: { name: "asc" },
  });

  const spectators = friendsRaw.filter((f) => !f.inDailyChallenge);

  // Study plans with a week in progress (or coming up), newest first.
  const planIds = await prisma.studyPlan.findMany({
    orderBy: { createdAt: "desc" },
    select: { id: true },
    take: 3,
  });
  const plans = (await Promise.all(planIds.map((p) => loadPlan(p.id)))).filter(
    (p) => p !== null && p.current !== null && p.members.length > 0,
  ) as NonNullable<Awaited<ReturnType<typeof loadPlan>>>[];
  const board = friendsRaw
    .filter((f) => f.inDailyChallenge)
    .map((friend) => {
      // Everyone's "today" and deadline are in their own timezone.
      const tz = friendTimezone(friend);
      const todayStr = todayInTimezone(tz);
      const daysOff = new Set(friend.daysOff.map((d) => dayKeyToStr(d.date)));
      const paused = pausedDates(friend.pauses, todayStr);
      // Days off and paused days are both excused: no $, streak kept.
      const excused = new Set([...daysOff, ...paused]);
      return {
        friend,
        tz,
        todayStr,
        offToday: daysOff.has(todayStr),
        pausedToday: paused.has(todayStr),
        pause: currentPause(friend.pauses, todayStr),
        deadline: deadlineFor(todayStr, tz).toISOString(),
        ...computeFriendStats(friend.results, todayStr, excused),
      };
    })
    .sort(
      (a, b) =>
        (b.todayResult?.pointsEarned ?? -1) -
        (a.todayResult?.pointsEarned ?? -1),
    );

  return (
    <main className="relative z-10 mx-auto w-full max-w-3xl flex-1 px-5 py-14 sm:py-20">
      <header className="mb-10 flex flex-col gap-6 sm:flex-row sm:items-end sm:justify-between">
        <div className="rise-in">
          <p className="font-mono text-xs tracking-[0.3em] text-legend uppercase">
            {"// the deal"}
          </p>
          <h1 className="title-flicker mt-2 font-display text-4xl font-bold uppercase tracking-tight text-text-primary sm:text-5xl">
            Leetcode{" "}
            <span className="bg-linear-to-r from-legend to-pending bg-clip-text text-transparent">
              Legends
            </span>
          </h1>
          <p className="mt-3 max-w-md font-mono text-sm text-text-muted">
            {DAILY_GOAL_POINTS}+ points a day or it&apos;s $
            {DEBT_PER_MISSED_DAY} to the group. Auto-verified against LeetCode
            no excuses, no honor system.
          </p>
        </div>
        <nav
          className="rise-in flex shrink-0 flex-col gap-1.5 self-start font-mono text-xs tracking-widest text-text-muted uppercase sm:items-end sm:self-end"
          style={{ animationDelay: "80ms" }}
        >
          <Link href="/plans" className="transition-colors hover:text-legend">
            [ study plans ]
          </Link>
          <Link href="/manage" className="transition-colors hover:text-legend">
            [ manage roster ]
          </Link>
        </nav>
      </header>

      <form
        action={triggerSyncNow}
        className="rise-in mb-8"
        style={{ animationDelay: "120ms" }}
      >
        <button
          type="submit"
          className="cursor-pointer group relative overflow-hidden border border-border-strong bg-surface px-5 py-2.5 font-mono text-xs font-bold tracking-[0.2em] text-legend uppercase transition-all hover:bg-legend-dim hover:shadow-[0_0_20px_rgba(93,255,160,0.25)]"
        >
          <span className="relative z-10">▸ sync now</span>
        </button>
      </form>

      <div
        className="rise-in mb-3 flex items-baseline justify-between"
        style={{ animationDelay: "160ms" }}
      >
        <h2 className="font-display text-sm font-semibold tracking-[0.25em] text-text-muted uppercase">
          Today&apos;s Standings
        </h2>
        <span
          className="font-mono text-xs text-text-faint"
          title="Each person's day ends at midnight in their own timezone"
        >
          {groupToday} · deadline = local 12am
        </span>
      </div>

      {board.length === 0 ? (
        <p
          className="rise-in border border-dashed border-border bg-surface/50 p-8 font-mono text-sm text-text-muted"
          style={{ animationDelay: "200ms" }}
        >
          <span className="blink-cursor text-legend">&gt; no legends yet</span>
          <br />
          <Link
            href="/manage"
            className="mt-2 inline-block text-legend underline underline-offset-4"
          >
            recruit the group
          </Link>
        </p>
      ) : (
        <ul className="flex flex-col gap-2.5">
          {board.map(
            (
              {
                friend,
                tz,
                todayStr,
                offToday,
                pausedToday,
                pause,
                deadline,
                todayResult,
                owed,
                currentStreak,
              },
              i,
            ) => {
              let statusLabel: string;
              let statusClass: string;
              let animatePending = false;
              const showCountdown =
                !todayResult?.metGoal && !offToday && !pausedToday;
              if (todayResult?.metGoal) {
                statusLabel = "done";
                statusClass = "border-legend/40 bg-legend-dim text-legend";
              } else if (offToday) {
                statusLabel = "day off";
                statusClass = "border-rest/40 bg-rest-dim text-rest";
              } else if (pausedToday) {
                statusLabel = "paused";
                statusClass = "border-rest/40 bg-rest-dim text-rest";
              } else if (!todayResult) {
                statusLabel = "awaiting sync";
                statusClass = "border-border text-text-faint";
              } else {
                statusLabel = "in progress";
                statusClass = "border-pending/40 bg-pending-dim text-pending";
                animatePending = true;
              }

              return (
                <li
                  key={friend.id}
                  className="rise-in"
                  style={{ animationDelay: `${200 + i * 70}ms` }}
                >
                  <Link
                    href={`/friend/${friend.id}`}
                    className="group flex items-center gap-4 border border-border bg-surface px-4 py-3.5 transition-all hover:border-border-strong hover:bg-surface-hover"
                  >
                    <span
                      className={`hex-badge flex h-9 w-9 shrink-0 items-center justify-center font-display text-sm font-bold ${
                        i === 0
                          ? "bg-pending text-bg"
                          : "bg-white/10 text-text-muted"
                      }`}
                    >
                      {i + 1}
                    </span>

                    <div className="min-w-0 flex-1">
                      <p className="flex items-center gap-2 truncate font-display text-base font-semibold text-text-primary">
                        {friend.name}
                        {currentStreak >= 2 && (
                          <StreakFlame streak={currentStreak} />
                        )}
                      </p>
                      <p className="truncate font-mono text-xs text-text-faint">
                        @{friend.leetcodeUsername}
                        {tz !== GROUP_TIMEZONE && (
                          <span title={tz}>
                            {" "}
                            · {localTimeLabel(tz)}{" "}
                            {tz.split("/").pop()?.replaceAll("_", " ")}
                            {todayStr !== groupToday &&
                              ` (${todayStr.slice(5)})`}
                          </span>
                        )}
                      </p>
                      {showCountdown && (
                        <p className="font-mono text-[11px] text-text-muted">
                          <Countdown deadline={deadline} />
                        </p>
                      )}
                      {pausedToday && pause && (
                        <p className="font-mono text-[11px] text-rest">
                          ⏸ bet paused
                          {pause.endDate
                            ? ` till ${formatDateLabel(pause.endDate)}`
                            : ""}
                        </p>
                      )}
                    </div>

                    <div className="flex shrink-0 items-center gap-3">
                      {owed > 0 && (
                        <span className="border border-bounty/40 bg-bounty-dim px-2 py-1 font-mono text-xs font-bold tracking-wide text-bounty">
                          owes ${owed}
                        </span>
                      )}
                      <div className="text-right">
                        <span
                          className={`inline-block border px-2 py-1 font-mono text-[10px] font-bold tracking-widest uppercase ${statusClass} ${
                            animatePending ? "pulse-pending" : ""
                          }`}
                        >
                          {statusLabel}
                        </span>
                        <p className="mt-1 font-mono text-xs text-text-muted">
                          {todayResult ? `${todayResult.pointsEarned} pt` : "—"}
                          {todayResult && todayResult.pointsEarned !== 1
                            ? "s"
                            : ""}
                        </p>
                      </div>
                    </div>
                  </Link>
                </li>
              );
            },
          )}
        </ul>
      )}

      {plans.map(({ plan, members, current, meta }) => {
        const week = current!;
        const wm = meta.get(week.id)!;
        const due = wm.dueStr ? dueLabel(wm.dueStr, groupToday) : null;
        const rows = [...members].sort((a, b) => {
          const pa = a.sections.get(week.id)!;
          const pb = b.sections.get(week.id)!;
          return (
            pct(pb.done, pb.total) - pct(pa.done, pa.total) ||
            a.friend.name.localeCompare(b.friend.name)
          );
        });
        return (
          <section
            key={plan.id}
            className="rise-in mt-10"
            style={{ animationDelay: "300ms" }}
          >
            <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="font-display text-sm font-semibold tracking-[0.25em] text-text-muted uppercase">
                <Link href={`/plans/${plan.id}`} className="hover:text-legend">
                  {plan.name}
                </Link>
              </h2>
              <span className="font-mono text-xs text-text-faint">
                {wm.status === "upcoming" ? "next" : "this week"}: {week.title}{" "}
                · {weekRangeLabel(wm)}
                {due && (
                  <>
                    {" · "}
                    <span className={due.className}>{due.text}</span>
                  </>
                )}
              </span>
            </div>
            <ul className="flex flex-col gap-1.5 border border-border bg-surface px-4 py-3">
              {rows.map((m) => {
                const wk = m.sections.get(week.id)!;
                return (
                  <li
                    key={m.friend.id}
                    className="grid grid-cols-[6.5rem_1fr_auto] items-center gap-3 sm:grid-cols-[9rem_1fr_8rem]"
                  >
                    <Link
                      href={`/plans/${plan.id}?as=${m.friend.id}`}
                      className="truncate font-display text-sm font-semibold text-text-primary hover:text-legend"
                      title={`${m.friend.name}'s to-do list`}
                    >
                      {m.friend.name}
                    </Link>
                    <WeekProgress done={wk.done} total={wk.total} />
                    <span className="text-right font-mono text-[10px] text-text-faint">
                      overall {pct(m.overall.done, m.overall.total)}%
                      {m.overdueWeeks > 0 && (
                        <span className="text-bounty">
                          {" "}
                          · {m.overdueWeeks} behind
                        </span>
                      )}
                    </span>
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}

      {spectators.length > 0 && (
        <p className="mt-6 font-mono text-xs text-text-faint">
          Also tracking (not in the daily challenge):{" "}
          {spectators.map((f, i) => (
            <span key={f.id}>
              {i > 0 && ", "}
              <Link
                href={`/friend/${f.id}`}
                className="text-text-muted underline-offset-4 hover:text-legend hover:underline"
              >
                {f.name}
              </Link>
            </span>
          ))}
        </p>
      )}
    </main>
  );
}
