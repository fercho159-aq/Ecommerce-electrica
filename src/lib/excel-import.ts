// Validación de productos y lógica pura del Excel masivo (sin BD ni exceljs).
// scripts/test-import.mjs lo carga con stripTypeScriptTypes: el único import de valor permitido es brands (sin imports).
import type { ImportChange, ImportDetail, ImportError, ImportReport, ImportSheets, ProductInput } from "@/lib/admin-api";
import { canonicalBrand } from "@/data/brands";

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
  "estado", "activo", "destacado", "orden", "imagenes", "fichas", "specs", "filtros", "grupo_variantes", "variante", "eliminar",
] as const;
export type Column = (typeof COLUMNS)[number];
export type Cells = Partial<Record<Column, string>>;

/** "#N/A", "#REF!"… si la celda (o el resultado de su fórmula) es un error de Excel. */
export function cellError(value: unknown): string | undefined {
  const v = value as { error?: string; result?: { error?: string } } | null;
  return v?.error ?? v?.result?.error;
}

export const parseList = (s: string) => s.split("|").map((x) => x.trim()).filter(Boolean);

/** "Clave: valor; Clave: valor" → {Clave: "valor"}. Lanza si un tramo no tiene ":". */
export function parseSpecs(s: string, what = "Spec"): Record<string, string> {
  const out: Record<string, string> = {};
  for (const part of s.split(";").map((x) => x.trim()).filter(Boolean)) {
    const i = part.indexOf(":");
    if (i <= 0) throw new Error(`${what} sin "Clave: valor": "${part}"`);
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
export const formatDatasheets = (ds: { label: string; url: string }[]) => ds.map((d) => (d.label ? `${d.label.replaceAll(/[=|]/g, " ")}=${d.url}` : d.url)).join("|");

/** Agrega PDF con la etiqueta de la tienda: "Ficha técnica", "Ficha técnica 2"… */
export const appendDatasheets = (current: { label: string; url: string }[], urls: string[]) =>
  [...current, ...urls.map((url, i) => ({ label: current.length + i ? `Ficha técnica ${current.length + i + 1}` : "Ficha técnica", url }))];

/** Con "Reemplazar": dos archivos con el mismo número (3672.jpg y 3672_1.jpg) se pisarían. Devuelve ese número. */
export const duplicatePosition = (files: { orden: number }[]) =>
  files.find((f, i) => files.findIndex((x) => x.orden === f.orden) !== i)?.orden;

/** El archivo número n sustituye al elemento n; si no existe, se agrega al final (sin huecos). */
export function replaceByPosition<T>(current: T[], incoming: { orden: number; url: string }[], swap: (old: T, url: string) => T, add: (list: T[], url: string) => T[]): T[] {
  let out = [...current];
  for (const { orden, url } of [...incoming].sort((a, b) => a.orden - b.orden)) {
    if (orden >= 1 && orden <= current.length) out[orden - 1] = swap(out[orden - 1], url);
    else out = add(out, url);
  }
  return out;
}

/** Submarca (Square D) → brand principal + attrs.submarca. `attrs` son los que se conservan. */
export function applySubbrand(data: ProductInput, attrs: Record<string, string> = {}): ProductInput {
  if (data.brand === undefined) return data;
  const { brand, submarca } = canonicalBrand(data.brand);
  return submarca ? { ...data, brand, attrs: { ...attrs, submarca } } : { ...data, brand };
}

const ESTADOS: Record<string, string> = { "en linea": "linea", "de linea": "linea", "sobre pedido": "pedido" };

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
  if (c.estado) p.status = (ESTADOS[norm(c.estado)] ?? norm(c.estado)) as ProductInput["status"];
  if (c.activo) p.active = parseBool(c.activo);
  if (c.destacado) p.featured = parseBool(c.destacado);
  if (c.orden) {
    if (!/^-?\d+$/.test(c.orden.trim())) throw new Error(`Orden debe ser entero (llegó "${c.orden}")`);
    p.sortOrder = Number(c.orden);
  }
  if (c.imagenes) p.images = parseList(c.imagenes);
  if (c.fichas) p.datasheets = parseList(c.fichas).map(parseDatasheet);
  if (c.specs) p.specs = parseSpecs(c.specs);
  if (c.grupo_variantes) p.variantGroup = c.grupo_variantes;
  if (c.variante) p.variantLabel = c.variante;
  return p;
}

export interface Filter { label: string; attr: string; options?: string[] }
export type FiltersOf = (categoria: string, subcategoria: string) => Filter[];

const norm = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();

/** Celda `filtros` → attrs; el filtro que no existe en la subcategoría se salta y se anota en `avisos`. La clave es la etiqueta del filtro o su attr; el valor toma la forma de la opción conocida. */
export function parseFilters(cell: string, filters: Filter[], current: Record<string, string> = {}, avisos: string[] = []): Record<string, string> {
  const usable = filters.filter((f) => f.attr !== "brand");
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(parseSpecs(cell, "Filtro"))) {
    const k = norm(key);
    if (k === "marca" || k === "brand") throw new Error("La marca no va en filtros: usa la columna marca");
    if (k === "submarca") { out.submarca = value; continue; }
    const f = usable.find((x) => norm(x.label) === k) ?? usable.find((x) => x.attr === k);
    if (!f) {
      avisos.push(usable.length
        ? `El filtro "${key}" no se importa: no existe en esta subcategoría. Válidos: ${usable.map((x) => x.label).join(", ")}`
        : `El filtro "${key}" no se importa: el producto no tiene subcategoría con filtros; llena la columna subcategoria`);
      continue;
    }
    // Un valor igual al guardado no se toca: exportar e importar sin cambios no altera attrs.
    out[f.attr] = current[f.attr] === value ? value : f.options?.find((o) => norm(o) === norm(value)) ?? value;
  }
  return out;
}

