import ExcelJS from "exceljs";
import type { NextRequest } from "next/server";
import type { Product } from "@/data/products";
import { findSubcategory, TAXONOMY } from "@/data/taxonomy";
import { allProductsForExport, handle, listQuery } from "@/lib/admin-products";
import { pool, toProduct } from "@/lib/catalog";
import { COLUMNS, formatDatasheets, formatSpecs, type Column } from "@/lib/excel-import";

const INSTRUCCIONES = [
  "Cómo usar esta plantilla",
  "",
  "1. Llena la hoja \"Productos\": una fila por producto. No cambies los encabezados de la fila 1. Si el archivo trae varias hojas, al importar puedes elegir cuál.",
  "2. Llave: si la fila trae sku se busca por sku; si no trae sku, se busca por modelo.",
  "3. Si el producto ya existe, solo se actualiza lo que llenes; las celdas vacías no se tocan. Si no existe, se crea.",
  "4. Obligatorios para crear: sku o modelo, nombre y categoria. Recomendados: subcategoria, marca, descripcion_corta, imagenes y filtros.",
  "5. Al importar primero verás una vista previa; nada cambia hasta que presiones Aplicar.",
  "",
  "La hoja \"Guía por categoría\" lista las categorías, subcategorías y filtros disponibles. La hoja \"Ejemplos\" muestra artículos reales ya llenos.",
];

const CAMPOS = [
  ["Campo", "Para qué sirve", "Dónde se ve", "¿Obligatorio?"],
  ["sku", "Código interno; identifica el producto al importar.", "Ficha del producto y cotización; también se busca.", "sku o modelo"],
  ["modelo", "Código del fabricante; identifica el producto si no hay sku.", "Ficha del producto y cotización; también se busca.", "sku o modelo"],
  ["nombre", "Título del producto.", "Tarjeta del listado, buscador y ficha.", "Sí, para crear"],
  ["descripcion_corta", "Resumen breve.", "Texto gris bajo el nombre en la tarjeta (dos líneas) y junto a las opciones en la ficha; también se busca.", "Recomendado"],
  ["descripcion_larga", "Texto completo.", "Sección \"Descripción\" al final de la ficha; no se busca.", "No"],
  ["marca", "Marca del producto. Square D y Telemecanique se guardan como Schneider y siguen apareciendo al buscarlas.", "Tarjeta, ficha, filtro de marca y buscador.", "Recomendado"],
  ["categoria", "Slug de la categoría (ver Guía por categoría).", "Menú y listado de la tienda.", "Sí, para crear"],
  ["subcategoria", "Slug de la subcategoría (ver Guía por categoría).", "Menú y listado; define qué filtros aplican.", "Recomendado"],
  ["estado", "linea (o En línea), pedido (o Sobre pedido) o descontinuado (con existencia).", "Etiqueta de color del producto.", "No"],
  ["activo", "si / no. Con no, el producto solo se oculta de la tienda (no se borra).", "Define si aparece en la tienda.", "No"],
  ["destacado", "si / no.", "Los destacados salen primero en la portada.", "No"],
  ["orden", "Número entero; mayor aparece primero.", "Orden de los listados.", "No"],
  ["imagenes", "Direcciones separadas por |. Las imágenes viven en el servidor de la tienda (/uploads/...). Para carga masiva usa \"Subir imágenes en lote\" (pantalla Importar Excel) nombrando cada archivo con el SKU. También se acepta un enlace público https:// directo a la imagen (Drive no sirve).", "Tarjeta y ficha.", "Recomendado"],
  ["fichas", "PDF separados por |, con etiqueta opcional: Ficha técnica=/uploads/abc.pdf. Deben empezar con / o https://. Para carga masiva usa \"Subir fichas en lote\" (pantalla Importar Excel) nombrando cada PDF con el SKU y deja vacía esta celda. Si la llenas, reemplaza las fichas que ya tenga el producto.", "Descargas en la ficha.", "No"],
  ["specs", "Datos técnicos como Clave: valor separados por ;  (ej. Potencia: 9 W; Base: E27). No filtra.", "Tabla \"Especificaciones\" de la ficha.", "No"],
  ["filtros", "Filtro: valor separados por ;  (ej. Potencia: 9W; Tipo de casquillo/base: E27). Usa las etiquetas de la Guía por categoría. Se suman a los que ya tiene el producto.", "Filtros de la barra lateral; también se busca.", "Recomendado"],
  ["grupo_variantes", "Mismo texto en todos los artículos de una familia (colores, medidas).", "La ficha muestra botones para pasar de uno a otro.", "No"],
  ["variante", "Nombre de la opción dentro de la familia: Blanco, 3/4\", etc.", "Texto del botón en la ficha.", "No"],
  ["eliminar", "Con si se BORRA el producto para siempre (solo administradores) y se ignoran las demás celdas. Vacío o no: nada. Para solo ocultarlo usa activo = no.", "No aplica.", "No"],
  [],
  ["Productos relacionados: son automáticos (primero la misma subcategoría y luego la misma categoría); no se capturan."],
];

