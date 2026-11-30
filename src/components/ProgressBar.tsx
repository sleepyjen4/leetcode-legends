export function ProgressBar({
  value,
  total,
  className = "",
}: {
  value: number;
  total: number;
  className?: string;
}) {
  const pct = total > 0 ? Math.round((value / total) * 100) : 0;
  return (
    <div
      role="progressbar"
      aria-valuenow={pct}
      aria-valuemin={0}
      aria-valuemax={100}
      className={`h-1.5 w-full overflow-hidden bg-white/5 ${className}`}
    >
      <div
        className={`h-full ${pct >= 100 ? "bg-legend" : "bg-legend/60"}`}
        style={{ width: `${pct}%` }}
      />
    </div>
  );
}
