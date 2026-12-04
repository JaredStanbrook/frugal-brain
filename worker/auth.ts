/**
 * One owner, one password. The session is a signed expiry time in an
 * HttpOnly cookie: no session table, nothing to look up per request.
 */
import { hmacHex, sameString } from "./crypto";
import type { AppEnv } from "./env";

export const COOKIE = "fb_session";
export const SESSION_DAYS = 30;
const LOCKOUT_FAILURES = 5;
const LOCKOUT_MINUTES = 15;

export const authConfigured = (env: AppEnv) => Boolean(env.OWNER_PASSWORD && env.SESSION_SECRET);

export async function issueSession(env: AppEnv, now = Date.now()) {
  const expires = String(now + SESSION_DAYS * 86_400_000);
  return `${expires}.${await hmacHex(env.SESSION_SECRET!, expires)}`;
}

export async function validSession(env: AppEnv, cookie: string | undefined, now = Date.now()) {
  if (!cookie || !env.SESSION_SECRET) return false;
  const [expires, mac] = cookie.split(".");
  if (!expires || !mac || !(Number(expires) > now)) return false;
  return sameString(mac, await hmacHex(env.SESSION_SECRET, expires));
}

export async function lockedOut(db: D1Database, now = Date.now()) {
  const row = await db
    .prepare("SELECT COUNT(*) AS n FROM login_failures WHERE created_at >= ?")
    .bind(new Date(now - LOCKOUT_MINUTES * 60_000).toISOString())
    .first<{ n: number }>();
  return (row?.n ?? 0) >= LOCKOUT_FAILURES;
}

export async function checkPassword(db: D1Database, env: AppEnv, password: string) {
  if (!authConfigured(env)) return false;
  if (await sameString(password, env.OWNER_PASSWORD!)) return true;
  await db.prepare("INSERT INTO login_failures DEFAULT VALUES").run();
  return false;
}
