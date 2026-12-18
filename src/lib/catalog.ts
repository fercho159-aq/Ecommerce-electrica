// Catálogo en Postgres (tabla products en el VPS). Solo servidor.
import { Pool } from "pg";
import { baseCategories, type Category, type Product } from "@/data/products";
import type { TaxFilter } from "@/data/taxonomy";

const g = globalThis as unknown as { pgPool?: Pool };
const pool = g.pgPool ?? (g.pgPool = new Pool({ connectionString: process.env.DATABASE_URL }));

type Row = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

function toProduct(r: Row): Product {
  const p: Product = {
    id: r.id, name: r.name, slug: r.slug, description: r.description,
    price: Number(r.price), category: r.category, subcategory: r.subcategory,
    brand: r.brand, sku: r.sku, model: r.model ?? "", stock: r.stock, images: r.images, specs: r.specs,
    longDescription: r.long_description ?? "", status: r.status ?? "linea", active: r.active ?? true,
    datasheets: r.datasheets ?? [], sortOrder: r.sort_order ?? 0, attrs: r.attrs ?? {},
  };
  if (r.compare_price != null) p.comparePrice = Number(r.compare_price);
  if (r.featured != null) p.featured = r.featured;
  if (r.is_new != null) p.isNew = r.is_new;
  if (r.quote_only != null) p.quoteOnly = r.quote_only;
  if (r.variant_group != null) p.variantGroup = r.variant_group;
  if (r.variant_label != null) p.variantLabel = r.variant_label;
  return p;
}

export { pool, toProduct };

// Orden por defecto: fijados a mano (sort_order) → verdes (línea) → naranjas (pedido) → descontinuados, y dentro de cada grupo por clics → con foto → nombre.
export const DEFAULT_ORDER =
  "sort_order desc, (case status when 'linea' then 0 when 'pedido' then 1 else 2 end), clicks desc, (images <> '[]'::jsonb) desc, name";

// Búsqueda por palabras (todas deben aparecer), sin acentos ni mayúsculas. unaccent no está instalada y translate() triplica el costo,
// así que las vocales de cada palabra se vuelven clases regex ([aá]). shortcut: seq scan sobre ~28k filas (~100-150 ms); si crece, índice trigram.
const HAYSTACK = `lower(concat_ws(' ', name, description, brand, sku, model, attrs::text))`;
const ACCENTS: Record<string, string> = { a: "[aá]", e: "[eé]", i: "[ií]", o: "[oó]", u: "[uúü]", n: "[nñ]" };
const UNITS: Record<string, string> = { w: "w(att?s?)?", v: "v(olt?s?)?", a: "a(mp(ere?s?)?)?" };
const UNIT_ALIAS: Record<string, string> = { watt: "w", watts: "w", volt: "v", volts: "v", amp: "a", amps: "a", ampere: "a", amperes: "a", amperio: "a", amperios: "a" };

/** Agrega las condiciones del texto `q` a `params` y devuelve el SQL (vacío si no hay palabras). */
export function searchSql(q: string, params: unknown[]): string {
  const norm = q.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/(\d)(?=[a-z])/g, "$1 ");
  const words = norm.split(/[^a-z0-9.]+/).filter(Boolean).slice(0, 8);
  const conds: string[] = [];
  for (let i = 0; i < words.length; i++) {
    const u = UNIT_ALIAS[words[i + 1]] ?? words[i + 1];
    const w = words[i].replace(/\./g, "\\.");
    if (/^\d+(\.\d+)?$/.test(words[i]) && UNITS[u]) { params.push(`\\y${w} ?${UNITS[u]}\\y`); i++; } // "12 watts" / "12w" → 12W, 12 W, 12 Watts
    else params.push(w.replace(/[aeioun]/g, (c) => ACCENTS[c]));
    conds.push(`${HAYSTACK} ~ $${params.length}`);
  }
  return conds.join(" and ");
}

// Solo lecturas públicas: siempre ocultan los desactivados.
async function query(where: string, params: unknown[] = [], tail = ""): Promise<Product[]> {
  const cond = where ? `where active and (${where.replace(/^where\s+/i, "")})` : "where active";
  const { rows } = await pool.query(
    `select * from products ${cond} order by ${DEFAULT_ORDER} ${tail}`,
    params,
  );
  return rows.map(toProduct);
}

export const getAllProducts = () => query("");
export const getProductsByIds = (ids: string[]) => query("id = any($1::text[])", [ids]);
// Destacados: los marcados a mano primero; luego los más vistos de todo el catálogo (de línea y con foto mientras no haya clics).
export async function getFeaturedProducts(n = 25): Promise<Product[]> {
  const { rows } = await pool.query(
    `select * from products where active order by featured desc, clicks desc, (status = 'linea') desc, (images <> '[]'::jsonb) desc, sort_order desc, name limit $1`,
    [n],
  );
  return rows.map(toProduct);
}

/** Cuenta una visita a la ficha. Sin bloquear: los errores solo se registran. */
export const addClick = (id: string) => {
  pool.query("update products set clicks = clicks + 1 where id = $1", [id]).catch((e) => console.error("clicks", e));
};

