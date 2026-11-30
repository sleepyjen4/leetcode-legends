import { NextRequest, NextResponse } from "next/server";
import { syncRecentDays } from "@/lib/scoring";
import {
  notifyRemindersIfNeeded,
  notifyStudyDeadlinesIfNeeded,
} from "@/lib/notify";

export const dynamic = "force-dynamic";

// Safe to run as often as you like (e.g. hourly): each person is reminded at
// most once per day of theirs, and each study-plan deadline at most once a day.
export async function GET(req: NextRequest) {
  if (process.env.CRON_SECRET) {
    const auth = req.headers.get("authorization");
    if (auth !== `Bearer ${process.env.CRON_SECRET}`) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
  }

  try {
    const synced = await syncRecentDays();
    await notifyRemindersIfNeeded(synced);
    await notifyStudyDeadlinesIfNeeded();
    return NextResponse.json({
      results: synced.map(({ friend, today, days, error }) => ({
        friend: friend.name,
        today,
        error,
        ...days.get(today),
      })),
    });
  } catch (err) {
    return NextResponse.json(
      { error: (err as Error).message },
      { status: 500 },
    );
  }
}
