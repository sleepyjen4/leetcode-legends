import { allTimezones, utcOffsetLabel } from "./date";
import type { TimezoneOption } from "@/components/TimezoneSelect";

// Options for a timezone picker, labelled with each zone's current UTC offset.
export function timezoneOptions(): TimezoneOption[] {
  const now = new Date();
  return allTimezones().map((tz) => ({
    value: tz,
    label: `${tz.replaceAll("_", " ")} (${utcOffsetLabel(tz, now)})`,
  }));
}
