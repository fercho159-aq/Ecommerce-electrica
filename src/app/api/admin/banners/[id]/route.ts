import { NextResponse, type NextRequest } from "next/server";
import type { Banner } from "@/lib/admin-api";
import { AdminError, BANNER_FIELDS, handle, validateBanner } from "@/lib/admin-products";
import { denyUnlessAdmin } from "@/lib/auth";
import { pool } from "@/lib/catalog";

type Ctx = { params: Promise<{ id: string }> };

async function bannerId(ctx: Ctx) {
  const id = (await ctx.params).id;
  if (!/^\d{1,9}$/.test(id)) throw new AdminError(404, "Banner no encontrado");
  return Number(id);
}

export const PUT = (req: NextRequest, ctx: Ctx) => handle(async () => {
  const deny = await denyUnlessAdmin();
  if (deny) return deny;
  const id = await bannerId(ctx);
  const data = validateBanner(await req.json().catch(() => null), false);
  const sets = Object.keys(data).map((k, i) => `${k} = $${i + 2}`);
  const { rows } = await pool.query(
    `update banners set ${sets.length ? sets.join(", ") : "id = id"} where id = $1 returning ${BANNER_FIELDS}`,
    [id, ...Object.values(data)]);
  if (!rows[0]) throw new AdminError(404, "Banner no encontrado");
  return NextResponse.json(rows[0] as Banner);
});

export const DELETE = (_req: NextRequest, ctx: Ctx) => handle(async () => {
  const deny = await denyUnlessAdmin();
  if (deny) return deny;
  const { rowCount } = await pool.query("delete from banners where id = $1", [await bannerId(ctx)]);
  if (!rowCount) throw new AdminError(404, "Banner no encontrado");
  return NextResponse.json({ ok: true });
});