export async function getProductBySlug(slug: string): Promise<Product | undefined> {
  return (await query("where slug = $1", [slug]))[0];
}

export const getVariants = (p: Product) =>
  p.variantGroup ? query("where variant_group = $1", [p.variantGroup]) : Promise.resolve([]);

export const getRelated = (p: Product, n = 4) =>
  query("where category = $1 and id <> $2 and variant_group is distinct from $3", [p.category, p.id, p.variantGroup ?? null])
    .then((rows) => rows
      .sort((a, b) => Number(b.subcategory === p.subcategory) - Number(a.subcategory === p.subcategory))
      .slice(0, n));

export function searchProducts(q: string, limit?: number) {
  const params: unknown[] = [];
  const where = searchSql(q, params);
  if (!where) return Promise.resolve([]);
  return query(where, params, limit ? `limit ${Math.floor(limit)}` : "");
}

/** Marcas que coinciden con la consulta (sin acentos ni mayúsculas): prefijo de la marca o de alguna palabra. */
export function matchBrands(rows: { brand: string; count: number }[], q: string) {
  const norm = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim().replace(/\s+/g, " ");
  const nq = norm(q);
  if (nq.length < 2) return [];
  const hits = rows.flatMap((r) => {
    const nb = norm(r.brand);
    const first = nb.startsWith(nq);
    return first || (" " + nb).includes(" " + nq) ? [{ ...r, first }] : [];
  });
  hits.sort((a, b) => Number(b.first) - Number(a.first) || b.count - a.count);
  return hits.slice(0, 3).map(({ brand, count }) => ({ brand, count }));
}

export async function searchBrands(q: string) {
  const { rows } = await pool.query("select brand, count(*)::int as count from products where active and brand <> '' group by brand");
  return matchBrands(rows, q);
}

export async function getCategories(): Promise<Category[]> {
  const { rows } = await pool.query("select category, count(*)::int as n from products where active group by category");
  const counts = new Map(rows.map((r) => [r.category as string, r.n as number]));
  return baseCategories.map((c) => ({ ...c, productCount: counts.get(c.slug) ?? 0 }));
}

// ---- /productos: filtrado, facetas y paginación en SQL (el cliente solo recibe la página visible) ----
export interface FacetOption { value: string; count: number }
export interface CatalogQuery {
  cat: string; sub: string; q: string; sort: string; limit: number;
  /** Valores elegidos por attr (`brand` = columna brand, el resto = products.attrs). */
  sel: Record<string, string[]>;
}

const attrExpr = (attr: string) => {
  if (attr === "brand") return "brand";
  if (!/^[a-z_]+$/.test(attr)) throw new Error(`attr inválido: ${attr}`);
  return `attrs->>'${attr}'`;
};

/** Condiciones SQL (sin `active`) ignorando la selección del filtro `skip`. */
function catalogWhere(f: CatalogQuery, skip?: string) {
  const params: unknown[] = [];
  const conds = ["active"];
  const add = (sql: string, v: unknown) => { params.push(v); conds.push(sql.replaceAll("$?", `$${params.length}`)); };
  if (f.cat) add("category = $?", f.cat);
  if (f.sub) add("subcategory = $?", f.sub);
  if (f.q) { const w = searchSql(f.q, params); if (w) conds.push(w); }
  for (const [attr, vs] of Object.entries(f.sel)) if (attr !== skip && vs.length) add(`${attrExpr(attr)} = any($?)`, vs);
  return { where: conds.join(" and "), params };
}

export async function getCatalogPage(f: CatalogQuery, filters: TaxFilter[]) {
  const { where, params } = catalogWhere(f);
  const order = f.sort === "name" ? "name" : DEFAULT_ORDER;

  const [products, total, facets, subs] = await Promise.all([
    pool.query(`select * from products where ${where} order by ${order} limit ${Math.floor(f.limit)}`, params)
      .then((r) => r.rows.map(toProduct)),
    pool.query(`select count(*)::int as n from products where ${where}`, params).then((r) => r.rows[0].n as number),
    // Cada faceta cuenta sin su propia selección, para poder sumar opciones del mismo filtro.
    Promise.all(filters.map(async (flt) => {
      const w = catalogWhere(f, flt.attr);
      const e = attrExpr(flt.attr);
      const { rows } = await pool.query(
        `select ${e} as value, count(*)::int as count from products where ${w.where} and ${e} <> '' group by 1`,
        w.params,
      );
      const rank = (v: string) => { const i = flt.options?.indexOf(v) ?? -1; return i < 0 ? 1e6 : i; };
      const options: FacetOption[] = rows.sort((a, b) => rank(a.value) - rank(b.value) || a.value.localeCompare(b.value, "es", { numeric: true }));
      return { filter: flt, options };
    })),
    f.cat
      ? pool.query("select subcategory, count(*)::int as n from products where active and category = $1 group by 1", [f.cat]).then((r) => r.rows)
      : Promise.resolve([]),
  ]);

  const subCounts: Record<string, number> = Object.fromEntries(subs.map((r) => [r.subcategory, r.n]));
  return { products, total, facets: facets.filter((x) => x.options.length > 0), subCounts };
}
