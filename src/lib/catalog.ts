// Catálogo en Postgres (tabla products en el VPS). Solo servidor.
import { Pool } from "pg";
import { baseCategories, type Category, type Product } from "@/data/products";
import { TAXONOMY, filterParam, type TaxCategory, type TaxFilter } from "@/data/taxonomy";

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
  if (!conds.length) return "";
  // "cnpl1" también encuentra CNPL-1: el código completo sin guiones ni espacios.
  const whole = searchCodes(q)[0] ?? "";
  if (!/\d/.test(whole) || whole.length < 4) return conds.join(" and ");
  params.push(`%${whole}%`);
  return `(${conds.join(" and ")} or ${codeSql("model")} like $${params.length} or ${codeSql("sku")} like $${params.length})`;
}

const codeSql = (col: "model" | "sku") => `translate(lower(coalesce(${col}, '')), ' -./_', '')`;

/** Posibles modelos o SKU dentro de la búsqueda, sin guiones ni espacios: la consulta completa y las palabras con letras y números. */
export function searchCodes(q: string): string[] {
  const clean = (s: string) => s.replace(/[^a-z0-9]/g, "");
  const text = q.toLowerCase().trim();
  const words = text.split(/\s+/).map(clean).filter((w) => w.length > 2 && /\d/.test(w) && /[a-z]/.test(w));
  const whole = /^\d+\/\d+$/.test(text) ? "" : clean(text); // "3/4" es una medida, no el SKU 34
  return [...new Set([whole, ...words])].filter(Boolean);
}

/** Orden de cercanía por modelo/SKU: exacto → empieza igual (el más corto primero) → lo contiene → el resto. */
function codeOrder(q: string, params: unknown[]): string {
  const codes = searchCodes(q);
  if (!codes.length) return "";
  params.push(codes);
  const exact = `$${params.length}::text[]`;
  const [m, k] = [codeSql("model"), codeSql("sku")];
  // Sin números ("contacto", "led") es una palabra, no un modelo: solo cuenta si es idéntico.
  const partial = codes.filter((c) => /\d/.test(c) && c.length > 2);
  if (!partial.length) return `(case when ${m} = any(${exact}) or ${k} = any(${exact}) then 0 else 1 end), `;
  params.push(partial.map((c) => `${c}%`), partial.map((c) => `%${c}%`));
  const [starts, has] = [`$${params.length - 1}::text[]`, `$${params.length}::text[]`];
  return `(case when ${m} = any(${exact}) then 0 when ${k} = any(${exact}) then 1 when ${m} like any(${starts}) then 2 when ${m} like any(${has}) then 3 else 4 end),
    (case when ${m} like any(${starts}) then length(model) else 0 end), `;
}

