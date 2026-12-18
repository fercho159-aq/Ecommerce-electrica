import { NextResponse, type NextRequest } from "next/server";
import type { Banner } from "@/lib/admin-api";
import { BANNER_FIELDS, handle, validateBanner } from "@/lib/admin-products";
import { denyUnlessAdmin } from "@/lib/auth";
import { pool } from "@/lib/catalog";

export const GET = () => handle(async () => {
  const deny = await denyUnlessAdmin();
  if (deny) return deny;
  const { rows } = await pool.query(`select ${BANNER_FIELDS} from banners order by sort_order, id`);
  return NextResponse.json(rows as Banner[]);
});

export const POST = (req: NextRequest) => handle(async () => {
  const deny = await denyUnlessAdmin();
  if (deny) return deny;
  const data = validateBanner(await req.json().catch(() => null), true);
  const cols = Object.keys(data);
  const { rows } = await pool.query(
    `insert into banners (${cols.join(", ")}) values (${cols.map((_, i) => `$${i + 1}`).join(", ")}) returning ${BANNER_FIELDS}`,
    Object.values(data));
  return NextResponse.json(rows[0] as Banner, { status: 201 });
});
