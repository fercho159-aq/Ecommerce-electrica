// Sesión del admin. Solo servidor (route handlers y middleware con runtime nodejs).
import { createHmac, scryptSync, timingSafeEqual } from "node:crypto";
import type { NextResponse } from "next/server";

export const SESSION_COOKIE = "esm_admin";
/** Pista para la UI pública; nunca sirve para autorizar. */
export const UI_COOKIE = "esm_admin_ui";
const TTL = 12 * 60 * 60; // segundos

function secret() {
  const s = process.env.SESSION_SECRET;
  if (!s || s.length < 16) throw new Error("SESSION_SECRET falta o es muy corto");
  return s;
}

const sign = (exp: string) => createHmac("sha256", secret()).update(exp).digest("hex");

function safeEqual(a: string, b: string) {
  const x = Buffer.from(a), y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

/** Hash con formato `scrypt$<salt hex>$<hash hex>` (ver scripts/hash-password.mjs). */
export function verifyPassword(password: string, stored: string) {
  const [alg, salt, hash] = stored.split("$");
  if (alg !== "scrypt" || !salt || !hash) return false;
  const got = scryptSync(password, Buffer.from(salt, "hex"), hash.length / 2).toString("hex");
  return safeEqual(got, hash);
}

export function checkCredentials(email: string, password: string) {
  const okEmail = safeEqual(email.trim().toLowerCase(), (process.env.ADMIN_EMAIL ?? "").toLowerCase());
  const okPass = verifyPassword(password, process.env.ADMIN_PASSWORD_HASH ?? "");
  return okEmail && okPass && !!process.env.ADMIN_EMAIL;
}

/** Valor de la cookie: `<exp unix>.<hmac>`. */
export function verifySession(value: string | undefined): boolean {
  if (!value) return false;
  const [exp, mac] = value.split(".");
  if (!exp || !mac || !/^\d+$/.test(exp) || Number(exp) * 1000 < Date.now()) return false;
  return safeEqual(mac, sign(exp));
}

export function setSessionCookies(res: NextResponse) {
  const exp = String(Math.floor(Date.now() / 1000) + TTL);
  const base = { path: "/", sameSite: "lax" as const, secure: process.env.NODE_ENV === "production", maxAge: TTL };
  res.cookies.set(SESSION_COOKIE, `${exp}.${sign(exp)}`, { ...base, httpOnly: true });
  res.cookies.set(UI_COOKIE, "1", base);
  return res;
}

export function clearSessionCookies(res: NextResponse) {
  res.cookies.set(SESSION_COOKIE, "", { path: "/", maxAge: 0 });
  res.cookies.set(UI_COOKIE, "", { path: "/", maxAge: 0 });
  return res;
}

// shortcut: limitador en memoria por proceso; si se corre más de una instancia, moverlo a la BD.
const attempts = new Map<string, { n: number; reset: number }>();
const MAX_ATTEMPTS = 10, WINDOW = 15 * 60 * 1000;

/** true si la IP aún puede intentar; cuenta el intento. */
export function allowLoginAttempt(ip: string) {
  const now = Date.now();
  const a = attempts.get(ip);
  if (!a || a.reset < now) { attempts.set(ip, { n: 1, reset: now + WINDOW }); return true; }
  return ++a.n <= MAX_ATTEMPTS;
}
export const resetLoginAttempts = (ip: string) => attempts.delete(ip);
