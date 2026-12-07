import Link from "next/link";
import {
  daysInMonth,
  formatDateLabel,
  formatMonthLabel,
  dayKey,
  weekdayIndex,
} from "@/lib/date";
import { slugToTitle } from "@/lib/leetcode";

export interface CalendarDay {
  pointsEarned: number;
  problemSlugs: string[];
  metGoal: boolean;
  inChallenge: boolean;
}

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

export function ProgressCalendar({
  monthStr,
  todayStr,
  days,
  daysOff,
  paused,
  difficultyBySlug,
  prevHref,
  nextHref,
  maxDaysOff,
}: {
  monthStr: string;
  todayStr: string;
  days: Map<string, CalendarDay>;
  daysOff: Map<string, string | null>;
  paused: Set<string>; // days the $ bet was (or will be) paused
  difficultyBySlug: Map<string, string>;
  prevHref: string;
  nextHref: string | null;
  maxDaysOff: number;
}) {
  const dates = daysInMonth(monthStr);
  const leadingBlanks = weekdayIndex(dates[0]);

  let solved = 0;
  let points = 0;
  let met = 0;
  let counted = 0;
  let offUsed = 0;
  for (const d of dates) {
    const day = days.get(d);
    if (daysOff.has(d)) offUsed++;
    if (!day) continue;
    solved += day.problemSlugs.length;
    points += day.pointsEarned;
    if (d < todayStr && day.inChallenge && !daysOff.has(d) && !paused.has(d)) {
      counted++;
      if (day.metGoal) met++;
    }
  }

  return (
    <section className="border border-border bg-surface p-4">
      <div className="mb-3 flex items-center justify-between gap-3">
        <Link
          href={prevHref}
          scroll={false}
          aria-label="Previous month"
          className="border border-border px-2.5 py-1 font-mono text-xs text-text-muted transition-colors hover:border-border-strong hover:text-legend"
        >
          ◂
        </Link>
        <h2 className="font-display text-sm font-semibold tracking-[0.2em] text-text-primary uppercase">
          {formatMonthLabel(monthStr)}
        </h2>
        {nextHref ? (
          <Link
            href={nextHref}
            scroll={false}
            aria-label="Next month"
            className="border border-border px-2.5 py-1 font-mono text-xs text-text-muted transition-colors hover:border-border-strong hover:text-legend"
          >
            ▸
          </Link>
        ) : (
          <span className="px-2.5 py-1 font-mono text-xs text-text-faint">▸</span>
        )}
      </div>

      <dl className="mb-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Stat label="Solved" value={String(solved)} />
        <Stat label="Points" value={String(points)} />
        <Stat label="Goal hit" value={counted ? `${met}/${counted}` : "—"} />
        <Stat
          label="Days off"
          value={maxDaysOff ? `${offUsed}/${maxDaysOff}` : String(offUsed)}
        />
      </dl>

      <div className="grid grid-cols-7 gap-1 sm:gap-1.5">
        {WEEKDAYS.map((w) => (
          <div
            key={w}
            className="pb-1 text-center font-mono text-[9px] tracking-widest text-text-faint uppercase"
          >
            {w}
          </div>
        ))}
        {Array.from({ length: leadingBlanks }, (_, i) => (
          <div key={`blank-${i}`} />
        ))}
        {dates.map((d) => (
          <DayCell
            key={d}
            dateStr={d}
            todayStr={todayStr}
            day={days.get(d)}
            off={daysOff.has(d)}
            offReason={daysOff.get(d) ?? null}
            paused={paused.has(d)}
            difficultyBySlug={difficultyBySlug}
          />
        ))}
      </div>

      <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 font-mono text-[10px] text-text-faint">
        <Legend className="bg-legend/70" label="goal met" />
        <Legend className="bg-pending/60" label="today" />
        <Legend className="bg-bounty/50" label="missed" />
        <Legend className="bg-rest/50" label="day off" />
        <Legend className="border border-dashed border-rest/70" label="paused" />
        <span>number = problems solved</span>
      </div>
    </section>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="border border-border bg-bg/60 px-3 py-2">
      <dt className="font-mono text-[9px] tracking-widest text-text-muted uppercase">
        {label}
      </dt>
      <dd className="font-display text-lg font-bold text-text-primary">{value}</dd>
    </div>
  );
}

