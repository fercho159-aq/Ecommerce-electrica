// Validación de productos y lógica pura del Excel masivo (sin BD ni exceljs).
// Sin imports de valor a propósito: scripts/test-import.mjs lo carga con stripTypeScriptTypes.
import type { ImportError, ImportReport, ProductInput } from "@/lib/admin-api";

/** categoría → subcategorías válidas. */
export type Taxonomy = Record<string, string[]>;

const STATUSES = ["linea", "pedido", "descontinuado"];
export const isUrl = (s: unknown) => typeof s === "string" && /^(\/[^/\\\s]|https:\/\/)\S*$/.test(s);

type Result = { ok: true; data: ProductInput } | { ok: false; error: string; field: string };
type Cat = { category: string; subcategory: string };

/** Valida un body de producto. create=true exige name y category. Ignora claves desconocidas. */
export function validateProductInput(raw: unknown, opts: { create: boolean; taxonomy: Taxonomy; current?: Cat }): Result {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return { ok: false, error: "Cuerpo inválido", field: "" };
  const r = raw as Record<string, unknown>;
  const data: Record<string, unknown> = {};
  const fail = (field: string, error: string): Result => ({ ok: false, error, field });
  const has = (k: string) => r[k] !== undefined;
  const str = (k: string, max = 20000) => typeof r[k] === "string" && (r[k] as string).length <= max;
  const strMap = (v: unknown) => !!v && typeof v === "object" && !Array.isArray(v) &&
    Object.entries(v).every(([k, x]) => k.trim() !== "" && typeof x === "string");

  if (has("sku")) {
    if (r.sku !== null && !str("sku", 64)) return fail("sku", "SKU inválido (texto de hasta 64 caracteres)");
    data.sku = (r.sku as string | null)?.trim() || null;
  }
  for (const k of ["model", "description", "longDescription", "brand"]) {
    if (!has(k)) continue;
    if (!str(k)) return fail(k, `${k} debe ser texto`);
    data[k] = (r[k] as string).trim();
  }
  if (has("name") || opts.create) {
    if (!str("name", 300) || !(r.name as string).trim()) return fail("name", "El nombre es obligatorio");
    data.name = (r.name as string).trim();
  }
  if (has("category") || has("subcategory") || opts.create) {
    if (has("category") && typeof r.category !== "string") return fail("category", "Categoría inválida");
    if (has("subcategory") && typeof r.subcategory !== "string") return fail("subcategory", "Subcategoría inválida");
    const category = has("category") ? (r.category as string).trim() : opts.current?.category ?? "";
    const subcategory = has("subcategory") ? (r.subcategory as string).trim() : opts.current?.subcategory ?? "";
    if (!opts.taxonomy[category]) return fail("category", category ? `Categoría "${category}" no existe` : "La categoría es obligatoria");
    if (subcategory && !opts.taxonomy[category].includes(subcategory))
      return fail("subcategory", `Subcategoría "${subcategory}" no pertenece a ${category}`);
    if (has("category")) data.category = category;
    if (has("subcategory")) data.subcategory = subcategory;
  }
  if (has("status")) {
    if (!STATUSES.includes(r.status as string)) return fail("status", "Estado debe ser linea, pedido o descontinuado");
    data.status = r.status;
  }
  for (const k of ["active", "featured", "isNew"]) {
    if (!has(k)) continue;
    if (typeof r[k] !== "boolean") return fail(k, `${k} debe ser true/false`);
    data[k] = r[k];
  }
  if (has("sortOrder")) {
    if (!Number.isInteger(r.sortOrder) || Math.abs(r.sortOrder as number) > 1e9) return fail("sortOrder", "El orden debe ser un entero");
    data.sortOrder = r.sortOrder;
  }
  if (has("images")) {
    if (!Array.isArray(r.images) || !r.images.every(isUrl)) return fail("images", "Imágenes: lista de URLs que empiecen con / o https://");
    data.images = r.images;
  }
  if (has("datasheets")) {
    const ok = Array.isArray(r.datasheets) && r.datasheets.every((d) =>
      d && typeof d === "object" && typeof d.label === "string" && isUrl(d.url));
    if (!ok) return fail("datasheets", "Fichas: lista de {label, url} con URL que empiece con / o https://");
    data.datasheets = (r.datasheets as { label: string; url: string }[]).map(({ label, url }) => ({ label: label.trim(), url }));
  }
  for (const k of ["specs", "attrs"]) {
    if (!has(k)) continue;
    if (!strMap(r[k])) return fail(k, `${k} debe ser un objeto {clave: "valor"}`);
    data[k] = r[k];
  }
  for (const k of ["variantGroup", "variantLabel"]) {
    if (!has(k)) continue;
    if (r[k] !== null && !str(k, 200)) return fail(k, `${k} debe ser texto o null`);
    data[k] = (r[k] as string | null)?.trim() || null;
  }
  return { ok: true, data: data as ProductInput };
}

// ---- Excel ----

export const COLUMNS = [
  "sku", "modelo", "nombre", "descripcion_corta", "descripcion_larga", "marca", "categoria", "subcategoria",
  "estado", "activo", "destacado", "orden", "imagenes", "fichas", "specs",
] as const;
export type Column = (typeof COLUMNS)[number];
export type Cells = Partial<Record<Column, string>>;

export const parseList = (s: string) => s.split("|").map((x) => x.trim()).filter(Boolean);

