import { NextResponse, type NextRequest } from "next/server";
import type { StatusLabels } from "@/lib/admin-api";
import { AdminError, handle } from "@/lib/admin-products";
import { denyUnlessAdmin } from "@/lib/auth";
import { pool } from "@/lib/catalog";

const KEYS = ["linea", "pedido", "descontinuado"] as const;

export const GET = () => handle(async () => {
  const { rows } = await pool.query("select value from settings where key = 'status_labels'");
  return NextResponse.json((rows[0]?.value ?? {}) as StatusLabels);
});

export const PUT = (req: NextRequest) => handle(async () => {
  const deny = await denyUnlessAdmin();
  if (deny) return deny;
  const body = await req.json().catch(() => null);
  const value = {} as StatusLabels;
  for (const k of KEYS) {
    const v = body?.[k];
    if (typeof v?.label !== "string" || !v.label.trim() || v.label.length > 80)
      throw new AdminError(400, `Etiqueta de "${k}" requerida (hasta 80 caracteres)`, k);
    if (typeof v.color !== "string" || !/^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(v.color))
      throw new AdminError(400, `Color de "${k}" debe ser hex (#rrggbb)`, k);
    value[k] = { label: v.label.trim(), color: v.color };
  }
  await pool.query(
    "insert into settings (key, value) values ('status_labels', $1) on conflict (key) do update set value = excluded.value",
    [JSON.stringify(value)]);
  return NextResponse.json(value);
});
