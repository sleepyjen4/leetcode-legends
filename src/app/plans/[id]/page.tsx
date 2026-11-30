import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/db";
import { loadPlan } from "@/lib/plans";
import {
  addProblems,
  addSection,
  deletePlan,
  deleteSection,
  moveSection,
  removeProblem,
  setPlanMembers,
  updatePlan,
  updateSection,
} from "@/lib/plan-actions";
import { triggerSyncNow } from "@/lib/actions";
import { GROUP_TIMEZONE, friendTimezone } from "@/lib/scoring";
import {
  daysBetween,
  dayKeyToStr,
  formatDateLabel,
  todayInTimezone,
} from "@/lib/date";
import { leetcodeProblemUrl, slugToTitle } from "@/lib/leetcode";
import { ProgressBar } from "@/components/ProgressBar";

export const dynamic = "force-dynamic";

const DIFFICULTY_TAG_CLASSES: Record<string, string> = {
  Easy: "border-legend/40 bg-legend-dim text-legend",
  Medium: "border-medium/40 bg-medium-dim text-medium",
  Hard: "border-bounty/40 bg-bounty-dim text-bounty",
};

const field =
  "border border-border bg-bg px-2.5 py-1.5 font-mono text-xs text-text-primary outline-none placeholder:text-text-faint focus:border-legend";
const smallButton =
  "cursor-pointer border border-border-strong px-2.5 py-1.5 font-mono text-[10px] font-bold tracking-widest text-text-muted uppercase transition-colors hover:text-legend";

function dueLabel(dueStr: string, today: string): { text: string; className: string } {
  const diff = daysBetween(today, dueStr);
  if (diff < 0) return { text: "past due", className: "text-text-faint" };
  if (diff === 0) return { text: "due today", className: "text-bounty" };
  if (diff === 1) return { text: "due tomorrow", className: "text-pending" };
  return { text: `due in ${diff} days`, className: diff <= 3 ? "text-pending" : "text-text-muted" };
}

