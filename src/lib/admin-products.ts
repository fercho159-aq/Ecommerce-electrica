// SQL del admin de productos. Solo servidor; a diferencia de catalog.ts incluye inactivos.
import { randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import type { Pool, PoolClient } from "pg";
import type { Product } from "@/data/products";
import type { BannerInput, BrandCount, CatalogInput, ProductInput, ProductListQuery, ProductListResponse } from "@/lib/admin-api";
import { DEFAULT_ORDER, pool, toProduct } from "@/lib/catalog";
import { TAXONOMY } from "@/data/taxonomy";
import { canonicalBrand } from "@/data/brands";
import { applySubbrand, isUrl, validateProductInput, type Taxonomy } from "@/lib/excel-import";

export const TAXONOMY_SLUGS: Taxonomy = Object.fromEntries(TAXONOMY.map((c) => [c.slug, c.subcategories.map((s) => s.slug)]));

export class AdminError extends Error {
  constructor(public status: number, message: string, public field?: string) { super(message); }
}

/** Convierte AdminError / errores de validación en respuestas JSON {error, field?}. */
export async function handle(fn: () => Promise<Response>): Promise<Response> {
  try {
    return await fn();
  } catch (e) {
    if (e instanceof AdminError) return NextResponse.json({ error: e.message, field: e.field }, { status: e.status });
    console.error(e);
    return NextResponse.json({ error: "Error interno" }, { status: 500 });
  }
}

type Db = Pool | PoolClient;

// camelCase de ProductInput → columna; los jsonb se mandan como texto JSON.
const COLS: Record<keyof ProductInput, string> = {
  sku: "sku", model: "model", name: "name", description: "description", longDescription: "long_description",
  brand: "brand", category: "category", subcategory: "subcategory", status: "status", active: "active",
  featured: "featured", isNew: "is_new", sortOrder: "sort_order", images: "images", datasheets: "datasheets",
  specs: "specs", attrs: "attrs", variantGroup: "variant_group", variantLabel: "variant_label",
};
const JSONB = new Set(["images", "datasheets", "specs", "attrs"]);
const toParam = (k: string, v: unknown) => (JSONB.has(k) ? JSON.stringify(v) : v);

const slugify = (s: string) =>
  s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 80) || "producto";

async function uniqueSlug(db: Db, base: string, exceptId?: string) {
  const { rows } = await db.query("select slug from products where (slug = $1 or slug like $1 || '-%') and id is distinct from $2", [base, exceptId ?? null]);
  const taken = new Set(rows.map((r) => r.slug));
  let slug = base;
  for (let i = 2; taken.has(slug); i++) slug = `${base}-${i}`;
  return slug;
}

function rethrowUnique(e: unknown, sku?: string | null): never {
  const err = e as { code?: string; constraint?: string };
  if (err.code === "23505" && err.constraint === "products_sku_key")
    throw new AdminError(409, `El SKU "${sku}" ya está asignado a otro producto`, "sku");
  throw e;
}

export function validate(raw: unknown, create: boolean, current?: Product) {
  const v = validateProductInput(raw, { create, taxonomy: TAXONOMY_SLUGS, current });
  if (!v.ok) throw new AdminError(400, v.error, v.field);
  return v.data;
}

export const listQuery = (s: URLSearchParams) => Object.fromEntries(
  ["q", "brand", "submarca", "linea", "cat", "sub", "status", "active", "page", "pageSize"].map((k) => [k, s.get(k) ?? undefined]),
) as ProductListQuery;

/** WHERE de la pantalla de Productos; lo comparten el listado y la exportación. */
function productWhere(q: ProductListQuery) {
  const where: string[] = [];
  const params: unknown[] = [];
  const add = (sql: string, v: unknown) => { params.push(v); where.push(sql.replaceAll("?", `$${params.length}`)); };
  if (q.q?.trim()) add("(sku ilike ? or model ilike ? or name ilike ? or brand ilike ?)", `%${q.q.trim().replace(/[\\%_]/g, "\\$&")}%`);
  if (q.brand) add("brand = ?", q.brand);
  if (q.submarca) add("attrs->>'submarca' = ?", q.submarca);
  if (q.linea) add("attrs->>'linea' = ?", q.linea);
  if (q.cat) add("category = ?", q.cat);
  if (q.sub) add("subcategory = ?", q.sub);
  if (q.status) add("status = ?", q.status);
  if (q.active === "1" || q.active === "0") add("active = ?", q.active === "1");
  return { cond: where.length ? `where ${where.join(" and ")}` : "", params };
}