/** Fotos y fichas en lote: "3672.jpg" → {sku: "3672", orden: 1}; "AB-1_2.jpg" → {sku: "AB-1", orden: 2}. */
export function parseImageName(name: string): { sku: string; orden: number } {
  const base = name.replace(/\.[^.]*$/, "").trim();
  const m = base.match(/^(.+)_(\d+)$/);
  return m ? { sku: m[1], orden: Number(m[2]) } : { sku: base, orden: 1 };
}

export type Existing = ProductInput & { id: string; active: boolean; category: string; subcategory: string };
export interface ImportOp {
  fila: number; action: ImportDetail["accion"]; id?: string; input: ProductInput;
  ficha: { sku: string; modelo: string; nombre: string }; cambios: ImportChange[];
}

const FIELD_COLUMNS: Partial<Record<keyof ProductInput, Column>> = {
  sku: "sku", model: "modelo", name: "nombre", description: "descripcion_corta", longDescription: "descripcion_larga",
  brand: "marca", category: "categoria", subcategory: "subcategoria", status: "estado", active: "activo", featured: "destacado",
  sortOrder: "orden", images: "imagenes", datasheets: "fichas", specs: "specs", attrs: "filtros",
  variantGroup: "grupo_variantes", variantLabel: "variante",
};

// Lo que el Excel no distingue (espacios, saltos \r\n, ";" en specs, orden de claves) no cuenta como cambio.
const text = (v: unknown) => String(v ?? "").replace(/\r\n?/g, "\n").trim();
function show(key: keyof ProductInput, v: unknown): string {
  if (key === "images") return ((v ?? []) as string[]).join(" | ");
  if (key === "datasheets") return formatDatasheets(((v ?? []) as { label: string; url: string }[]).map((d) => ({ label: d.label.trim(), url: d.url })));
  if (key === "specs") return formatSpecs(Object.fromEntries(Object.entries((v ?? {}) as Record<string, string>)
    .map(([k, x]) => [k.trim(), text(x)]).sort(([a], [b]) => a.localeCompare(b))));
  if (key === "active" || key === "featured") return v ? "si" : "no";
  if (key === "sortOrder") return String(v ?? 0);
  return text(v);
}

/** Campos de `next` que de verdad difieren de lo guardado, y cómo mostrarlos con los nombres del Excel. */
function diffProduct(current: Existing, next: ProductInput, filters: Filter[]) {
  const input: Record<string, unknown> = {};
  const cambios: ImportChange[] = [];
  for (const [k, value] of Object.entries(next)) {
    const key = k as keyof ProductInput;
    let antes: string, despues: string;
    if (key === "attrs") {
      // Los filtros se mezclan: solo se muestran los que cambian, con la etiqueta de la tienda.
      const old = current.attrs ?? {};
      const clean = (x: unknown) => text(x).replaceAll(";", ",");
      const changed = Object.entries(value as Record<string, string>).filter(([a, x]) => clean(old[a]) !== clean(x));
      const label = (a: string) => filters.find((f) => f.attr === a)?.label ?? a;
      antes = formatSpecs(Object.fromEntries(changed.filter(([a]) => old[a] !== undefined).map(([a]) => [label(a), old[a]])));
      despues = formatSpecs(Object.fromEntries(changed.map(([a, x]) => [label(a), x])));
    } else {
      antes = show(key, current[key]);
      despues = show(key, value);
    }
    if (antes === despues) continue;
    input[key] = value;
    cambios.push({ campo: FIELD_COLUMNS[key] ?? key, antes, despues });
  }
  return { input: input as ProductInput, cambios };
}

/** Detalle para la vista previa: primero lo que se elimina y desactiva; como mucho `max` artículos. */
export function previewDetail(ops: ImportOp[], max = 500): { detalle: ImportDetail[]; omitidos: number } {
  const rank = (o: ImportOp) => (o.action === "eliminar" ? 0 : o.action === "desactivar" ? 1 : 2);
  const detalle = [...ops].sort((a, b) => rank(a) - rank(b)).slice(0, max)
    .map((o) => ({ fila: o.fila, accion: o.action, ...o.ficha, cambios: o.cambios }));
  return { detalle, omitidos: ops.length - detalle.length };
}