export default async function PlanPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const { id } = await params;
  const sp = await searchParams;
  const editing = sp.edit === "1";
  const notice = typeof sp.notice === "string" ? sp.notice : null;

  const loaded = await loadPlan(id);
  if (!loaded) notFound();
  const { plan, slugs, members, difficultyBySlug } = loaded;
  const roster = editing
    ? await prisma.friend.findMany({ orderBy: { name: "asc" } })
    : [];
  const memberIds = new Set(members.map((m) => m.friend.id));
  const groupToday = todayInTimezone(GROUP_TIMEZONE);

  const leaderboard = [...members].sort(
    (a, b) => b.solvedCount - a.solvedCount || a.friend.name.localeCompare(b.friend.name),
  );

  return (
    <main className="relative z-10 mx-auto w-full max-w-4xl flex-1 px-5 py-14 sm:py-20">
      <Link
        href="/plans"
        className="rise-in inline-block font-mono text-xs tracking-widest text-text-muted uppercase transition-colors hover:text-legend"
      >
        ◂ all plans
      </Link>

      <header
        className="rise-in mt-5 mb-8 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between"
        style={{ animationDelay: "60ms" }}
      >
        <div className="min-w-0">
          <h1 className="font-display text-3xl font-bold uppercase tracking-tight text-text-primary">
            {plan.name}
          </h1>
          {plan.description && (
            <p className="mt-2 max-w-xl whitespace-pre-line font-mono text-xs text-text-muted">
              {plan.description}
            </p>
          )}
          <p className="mt-2 font-mono text-xs text-text-faint">
            {members.length} member{members.length === 1 ? "" : "s"} · {slugs.length} problem
            {slugs.length === 1 ? "" : "s"}
          </p>
        </div>
        <div className="flex shrink-0 gap-2">
          <form action={triggerSyncNow}>
            <button type="submit" className={smallButton}>
              ▸ sync now
            </button>
          </form>
          <Link
            href={editing ? `/plans/${plan.id}` : `/plans/${plan.id}?edit=1`}
            className={`${smallButton} ${editing ? "border-legend/50 text-legend" : ""}`}
          >
            {editing ? "✓ done editing" : "✎ edit plan"}
          </Link>
        </div>
      </header>

      {notice && (
        <p className="mb-6 border border-pending/40 bg-pending-dim px-4 py-2.5 font-mono text-xs text-pending">
          {notice}
        </p>
      )}

      {members.length > 0 && slugs.length > 0 && (
        <section className="rise-in mb-8" style={{ animationDelay: "100ms" }}>
          <h2 className="mb-3 font-display text-sm font-semibold tracking-[0.25em] text-text-muted uppercase">
            Progress
          </h2>
          <ul className="flex flex-col gap-2">
            {leaderboard.map((m, i) => (
              <li key={m.friend.id} className="border border-border bg-surface px-4 py-3">
                <div className="flex items-center gap-3">
                  <span
                    className={`hex-badge flex h-7 w-7 shrink-0 items-center justify-center font-display text-xs font-bold ${
                      i === 0 && m.solvedCount > 0 ? "bg-pending text-bg" : "bg-white/10 text-text-muted"
                    }`}
                  >
                    {i + 1}
                  </span>
                  <Link
                    href={`/friend/${m.friend.id}`}
                    className="min-w-0 flex-1 truncate font-display text-sm font-semibold text-text-primary hover:text-legend"
                  >
                    {m.friend.name}
                  </Link>
                  {m.overdue > 0 && (
                    <span className="border border-bounty/40 bg-bounty-dim px-1.5 py-0.5 font-mono text-[10px] font-bold text-bounty">
                      {m.overdue} overdue
                    </span>
                  )}
                  <span className="shrink-0 font-mono text-xs text-text-muted">
                    {m.solvedCount}/{slugs.length}
                  </span>
                </div>
                <ProgressBar value={m.solvedCount} total={slugs.length} className="mt-2" />
                {m.nextUp ? (
                  <p className="mt-1.5 font-mono text-[11px] text-text-faint">
                    next up:{" "}
                    <a
                      href={leetcodeProblemUrl(m.nextUp)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-legend underline-offset-2 hover:underline"
                    >
                      {slugToTitle(m.nextUp)} ↗
                    </a>
                  </p>
                ) : (
                  <p className="mt-1.5 font-mono text-[11px] text-legend">all done 🎉</p>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="flex flex-col gap-5">
        {plan.sections.length === 0 && !editing && (
          <p className="border border-dashed border-border bg-surface/50 p-6 font-mono text-sm text-text-muted">
            <span className="blink-cursor text-legend">&gt; no sections yet</span>
            <br />
            <Link href={`/plans/${plan.id}?edit=1`} className="mt-2 inline-block text-legend underline underline-offset-4">
              add week 1
            </Link>
          </p>
        )}

        {plan.sections.map((section, si) => {
          const dueStr = section.dueDate ? dayKeyToStr(section.dueDate) : null;
          const due = dueStr ? dueLabel(dueStr, groupToday) : null;
          return (
            <article key={section.id} className="border border-border bg-surface">
              <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-border px-4 py-3">
                <h3 className="font-display text-base font-semibold text-text-primary">
                  {section.title}
                </h3>
                {dueStr && due && (
                  <p className="font-mono text-xs">
                    <span className="text-text-muted">{formatDateLabel(section.dueDate!)}</span>
                    {" · "}
                    <span className={due.className}>{due.text}</span>
                  </p>
                )}
                {section.notes && (
                  <p className="w-full whitespace-pre-line font-mono text-xs text-text-muted">
                    {section.notes}
                  </p>
                )}
              </div>

              {section.problems.length > 0 && (
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse font-mono text-xs">
                    <thead>
                      <tr className="text-text-faint">
                        <th className="px-4 py-2 text-left text-[10px] font-normal tracking-widest uppercase">
                          Problem
                        </th>
                        {members.map((m) => (
                          <th
                            key={m.friend.id}
                            title={m.friend.name}
                            className="w-14 px-1 py-2 text-center text-[10px] font-normal"
                          >
                            <span className="inline-block max-w-14 truncate align-bottom">
                              {m.friend.name}
                            </span>
                          </th>
                        ))}
                        {editing && <th className="w-8" />}
                      </tr>
                    </thead>
                    <tbody>
                      {section.problems.map((p) => {
                        const difficulty = difficultyBySlug.get(p.titleSlug);
                        return (
                          <tr key={p.id} className="border-t border-border/60">
                            <td className="px-4 py-2">
                              <span className="flex items-center gap-2">
                                {difficulty && (
                                  <span
                                    className={`shrink-0 border px-1.5 py-px text-[9px] font-bold tracking-widest uppercase ${DIFFICULTY_TAG_CLASSES[difficulty] ?? ""}`}
                                  >
                                    {difficulty[0]}
                                  </span>
                                )}
                                <a
                                  href={leetcodeProblemUrl(p.titleSlug)}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="truncate text-text-primary underline-offset-2 hover:text-legend hover:underline"
                                >
                                  {slugToTitle(p.titleSlug)}
                                </a>
                              </span>
                            </td>
                            {members.map((m) => {
                              const at = m.solved.get(p.titleSlug);
                              const overdue = !at && dueStr !== null && dueStr < m.today;
                              return (
                                <td
                                  key={m.friend.id}
                                  className="px-1 py-2 text-center"
                                  title={
                                    at
                                      ? `${m.friend.name} solved it ${at.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: friendTimezone(m.friend) })}`
                                      : overdue
                                        ? `${m.friend.name}: overdue`
                                        : `${m.friend.name}: not yet`
                                  }
                                >
                                  {at ? (
                                    <span className="text-legend">✓</span>
                                  ) : overdue ? (
                                    <span className="text-bounty">✗</span>
                                  ) : (
                                    <span className="text-text-faint">·</span>
                                  )}
                                </td>
                              );
                            })}
                            {editing && (
                              <td className="pr-3 text-right">
                                <form
                                  action={async () => {
                                    "use server";
                                    await removeProblem(plan.id, p.id);
                                  }}
                                >
                                  <button
                                    type="submit"
                                    aria-label={`Remove ${slugToTitle(p.titleSlug)}`}
                                    className="cursor-pointer text-text-faint hover:text-bounty"
                                  >
                                    ×
                                  </button>
                                </form>
                              </td>
                            )}
                          </tr>
                        );
                      })}
                      {members.length > 0 && (
                        <tr className="border-t border-border text-text-muted">
                          <td className="px-4 py-2 text-[10px] tracking-widest uppercase">Done</td>
                          {members.map((m) => {
                            const n = section.problems.filter((p) => m.solved.has(p.titleSlug)).length;
                            return (
                              <td
                                key={m.friend.id}
                                className={`px-1 py-2 text-center text-[11px] ${
                                  n === section.problems.length ? "font-bold text-legend" : ""
                                }`}
                              >
                                {n}/{section.problems.length}
                              </td>
                            );
                          })}
                          {editing && <td />}
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              )}

              {editing && (
                <div className="flex flex-col gap-3 border-t border-border bg-bg/40 px-4 py-4">
                  <form
                    action={async (formData: FormData) => {
                      "use server";
                      await addProblems(plan.id, section.id, formData);
                    }}
                    className="flex flex-col gap-2"
                  >
                    <textarea
                      name="problems"
                      rows={2}
                      required
                      placeholder={"Paste LeetCode links or slugs, one per line\nhttps://leetcode.com/problems/two-sum/"}
                      className={field}
                    />
                    <button type="submit" className={`${smallButton} self-start`}>
                      + add problems
                    </button>
                  </form>
                  <form
                    action={async (formData: FormData) => {
                      "use server";
                      await updateSection(plan.id, section.id, formData);
                    }}
                    className="flex flex-wrap items-center gap-2"
                  >
                    <input name="title" defaultValue={section.title} required aria-label="Section title" className={`${field} flex-1`} />
                    <input type="date" name="dueDate" defaultValue={dueStr ?? ""} aria-label="Due date" className={field} />
                    <input name="notes" defaultValue={section.notes ?? ""} placeholder="notes" aria-label="Notes" className={`${field} w-full`} />
                    <button type="submit" className={smallButton}>save</button>
                  </form>
                  <div className="flex gap-2">
                    {si > 0 && (
                      <form action={async () => { "use server"; await moveSection(plan.id, section.id, -1); }}>
                        <button type="submit" className={smallButton}>↑ move up</button>
                      </form>
                    )}
                    {si < plan.sections.length - 1 && (
                      <form action={async () => { "use server"; await moveSection(plan.id, section.id, 1); }}>
                        <button type="submit" className={smallButton}>↓ move down</button>
                      </form>
                    )}
                    <form className="ml-auto" action={async () => { "use server"; await deleteSection(plan.id, section.id); }}>
                      <button
                        type="submit"
                        className="cursor-pointer border border-bounty/30 px-2.5 py-1.5 font-mono text-[10px] font-bold tracking-widest text-bounty uppercase hover:bg-bounty-dim"
                      >
                        delete section
                      </button>
                    </form>
                  </div>
                </div>
              )}
            </article>
          );
        })}
      </section>

      {editing && (
        <div className="mt-8 flex flex-col gap-5">
          <form
            action={async (formData: FormData) => {
              "use server";
              await addSection(plan.id, formData);
            }}
            className="flex flex-col gap-2 border border-legend/30 bg-surface p-4"
          >
            <h2 className="font-display text-sm font-semibold tracking-[0.2em] text-legend uppercase">
              + New section
            </h2>
            <div className="flex flex-wrap gap-2">
              <input
                name="title"
                required
                placeholder={`Week ${plan.sections.length + 1} — Arrays & Hashing`}
                className={`${field} flex-1`}
              />
              <label className="flex items-center gap-1.5 font-mono text-[10px] tracking-widest text-text-muted uppercase">
                due
                <input type="date" name="dueDate" className={field} />
              </label>
            </div>
            <input name="notes" placeholder="notes (optional) — e.g. reading, meeting link" className={field} />
            <textarea
              name="problems"
              rows={3}
              placeholder={"Problems (optional) — paste LeetCode links or slugs, one per line"}
              className={field}
            />
            <button type="submit" className={`${smallButton} self-start`}>
              create section
            </button>
          </form>

          <form
            action={async (formData: FormData) => {
              "use server";
              await setPlanMembers(plan.id, formData);
            }}
            className="flex flex-col gap-3 border border-border bg-surface p-4"
          >
            <h2 className="font-display text-sm font-semibold tracking-[0.2em] text-text-muted uppercase">
              Members
            </h2>
            {roster.length === 0 ? (
              <p className="font-mono text-xs text-text-muted">
                Add people on the{" "}
                <Link href="/manage" className="text-legend underline">
                  roster
                </Link>{" "}
                first.
              </p>
            ) : (
              <div className="flex flex-wrap gap-x-5 gap-y-2">
                {roster.map((f) => (
                  <label key={f.id} className="flex items-center gap-1.5 font-mono text-xs text-text-primary">
                    <input
                      type="checkbox"
                      name="member"
                      value={f.id}
                      defaultChecked={memberIds.has(f.id)}
                      className="accent-(--legend)"
                    />
                    {f.name}
                  </label>
                ))}
              </div>
            )}
            <p className="font-mono text-[10px] text-text-faint">
              RSP-only people? Add them on the roster with &quot;daily challenge&quot; unticked.
            </p>
            <button type="submit" className={`${smallButton} self-start`}>
              save members
            </button>
          </form>

          <form
            action={async (formData: FormData) => {
              "use server";
              await updatePlan(plan.id, formData);
            }}
            className="flex flex-col gap-2 border border-border bg-surface p-4"
          >
            <h2 className="font-display text-sm font-semibold tracking-[0.2em] text-text-muted uppercase">
              Plan details
            </h2>
            <input name="name" required defaultValue={plan.name} aria-label="Plan name" className={field} />
            <textarea
              name="description"
              rows={2}
              defaultValue={plan.description ?? ""}
              aria-label="Description"
              className={field}
            />
            <button type="submit" className={`${smallButton} self-start`}>
              save
            </button>
          </form>

          <form
            action={async () => {
              "use server";
              await deletePlan(plan.id);
            }}
          >
            <button
              type="submit"
              className="cursor-pointer border border-bounty/30 px-3 py-1.5 font-mono text-[10px] font-bold tracking-widest text-bounty uppercase hover:bg-bounty-dim"
            >
              delete plan
            </button>
          </form>
        </div>
      )}

      <p className="mt-8 font-mono text-[11px] text-text-faint">
        ✓ = solved on LeetCode (first accepted submission). Picked up on each
        sync from people&apos;s recent submissions, so problems solved before
        they joined the tracker won&apos;t show.
      </p>
    </main>
  );
}
