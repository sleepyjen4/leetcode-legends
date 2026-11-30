-- One-off data fix. While the 2026-12-01 deploy was rolling out, the previous
-- version of the app kept writing DailyResult rows keyed by "local midnight in
-- GROUP_TIMEZONE" (e.g. 2026-11-30T13:00Z) instead of day keys (00:00 UTC),
-- so some days showed up twice. Where a proper day-key row exists for the same
-- friend and day, it was scored with the friend's own timezone, so keep it and
-- drop the old-format one; convert any remaining old-format rows.
-- No-op if every row is already a day key.

UPDATE "DailyResult" keep
SET "debtPaid" = true
FROM "DailyResult" old
WHERE old."friendId" = keep."friendId"
  AND old."date" <> date_trunc('day', old."date")
  AND keep."date" = date_trunc('day', old."date" + INTERVAL '12 hours')
  AND old."debtPaid"
  AND NOT keep."metGoal";

DELETE FROM "DailyResult" old
USING "DailyResult" keep
WHERE old."friendId" = keep."friendId"
  AND old."date" <> date_trunc('day', old."date")
  AND keep."date" = date_trunc('day', old."date" + INTERVAL '12 hours');

DELETE FROM "DailyResult" a
USING "DailyResult" b
WHERE a."friendId" = b."friendId"
  AND a."id" <> b."id"
  AND a."date" <> date_trunc('day', a."date")
  AND b."date" <> date_trunc('day', b."date")
  AND date_trunc('day', a."date" + INTERVAL '12 hours') = date_trunc('day', b."date" + INTERVAL '12 hours')
  AND (a."createdAt", a."id") < (b."createdAt", b."id");

UPDATE "DailyResult"
SET "date" = date_trunc('day', "date" + INTERVAL '12 hours')
WHERE "date" <> date_trunc('day', "date");

-- Same for notification claims.
DELETE FROM "NotificationLog" old
USING "NotificationLog" keep
WHERE old."type" = keep."type"
  AND old."date" <> date_trunc('day', old."date")
  AND keep."date" = date_trunc('day', old."date" + INTERVAL '12 hours');

DELETE FROM "NotificationLog" a
USING "NotificationLog" b
WHERE a."type" = b."type"
  AND a."date" <> b."date"
  AND a."date" <> date_trunc('day', a."date")
  AND b."date" <> date_trunc('day', b."date")
  AND date_trunc('day', a."date" + INTERVAL '12 hours') = date_trunc('day', b."date" + INTERVAL '12 hours')
  AND (a."sentAt", a."date") < (b."sentAt", b."date");

UPDATE "NotificationLog"
SET "date" = date_trunc('day', "date" + INTERVAL '12 hours')
WHERE "date" <> date_trunc('day', "date");
