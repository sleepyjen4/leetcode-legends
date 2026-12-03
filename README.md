# Leetcode Legends

A tracker for the deal: 3+ LeetCode points a day (easy=1, medium=2, hard=3) or it's $5 to the group. Verification is automatic — it reads each friend's public LeetCode activity, no manual check-in.

## How it works

- Everyone's added once (name + LeetCode username) on the `/manage` page. No login.
- A daily sync (automatic, via cron — see Deploying below) pulls each person's accepted submissions for the day from LeetCode's public API, looks up each problem's difficulty, and totals the points.
- Only *new* problems count. Re-solving something you've already solved never scores, including problems solved before you were added: each sync checks newly seen solves against your LeetCode profile's solved counts, which a re-solve doesn't change.
- The dashboard (`/`) shows who's done for today and who owes what. Each person's page (`/friend/[id]`) has their full history and a "mark $5 paid" button once someone actually settles up in real life.
- A day only counts as "missed" once it's over — today always shows "in progress" until the next sync finalizes it.
- Optional: set `DISCORD_WEBHOOK_URL` and the daily cron will post yesterday's finalized standings straight to your group chat — no need to open the site at all. Off by default.
- **Timezones:** each person can have their own timezone (set on `/manage`, with a "mine" button that picks up your device's zone). Their day — and the deadline — runs midnight to midnight *in their timezone*, so someone overseas still has until their local 12am. People with no timezone set use `GROUP_TIMEZONE`. The dashboard shows a live countdown to each person's midnight.
- **Calendar & stats:** each person's page has a month calendar (problems solved per day, coloured by goal met / missed / day off), plus current and longest streak, totals with an easy/medium/hard split, and goal hit rate.
- **Days off:** anyone can take a day off (today or later, never retroactively) from their page. It doesn't cost $5 and doesn't break a streak. Capped per calendar month by `MAX_DAYS_OFF_PER_MONTH` (default 2; 0 turns days off off).
- **Tracking-only members:** untick "daily challenge" on `/manage` for people who are only here for a study plan — they're synced and get a calendar, but never owe anything and don't appear in the standings or Discord posts.
- **Study plans (e.g. RSP):** `/plans` holds weekly to-do lists. Each week has tasks people tick off (counters too, e.g. "Mock interview swaps x3"), LeetCode targets that tick themselves (new Easy/Medium/Hard problems first solved within that week, in each person's own timezone), and optional specific problems. "View as" on a plan shows one person's own checklist; the group view is a grid anyone can tick in. The dashboard and each person's page show this week's progress and overall progress. **+ create rsp plan** sets up the whole RSP 2026–27 program (14 weeks, 20 Nov to 23 Feb) from `src/lib/rsp-template.ts`. If the webhook is set, the reminder cron posts when a week is due today or tomorrow and tags whoever isn't done.

## Local setup

1. **Install dependencies**

   ```bash
   npm install
   ```

2. **Get a Postgres database.** [Neon](https://neon.tech) — sign up, create a project, and copy both connection strings it gives you: the pooled one (default) and the direct one (toggle "Pooled connection" off, or swap `-pooler` out of the hostname).

3. **Set up your `.env`**

   ```bash
   cp .env.example .env
   ```

   Then fill in:
   - `DATABASE_URL` — the **pooled** connection string from step 2 (used at runtime)
   - `DIRECT_DATABASE_URL` — the **direct** (unpooled) connection string (used only by Prisma Migrate — pooled connections don't support the advisory lock migrations need)
   - `GROUP_TIMEZONE` — an IANA timezone name (e.g. `Australia/Sydney`, `America/New_York`): the default timezone for anyone who hasn't set their own
   - `MAX_DAYS_OFF_PER_MONTH` — optional, defaults to `2`
   - `REMINDER_LOCAL_HOUR` — optional. Only remind people once it's at least this hour (0–23) in *their* timezone. Pair it with an hourly `/api/reminder` cron (Vercel Pro) so everyone gets nudged in their own evening; each person is still reminded at most once per day. Unset = remind everyone who's behind whenever the cron runs.
   - leave `CRON_SECRET` blank locally
   - `DISCORD_WEBHOOK_URL` — optional. In Discord: **Server Settings → Integrations → Webhooks → New Webhook**, pick the channel, copy the URL. Leave blank if you don't want the daily group-chat post.

4. **Create the database tables**

   ```bash
   npx prisma migrate dev --name init
   ```

5. **Run it**
   ```bash
   npm run dev
   ```
   Open [http://localhost:3000](http://localhost:3000), go to **Manage friends**, and add everyone with their real LeetCode usernames. Then hit **Sync now** on the dashboard to pull real data.

## Notes

- The LeetCode data comes from LeetCode's public (unofficial) endpoints — no API key needed, but also no guarantee LeetCode won't change them. If syncing starts failing for everyone at once, that's the first place to check (`src/lib/leetcode.ts`).
- There's no auth — anyone with the link can view the dashboard and add/remove friends on `/manage`. That matches the "pick your name, we trust each other" spirit of the deal, but means don't share the link outside the group.
- **Windows: `npm install` fails with `EPERM ... query_engine-windows.dll.node`** if `npm run dev` is still running in another terminal — it holds the Prisma query engine file open, so `prisma generate` (which runs automatically via `postinstall`) can't overwrite it. Stop the dev server first, then retry `npm install`.
- **Overseas friends and the daily post:** the summary is for the most recent day that has *ended for everyone* in the challenge. If someone is behind UTC (e.g. in the US), that can be a day behind Sydney's "yesterday" when the cron runs; to keep it prompt, schedule the `/api/sync` cron shortly after the westernmost person's midnight.
- **Migrations on deploy:** `npm run build` applies pending migrations (`scripts/migrate.mjs`), except on Vercel preview deployments, so a PR's preview can't change the production database before it's merged. If your previews have their own database (e.g. a Neon branch per preview), set `MIGRATE_ON_PREVIEW=1` in Vercel's Preview environment.
- Set `CRON_SECRET` in production: both `/api/sync` (GET and POST) and `/api/reminder` are open to anyone without it.
- The Discord/Slack post only fires from the real daily cron (`GET /api/sync`), never from clicking "Sync now" on the dashboard — otherwise every manual click during the day would re-post to the chat. To test it before the cron runs, hit `/api/sync` directly with your `CRON_SECRET` as a bearer token; it's safe to do this more than once since a given day only ever gets posted once (tracked in the `NotificationLog` table).
