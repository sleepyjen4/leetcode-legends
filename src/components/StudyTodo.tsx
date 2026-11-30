import { setTaskCount } from "@/lib/plan-actions";

// A to-do item's control for one person. Checkbox tasks toggle; counters
// (target > 1) step up and down. Server-action forms, so no client JS needed.
export function TaskControl({
  planId,
  taskId,
  friendId,
  count,
  target,
  overdue = false,
  compact = false,
  label,
}: {
  planId: string;
  taskId: string;
  friendId: string;
  count: number;
  target: number;
  overdue?: boolean;
  compact?: boolean;
  label?: string;
}) {
  const done = count >= target;
  const tone = done
    ? "border-legend/60 bg-legend-dim text-legend"
    : overdue
      ? "border-bounty/50 text-bounty"
      : "border-border-strong text-text-faint hover:text-legend";

  if (target <= 1) {
    return (
      <form action={setTaskCount.bind(null, planId, taskId, friendId, done ? 0 : 1)}>
        <button
          type="submit"
          aria-pressed={done}
          aria-label={label ? `${done ? "Untick" : "Tick"} ${label}` : done ? "Untick" : "Tick"}
          className={`flex h-5 w-5 cursor-pointer items-center justify-center border font-mono text-[11px] leading-none transition-colors ${tone}`}
        >
          {done ? "✓" : overdue && compact ? "✗" : ""}
        </button>
      </form>
    );
  }

  if (compact) {
    // Grid cell: click to add one; at the target, click to reset.
    return (
      <form
        action={setTaskCount.bind(null, planId, taskId, friendId, done ? 0 : count + 1)}
      >
        <button
          type="submit"
          title={done ? "Done — click to reset" : "Add one"}
          className={`cursor-pointer border px-1.5 py-0.5 font-mono text-[10px] font-bold transition-colors ${tone}`}
        >
          {count}/{target}
        </button>
      </form>
    );
  }

  return (
    <span className="flex items-center gap-1">
      <form action={setTaskCount.bind(null, planId, taskId, friendId, count - 1)}>
        <button
          type="submit"
          disabled={count === 0}
          aria-label="One less"
          className="flex h-5 w-5 cursor-pointer items-center justify-center border border-border font-mono text-xs text-text-muted hover:text-legend disabled:cursor-default disabled:opacity-30"
        >
          −
        </button>
      </form>
      <span
        className={`min-w-10 border px-1.5 py-0.5 text-center font-mono text-[11px] font-bold ${tone}`}
      >
        {count}/{target}
      </span>
      <form action={setTaskCount.bind(null, planId, taskId, friendId, count + 1)}>
        <button
          type="submit"
          disabled={done}
          aria-label="One more"
          className="flex h-5 w-5 cursor-pointer items-center justify-center border border-border font-mono text-xs text-text-muted hover:text-legend disabled:cursor-default disabled:opacity-30"
        >
          +
        </button>
      </form>
    </span>
  );
}

export function AutoBadge() {
  return (
    <span
      title="Ticks itself from LeetCode on each sync"
      className="border border-border px-1 py-px font-mono text-[8px] tracking-widest text-text-faint uppercase"
    >
      auto
    </span>
  );
}

// "Week bar + 7/9 · 78%"
export function WeekProgress({
  done,
  total,
  className = "",
}: {
  done: number;
  total: number;
  className?: string;
}) {
  const p = total > 0 ? Math.round((done / total) * 100) : 0;
  return (
    <div className={`flex items-center gap-2 ${className}`}>
      <div className="h-1.5 flex-1 overflow-hidden bg-white/5">
        <div
          className={`h-full ${p >= 100 ? "bg-legend" : p > 0 ? "bg-legend/60" : ""}`}
          style={{ width: `${p}%` }}
        />
      </div>
      <span
        className={`w-9 shrink-0 text-right font-mono text-[11px] ${
          p >= 100 ? "font-bold text-legend" : "text-text-muted"
        }`}
      >
        {p}%
      </span>
    </div>
  );
}
