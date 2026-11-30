import Link from "next/link";
import { prisma } from "@/lib/db";
import { createPlan, createRspPlan } from "@/lib/plan-actions";
import { loadPlan, pct, weekRangeLabel } from "@/lib/plans";
import { WeekProgress } from "@/components/StudyTodo";

export const dynamic = "force-dynamic";

export default async function PlansPage() {
  const planIds = await prisma.studyPlan.findMany({
    orderBy: { createdAt: "desc" },
    select: { id: true },
  });
  const plans = (await Promise.all(planIds.map((p) => loadPlan(p.id)))).filter(
    (p) => p !== null,
  );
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
        Weekly to-do lists (like RSP). Tick tasks off as you go; LeetCode
        targets and problems tick themselves from everyone&apos;s submissions.
      </p>

      {plans.length === 0 ? (
        <p className="mb-10 border border-dashed border-border bg-surface/50 p-6 font-mono text-sm text-text-muted">
          <span className="blink-cursor text-legend">&gt; no plans yet</span>
        </p>
      ) : (
        <ul className="mb-10 flex flex-col gap-2.5">
          {plans.map(({ plan, members, current, meta }, i) => {
            const done = members.reduce((n, m) => n + m.overall.done, 0);
            const total = members.reduce((n, m) => n + m.overall.total, 0);
            const wkDone = current
              ? members.reduce((n, m) => n + m.sections.get(current.id)!.done, 0)
              : 0;
            const wkTotal = current
              ? members.reduce((n, m) => n + m.sections.get(current.id)!.total, 0)
              : 0;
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
                      overall {pct(done, total)}%
                    </p>
                  </div>
                  <p className="mt-0.5 font-mono text-xs text-text-faint">
                    {members.length} member{members.length === 1 ? "" : "s"} ·{" "}
                    {plan.sections.length} week{plan.sections.length === 1 ? "" : "s"}
                    {current && (
                      <>
                        {" "}· now: {current.title} ({weekRangeLabel(meta.get(current.id)!)})
                      </>
                    )}
                  </p>
                  {current && (
                    <WeekProgress done={wkDone} total={wkTotal} className="mt-2.5" />
                  )}
                </Link>
              </li>
            );
          })}
        </ul>
      )}

      <form
        action={createRspPlan}
        className="rise-in mb-4 flex flex-col gap-3 border border-legend/30 bg-surface p-5 sm:flex-row sm:items-center sm:justify-between"
        style={{ animationDelay: "180ms" }}
      >
        <div>
          <h2 className="font-display text-sm font-semibold tracking-[0.2em] text-legend uppercase">
            RSP 2026–27 template
          </h2>
          <p className="mt-1 max-w-md font-mono text-xs text-text-muted">
            14 weekly to-do lists, 20 Nov to 23 Feb: theory, LeetCode targets,
            mock interviews, projects and promotion deadlines. Edit anything after.
          </p>
          <label className="mt-2 flex items-center gap-2 font-mono text-xs text-text-muted">
            <input type="checkbox" name="addEveryone" defaultChecked className="accent-(--legend)" />
            add everyone on the roster
          </label>
        </div>
        <button
          type="submit"
          className="shrink-0 cursor-pointer border border-border-strong bg-legend-dim px-5 py-2 font-mono text-xs font-bold tracking-[0.2em] text-legend uppercase transition-all hover:shadow-[0_0_20px_rgba(93,255,160,0.25)]"
        >
          + create rsp plan
        </button>
      </form>

      <form
        action={createPlan}
        className="rise-in flex flex-col gap-3 border border-border bg-surface p-5"
        style={{ animationDelay: "200ms" }}
      >
        <h2 className="font-display text-sm font-semibold tracking-[0.2em] text-text-muted uppercase">
          New blank plan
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
