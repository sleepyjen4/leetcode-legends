import { NextRequest, NextResponse } from "next/server";

// If CRON_SECRET is set, every request must carry it as a bearer token,
// so randoms can't trigger syncs, backfills or Discord posts.
// Returns the 401 to send, or null when the request may go ahead.
export function rejectUnlessCron(req: NextRequest): NextResponse | null {
  const secret = process.env.CRON_SECRET;
  if (!secret) return null;
  if (req.headers.get("authorization") === `Bearer ${secret}`) return null;
  return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
}
