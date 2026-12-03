import { NextResponse, type NextRequest } from "next/server";
import type { AdminUser } from "@/lib/admin-api";
import { AdminError, handle } from "@/lib/admin-products";
import { SESSION_COOKIE, denyUnlessAdmin, hashPassword, verifySession } from "@/lib/auth";
import { pool } from "@/lib/catalog";
import { USER_FIELDS, validateUser } from "../validate";

type Ctx = { params: Promise<{ id: string }> };

async function userId(ctx: Ctx) {
  const id = (await ctx.params).id;
  if (!/^\d{1,9}$/.test(id)) throw new AdminError(404, "Usuario no encontrado");
  return Number(id);
}

// Evita que un admin de BD se quite a sí mismo el acceso (el de env no está en la tabla).
const isSelf = (req: NextRequest, id: number) => verifySession(req.cookies.get(SESSION_COOKIE)?.value)?.uid === id;

export const PUT = (req: NextRequest, ctx: Ctx) => handle(async () => {
  const deny = await denyUnlessAdmin();
  if (deny) return deny;
  const id = await userId(ctx);
  const { password, ...u } = validateUser(await req.json().catch(() => null), false);
  if (isSelf(req, id) && (u.active === false || u.role === "auxiliar"))
    throw new AdminError(400, "No puedes desactivarte ni quitarte el rol de admin");
  if (u.email && u.email === (process.env.ADMIN_EMAIL ?? "").toLowerCase()) throw new AdminError(409, "Ese email ya existe", "email");
  const data: Record<string, unknown> = { ...u };
  if (password) data.password_hash = hashPassword(password);
  const cols = Object.keys(data);
  const sets = cols.map((k, i) => `${k} = $${i + 2}`);
  try {
    const { rows } = await pool.query(
      `update admin_users set ${sets.length ? sets.join(", ") : "id = id"} where id = $1 returning ${USER_FIELDS}`,
      [id, ...Object.values(data)]);
    if (!rows[0]) throw new AdminError(404, "Usuario no encontrado");
    return NextResponse.json(rows[0] as AdminUser);
  } catch (e) {
    if ((e as { code?: string }).code === "23505") throw new AdminError(409, "Ese email ya existe", "email");
    throw e;
  }
});

export const DELETE = (req: NextRequest, ctx: Ctx) => handle(async () => {
  const deny = await denyUnlessAdmin();
  if (deny) return deny;
  const id = await userId(ctx);
  if (isSelf(req, id)) throw new AdminError(400, "No puedes borrar tu propio usuario");
  const { rowCount } = await pool.query("delete from admin_users where id = $1", [id]);
  if (!rowCount) throw new AdminError(404, "Usuario no encontrado");
  return NextResponse.json({ ok: true });
});