/**
 * Llave = sku; si la fila no trae sku, llave = modelo. find devuelve los productos con esa llave.
 * Existe → actualizar solo celdas no vacías (activo=no sobre uno activo cuenta como desactivar). No existe → crear.
 * eliminar=si → borrar; las demás celdas se ignoran.
 * En las actualizaciones, input trae solo los campos que cambian; si ninguno cambia, la fila cuenta como sinCambios.
 */
export function planImport(
  rows: { fila: number; cells: Cells }[],
  find: (key: "sku" | "model", value: string) => Existing[],
  taxonomy: Taxonomy,
  filtersOf: FiltersOf = () => [],
): { ops: ImportOp[]; report: Omit<ImportReport, "aplicado" | "detalle" | "omitidos" | "ignoradas" | keyof ImportSheets> } {
  const ops: ImportOp[] = [];
  const errores: ImportError[] = [];
  const avisos: ImportError[] = [];
  const seen = new Map<string, number>();
  let sinCambios = 0;
  const ficha = (p: ProductInput) => ({ sku: p.sku ?? "", modelo: p.model ?? "", nombre: p.name ?? "" });
  for (const { fila, cells } of rows) {
    const err = (mensaje: string) => errores.push({ fila, mensaje });
    let input: ProductInput;
    let remove = false;
    try {
      remove = !!cells.eliminar && parseBool(cells.eliminar);
      input = remove ? { sku: cells.sku, model: cells.modelo } : cellsToInput(cells);
    } catch (e) { err((e as Error).message); continue; }
    const key = input.sku ? "sku" : "model";
    const value = input.sku ?? input.model;
    if (!value) { err("Falta sku o modelo"); continue; }
    const tag = `${key}:${value.toLowerCase()}`;
    if (seen.has(tag)) { err(`${key === "sku" ? "SKU" : "Modelo"} "${value}" repetido (ya está en la fila ${seen.get(tag)})`); continue; }
    seen.set(tag, fila);
    let found = find(key, value);
    // Para borrar la llave debe coincidir tal cual: sin el respaldo por modelo de abajo.
    if (remove && !found.length) { err(`No se puede eliminar: no existe un producto con ${key === "sku" ? "SKU" : "modelo"} "${value}"`); continue; }
    // SKU nuevo junto a un modelo existente sin SKU → se le asigna, no se duplica.
    if (!found.length && key === "sku" && input.model) found = find("model", input.model).filter((e) => !e.sku);
    if (found.length > 1) { err(`Modelo "${value}" corresponde a ${found.length} productos; agrega el sku para distinguirlos`); continue; }
    const current = found[0];
    if (remove) { ops.push({ fila, action: "eliminar", id: current.id, input: {}, ficha: ficha(current), cambios: [] }); continue; }
    const v = validateProductInput(input, { create: !current, taxonomy, current });
    if (!v.ok) { err(current ? v.error : `Producto nuevo: ${v.error}`); continue; }
    if (cells.filtros) {
      const filters = filtersOf(v.data.category ?? current?.category ?? "", v.data.subcategory ?? current?.subcategory ?? "");
      // Mezcla: hay attrs que el Excel no muestra y no deben perderse.
      const skipped: string[] = [];
      try { v.data.attrs = { ...current?.attrs, ...parseFilters(cells.filtros, filters, current?.attrs, skipped) }; }
      catch (e) { err((e as Error).message); continue; }
      avisos.push(...skipped.map((mensaje) => ({ fila, mensaje })));
    }
    if (current && Object.keys(v.data).every((k) => k === (key === "sku" ? "sku" : "model"))) { err("Fila sin cambios (solo trae la llave)"); continue; }
    // Lo que quedaría guardado (misma regla de submarca que createProduct/updateProduct).
    const saved = applySubbrand(v.data, v.data.attrs ?? current?.attrs);
    if (!current) { ops.push({ fila, action: "crear", input: saved, ficha: ficha(saved), cambios: [] }); continue; }
    const filters = filtersOf(saved.category ?? current.category, saved.subcategory ?? current.subcategory);
    const { input: changed, cambios } = diffProduct(current, saved, filters);
    if (!cambios.length) { sinCambios++; continue; }
    const action = current.active && changed.active === false ? "desactivar" : "actualizar";
    ops.push({ fila, action, id: current.id, input: changed, ficha: ficha({ ...current, ...changed }), cambios });
  }
  const count = (a: ImportOp["action"]) => ops.filter((o) => o.action === a).length;
  return { ops, report: { crear: count("crear"), actualizar: count("actualizar"), desactivar: count("desactivar"), eliminar: count("eliminar"), sinCambios, errores, avisos } };
}
