"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { prisma } from "./db";
import {
  syncRecentDays,
  syncFriend,
  clearFutureDays,
  friendToday,
  GROUP_TIMEZONE,
  MAX_DAYS_OFF_PER_MONTH,
} from "./scoring";
import {
  addDays,
  addMonths,
  dayKey,
  isDateStr,
  isValidTimezone,
  monthOf,
} from "./date";

// Null means "same as the group" — so changing GROUP_TIMEZONE moves them too.
function readTimezone(formData: FormData): string | null {
  const tz = String(formData.get("timezone") ?? "").trim();
  return tz && tz !== GROUP_TIMEZONE && isValidTimezone(tz) ? tz : null;
}

function revalidateAll() {
  revalidatePath("/");
  revalidatePath("/manage");
  revalidatePath("/friend/[id]", "page");
  revalidatePath("/plans");
  revalidatePath("/plans/[id]", "page");
}

export async function addFriend(formData: FormData) {
  const name = String(formData.get("name") ?? "").trim();
  const leetcodeUsername = String(formData.get("leetcodeUsername") ?? "").trim();
  const discordId = String(formData.get("discordId") ?? "").trim();

  if (!name || !leetcodeUsername) {
    throw new Error("Name and LeetCode username are both required.");
  }

  await prisma.friend.create({
    data: {
      name,
      leetcodeUsername,
      discordId: discordId || null,
      timezone: readTimezone(formData),
      inDailyChallenge: formData.get("inDailyChallenge") === "on",
    },
  });
  revalidateAll();
}

export async function updateFriend(friendId: string, formData: FormData) {
  const discordId = String(formData.get("discordId") ?? "").trim();
  const before = await prisma.friend.findUnique({ where: { id: friendId } });

  const friend = await prisma.friend.update({
    where: { id: friendId },
    data: {
      discordId: discordId || null,
      timezone: readTimezone(formData),
      inDailyChallenge: formData.get("inDailyChallenge") === "on",
    },
  });

  // New timezone: today/yesterday mean different hours now, so clear any days
  // that are in their future and re-score the last two straight away.
  if (before && before.timezone !== friend.timezone) {
    const today = friendToday(friend);
    await clearFutureDays(friend.id, today);
    try {
      await syncFriend(friend, [addDays(today, -1), today]);
    } catch {
      // LeetCode unreachable — the next sync will catch up.
    }
  }
  revalidateAll();
}

export async function deleteFriend(friendId: string) {
  await prisma.friend.delete({ where: { id: friendId } });
  revalidateAll();
}

export async function markDebtPaid(resultId: string, paid: boolean) {
  await prisma.dailyResult.update({
    where: { id: resultId },
    data: { debtPaid: paid },
  });
  revalidatePath("/");
  revalidatePath("/friend/[id]", "page");
}

export async function triggerSyncNow() {
  await syncRecentDays();
  revalidateAll();
}

function noticeRedirect(friendId: string, notice: string): never {
  redirect(`/friend/${friendId}?notice=${encodeURIComponent(notice)}`);
}

export async function addDayOff(friendId: string, formData: FormData) {
  const dateStr = String(formData.get("date") ?? "");
  const reason = String(formData.get("reason") ?? "").trim().slice(0, 120);

  const friend = await prisma.friend.findUnique({ where: { id: friendId } });
  if (!friend) noticeRedirect(friendId, "Friend not found.");
  if (!isDateStr(dateStr)) noticeRedirect(friendId, "Pick a date.");
  if (MAX_DAYS_OFF_PER_MONTH === 0)
    noticeRedirect(friendId, "Days off are turned off for this group.");

  // No retroactive passes: only today or later, in the friend's own timezone.
  if (dateStr < friendToday(friend))
    noticeRedirect(friendId, "Days off can only be taken for today or later.");

  const month = monthOf(dateStr);
  const usedThisMonth = await prisma.dayOff.count({
    where: {
      friendId,
      date: { gte: dayKey(`${month}-01`), lt: dayKey(`${addMonths(month, 1)}-01`) },
    },
  });
  if (usedThisMonth >= MAX_DAYS_OFF_PER_MONTH)
    noticeRedirect(
      friendId,
      `Already used ${MAX_DAYS_OFF_PER_MONTH} day${MAX_DAYS_OFF_PER_MONTH === 1 ? "" : "s"} off in that month.`,
    );

  await prisma.dayOff.upsert({
    where: { friendId_date: { friendId, date: dayKey(dateStr) } },
    update: { reason: reason || null },
    create: { friendId, date: dayKey(dateStr), reason: reason || null },
  });
  revalidatePath("/");
  revalidatePath("/friend/[id]", "page");
}

export async function removeDayOff(friendId: string, dateStr: string) {
  const friend = await prisma.friend.findUnique({ where: { id: friendId } });
  if (!friend || !isDateStr(dateStr)) return;
  // Past days off stay put — removing one would retroactively create a debt.
  if (dateStr < friendToday(friend)) return;
  await prisma.dayOff.deleteMany({
    where: { friendId, date: dayKey(dateStr) },
  });
  revalidatePath("/");
  revalidatePath("/friend/[id]", "page");
}