export async function listProducts(q: ProductListQuery): Promise<ProductListResponse> {
  const { cond, params } = productWhere(q);
  const pageSize = Math.min(Math.max(Math.floor(Number(q.pageSize)) || 50, 1), 200);
  const page = Math.max(Math.floor(Number(q.page)) || 1, 1);
  const [{ rows }, count] = await Promise.all([
    pool.query(`select * from products ${cond} order by ${DEFAULT_ORDER}, id limit ${pageSize} offset ${(page - 1) * pageSize}`, params),
    pool.query(`select count(*)::int as n from products ${cond}`, params),
  ]);
  return { items: rows.map(toProduct), total: count.rows[0].n };
}

export async function getProduct(id: string, db: Db = pool): Promise<Product | undefined> {
  const { rows } = await db.query("select * from products where id = $1", [id]);
  return rows[0] && toProduct(rows[0]);
}

/** data ya validado con create=true. */
export async function createProduct(input: ProductInput, db: Db = pool): Promise<Product> {
  const data = applySubbrand(input, input.attrs);
  let id = data.sku ? `esm-${slugify(data.sku)}` : `esm-${randomBytes(5).toString("hex")}`;
  if (await getProduct(id, db)) id = `${id}-${randomBytes(3).toString("hex")}`;
  const slug = await uniqueSlug(db, slugify([data.name, data.model].filter(Boolean).join(" ")));
  const entries = Object.entries(data).filter(([k]) => k in COLS);
  const cols = ["id", "slug", "source", ...entries.map(([k]) => COLS[k as keyof ProductInput])];
  const vals = [id, slug, "admin", ...entries.map(([k, v]) => toParam(k, v))];
  try {
    const { rows } = await db.query(
      `insert into products (${cols.join(", ")}) values (${cols.map((_, i) => `$${i + 1}`).join(", ")}) returning *`, vals);
    return toProduct(rows[0]);
  } catch (e) { rethrowUnique(e, data.sku); }
}

/** data ya validado; solo cambia las claves presentes. */
export async function updateProduct(id: string, input: ProductInput, db: Db = pool): Promise<Product> {
  const keepAttrs = input.attrs === undefined && input.brand !== undefined && canonicalBrand(input.brand).submarca;
  const data = applySubbrand(input, input.attrs ?? (keepAttrs ? (await getProduct(id, db))?.attrs : undefined));
  const entries = Object.entries(data).filter(([k]) => k in COLS);
  const sets = entries.map(([k], i) => `${COLS[k as keyof ProductInput]} = $${i + 2}`);
  try {
    const { rows } = await db.query(
      `update products set ${[...sets, "updated_at = now()"].join(", ")} where id = $1 returning *`,
      [id, ...entries.map(([k, v]) => toParam(k, v))]);
    if (!rows[0]) throw new AdminError(404, "Producto no encontrado");
    return toProduct(rows[0]);
  } catch (e) { rethrowUnique(e, data.sku); }
}

/** Borra el producto y guarda su fila completa en productos_borrados, en una sola sentencia. */
export async function deleteProduct(id: string, db: Db = pool): Promise<void> {
  const { rowCount } = await db.query(
    `with del as (delete from products where id = $1 returning to_jsonb(products) as data)
     insert into productos_borrados (id, data) select $1, data from del`, [id]);
  if (!rowCount) throw new AdminError(404, "Producto no encontrado");
}

/** Marcas, submarcas y sus líneas con número de productos, para los filtros del panel. */
export async function listBrands(): Promise<BrandCount[]> {
  const { rows } = await pool.query(
    `select brand, '' as submarca, '' as linea, count(*)::int as count from products where brand <> '' group by brand
     union all
     select brand, attrs->>'submarca', '', count(*)::int from products where brand <> '' and attrs->>'submarca' <> '' group by 1, 2
     union all
     select brand, '', attrs->>'linea', count(*)::int from products where brand <> '' and attrs->>'linea' <> '' group by 1, 3
     union all
     select brand, attrs->>'submarca', attrs->>'linea', count(*)::int from products
       where brand <> '' and attrs->>'submarca' <> '' and attrs->>'linea' <> '' group by 1, 2, 3
     order by 1, 2, 3`);
  return rows;
}

