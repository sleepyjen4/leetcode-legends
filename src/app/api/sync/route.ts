import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import {
  syncAllFriends,
  syncRecentDays,
  latestFinishedDay,
} from "@/lib/scoring";
import { isDateStr } from "@/lib/date";
import { notifySummaryIfNeeded } from "@/lib/notify";

export const dynamic = "force-dynamic";

// GET is what Vercel Cron hits daily. If CRON_SECRET is set, require it as a
// bearer token so randoms can't trigger syncs (or the Discord post)
// off-schedule. This is also the only path that posts the daily webhook
// notification — the dashboard's "Sync now" button calls syncRecentDays
// directly as a server action (see actions.ts) and never hits this route, so
// clicking it repeatedly during the day never spams the group chat.
export async function GET(req: NextRequest) {
  if (process.env.CRON_SECRET) {
    const auth = req.headers.get("authorization");
    if (auth !== `Bearer ${process.env.CRON_SECRET}`) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
  }

  const dateParam = req.nextUrl.searchParams.get("date");
  if (dateParam) return backfill(dateParam);

  try {
    // Everyone gets their own today + yesterday re-synced. The summary is for
    // the latest day that has ended for *everyone* — with friends overseas
    // that can be a day behind the group's own "yesterday".
    const friends = await prisma.friend.findMany();
    const summaryDay = latestFinishedDay(friends);
    const synced = await syncRecentDays([summaryDay]);
    await notifySummaryIfNeeded(summaryDay, synced);

    return NextResponse.json({
      summaryDay,
      results: synced.map(({ friend, today, days, error }) => ({
        friend: friend.name,
        today,
        error,
        days: Object.fromEntries(days),
      })),
    });
  } catch (err) {
    return NextResponse.json(
      { error: (err as Error).message },
      { status: 500 },
    );
  }
}

// POST is available for manual/scripted syncs (e.g. backfilling a specific
// ?date=) but nothing in the UI calls it. Never sends the webhook notification.
export async function POST(req: NextRequest) {
  const dateParam = req.nextUrl.searchParams.get("date");
  if (dateParam) return backfill(dateParam);
  try {
    const synced = await syncRecentDays();
    return NextResponse.json({ synced: synced.length });
  } catch (err) {
    return NextResponse.json(
      { error: (err as Error).message },
      { status: 500 },
    );
  }
}

async function backfill(dateParam: string) {
  if (!isDateStr(dateParam)) {
    return NextResponse.json(
      { error: "date must be YYYY-MM-DD" },
      { status: 400 },
    );
  }
  try {
    return NextResponse.json(await syncAllFriends(dateParam));
  } catch (err) {
    return NextResponse.json(
      { error: (err as Error).message },
      { status: 500 },
    );
  }
}
