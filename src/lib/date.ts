export function formatDateInTimezone(date: Date, timeZone: string): string {
  // en-CA formats as YYYY-MM-DD, which is what we want.
  return new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

export function todayInTimezone(timeZone: string): string {
  return formatDateInTimezone(new Date(), timeZone);
}

export function addDays(dateStr: string, days: number): string {
  const d = new Date(`${dateStr}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

// Returns the UTC instant corresponding to local midnight of `dateStr` in `timeZone`.
export function zonedMidnightUtc(dateStr: string, timeZone: string): Date {
  const assumedUtc = new Date(`${dateStr}T00:00:00Z`);
  // The offset can differ between UTC midnight and local midnight on DST
  // change days, so resolve it once, then re-resolve at the guessed instant.
  const first = new Date(
    assumedUtc.getTime() + zoneOffsetMs(assumedUtc, timeZone),
  );
  return new Date(assumedUtc.getTime() + zoneOffsetMs(first, timeZone));
}

// Returns (UTC instant - local wall clock read as UTC) for `at` in `timeZone`.
function zoneOffsetMs(at: Date, timeZone: string): number {
  const fmt = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hour12: false,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
  const parts = fmt.formatToParts(at);
  const get = (type: string) =>
    parts.find((p) => p.type === type)?.value ?? "00";
  const hour = get("hour") === "24" ? "00" : get("hour");
  const localAsUtc = new Date(
    `${get("year")}-${get("month")}-${get("day")}T${hour}:${get("minute")}:${get("second")}Z`,
  );
  return at.getTime() - localAsUtc.getTime();
}

// Calendar days are stored as "day keys": that calendar date at 00:00 UTC.
// A day key names a date, not an instant, so it means the same day whatever
// timezone the friend it belongs to is in.
export function dayKey(dateStr: string): Date {
  return new Date(`${dateStr}T00:00:00Z`);
}

// True for a proper day key (00:00:00.000 UTC). Anything else is a leftover
// from the pre-timezone version of the app and is ignored.
export function isDayKey(date: Date): boolean {
  return date.getTime() % 86_400_000 === 0;
}

export function dayKeyToStr(date: Date): string {
  return date.toISOString().slice(0, 10);
}

// The instant `dateStr` ends for someone in `timeZone`: their next local midnight.
export function deadlineFor(dateStr: string, timeZone: string): Date {
  return zonedMidnightUtc(addDays(dateStr, 1), timeZone);
}

export function isValidTimezone(timeZone: string): boolean {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone });
    return true;
  } catch {
    return false;
  }
}

export function allTimezones(): string[] {
  const zones = Intl.supportedValuesOf("timeZone");
  return zones.includes("UTC") ? zones : ["UTC", ...zones];
}

// e.g. "UTC+11", "UTC-4:30"
export function utcOffsetLabel(timeZone: string, at: Date = new Date()): string {
  const minutes = Math.round(-zoneOffsetMs(at, timeZone) / 60000);
  const sign = minutes < 0 ? "-" : "+";
  const abs = Math.abs(minutes);
  const h = Math.floor(abs / 60);
  const m = abs % 60;
  return `UTC${sign}${h}${m ? `:${String(m).padStart(2, "0")}` : ""}`;
}

export function localHour(timeZone: string, at: Date = new Date()): number {
  const hour = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hour: "numeric",
    hour12: false,
  }).format(at);
  return Number(hour) % 24;
}

export function localTimeLabel(timeZone: string, at: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-US", {
    timeZone,
    hour: "numeric",
    minute: "2-digit",
  }).format(at);
}

// "5h 12m", "48m", "0m"
export function formatDuration(ms: number): string {
  const totalMinutes = Math.max(0, Math.floor(ms / 60000));
  const h = Math.floor(totalMinutes / 60);
  const m = totalMinutes % 60;
  return h > 0 ? `${h}h ${m}m` : `${m}m`;
}

export function daysBetween(fromStr: string, toStr: string): number {
  return Math.round(
    (dayKey(toStr).getTime() - dayKey(fromStr).getTime()) / 86_400_000,
  );
}

// 0 = Monday ... 6 = Sunday
export function weekdayIndex(dateStr: string): number {
  return (dayKey(dateStr).getUTCDay() + 6) % 7;
}

export function monthOf(dateStr: string): string {
  return dateStr.slice(0, 7);
}

export function addMonths(monthStr: string, months: number): string {
  const [y, m] = monthStr.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + months, 1));
  return d.toISOString().slice(0, 7);
}

export function daysInMonth(monthStr: string): string[] {
  const [y, m] = monthStr.split("-").map(Number);
  const count = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return Array.from(
    { length: count },
    (_, i) => `${monthStr}-${String(i + 1).padStart(2, "0")}`,
  );
}

export function isMonthStr(value: unknown): value is string {
  return typeof value === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(value);
}

export function isDateStr(value: unknown): value is string {
  return (
    typeof value === "string" &&
    /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    dayKeyToStr(dayKey(value)) === value
  );
}

export function formatMonthLabel(monthStr: string): string {
  return dayKey(`${monthStr}-01`).toLocaleDateString("en-US", {
    timeZone: "UTC",
    month: "long",
    year: "numeric",
  });
}

// Labels a day key ("Mon, Dec 1").
export function formatDateLabel(date: Date): string {
  return date.toLocaleDateString("en-US", {
    timeZone: "UTC",
    weekday: "short",
    month: "short",
    day: "numeric",
  });
}