/** Productos (incluye inactivos) para exportar a Excel; sin filtros, todos. */
export async function allProductsForExport(q: ProductListQuery = {}): Promise<Product[]> {
  const { cond, params } = productWhere(q);
  const { rows } = await pool.query(`select * from products ${cond} order by category, subcategory, ${DEFAULT_ORDER}, id`, params);
  return rows.map(toProduct);
}

// ---- Catálogos PDF ----

export const CATALOG_FIELDS = `id, brand, title, description, file, sort_order as "sortOrder"`;

/** Valida un body de catálogo; create exige brand y title. Devuelve columnas → valor. */
export function validateCatalog(raw: unknown, create: boolean): Record<string, unknown> {
  const r = (raw && typeof raw === "object" ? raw : {}) as CatalogInput;
  const out: Record<string, unknown> = {};
  for (const k of ["brand", "title"] as const) {
    if (r[k] === undefined && !create) continue;
    if (typeof r[k] !== "string" || !r[k]!.trim()) throw new AdminError(400, `${k} es obligatorio`, k);
    out[k] = r[k]!.trim();
  }
  if (r.description !== undefined) {
    if (typeof r.description !== "string") throw new AdminError(400, "description debe ser texto", "description");
    out.description = r.description.trim();
  }
  if (r.file !== undefined) {
    if (r.file !== "" && !isUrl(r.file)) throw new AdminError(400, "file debe ser una URL que empiece con / o https:// (o vacío)", "file");
    out.file = r.file;
  }
  if (r.sortOrder !== undefined) {
    if (!Number.isInteger(r.sortOrder)) throw new AdminError(400, "sortOrder debe ser entero", "sortOrder");
    out.sort_order = r.sortOrder;
  }
  return out;
}

// ---- Banners ----

export const BANNER_FIELDS = `id, title, image, image_mobile as "imageMobile", href, active, sort_order as "sortOrder"`;

/** href de banner: vacío, ruta propia ("/x", no "//" ni "/\") o https://. Bloquea javascript: y similares. */
export const isBannerHref = (s: string) => s === "" || /^(\/(?![/\\])\S*|https:\/\/\S+)$/.test(s);

/** Valida un body de banner; create exige title e image. Devuelve columnas → valor. */
export function validateBanner(raw: unknown, create: boolean): Record<string, unknown> {
  const r = (raw && typeof raw === "object" ? raw : {}) as BannerInput;
  const out: Record<string, unknown> = {};
  for (const k of ["title", "image"] as const) {
    if (r[k] === undefined && !create) continue;
    if (typeof r[k] !== "string" || !r[k]!.trim()) throw new AdminError(400, `${k} es obligatorio`, k);
    out[k] = r[k]!.trim();
  }
  if (out.image !== undefined && !isUrl(out.image)) throw new AdminError(400, "image debe ser una URL que empiece con / o https://", "image");
  if (r.imageMobile !== undefined) {
    if (typeof r.imageMobile !== "string" || (r.imageMobile !== "" && !isUrl(r.imageMobile))) throw new AdminError(400, "imageMobile debe ser una URL que empiece con / o https:// (o vacío)", "imageMobile");
    out.image_mobile = r.imageMobile;
  }
  if (r.href !== undefined) {
    if (typeof r.href !== "string" || !isBannerHref(r.href.trim())) throw new AdminError(400, "href debe ser una ruta que empiece con / o una URL https:// (o vacío)", "href");
    out.href = r.href.trim();
  }
  if (r.active !== undefined) {
    if (typeof r.active !== "boolean") throw new AdminError(400, "active debe ser booleano", "active");
    out.active = r.active;
  }
  if (r.sortOrder !== undefined) {
    if (!Number.isInteger(r.sortOrder)) throw new AdminError(400, "sortOrder debe ser entero", "sortOrder");
    out.sort_order = r.sortOrder;
  }
  return out;
}