/** "Clave: valor; Clave: valor" → {Clave: "valor"}. Lanza si un tramo no tiene ":". */
export function parseSpecs(s: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const part of s.split(";").map((x) => x.trim()).filter(Boolean)) {
    const i = part.indexOf(":");
    if (i <= 0) throw new Error(`Spec sin "Clave: valor": "${part}"`);
    out[part.slice(0, i).trim()] = part.slice(i + 1).trim();
  }
  return out;
}
export const formatSpecs = (specs: Record<string, string>) => Object.entries(specs).map(([k, v]) => `${k}: ${v.replaceAll(";", ",")}`).join("; "); // ";" separa specs

/** "si"/"sí"/"no" (sin importar mayúsculas). */
export function parseBool(s: string): boolean {
  const v = s.trim().toLowerCase();
  if (v === "si" || v === "sí") return true;
  if (v === "no") return false;
  throw new Error(`Debe ser "si" o "no" (llegó "${s}")`);
}

const fileLabel = (url: string) => decodeURIComponent(url.split(/[?#]/)[0].split("/").pop() || url);
/** "Etiqueta=url" o solo "url" (la etiqueta sale del nombre del archivo). */
export function parseDatasheet(item: string) {
  const i = item.indexOf("=");
  const label = i > 0 ? item.slice(0, i).trim() : "";
  if (label && !label.startsWith("/") && !label.startsWith("https://")) return { label, url: item.slice(i + 1).trim() };
  return { label: fileLabel(item), url: item };
}
export const formatDatasheets = (ds: { label: string; url: string }[]) => ds.map((d) => `${d.label.replaceAll(/[=|]/g, " ")}=${d.url}`).join("|");

/** Celdas no vacías → ProductInput sin validar taxonomía todavía. */
export function cellsToInput(c: Cells): ProductInput {
  const p: ProductInput = {};
  if (c.sku) p.sku = c.sku;
  if (c.modelo) p.model = c.modelo;
  if (c.nombre) p.name = c.nombre;
  if (c.descripcion_corta) p.description = c.descripcion_corta;
  if (c.descripcion_larga) p.longDescription = c.descripcion_larga;
  if (c.marca) p.brand = c.marca;
  if (c.categoria) p.category = c.categoria;
  if (c.subcategoria) p.subcategory = c.subcategoria;
  if (c.estado) p.status = c.estado.trim().toLowerCase() as ProductInput["status"];
  if (c.activo) p.active = parseBool(c.activo);
  if (c.destacado) p.featured = parseBool(c.destacado);
  if (c.orden) {
    if (!/^-?\d+$/.test(c.orden.trim())) throw new Error(`Orden debe ser entero (llegó "${c.orden}")`);
    p.sortOrder = Number(c.orden);
  }
  if (c.imagenes) p.images = parseList(c.imagenes);
  if (c.fichas) p.datasheets = parseList(c.fichas).map(parseDatasheet);
  if (c.specs) p.specs = parseSpecs(c.specs);
  return p;
}

export interface Existing { id: string; sku?: string | null; active: boolean; category: string; subcategory: string }
export interface ImportOp { fila: number; action: "crear" | "actualizar" | "desactivar"; id?: string; input: ProductInput }

/**
 * Llave = sku; si la fila no trae sku, llave = modelo. find devuelve los productos con esa llave.
 * Existe → actualizar solo celdas no vacías (activo=no sobre uno activo cuenta como desactivar). No existe → crear.
 */
export function planImport(
  rows: { fila: number; cells: Cells }[],
  find: (key: "sku" | "model", value: string) => Existing[],
  taxonomy: Taxonomy,
): { ops: ImportOp[]; report: Omit<ImportReport, "aplicado"> } {
  const ops: ImportOp[] = [];
  const errores: ImportError[] = [];
  const seen = new Map<string, number>();
  for (const { fila, cells } of rows) {
    const err = (mensaje: string) => errores.push({ fila, mensaje });
    let input: ProductInput;
    try { input = cellsToInput(cells); } catch (e) { err((e as Error).message); continue; }
    const key = input.sku ? "sku" : "model";
    const value = input.sku ?? input.model;
    if (!value) { err("Falta sku o modelo"); continue; }
    const tag = `${key}:${value.toLowerCase()}`;
    if (seen.has(tag)) { err(`${key === "sku" ? "SKU" : "Modelo"} "${value}" repetido (ya está en la fila ${seen.get(tag)})`); continue; }
    seen.set(tag, fila);
    let found = find(key, value);
    // SKU nuevo junto a un modelo existente sin SKU → se le asigna, no se duplica.
    if (!found.length && key === "sku" && input.model) found = find("model", input.model).filter((e) => !e.sku);
    if (found.length > 1) { err(`Modelo "${value}" corresponde a ${found.length} productos; agrega el sku para distinguirlos`); continue; }
    const current = found[0];
    const v = validateProductInput(input, { create: !current, taxonomy, current });
    if (!v.ok) { err(current ? v.error : `Producto nuevo: ${v.error}`); continue; }
    if (current && Object.keys(v.data).every((k) => k === (key === "sku" ? "sku" : "model"))) { err("Fila sin cambios (solo trae la llave)"); continue; }
    const action = !current ? "crear" : current.active && v.data.active === false ? "desactivar" : "actualizar";
    ops.push({ fila, action, id: current?.id, input: v.data });
  }
  const count = (a: ImportOp["action"]) => ops.filter((o) => o.action === a).length;
  return { ops, report: { crear: count("crear"), actualizar: count("actualizar"), desactivar: count("desactivar"), errores } };
}
