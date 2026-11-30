import Link from "next/link";
import { prisma } from "@/lib/db";
import { createPlan } from "@/lib/plan-actions";
import { ProgressBar } from "@/components/ProgressBar";
import { GROUP_TIMEZONE } from "@/lib/scoring";
import { dayKeyToStr, formatDateLabel, todayInTimezone } from "@/lib/date";

export const dynamic = "force-dynamic";

export default async function PlansPage() {
  const plans = await prisma.studyPlan.findMany({
    orderBy: { createdAt: "desc" },
    include: {
      sections: { orderBy: { position: "asc" }, include: { problems: true } },
      members: true,
    },
  });

  const allMemberIds = [...new Set(plans.flatMap((p) => p.members.map((m) => m.friendId)))];
  const allSlugs = [
    ...new Set(
      plans.flatMap((p) => p.sections.flatMap((s) => s.problems.map((x) => x.titleSlug))),
    ),
  ];
  const solved = await prisma.solvedProblem.findMany({
    where: { friendId: { in: allMemberIds }, titleSlug: { in: allSlugs } },
    select: { friendId: true, titleSlug: true },
  });
  const solvedKey = new Set(solved.map((s) => `${s.friendId}:${s.titleSlug}`));
  const today = todayInTimezone(GROUP_TIMEZONE);

  return (
    <main className="relative z-10 mx-auto w-full max-w-3xl flex-1 px-5 py-14 sm:py-20">
      <Link
        href="/"
        className="rise-in inline-block font-mono text-xs tracking-widest text-text-muted uppercase transition-colors hover:text-legend"
      >
        ◂ back to standings
      </Link>

      <h1
        className="rise-in mt-5 mb-2 font-display text-3xl font-bold uppercase tracking-tight text-text-primary"
        style={{ animationDelay: "60ms" }}
      >
        Study Plans
      </h1>
      <p
        className="rise-in mb-8 max-w-xl font-mono text-xs text-text-muted"
        style={{ animationDelay: "80ms" }}
      >
        Weekly problem lists (like RSP) with due dates. Progress ticks itself
        off from everyone&apos;s LeetCode — no check-ins.
      </p>

      {plans.length === 0 ? (
        <p className="mb-10 border border-dashed border-border bg-surface/50 p-6 font-mono text-sm text-text-muted">
          <span className="blink-cursor text-legend">&gt; no plans yet</span>
        </p>
      ) : (
        <ul className="mb-10 flex flex-col gap-2.5">
          {plans.map((plan, i) => {
            const slugs = [
              ...new Set(plan.sections.flatMap((s) => s.problems.map((p) => p.titleSlug))),
            ];
            const possible = slugs.length * plan.members.length;
            const done = plan.members.reduce(
              (n, m) => n + slugs.filter((s) => solvedKey.has(`${m.friendId}:${s}`)).length,
              0,
            );
            const nextDue = plan.sections.find(
              (s) => s.dueDate && dayKeyToStr(s.dueDate) >= today,
            );
            return (
              <li
                key={plan.id}
                className="rise-in"
                style={{ animationDelay: `${120 + i * 60}ms` }}
              >
                <Link
                  href={`/plans/${plan.id}`}
                  className="block border border-border bg-surface px-4 py-3.5 transition-all hover:border-border-strong hover:bg-surface-hover"
                >
                  <div className="flex items-baseline justify-between gap-3">
                    <p className="font-display text-base font-semibold text-text-primary">
                      {plan.name}
                    </p>
                    <p className="shrink-0 font-mono text-xs text-text-muted">
                      {possible ? Math.round((done / possible) * 100) : 0}%
                    </p>
                  </div>
                  <p className="mt-0.5 font-mono text-xs text-text-faint">
                    {plan.members.length} member{plan.members.length === 1 ? "" : "s"} ·{" "}
                    {plan.sections.length} section{plan.sections.length === 1 ? "" : "s"} ·{" "}
                    {slugs.length} problem{slugs.length === 1 ? "" : "s"}
                    {nextDue && (
                      <>
                        {" "}· next due: {nextDue.title} ({formatDateLabel(nextDue.dueDate!)})
                      </>
                    )}
                  </p>
                  <ProgressBar value={done} total={possible} className="mt-2.5" />
                </Link>
              </li>
            );
          })}
        </ul>
      )}

      <form
        action={createPlan}
        className="rise-in flex flex-col gap-3 border border-border bg-surface p-5"
        style={{ animationDelay: "200ms" }}
      >
        <h2 className="font-display text-sm font-semibold tracking-[0.2em] text-text-muted uppercase">
          New plan
        </h2>
        <input
          name="name"
          required
          maxLength={120}
          placeholder="RSP — Cohort 1"
          className="border border-border bg-bg px-3 py-2 font-mono text-sm text-text-primary outline-none placeholder:text-text-faint focus:border-legend"
        />
        <textarea
          name="description"
          rows={2}
          placeholder="What it's for, how often you meet, rules…"
          className="border border-border bg-bg px-3 py-2 font-mono text-xs text-text-primary outline-none placeholder:text-text-faint focus:border-legend"
        />
        <div className="flex items-center justify-between gap-3">
          <label className="flex items-center gap-2 font-mono text-xs text-text-muted">
            <input type="checkbox" name="addEveryone" defaultChecked className="accent-(--legend)" />
            add everyone on the roster
          </label>
          <button
            type="submit"
            className="cursor-pointer border border-border-strong bg-legend-dim px-5 py-2 font-mono text-xs font-bold tracking-[0.2em] text-legend uppercase transition-all hover:shadow-[0_0_20px_rgba(93,255,160,0.25)]"
          >
            + create
          </button>
        </div>
      </form>
    </main>
  );
}
