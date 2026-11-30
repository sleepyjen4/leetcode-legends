"use client";

import { useRef } from "react";

export interface TimezoneOption {
  value: string;
  label: string;
}

// A timezone <select> with a button that fills in this browser's own zone.
export function TimezoneSelect({
  name,
  id,
  options,
  defaultValue,
  className = "",
}: {
  name: string;
  id?: string;
  options: TimezoneOption[];
  defaultValue: string;
  className?: string;
}) {
  const ref = useRef<HTMLSelectElement>(null);

  function useMine() {
    const mine = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (ref.current && options.some((o) => o.value === mine)) {
      ref.current.value = mine;
    }
  }

  return (
    <span className="flex items-center gap-1.5">
      <select
        ref={ref}
        id={id}
        name={name}
        defaultValue={defaultValue}
        className={`min-w-0 border border-border bg-bg px-2 py-1.5 font-mono text-xs text-text-primary outline-none focus:border-legend ${className}`}
      >
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
      <button
        type="button"
        onClick={useMine}
        title="Use this device's timezone"
        className="shrink-0 cursor-pointer border border-border px-2 py-1.5 font-mono text-[10px] font-bold tracking-widest text-text-muted uppercase transition-colors hover:text-legend"
      >
        mine
      </button>
    </span>
  );
}
