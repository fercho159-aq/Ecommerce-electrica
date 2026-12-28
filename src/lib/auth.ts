// Sesión del admin. Solo servidor (route handlers y middleware con runtime nodejs).
import { createHmac, randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import type { NextResponse } from "next/server";

export const SESSION_COOKIE = "esm_admin";
/** Pista para la UI pública; nunca sirve para autorizar. */
export const UI_COOKIE = "esm_admin_ui";
/** Pista del rol para el sidebar del admin; nunca sirve para autorizar. */
export const ROLE_COOKIE = "esm_admin_role";
const TTL = 12 * 60 * 60; // segundos

export type Role = "admin" | "auxiliar";
export const ROLES: readonly Role[] = ["admin", "auxiliar"];
/** uid 0 = admin de env (ADMIN_EMAIL); >0 = fila de admin_users. */
export interface Session { role: Role; uid: number }

function secret() {
  const s = process.env.SESSION_SECRET;
  if (!s || s.length < 16) throw new Error("SESSION_SECRET falta o es muy corto");
  return s;
}

const sign = (payload: string) => createHmac("sha256", secret()).update(payload).digest("hex");

function safeEqual(a: string, b: string) {
  const x = Buffer.from(a), y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

/** Hash con formato `scrypt$<salt hex>$<hash hex>` (ver scripts/hash-password.mjs). */
export function hashPassword(password: string) {
  const salt = randomBytes(16);
  return `scrypt$${salt.toString("hex")}$${scryptSync(password, salt, 64).toString("hex")}`;
}

export function verifyPassword(password: string, stored: string) {
  const [alg, salt, hash] = stored.split("$");
  if (alg !== "scrypt" || !salt || !hash) return false;
  const got = scryptSync(password, Buffer.from(salt, "hex"), hash.length / 2).toString("hex");
  return safeEqual(got, hash);
}

// Se verifica contra este hash cuando el email no existe, para que el tiempo no delate qué emails hay.
let dummyHash: string | undefined;

/** Admin de env o usuario activo de admin_users. Devuelve la sesión o null. */
export async function checkCredentials(email: string, password: string): Promise<Session | null> {
  const e = email.trim().toLowerCase();
  const envEmail = (process.env.ADMIN_EMAIL ?? "").toLowerCase();
  if (envEmail && safeEqual(e, envEmail)) {
    return verifyPassword(password, process.env.ADMIN_PASSWORD_HASH ?? "") ? { role: "admin", uid: 0 } : null;
  }
  const { pool } = await import("@/lib/catalog");
  const { rows } = await pool.query<{ id: number; role: Role; password_hash: string }>(
    "select id, role, password_hash from admin_users where email = $1 and active", [e]);
  const ok = verifyPassword(password, rows[0]?.password_hash ?? (dummyHash ??= hashPassword(randomBytes(8).toString("hex"))));
  return ok && rows[0] ? { role: rows[0].role, uid: rows[0].id } : null;
}

/** Valor de la cookie: `<exp unix>.<role>.<uid>.<hmac>`. Solo valida firma y expiración. */
export function verifySession(value: string | undefined): Session | null {
  const parts = value?.split(".") ?? [];
  if (parts.length !== 4) return null;
  const [exp, role, uid, mac] = parts;
  if (!/^\d+$/.test(exp) || Number(exp) * 1000 < Date.now()) return null;
  if (!ROLES.includes(role as Role) || !/^\d+$/.test(uid)) return null;
  return safeEqual(mac, sign(`${exp}.${role}.${uid}`)) ? { role: role as Role, uid: Number(uid) } : null;
}

/**
 * Firma + estado actual en BD: un usuario desactivado o borrado pierde la sesión en la
 * siguiente petición, y un cambio de rol aplica de inmediato. El admin de env no consulta BD.
 */
export async function currentSession(value: string | undefined): Promise<Session | null> {
  const s = verifySession(value);
  if (!s || s.uid === 0) return s;
  const { pool } = await import("@/lib/catalog");
  const { rows } = await pool.query<{ role: Role }>("select role from admin_users where id = $1 and active", [s.uid]);
  return rows[0] ? { role: rows[0].role, uid: s.uid } : null;
}

/** Para rutas fuera del middleware (upload, importar): null si hay sesión, si no la respuesta 401. */
export async function denyUnlessSession(): Promise<Response | null> {
  const { cookies } = await import("next/headers");
  return (await currentSession((await cookies()).get(SESSION_COOKIE)?.value)) ? null : Response.json({ error: "No autorizado" }, { status: 401 });
}

/** Segunda barrera (además del middleware) en rutas solo-admin: null si pasa, si no la respuesta 401/403. */
export async function denyUnlessAdmin(): Promise<Response | null> {
  const { cookies } = await import("next/headers");
  const s = await currentSession((await cookies()).get(SESSION_COOKIE)?.value);
  if (s?.role === "admin") return null;
  return Response.json({ error: s ? "Sin permiso" : "No autorizado" }, { status: s ? 403 : 401 });
}

export function sessionValue(s: Session, exp = Math.floor(Date.now() / 1000) + TTL) {
  const payload = `${exp}.${s.role}.${s.uid}`;
  return `${payload}.${sign(payload)}`;
}

export function setSessionCookies(res: NextResponse, s: Session) {
  const base = { path: "/", sameSite: "lax" as const, secure: process.env.NODE_ENV === "production", maxAge: TTL };
  res.cookies.set(SESSION_COOKIE, sessionValue(s), { ...base, httpOnly: true });
  res.cookies.set(UI_COOKIE, "1", base);
  res.cookies.set(ROLE_COOKIE, s.role, base);
  return res;
}

export function clearSessionCookies(res: NextResponse) {
  for (const c of [SESSION_COOKIE, UI_COOKIE, ROLE_COOKIE]) res.cookies.set(c, "", { path: "/", maxAge: 0 });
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
