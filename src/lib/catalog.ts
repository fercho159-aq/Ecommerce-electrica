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

// Orden por defecto (respuesta al punto 14): orden manual del admin → con foto → de línea → nombre.
export const DEFAULT_ORDER = "sort_order desc, (images <> '[]'::jsonb) desc, (status = 'linea') desc, name";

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
export const getFeaturedProducts = () => query("where featured");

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
  return query(
    "where name ilike $1 or description ilike $1 or brand ilike $1 or sku ilike $1 or model ilike $1",
    [`%${q.replace(/[\\%_]/g, "\\$&")}%`],
    limit ? `limit ${Math.floor(limit)}` : "",
  );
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
  if (f.q) add("(name ilike $? or description ilike $? or brand ilike $? or sku ilike $? or model ilike $?)", `%${f.q.replace(/[\\%_]/g, "\\$&")}%`);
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
