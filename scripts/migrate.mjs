// Runs `prisma migrate deploy` as part of `npm run build`, except on Vercel
// preview deployments.
//
// If your previews have their own database (e.g. a Neon branch per preview),
// set MIGRATE_ON_PREVIEW=1 in Vercel's Preview environment to migrate it.
import { spawnSync } from "node:child_process";

if (
  process.env.VERCEL_ENV === "preview" &&
  process.env.MIGRATE_ON_PREVIEW !== "1"
) {
  console.log(
    "Preview deployment: skipping prisma migrate deploy (set MIGRATE_ON_PREVIEW=1 to run it).",
  );
  process.exit(0);
}

const result = spawnSync("prisma migrate deploy", {
  stdio: "inherit",
  shell: true,
});
process.exit(result.status ?? 1);
