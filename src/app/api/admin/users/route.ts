import { NextResponse, type NextRequest } from "next/server";
import type { AdminUser } from "@/lib/admin-api";
import { handle, AdminError } from "@/lib/admin-products";
import { denyUnlessAdmin, hashPassword } from "@/lib/auth";
import { pool } from "@/lib/catalog";
import { USER_FIELDS, validateUser } from "./validate";

export const GET = () => handle(async () => {
  const deny = await denyUnlessAdmin();
  if (deny) return deny;
  const { rows } = await pool.query(`select ${USER_FIELDS} from admin_users order by active desc, name, email`);
  return NextResponse.json(rows as AdminUser[]);
});

export const POST = (req: NextRequest) => handle(async () => {
  const deny = await denyUnlessAdmin();
  if (deny) return deny;
  const u = validateUser(await req.json().catch(() => null), true);
  if (u.email === (process.env.ADMIN_EMAIL ?? "").toLowerCase()) throw new AdminError(409, "Ese email ya existe", "email");
  const { rows } = await pool.query(
    `insert into admin_users (email, name, role, password_hash, active) values ($1, $2, $3, $4, $5)
     on conflict (email) do nothing returning ${USER_FIELDS}`,
    [u.email, u.name ?? "", u.role, hashPassword(u.password!), u.active ?? true]);
  if (!rows[0]) throw new AdminError(409, "Ese email ya existe", "email");
  return NextResponse.json(rows[0] as AdminUser, { status: 201 });
});