function Legend({ className, label }: { className: string; label: string }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <span className={`inline-block h-2 w-2 ${className}`} />
      {label}
    </span>
  );
}

function DayCell({
  dateStr,
  todayStr,
  day,
  off,
  offReason,
  paused,
  difficultyBySlug,
}: {
  dateStr: string;
  todayStr: string;
  day: CalendarDay | undefined;
  off: boolean;
  offReason: string | null;
  paused: boolean;
  difficultyBySlug: Map<string, string>;
}) {
  const isToday = dateStr === todayStr;
  const isFuture = dateStr > todayStr;
  const count = day?.problemSlugs.length ?? 0;

  let tone: string;
  let status: string;
  if (day?.metGoal) {
    tone =
      day.pointsEarned >= 6
        ? "bg-legend/45 border-legend/70 text-text-primary"
        : day.pointsEarned >= 4
          ? "bg-legend/30 border-legend/50 text-text-primary"
          : "bg-legend/18 border-legend/40 text-text-primary";
    status = "goal met";
  } else if (off) {
    tone = "bg-rest-dim border-rest/40 text-rest";
    status = offReason ? `day off — ${offReason}` : "day off";
  } else if (paused) {
    tone =
      count > 0
        ? "bg-legend-dim border-dashed border-rest/40 text-text-muted"
        : "bg-rest-dim/50 border-dashed border-rest/40 text-rest";
    status = count > 0 ? "paused (practised)" : "paused";
  } else if (isToday) {
    tone = "bg-pending-dim border-pending/50 text-pending";
    status = "in progress";
  } else if (isFuture) {
    tone = "border-border/50 text-text-faint/60";
    status = "";
  } else if (day && day.inChallenge) {
    tone = "bg-bounty-dim border-bounty/40 text-bounty";
    status = "missed";
  } else if (day && count > 0) {
    tone = "bg-legend-dim border-legend/25 text-text-muted";
    status = "practised";
  } else {
    tone = "border-border/60 text-text-faint";
    status = "no data";
  }

  const problems = (day?.problemSlugs ?? [])
    .map((s) => {
      const diff = difficultyBySlug.get(s);
      return `• ${slugToTitle(s)}${diff ? ` (${diff})` : ""}`;
    })
    .join("\n");
  const title = [
    `${formatDateLabel(dayKey(dateStr))}${status ? ` — ${status}` : ""}`,
    day ? `${count} problem${count === 1 ? "" : "s"}, ${day.pointsEarned} pt${day.pointsEarned === 1 ? "" : "s"}` : "",
    problems,
  ]
    .filter(Boolean)
    .join("\n");

  return (
    <div
      title={title}
      className={`relative flex aspect-square flex-col justify-between border p-1 sm:p-1.5 ${tone} ${
        isToday ? "ring-1 ring-pending/70" : ""
      }`}
    >
      <span className="font-mono text-[9px] leading-none opacity-70 sm:text-[10px]">
        {Number(dateStr.slice(8))}
      </span>
      {count > 0 ? (
        <span className="text-center font-display text-base leading-none font-bold sm:text-lg">
          {count}
        </span>
      ) : off ? (
        <span className="text-center font-mono text-[9px] leading-none font-bold tracking-widest uppercase">
          off
        </span>
      ) : (
        <span />
      )}
      <span className="text-right font-mono text-[8px] leading-none opacity-70 sm:text-[9px]">
        {day && day.pointsEarned > 0 ? `${day.pointsEarned}p` : ""}
      </span>
    </div>
  );
}
