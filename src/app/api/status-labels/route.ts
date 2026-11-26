import { NextResponse } from "next/server";
import { pool } from "@/lib/catalog";

export const dynamic = "force-dynamic";

const DEFAULTS = {
  linea: { label: "De línea", color: "#10B981" },
  pedido: { label: "Sobre pedido", color: "#F59E0B" },
  descontinuado: { label: "Descontinuado", color: "#E30613" },
};

export async function GET() {
  let value = DEFAULTS;
  try {
    const { rows } = await pool.query("select value from settings where key = 'status_labels'");
    if (rows[0]) value = { ...DEFAULTS, ...rows[0].value };
  } catch { /* usa defaults */ }
  return NextResponse.json(value);
}
