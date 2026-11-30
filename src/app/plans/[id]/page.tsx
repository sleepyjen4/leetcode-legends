import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/db";
import {
  DIFFICULTIES,
  dueLabel,
  loadPlan,
  pct,
  weekRangeLabel,
  type LoadedPlan,
  type PlanMember,
} from "@/lib/plans";
import {
  addProblems,
  addSection,
  addTasks,
  deletePlan,
  deleteSection,
  moveSection,
  removeProblem,
  removeTask,
  setPlanMembers,
  updatePlan,
  updateSection,
} from "@/lib/plan-actions";
import { triggerSyncNow } from "@/lib/actions";
import { GROUP_TIMEZONE, friendTimezone } from "@/lib/scoring";
import { todayInTimezone } from "@/lib/date";
import { leetcodeProblemUrl, slugToTitle } from "@/lib/leetcode";
import { AutoBadge, TaskControl, WeekProgress } from "@/components/StudyTodo";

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
const dangerButton =
  "cursor-pointer border border-bounty/30 px-2.5 py-1.5 font-mono text-[10px] font-bold tracking-widest text-bounty uppercase hover:bg-bounty-dim";

type Section = LoadedPlan["plan"]["sections"][number];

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
  const { plan, members, meta, current } = loaded;

  // "View as" — one person's to-do list instead of the group grid.
  const me = members.find((m) => m.friend.id === sp.as) ?? null;
  const roster = editing
    ? await prisma.friend.findMany({ orderBy: { name: "asc" } })
    : [];
  const memberIds = new Set(members.map((m) => m.friend.id));
  const groupToday = todayInTimezone(GROUP_TIMEZONE);
  const base = `/plans/${plan.id}`;
  const viewHref = (friendId?: string) =>
    friendId ? `${base}?as=${friendId}` : base;

  const currentMeta = current ? meta.get(current.id)! : null;
  const board = current
    ? [...members].sort((a, b) => {
        const pa = a.sections.get(current.id)!;
        const pb = b.sections.get(current.id)!;
        return (
          pct(pb.done, pb.total) - pct(pa.done, pa.total) ||
          pct(b.overall.done, b.overall.total) - pct(a.overall.done, a.overall.total) ||
          a.friend.name.localeCompare(b.friend.name)
        );
      })
    : [];

  return (
    <main className="relative z-10 mx-auto w-full max-w-4xl flex-1 px-5 py-14 sm:py-20">
      <Link
        href="/plans"
        className="rise-in inline-block font-mono text-xs tracking-widest text-text-muted uppercase transition-colors hover:text-legend"
      >
        ◂ all plans
      </Link>

      <header
        className="rise-in mt-5 mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between"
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
        </div>
        <div className="flex shrink-0 gap-2">
          <form action={triggerSyncNow}>
            <button type="submit" className={smallButton}>
              ▸ sync now
            </button>
          </form>
          <Link
            href={editing ? base : `${base}?edit=1`}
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

      {members.length > 0 && !editing && (
        <nav
          aria-label="View as"
          className="rise-in mb-6 flex flex-wrap items-center gap-1.5 font-mono text-[11px]"
          style={{ animationDelay: "80ms" }}
        >
          <span className="mr-1 tracking-widest text-text-faint uppercase">view</span>
          <Link
            href={viewHref()}
            className={`border px-2.5 py-1 ${!me ? "border-legend/50 bg-legend-dim text-legend" : "border-border text-text-muted hover:text-legend"}`}
          >
            everyone
          </Link>
          {members.map((m) => (
            <Link
              key={m.friend.id}
              href={viewHref(m.friend.id)}
              className={`border px-2.5 py-1 ${me?.friend.id === m.friend.id ? "border-legend/50 bg-legend-dim text-legend" : "border-border text-text-muted hover:text-legend"}`}
            >
              {m.friend.name}
            </Link>
          ))}
        </nav>
      )}

      {current && currentMeta && members.length > 0 && !editing && (
        <section
          className="rise-in mb-8 border border-legend/30 bg-surface p-4"
          style={{ animationDelay: "100ms" }}
        >
          <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="font-display text-sm font-semibold tracking-[0.2em] text-legend uppercase">
              {currentMeta.status === "upcoming" ? "Up next" : "This week"} · {current.title}
            </h2>
            <p className="font-mono text-xs text-text-muted">
              {weekRangeLabel(currentMeta)}
              {currentMeta.dueStr && (
                <>
                  {" · "}
                  <span className={dueLabel(currentMeta.dueStr, groupToday).className}>
                    {dueLabel(currentMeta.dueStr, groupToday).text}
                  </span>
                </>
              )}
            </p>
          </div>
          <ul className="flex flex-col gap-2">
            {board.map((m) => {
              const wk = m.sections.get(current.id)!;
              return (
                <li key={m.friend.id} className="grid grid-cols-[7rem_1fr_auto] items-center gap-3 sm:grid-cols-[9rem_1fr_9rem]">
                  <Link
                    href={viewHref(m.friend.id)}
                    className="truncate font-display text-sm font-semibold text-text-primary hover:text-legend"
                  >
                    {m.friend.name}
                  </Link>
                  <WeekProgress done={wk.done} total={wk.total} />
                  <span className="text-right font-mono text-[10px] text-text-faint">
                    overall {pct(m.overall.done, m.overall.total)}%
                    {m.overdueWeeks > 0 && (
                      <span className="ml-1.5 text-bounty">
                        · {m.overdueWeeks} wk behind
                      </span>
                    )}
                  </span>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {me && (
        <p className="mb-4 font-mono text-xs text-text-muted">
          <span className="text-text-primary">{me.friend.name}&apos;s to-do list</span> ·
          overall {pct(me.overall.done, me.overall.total)}% · LeetCode weeks run
          midnight to midnight in {friendTimezone(me.friend).replaceAll("_", " ")}
        </p>
      )}

      <section className="flex flex-col gap-3">
        {plan.sections.length === 0 && !editing && (
          <p className="border border-dashed border-border bg-surface/50 p-6 font-mono text-sm text-text-muted">
            <span className="blink-cursor text-legend">&gt; no weeks yet</span>
            <br />
            <Link href={`${base}?edit=1`} className="mt-2 inline-block text-legend underline underline-offset-4">
              add week 1
            </Link>
          </p>
        )}

        {plan.sections.map((section, si) => {
          const m = meta.get(section.id)!;
          const isCurrent = section.id === current?.id;
          const groupDone = members.reduce((n, mm) => n + mm.sections.get(section.id)!.done, 0);
          const groupTotal = members.reduce((n, mm) => n + mm.sections.get(section.id)!.total, 0);
          const mine = me?.sections.get(section.id);
          const summaryProgress = mine ?? { done: groupDone, total: groupTotal };
          const badge =
            m.status === "past"
              ? mine?.overdue
                ? { text: "behind", className: "border-bounty/40 text-bounty" }
                : { text: "past", className: "border-border text-text-faint" }
              : isCurrent
                ? { text: m.status === "upcoming" ? "next" : "this week", className: "border-legend/40 bg-legend-dim text-legend" }
                : null;

          return (
            <details
              key={section.id}
              open={isCurrent || editing || (!!mine?.overdue)}
              className={`group border bg-surface ${isCurrent ? "border-legend/40" : "border-border"}`}
            >
              <summary className="flex cursor-pointer list-none flex-wrap items-center gap-x-3 gap-y-1.5 px-4 py-3">
                <span className="inline-block font-mono text-xs text-text-muted transition-transform group-open:rotate-90">
                  ▸
                </span>
                <h3 className="min-w-0 flex-1 font-display text-base font-semibold text-text-primary">
                  {section.title}
                </h3>
                {badge && (
                  <span className={`border px-1.5 py-0.5 font-mono text-[9px] font-bold tracking-widest uppercase ${badge.className}`}>
                    {badge.text}
                  </span>
                )}
                <span className="font-mono text-[11px] text-text-faint">{weekRangeLabel(m)}</span>
                <WeekProgress
                  done={summaryProgress.done}
                  total={summaryProgress.total}
                  className="w-full sm:w-36"
                />
              </summary>

              <div className="border-t border-border">
                {section.notes && (
                  <p className="border-b border-border/60 px-4 py-2 whitespace-pre-line font-mono text-xs text-text-muted">
                    {section.notes}
                  </p>
                )}
                {me ? (
                  <PersonalTodo loaded={loaded} section={section} me={me} />
                ) : (
                  <GroupGrid loaded={loaded} section={section} editing={editing} />
                )}
                {editing && (
                  <SectionEditor
                    planId={plan.id}
                    section={section}
                    startStr={m.startStr}
                    dueStr={m.dueStr}
                    first={si === 0}
                    last={si === plan.sections.length - 1}
                  />
                )}
              </div>
            </details>
          );
        })}
      </section>

      {editing && (
        <div className="mt-8 flex flex-col gap-5">
          <form
            action={addSection.bind(null, plan.id)}
            className="flex flex-col gap-2 border border-legend/30 bg-surface p-4"
          >
            <h2 className="font-display text-sm font-semibold tracking-[0.2em] text-legend uppercase">
              + New week
            </h2>
            <input
              name="title"
              required
              placeholder={`Week ${plan.sections.length + 1} — Arrays & Hashing`}
              className={field}
            />
            <SectionFields />
            <textarea
              name="tasks"
              rows={4}
              placeholder={"To-do items, one per line\nRead ADM ch. 3–5\nImplement a linked list\nMock interview swaps x3"}
              className={field}
            />
            <textarea
              name="problems"
              rows={2}
              placeholder="Specific problems (optional) — LeetCode links, slugs or titles, one per line"
              className={field}
            />
            <button type="submit" className={`${smallButton} self-start`}>
              create week
            </button>
          </form>

          <form
            action={setPlanMembers.bind(null, plan.id)}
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
            action={updatePlan.bind(null, plan.id)}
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

          <form action={deletePlan.bind(null, plan.id)}>
            <button type="submit" className={dangerButton}>
              delete plan
            </button>
          </form>
        </div>
      )}

      <p className="mt-8 font-mono text-[11px] text-text-faint">
        Tasks are ticked by hand (anyone can tick for anyone — honour system).{" "}
        <span className="border border-border px-1 text-[8px] tracking-widest uppercase">auto</span>{" "}
        items tick themselves: LeetCode targets count new problems first solved
        within the week, in each person&apos;s own timezone.
      </p>
    </main>
  );
}

// One person's week as a checklist.
function PersonalTodo({
  loaded,
  section,
  me,
}: {
  loaded: LoadedPlan;
  section: Section;
  me: PlanMember;
}) {
  const progress = me.sections.get(section.id)!;
  const { dueStr } = loaded.meta.get(section.id)!;
  const pastDue = !!dueStr && dueStr < me.today;
  const targets = loaded.targetsOf(section);
  const hasTargets = DIFFICULTIES.some((d) => targets[d] > 0);

  if (progress.total === 0)
    return <p className="px-4 py-3 font-mono text-xs text-text-faint">Nothing on this week&apos;s list.</p>;

  return (
    <ul className="flex flex-col divide-y divide-border/50">
      {section.tasks.map((task) => {
        const count = progress.taskCounts.get(task.id) ?? 0;
        const done = count >= task.target;
        return (
          <li key={task.id} className="flex items-center gap-3 px-4 py-2">
            <TaskControl
              planId={loaded.plan.id}
              taskId={task.id}
              friendId={me.friend.id}
              count={count}
              target={task.target}
              overdue={pastDue && !done}
              label={task.title}
            />
            <span
              className={`flex-1 font-mono text-xs ${done ? "text-text-faint line-through decoration-legend/50" : pastDue ? "text-bounty" : "text-text-primary"}`}
            >
              {task.title}
            </span>
          </li>
        );
      })}

      {hasTargets && (
        <li className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-2.5">
          <span className="flex items-center gap-2 font-mono text-xs text-text-primary">
            LeetCode this week <AutoBadge />
          </span>
          {DIFFICULTIES.filter((d) => targets[d] > 0).map((d) => {
            const n = progress.solvedInWeek[d];
            const met = n >= targets[d];
            return (
              <span
                key={d}
                className={`border px-2 py-0.5 font-mono text-[11px] font-bold ${
                  met ? DIFFICULTY_TAG_CLASSES[d] : pastDue ? "border-bounty/40 text-bounty" : "border-border text-text-muted"
                }`}
              >
                {met ? "✓ " : ""}
                {d} {n}/{targets[d]}
              </span>
            );
          })}
        </li>
      )}

      {section.problems.map((p) => {
        const at = me.solved.get(p.titleSlug);
        const difficulty = loaded.difficultyBySlug.get(p.titleSlug);
        return (
          <li key={p.id} className="flex items-center gap-3 px-4 py-2">
            <span
              className={`flex h-5 w-5 items-center justify-center border font-mono text-[11px] ${
                at ? "border-legend/60 bg-legend-dim text-legend" : pastDue ? "border-bounty/50 text-bounty" : "border-border text-text-faint"
              }`}
            >
              {at ? "✓" : pastDue ? "✗" : ""}
            </span>
            {difficulty && (
              <span className={`border px-1.5 py-px font-mono text-[9px] font-bold tracking-widest uppercase ${DIFFICULTY_TAG_CLASSES[difficulty] ?? ""}`}>
                {difficulty[0]}
              </span>
            )}
            <a
              href={leetcodeProblemUrl(p.titleSlug)}
              target="_blank"
              rel="noopener noreferrer"
              className={`flex-1 font-mono text-xs underline-offset-2 hover:text-legend hover:underline ${at ? "text-text-faint line-through decoration-legend/50" : "text-text-primary"}`}
            >
              {slugToTitle(p.titleSlug)} ↗
            </a>
            <AutoBadge />
          </li>
        );
      })}
    </ul>
  );
}

// Everyone's progress on one week: rows = to-do items, columns = people.
function GroupGrid({
  loaded,
  section,
  editing,
}: {
  loaded: LoadedPlan;
  section: Section;
  editing: boolean;
}) {
  const { members, plan, meta, difficultyBySlug } = loaded;
  const { dueStr } = meta.get(section.id)!;
  const targets = loaded.targetsOf(section);
  const targetRows = DIFFICULTIES.filter((d) => targets[d] > 0);
  const empty = section.tasks.length + targetRows.length + section.problems.length === 0;

  if (empty)
    return <p className="px-4 py-3 font-mono text-xs text-text-faint">Nothing on this week&apos;s list yet.</p>;
  if (members.length === 0 && !editing)
    return <p className="px-4 py-3 font-mono text-xs text-text-faint">No members yet — add them in edit mode.</p>;

  return (
    <div className="overflow-x-auto">
      <table className="w-full border-collapse font-mono text-xs">
        <thead>
          <tr className="text-text-faint">
            <th className="px-4 py-2 text-left text-[10px] font-normal tracking-widest uppercase">To do</th>
            {members.map((m) => (
              <th key={m.friend.id} title={m.friend.name} className="w-16 px-1 py-2 text-center text-[10px] font-normal">
                <Link href={`/plans/${plan.id}?as=${m.friend.id}`} className="inline-block max-w-16 truncate align-bottom hover:text-legend">
                  {m.friend.name}
                </Link>
              </th>
            ))}
            {editing && <th className="w-8" />}
          </tr>
        </thead>
        <tbody>
          {section.tasks.map((task) => (
            <tr key={task.id} className="border-t border-border/60">
              <td className="px-4 py-2 text-text-primary">
                {task.title}
                {task.target > 1 && <span className="ml-1.5 text-text-faint">×{task.target}</span>}
              </td>
              {members.map((m) => {
                const count = m.sections.get(section.id)!.taskCounts.get(task.id) ?? 0;
                return (
                  <td key={m.friend.id} className="px-1 py-1.5">
                    <div className="flex justify-center" title={`${m.friend.name}: ${count}/${task.target}`}>
                      <TaskControl
                        planId={plan.id}
                        taskId={task.id}
                        friendId={m.friend.id}
                        count={count}
                        target={task.target}
                        overdue={!!dueStr && dueStr < m.today}
                        compact
                        label={`${task.title} for ${m.friend.name}`}
                      />
                    </div>
                  </td>
                );
              })}
              {editing && (
                <td className="pr-3 text-right">
                  <form action={removeTask.bind(null, plan.id, task.id)}>
                    <button type="submit" aria-label={`Remove ${task.title}`} className="cursor-pointer text-text-faint hover:text-bounty">
                      ×
                    </button>
                  </form>
                </td>
              )}
            </tr>
          ))}

          {targetRows.map((d) => (
            <tr key={d} className="border-t border-border/60">
              <td className="px-4 py-2">
                <span className="flex items-center gap-2 text-text-primary">
                  LeetCode: {targets[d]} {d} <AutoBadge />
                </span>
              </td>
              {members.map((m) => {
                const n = m.sections.get(section.id)!.solvedInWeek[d];
                const met = n >= targets[d];
                const late = !met && !!dueStr && dueStr < m.today;
                return (
                  <td key={m.friend.id} className="px-1 py-2 text-center">
                    <span className={`text-[11px] ${met ? "font-bold text-legend" : late ? "text-bounty" : "text-text-muted"}`}>
                      {n}/{targets[d]}
                    </span>
                  </td>
                );
              })}
              {editing && <td />}
            </tr>
          ))}

          {section.problems.map((p) => {
            const difficulty = difficultyBySlug.get(p.titleSlug);
            return (
              <tr key={p.id} className="border-t border-border/60">
                <td className="px-4 py-2">
                  <span className="flex items-center gap-2">
                    {difficulty && (
                      <span className={`shrink-0 border px-1.5 py-px text-[9px] font-bold tracking-widest uppercase ${DIFFICULTY_TAG_CLASSES[difficulty] ?? ""}`}>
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
                    <AutoBadge />
                  </span>
                </td>
                {members.map((m) => {
                  const at = m.solved.get(p.titleSlug);
                  const overdue = !at && !!dueStr && dueStr < m.today;
                  return (
                    <td
                      key={m.friend.id}
                      className="px-1 py-2 text-center"
                      title={
                        at
                          ? `${m.friend.name} solved it ${at.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: m.tz })}`
                          : `${m.friend.name}: ${overdue ? "overdue" : "not yet"}`
                      }
                    >
                      {at ? <span className="text-legend">✓</span> : overdue ? <span className="text-bounty">✗</span> : <span className="text-text-faint">·</span>}
                    </td>
                  );
                })}
                {editing && (
                  <td className="pr-3 text-right">
                    <form action={removeProblem.bind(null, plan.id, p.id)}>
                      <button type="submit" aria-label={`Remove ${slugToTitle(p.titleSlug)}`} className="cursor-pointer text-text-faint hover:text-bounty">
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
              <td className="px-4 py-2 text-[10px] tracking-widest uppercase">Week done</td>
              {members.map((m) => {
                const s = m.sections.get(section.id)!;
                const p = pct(s.done, s.total);
                return (
                  <td key={m.friend.id} className={`px-1 py-2 text-center text-[11px] ${p >= 100 ? "font-bold text-legend" : s.overdue ? "text-bounty" : ""}`}>
                    {p}%
                  </td>
                );
              })}
              {editing && <td />}
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}

function SectionFields({
  startStr,
  dueStr,
  section,
}: {
  startStr?: string | null;
  dueStr?: string | null;
  section?: Section;
}) {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2 font-mono text-[10px] tracking-widest text-text-muted uppercase">
      <label className="flex items-center gap-1.5">
        from
        <input type="date" name="startDate" defaultValue={startStr ?? ""} className={field} />
      </label>
      <label className="flex items-center gap-1.5">
        due
        <input type="date" name="dueDate" defaultValue={dueStr ?? ""} className={field} />
      </label>
      <span className="flex items-center gap-1.5">
        leetcode
        {(["Easy", "Medium", "Hard"] as const).map((d) => (
          <label key={d} className="flex items-center gap-1 normal-case tracking-normal">
            <input
              type="number"
              min={0}
              max={200}
              name={`target${d}`}
              defaultValue={section ? section[`target${d}`] : 0}
              aria-label={`${d} problems this week`}
              className={`${field} w-14`}
            />
            {d[0]}
          </label>
        ))}
      </span>
      <input
        name="notes"
        defaultValue={section?.notes ?? ""}
        placeholder="notes (optional)"
        aria-label="Notes"
        className={`${field} w-full normal-case tracking-normal`}
      />
    </div>
  );
}

function SectionEditor({
  planId,
  section,
  startStr,
  dueStr,
  first,
  last,
}: {
  planId: string;
  section: Section;
  startStr: string | null;
  dueStr: string | null;
  first: boolean;
  last: boolean;
}) {
  return (
    <div className="flex flex-col gap-3 border-t border-border bg-bg/40 px-4 py-4">
      <form action={updateSection.bind(null, planId, section.id)} className="flex flex-col gap-2">
        <input name="title" defaultValue={section.title} required aria-label="Week title" className={field} />
        <SectionFields startStr={section.startDate ? startStr : null} dueStr={dueStr} section={section} />
        <button type="submit" className={`${smallButton} self-start`}>
          save week
        </button>
      </form>
      <form action={addTasks.bind(null, planId, section.id)} className="flex flex-col gap-2">
        <textarea
          name="tasks"
          rows={2}
          required
          placeholder={"Add to-do items, one per line (\"Mock interview swaps x3\" makes a counter)"}
          className={field}
        />
        <button type="submit" className={`${smallButton} self-start`}>
          + add to-dos
        </button>
      </form>
      <form action={addProblems.bind(null, planId, section.id)} className="flex flex-col gap-2">
        <textarea
          name="problems"
          rows={2}
          required
          placeholder={"Add specific problems: LeetCode links, slugs or titles, one per line"}
          className={field}
        />
        <button type="submit" className={`${smallButton} self-start`}>
          + add problems
        </button>
      </form>
      <div className="flex gap-2">
        {!first && (
          <form action={moveSection.bind(null, planId, section.id, -1)}>
            <button type="submit" className={smallButton}>↑ move up</button>
          </form>
        )}
        {!last && (
          <form action={moveSection.bind(null, planId, section.id, 1)}>
            <button type="submit" className={smallButton}>↓ move down</button>
          </form>
        )}
        <form className="ml-auto" action={deleteSection.bind(null, planId, section.id)}>
          <button type="submit" className={dangerButton}>delete week</button>
        </form>
      </div>
    </div>
  );
}
