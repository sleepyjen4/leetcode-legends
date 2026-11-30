"use client";

import { useEffect, useState } from "react";

function format(ms: number): string {
  if (ms <= 0) return "time's up";
  const totalMinutes = Math.floor(ms / 60000);
  const h = Math.floor(totalMinutes / 60);
  const m = totalMinutes % 60;
  return h > 0 ? `${h}h ${m}m left` : `${m}m left`;
}

// Time left until `deadline` (the person's local midnight), ticking live.
export function Countdown({
  deadline,
  className = "",
}: {
  deadline: string;
  className?: string;
}) {
  const target = new Date(deadline).getTime();
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(id);
  }, []);

  const ms = target - now;
  const urgent = ms > 0 && ms < 3 * 3600_000;
  return (
    <span
      suppressHydrationWarning
      className={`${urgent ? "text-bounty" : ""} ${className}`}
    >
      ⏱ {format(ms)}
    </span>
  );
}
