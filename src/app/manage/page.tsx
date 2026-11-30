import Link from "next/link";
import { prisma } from "@/lib/db";
import { addFriend, deleteFriend, updateFriend } from "@/lib/actions";
import { GROUP_TIMEZONE, friendTimezone } from "@/lib/scoring";
import { timezoneOptions } from "@/lib/timezones";
import { TimezoneSelect } from "@/components/TimezoneSelect";

export const dynamic = "force-dynamic";

const inputClass =
  "mt-1.5 w-full border border-border bg-bg px-3 py-2 font-mono text-sm text-text-primary outline-none placeholder:text-text-faint focus:border-legend";
const labelClass =
  "block font-mono text-[10px] tracking-widest text-text-muted uppercase";

export default async function ManagePage() {
  const friends = await prisma.friend.findMany({ orderBy: { name: "asc" } });
  const tzOptions = timezoneOptions();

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
        Manage Roster
      </h1>
      <p
        className="rise-in mb-8 max-w-xl font-mono text-xs text-text-muted"
        style={{ animationDelay: "80ms" }}
      >
        Each person&apos;s day ends at midnight in their own timezone, so
        someone overseas still has until their local 12am. Untick &quot;daily
        challenge&quot; for people who are only here for a study plan (e.g.
        RSP) — they get tracked, but never owe anything.
      </p>

      <form
        action={addFriend}
        className="rise-in mb-10 grid grid-cols-1 gap-4 border border-border bg-surface p-5 sm:grid-cols-2"
        style={{ animationDelay: "120ms" }}
      >
        <div>
          <label htmlFor="name" className={labelClass}>
            Name
          </label>
          <input id="name" name="name" required placeholder="Jen" className={inputClass} />
        </div>
        <div>
          <label htmlFor="leetcodeUsername" className={labelClass}>
            LeetCode username
          </label>
          <input
            id="leetcodeUsername"
            name="leetcodeUsername"
            required
            placeholder="jen-codes"
            className={inputClass}
          />
        </div>
        <div>
          <label htmlFor="discordId" className={labelClass}>
            Discord ID (optional)
          </label>
          <input
            id="discordId"
            name="discordId"
            placeholder="123456789012345678"
            className={inputClass}
          />
        </div>
        <div>
          <label htmlFor="timezone" className={labelClass}>
            Timezone
          </label>
          <div className="mt-1.5">
            <TimezoneSelect
              id="timezone"
              name="timezone"
              options={tzOptions}
              defaultValue={GROUP_TIMEZONE}
              className="w-full py-2"
            />
          </div>
        </div>
        <label className="flex items-center gap-2 font-mono text-xs text-text-muted">
          <input
            type="checkbox"
            name="inDailyChallenge"
            defaultChecked
            className="accent-(--legend)"
          />
          In the daily $ challenge
        </label>
        <button
          type="submit"
          className="cursor-pointer justify-self-end border border-border-strong bg-legend-dim px-5 py-2 font-mono text-xs font-bold tracking-[0.2em] text-legend uppercase transition-all hover:shadow-[0_0_20px_rgba(93,255,160,0.25)]"
        >
          + add
        </button>
      </form>

      {friends.length === 0 ? (
        <p className="rise-in font-mono text-sm text-text-muted" style={{ animationDelay: "180ms" }}>
          <span className="blink-cursor text-legend">&gt; roster empty</span>
        </p>
      ) : (
        <ul className="flex flex-col gap-2.5">
          {friends.map((friend, i) => (
            <li
              key={friend.id}
              className="rise-in flex flex-col gap-3 border border-border bg-surface px-4 py-3"
              style={{ animationDelay: `${180 + i * 60}ms` }}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <Link
                    href={`/friend/${friend.id}`}
                    className="truncate font-display text-sm font-semibold text-text-primary hover:text-legend"
                  >
                    {friend.name}
                  </Link>
                  <p className="truncate font-mono text-xs text-text-faint">
                    @{friend.leetcodeUsername}
                    {!friend.inDailyChallenge && " · tracking only"}
                  </p>
                </div>
                <form
                  action={async () => {
                    "use server";
                    await deleteFriend(friend.id);
                  }}
                >
                  <button
                    type="submit"
                    className="cursor-pointer border border-bounty/30 px-3 py-1.5 font-mono text-[10px] font-bold tracking-widest text-bounty uppercase transition-colors hover:bg-bounty-dim"
                  >
                    remove
                  </button>
                </form>
              </div>
              <form
                action={async (formData: FormData) => {
                  "use server";
                  await updateFriend(friend.id, formData);
                }}
                className="flex flex-wrap items-center gap-2"
              >
                <input
                  name="discordId"
                  aria-label="Discord ID"
                  defaultValue={friend.discordId ?? ""}
                  placeholder="Discord ID"
                  className="w-40 border border-border bg-bg px-2 py-1.5 font-mono text-xs text-text-primary outline-none placeholder:text-text-faint focus:border-legend"
                />
                <TimezoneSelect
                  name="timezone"
                  options={tzOptions}
                  defaultValue={friendTimezone(friend)}
                  className="w-56"
                />
                <label className="flex items-center gap-1.5 font-mono text-[11px] text-text-muted">
                  <input
                    type="checkbox"
                    name="inDailyChallenge"
                    defaultChecked={friend.inDailyChallenge}
                    className="accent-(--legend)"
                  />
                  daily challenge
                </label>
                <button
                  type="submit"
                  className="ml-auto cursor-pointer border border-border-strong px-2.5 py-1.5 font-mono text-[10px] font-bold tracking-widest text-text-muted uppercase transition-colors hover:text-legend"
                >
                  save
                </button>
              </form>
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
