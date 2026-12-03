import { NextResponse, type NextRequest } from "next/server";
import type { Catalog } from "@/lib/admin-api";
import { CATALOG_FIELDS, handle, validateCatalog } from "@/lib/admin-products";
import { denyUnlessAdmin } from "@/lib/auth";
import { pool } from "@/lib/catalog";

export const GET = () => handle(async () => {
  const deny = await denyUnlessAdmin();
  if (deny) return deny;
  const { rows } = await pool.query(`select ${CATALOG_FIELDS} from catalogs order by sort_order, id`);
  return NextResponse.json(rows as Catalog[]);
});

export const POST = (req: NextRequest) => handle(async () => {
  const deny = await denyUnlessAdmin();
  if (deny) return deny;
  const data = validateCatalog(await req.json().catch(() => null), true);
  const cols = Object.keys(data);
  const { rows } = await pool.query(
    `insert into catalogs (${cols.join(", ")}) values (${cols.map((_, i) => `$${i + 1}`).join(", ")}) returning ${CATALOG_FIELDS}`,
    Object.values(data));
  return NextResponse.json(rows[0] as Catalog, { status: 201 });
});
