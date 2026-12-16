/**
 * DEVELOPMENT ONLY: a test parent login with a known password, so the parent app can be tried.
 * Uses an example.test address (never delivered). Refuses to run in production.
 *   pnpm exec tsx --env-file-if-exists=.env src/scripts/create-mock-parent.ts
 */
import { env } from "../config/env";
import { hashPassword } from "../lib/crypto";
import { db, disconnectDb } from "../lib/db";

const EMAIL = "mock-parent@example.test";
const PASSWORD = "MockParent123";

async function main() {
  if (env().NODE_ENV === "production") throw new Error("create-mock-parent is for development only");
  const data = {
    name: "Mock Parent",
    mobile: "9999999999",
    role: "PARENT" as const,
    status: "ACTIVE" as const,
    approvedAt: new Date(),
    passwordHash: await hashPassword(PASSWORD),
    passwordChangedAt: new Date(),
    failedLoginCount: 0,
    lockedUntil: null,
    tempPasswordHash: null,
    tempPasswordExpiresAt: null,
  };
  await db().user.upsert({ where: { email: EMAIL }, create: { email: EMAIL, ...data }, update: data });
  console.log(`Ready: ${EMAIL} / ${PASSWORD} (ACTIVE, parent)`);
}

main()
  .catch((err) => {
    console.error(err instanceof Error ? err.message : err);
    process.exitCode = 1;
  })
  .finally(() => disconnectDb());
