// Catálogos PDF (tabla catalogs). Solo servidor.
import { pool } from "@/lib/catalog";

export interface CatalogRow { id: number; brand: string; title: string; description: string; file: string }

const DEFAULTS: CatalogRow[] = [
  { id: 1, brand: "Simon", title: "Simon Serie 25 gama neutra", description: "Apagadores, contactos y placas Simon Serie 25 en gama neutra.", file: "" },
  { id: 2, brand: "Simon", title: "Simon Serie 26", description: "Mecanismos y placas Simon Serie 26.", file: "" },
  { id: 3, brand: "Simon", title: "Simon S82 Prisma", description: "Línea Simon S82 Prisma.", file: "" },
  { id: 4, brand: "Tecnolite", title: "Tecnolite Catálogo 2026", description: "Iluminación Tecnolite: catálogo general 2026.", file: "" },
];

export async function getCatalogs(): Promise<CatalogRow[]> {
  try {
    const { rows } = await pool.query("select id, brand, title, description, file from catalogs order by sort_order, id");
    if (rows.length) return rows.map((r) => ({ ...r, description: r.description ?? "", file: r.file ?? "" }));
  } catch { /* tabla ausente: usa los de código */ }
  return DEFAULTS;
}
