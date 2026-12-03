import type { MetadataRoute } from "next";
import { TAXONOMY } from "@/data/taxonomy";
import { pool } from "@/lib/catalog";

export const BASE = "https://tienda-electrica.appsoluciones.duckdns.org";
export const dynamic = "force-dynamic";

// Next no escapa <loc>: el & de las query strings debe ir como &amp; (XML válido).
const AMP = "&amp;";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const { rows } = await pool.query<{ slug: string; updated_at: Date | null }>(
    "select slug, updated_at from products where active",
  );
  const now = new Date();
  const fixed = ["", "/productos", "/catalogos", "/contacto", "/calculadoras", "/politicas/privacidad"];
  const cats = TAXONOMY.flatMap((c) => [
    { url: `${BASE}/productos?cat=${encodeURIComponent(c.slug)}` },
    ...c.subcategories.map((s) => ({
      url: `${BASE}/productos?cat=${encodeURIComponent(c.slug)}${AMP}sub=${encodeURIComponent(s.slug)}`,
    })),
  ]);
  return [
    ...fixed.map((p) => ({ url: `${BASE}${p}`, lastModified: now })),
    ...cats.map((c) => ({ ...c, lastModified: now })),
    ...rows.map((r) => ({
      url: `${BASE}/producto/${encodeURIComponent(r.slug)}`,
      lastModified: r.updated_at ?? now,
    })),
  ];
}