/** Producto → fila del Excel (la importación la lee de vuelta sin cambios). */
function toRow(p: Product): Record<Column, string | number> {
  const filtros: Record<string, string> = {};
  for (const f of findSubcategory(p.category, p.subcategory)?.filters ?? [])
    if (f.attr !== "brand" && p.attrs[f.attr]) filtros[f.label] = p.attrs[f.attr];
  if (p.attrs.submarca) filtros.submarca = p.attrs.submarca;
  return {
    sku: p.sku ?? "", modelo: p.model, nombre: p.name, descripcion_corta: p.description,
    descripcion_larga: p.longDescription, marca: p.brand, categoria: p.category, subcategoria: p.subcategory,
    estado: p.status, activo: p.active ? "si" : "no", destacado: p.featured ? "si" : "no", orden: p.sortOrder,
    imagenes: p.images.join("|"), fichas: formatDatasheets(p.datasheets), specs: formatSpecs(p.specs),
    filtros: formatSpecs(filtros), grupo_variantes: p.variantGroup ?? "", variante: p.variantLabel ?? "", eliminar: "",
  };
}

const WIDE: Column[] = ["nombre", "descripcion_corta", "imagenes", "specs", "filtros"];

/** Hoja con encabezado en negritas y congelado. */
function sheet(wb: ExcelJS.Workbook, name: string, columns: { header: string; key: string; width: number }[]) {
  const ws = wb.addWorksheet(name, { views: [{ state: "frozen", ySplit: 1 }] });
  ws.columns = columns;
  ws.getRow(1).font = { bold: true };
  return ws;
}

export const GET = (req: NextRequest) => handle(async () => {
  const exportAll = req.nextUrl.searchParams.get("export") === "1";
  const wb = new ExcelJS.Workbook();
  const columns = COLUMNS.map((c) => ({ header: c, key: c, width: WIDE.includes(c) ? 40 : 18 }));
  const ws = sheet(wb, "Productos", columns);
  // export=1 sin más parámetros exporta todo; con los filtros de Productos, solo lo filtrado.
  if (exportAll) for (const p of await allProductsForExport(listQuery(req.nextUrl.searchParams))) ws.addRow(toRow(p));

  const info = wb.addWorksheet("Instrucciones");
  [20, 80, 50, 18].forEach((w, i) => { info.getColumn(i + 1).width = w; });
  INSTRUCCIONES.forEach((t) => info.addRow([t]));
  info.getRow(1).font = { bold: true, size: 14 };
  info.addRow([]);
  CAMPOS.forEach((c, i) => {
    const row = info.addRow(c);
    if (i === 0) row.font = { bold: true };
    if (c.length > 1) row.alignment = { wrapText: true, vertical: "top" };
  });

  const guide = sheet(wb, "Guía por categoría", [
    ["Categoría", 34], ["categoria", 28], ["Subcategoría", 34], ["subcategoria", 32], ["Filtro", 34], ["Valores sugeridos", 90],
  ].map(([header, width]) => ({ header: header as string, key: header as string, width: width as number })));
  for (const c of TAXONOMY) for (const s of c.subcategories) for (const f of s.filters)
    if (f.attr !== "brand") guide.addRow([c.name, c.slug, s.name, s.slug, f.label, f.options?.join(", ") ?? ""]);
  guide.autoFilter = { from: "A1", to: "F1" };

  const { rows } = await pool.query(
    `select distinct on (category, subcategory) * from products where active and subcategory <> ''
     order by category, subcategory, (images <> '[]'::jsonb) desc,
       (select count(*) from jsonb_object_keys(attrs)) + (select count(*) from jsonb_object_keys(specs)) desc, id`);
  const examples = sheet(wb, "Ejemplos", columns);
  for (const r of rows) examples.addRow(toRow(toProduct(r)));

  const buf = await wb.xlsx.writeBuffer();
  const name = exportAll ? `productos-${new Date().toISOString().slice(0, 10)}.xlsx` : "plantilla-productos.xlsx";
  return new Response(buf, {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="${name}"`,
    },
  });
});
