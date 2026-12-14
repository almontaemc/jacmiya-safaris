import "server-only";
import { createHash, randomBytes, randomInt, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { db } from "./db";
import { sendEmail } from "./mail";

/**
 * Email sign-in codes for the Owner account.
 *
 * After the right password, the Owner gets no session yet: a 6-digit code is
 * emailed to OWNER_2FA_EMAIL and the browser holds only an httpOnly cookie
 * naming the pending challenge. The session starts once the code is entered.
 * While OWNER_2FA_EMAIL is unset, two-step sign-in is off.
 */

export const CHALLENGE_COOKIE = "jm_2fa";
const CODE_MINUTES = 10;
const MAX_ATTEMPTS = 5;

export function twoFactorEmail(): string | null {
  const v = process.env.OWNER_2FA_EMAIL?.trim();
  return v ? v : null;
}

/** Whether this account must enter an emailed code after its password. */
export function needsTwoFactor(role: string): boolean {
  return role === "Owner" && twoFactorEmail() !== null;
}

// The table is also in db/schema.sql; creating it here means the feature works
// even if `npm run db:migrate` was not re-run after this change.
let tableReady: Promise<unknown> | null = null;
function ensureTable() {
  tableReady ??= db()`
    create table if not exists login_challenges (
      id         text primary key,
      user_id    text not null references users(id) on delete cascade,
      code_hash  text not null,
      attempts   integer not null default 0,
      expires_at timestamptz not null,
      created_at timestamptz not null default now()
    )
  `.catch((err) => { tableReady = null; throw err; });
  return tableReady;
}

function hashCode(challengeId: string, code: string): string {
  return createHash("sha256").update(`${challengeId}:${code}`).digest("hex");
}

/** "fred@example.com" -> "f***@example.com", for showing where the code went. */
export function maskEmail(email: string): string {
  const [name, domain] = email.split("@");
  return `${name.slice(0, 1)}***@${domain ?? ""}`;
}

/** Creates a challenge for this user, emails the code, and sets the challenge cookie. */
export async function startChallenge(userId: string): Promise<void> {
  const to = twoFactorEmail();
  if (!to) throw new Error("OWNER_2FA_EMAIL is not set");
  await ensureTable();

  const id = randomBytes(24).toString("base64url");
  const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
  const expires = new Date(Date.now() + CODE_MINUTES * 60_000);

  // One live code per account: signing in again replaces the previous code.
  await db()`delete from login_challenges where user_id = ${userId} or expires_at < now()`;
  await db()`
    insert into login_challenges (id, user_id, code_hash, expires_at)
    values (${id}, ${userId}, ${hashCode(id, code)}, ${expires.toISOString()})
  `;

  await sendEmail({
    to,
    subject: `Jacmiya admin sign-in code: ${code}`,
    text: `Your Jacmiya admin sign-in code is ${code}. It expires in ${CODE_MINUTES} minutes. If you did not just try to sign in, someone has the Owner password: change it.`,
    html: `<div style="font-family:Arial,sans-serif;color:#111827">
      <p>Your Jacmiya admin sign-in code is:</p>
      <p style="font-size:28px;font-weight:700;letter-spacing:6px;margin:12px 0">${code}</p>
      <p style="color:#6b7280;font-size:13px">It expires in ${CODE_MINUTES} minutes.</p>
      <p style="color:#6b7280;font-size:13px">If nobody just tried to sign in to the Owner account, someone has its password: change it under Admin &rarr; Account.</p>
    </div>`,
  });

  (await cookies()).set(CHALLENGE_COOKIE, id, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/api/auth",
    expires,
  });
}

type CheckResult = { userId: string; error?: undefined } | { userId?: undefined; error: string };

/** Checks a code against this browser's pending challenge. On success the challenge is used up. */
export async function checkCode(code: string): Promise<CheckResult> {
  await ensureTable();
  const store = await cookies();
  const id = store.get(CHALLENGE_COOKIE)?.value;
  const again = "This code has expired. Sign in again to get a new one.";
  if (!id) return { error: again };

  const rows = (await db()`
    select id, user_id, code_hash, attempts, expires_at > now() as live
    from login_challenges where id = ${id}
  `) as { id: string; user_id: string; code_hash: string; attempts: number; live: boolean }[];
  const row = rows[0];
  if (!row || !row.live) {
    store.delete({ name: CHALLENGE_COOKIE, path: "/api/auth" });
    return { error: again };
  }
  if (row.attempts >= MAX_ATTEMPTS) {
    await db()`delete from login_challenges where id = ${id}`;
    store.delete({ name: CHALLENGE_COOKIE, path: "/api/auth" });
    return { error: "Too many wrong codes. Sign in again to get a new one." };
  }

  const given = Buffer.from(hashCode(id, code.trim()));
  const expected = Buffer.from(row.code_hash);
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) {
    await db()`update login_challenges set attempts = attempts + 1 where id = ${id}`;
    const left = MAX_ATTEMPTS - row.attempts - 1;
    return { error: left > 0 ? `That code is not right. ${left} ${left === 1 ? "try" : "tries"} left.` : "Too many wrong codes. Sign in again to get a new one." };
  }

  await db()`delete from login_challenges where id = ${id}`;
  store.delete({ name: CHALLENGE_COOKIE, path: "/api/auth" });
  return { userId: row.user_id };
}
