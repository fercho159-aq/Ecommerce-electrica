import { NextResponse, type NextRequest } from "next/server";
import type { Catalog } from "@/lib/admin-api";
import { AdminError, CATALOG_FIELDS, handle, validateCatalog } from "@/lib/admin-products";
import { denyUnlessAdmin } from "@/lib/auth";
import { pool } from "@/lib/catalog";

type Ctx = { params: Promise<{ id: string }> };

async function catalogId(ctx: Ctx) {
  const id = (await ctx.params).id;
  if (!/^\d{1,9}$/.test(id)) throw new AdminError(404, "Catálogo no encontrado");
  return Number(id);
}

export const PUT = (req: NextRequest, ctx: Ctx) => handle(async () => {
  const deny = await denyUnlessAdmin();
  if (deny) return deny;
  const id = await catalogId(ctx);
  const data = validateCatalog(await req.json().catch(() => null), false);
  const sets = Object.keys(data).map((k, i) => `${k} = $${i + 2}`);
  const { rows } = await pool.query(
    `update catalogs set ${sets.length ? sets.join(", ") : "id = id"} where id = $1 returning ${CATALOG_FIELDS}`,
    [id, ...Object.values(data)]);
  if (!rows[0]) throw new AdminError(404, "Catálogo no encontrado");
  return NextResponse.json(rows[0] as Catalog);
});

export const DELETE = (_req: NextRequest, ctx: Ctx) => handle(async () => {
  const deny = await denyUnlessAdmin();
  if (deny) return deny;
  const { rowCount } = await pool.query("delete from catalogs where id = $1", [await catalogId(ctx)]);
  if (!rowCount) throw new AdminError(404, "Catálogo no encontrado");
  return NextResponse.json({ ok: true });
});