// Solo lecturas públicas: siempre ocultan los desactivados.
async function query(where: string, params: unknown[] = [], tail = "", first = ""): Promise<Product[]> {
  const cond = where ? `where active and (${where.replace(/^where\s+/i, "")})` : "where active";
  const { rows } = await pool.query(
    `select * from products ${cond} order by ${first}${DEFAULT_ORDER} ${tail}`,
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
  const first = codeOrder(q, params);
  return query(where, params, limit ? `limit ${Math.floor(limit)}` : "", first);
}

/** Marcas que coinciden con la consulta (sin acentos ni mayúsculas): prefijo de la marca o de alguna palabra. */
export function matchBrands(rows: BrandHit[], q: string) {
  const norm = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim().replace(/\s+/g, " ");
  const nq = norm(q);
  if (nq.length < 2) return [];
  const hits = rows.flatMap((r) => {
    const nb = norm(r.brand);
    const first = nb.startsWith(nq);
    return first || (" " + nb).includes(" " + nq) ? [{ row: r, first }] : [];
  });
  hits.sort((a, b) => Number(b.first) - Number(a.first) || b.row.count - a.row.count);
  return hits.slice(0, 3).map((h) => h.row);
}

export async function searchBrands(q: string) {
  // Las submarcas (attrs.submarca) se sugieren aparte, con su marca principal en `parent`.
  const { rows } = await pool.query(
    `select brand, null as parent, count(*)::int as count from products where active and brand <> '' group by brand
     union all
     select attrs->>'submarca', brand, count(*)::int from products where active and attrs->>'submarca' <> '' group by 1, 2`,
  );
  return matchBrands(rows.map(({ parent, ...r }) => (parent ? { ...r, parent } : r) as BrandHit), q);
}

// ---- Sugerencias de categorías y filtros ----
export interface BrandHit { brand: string; count: number; parent?: string }
export interface CategoryHit { name: string; parent: string; count: number; href: string }
export interface FilterHit { label: string; sub: string; count: number; href: string }
/** Conteo de activos por subcategoría (key "") y por cada valor de attrs. */
export interface AttrCount { category: string; subcategory: string; key: string; value: string; count: number }

/** Palabras de un texto sin acentos ni mayúsculas; "12 watts" → "12w". */
export function searchWords(s: string): string[] {
  return s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .replace(/(\d) ?(?:(w)(?:atts?)?|(v)(?:olts?)?|(a)(?:mp(?:ere?s?|erios?|s)?)?)\b/g, "$1$2$3$4")
    .split(/[^a-z0-9./-]+|(?<=[a-z])[/-]|[/-](?=[a-z])/)
    .filter((w) => w && !["de", "del", "para", "con", "y"].includes(w));
}

/** Prefijo de alguna palabra, tolerando plural; un número no casa a medias ("12" no es "120W"). */
export function wordHit(tokens: string[], word: string): boolean {
  const num = /^\d/.test(word);
  const w = num || word.length < 4 ? word : word.replace(/(es|s)$/, "");
  return tokens.some((t) => t === w || (t.startsWith(w) && !(num && /[\d./-]/.test(t[w.length]))));
}

export function matchCategories(rows: AttrCount[], q: string, taxonomy: TaxCategory[]): CategoryHit[] {
  const words = searchWords(q);
  if (q.trim().length < 2 || !words.length) return [];
  const count = (cat: string, sub?: string) =>
    rows.reduce((n, r) => (!r.key && r.category === cat && (!sub || r.subcategory === sub) ? n + r.count : n), 0);
  return taxonomy
    .flatMap((c) => [
      { name: c.name, parent: "", count: count(c.slug), href: `/productos?cat=${c.slug}` },
      ...c.subcategories.map((s) => ({ name: s.name, parent: c.name, count: count(c.slug, s.slug), href: `/productos?cat=${c.slug}&sub=${s.slug}` })),
    ])
    .filter((x) => x.count > 0 && words.every((w) => wordHit(searchWords(x.name), w)))
    .sort((a, b) => b.count - a.count)
    .slice(0, 3);
}

/** Valores de filtro: cada palabra está en valor, etiqueta, subcategoría o categoría, y al menos una en el valor. */
export function matchFilters(rows: AttrCount[], q: string, taxonomy: TaxCategory[]): FilterHit[] {
  const words = searchWords(q);
  if (q.trim().length < 2 || !words.length) return [];
  return rows
    .flatMap((r) => {
      const c = taxonomy.find((x) => x.slug === r.category);
      const s = c?.subcategories.find((x) => x.slug === r.subcategory);
      const flt = s?.filters.find((x) => x.attr === r.key && x.attr !== "brand");
      if (!c || !s || !flt || !r.value) return [];
      const value = searchWords(r.value);
      const all = [...value, ...searchWords(`${flt.label} ${s.name} ${c.name}`)];
      if (!words.some((w) => wordHit(value, w)) || !words.every((w) => wordHit(all, w))) return [];
      const sp = new URLSearchParams({ cat: c.slug, sub: s.slug, [filterParam(flt.attr)]: r.value });
      return [{ label: `${flt.label}: ${r.value}`, sub: s.name, count: r.count, href: `/productos?${sp}` }];
    })
    .sort((a, b) => b.count - a.count)
    .slice(0, 4);
}

// Una sola consulta agrupada, en memoria del proceso 10 min: no se repite en cada tecla.
let attrCache: { at: number; rows: Promise<AttrCount[]> } | undefined;
function attrCounts() {
  if (!attrCache || Date.now() - attrCache.at > 10 * 60_000) {
    const rows = pool.query(
      `select category, subcategory, '' as key, '' as value, count(*)::int as count from products where active group by 1, 2
       union all
       select category, subcategory, a.key, a.value, count(*)::int from products, jsonb_each_text(attrs) a where active group by 1, 2, 3, 4`,
    ).then((r) => r.rows as AttrCount[]);
    attrCache = { at: Date.now(), rows };
    rows.catch(() => { attrCache = undefined; });
  }
  return attrCache.rows;
}

export async function searchFacets(q: string) {
  const rows = await attrCounts();
  return { categories: matchCategories(rows, q, TAXONOMY), filters: matchFilters(rows, q, TAXONOMY) };
}

/** Categorías con su número de productos; con marcas, solo cuenta los de esas marcas. */
export async function getCategories(brands: string[] = []): Promise<Category[]> {
  const { rows } = await pool.query(
    "select category, count(*)::int as n from products where active and ($1::text[] = '{}' or brand = any($1)) group by category", [brands]);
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

/** Filtros útiles sin subcategoría elegida: los que más productos de la selección tienen, más los ya elegidos. */
export function pickFilters(rows: AttrCount[], selected: string[], taxonomy: TaxCategory[], max = 8): TaxFilter[] {
  const found = new Map<string, { flt: TaxFilter; top: number; total: number; values: Set<string> }>();
  for (const c of taxonomy) for (const s of c.subcategories) for (const flt of s.filters) {
    if (flt.attr === "brand") continue;
    const own = rows.filter((r) => r.category === c.slug && r.subcategory === s.slug && r.key === flt.attr);
    const n = own.reduce((t, r) => t + r.count, 0);
    if (!n && !selected.includes(flt.attr)) continue;
    const hit = found.get(flt.attr) ?? { flt, top: -1, total: 0, values: new Set<string>() };
    // La etiqueta es la de la subcategoría con más productos ("Material" vs "Material conductor").
    const options = [...new Set([...(hit.flt.options ?? []), ...(flt.options ?? [])])];
    hit.flt = { ...(n > hit.top ? flt : hit.flt), options };
    hit.top = Math.max(hit.top, n);
    hit.total += n;
    own.forEach((r) => hit.values.add(r.value));
    found.set(flt.attr, hit);
  }
  return [...found.values()]
    .filter((x) => x.values.size > 1 || selected.includes(x.flt.attr))
    .sort((a, b) => Number(selected.includes(b.flt.attr)) - Number(selected.includes(a.flt.attr)) || b.total - a.total)
    .slice(0, Math.max(max, selected.length))
    .map((x) => x.flt);
}

/** Con marca pero sin subcategoría: filtros de los productos de esa marca (dentro de la categoría, si hay). */
export async function getBrandFilters(f: CatalogQuery): Promise<TaxFilter[]> {
  // Solo marca, categoría y texto: así un filtro no desaparece al elegir otro.
  const { where, params } = catalogWhere({ ...f, sel: { brand: f.sel.brand ?? [] } });
  const { rows } = await pool.query(
    `select category, subcategory, a.key, a.value, count(*)::int as count from products, jsonb_each_text(attrs) a
     where ${where} and a.value <> '' group by 1, 2, 3, 4`, params);
  return pickFilters(rows, Object.keys(f.sel).filter((k) => k !== "brand" && f.sel[k].length), TAXONOMY);
}

export async function getCatalogPage(f: CatalogQuery, filters: TaxFilter[]) {
  const { where, params } = catalogWhere(f);
  const pageParams = [...params];
  const order = f.sort === "name" ? "name" : codeOrder(f.q, pageParams) + DEFAULT_ORDER;
  const brands = f.sel.brand ?? [];

  const [products, total, facets, subs] = await Promise.all([
    pool.query(`select * from products where ${where} order by ${order} limit ${Math.floor(f.limit)}`, pageParams)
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
      ? pool.query("select subcategory, count(*)::int as n from products where active and category = $1 and ($2::text[] = '{}' or brand = any($2)) group by 1", [f.cat, brands]).then((r) => r.rows)
      : Promise.resolve([]),
  ]);

  const subCounts: Record<string, number> = Object.fromEntries(subs.map((r) => [r.subcategory, r.n]));
  return { products, total, facets: facets.filter((x) => x.options.length > 0), subCounts };
}
