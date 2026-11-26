import ExcelJS from "exceljs";
import type { NextRequest } from "next/server";
import { allProductsForExport, handle, TAXONOMY_SLUGS } from "@/lib/admin-products";
import { COLUMNS, formatDatasheets, formatSpecs } from "@/lib/excel-import";

const INSTRUCCIONES = [
  "Cómo usar esta plantilla",
  "",
  "• Llena la hoja \"Productos\": una fila por producto. No cambies los encabezados de la fila 1.",
  "• Llave: si la fila trae sku se busca por sku; si no trae sku, se busca por modelo.",
  "• Si el producto ya existe, solo se actualizan las celdas que llenes; las vacías no se tocan.",
  "• Si no existe se crea; para crear son obligatorios nombre y categoria.",
  "• activo = no oculta el producto de la tienda (no se borra). activo = si lo vuelve a mostrar.",
  "• estado: linea (de línea), pedido (sobre pedido) o descontinuado (descontinuado con existencia).",
  "• activo y destacado: si / no.   orden: número entero (mayor = aparece primero).",
  "• imagenes y fichas: URLs separadas por |  (ej. /uploads/abc.png|https://sitio.com/foto.jpg). En fichas puedes poner etiqueta: Ficha técnica=/uploads/abc.pdf",
  "  Deben empezar con / o https://. El nombre del archivo de la ficha se usa como su título.",
  "• specs: pares Clave: valor separados por ;  (ej. Potencia: 9 W; Base: E27).",
  "• Al importar primero verás una vista previa; nada cambia hasta que presiones Aplicar.",
  "",
  "Categorías y subcategorías válidas (usa el texto exacto):",
];

export const GET = (req: NextRequest) => handle(async () => {
  const exportAll = req.nextUrl.searchParams.get("export") === "1";
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Productos", { views: [{ state: "frozen", ySplit: 1 }] });
  ws.columns = COLUMNS.map((c) => ({ header: c, key: c, width: ["nombre", "descripcion_corta", "imagenes", "specs"].includes(c) ? 40 : 18 }));
  ws.getRow(1).font = { bold: true };
  if (exportAll) {
    for (const p of await allProductsForExport()) {
      ws.addRow({
        sku: p.sku ?? "", modelo: p.model, nombre: p.name, descripcion_corta: p.description,
        descripcion_larga: p.longDescription, marca: p.brand, categoria: p.category, subcategoria: p.subcategory,
        estado: p.status, activo: p.active ? "si" : "no", destacado: p.featured ? "si" : "no", orden: p.sortOrder,
        imagenes: p.images.join("|"), fichas: formatDatasheets(p.datasheets), specs: formatSpecs(p.specs),
      });
    }
  }
  const info = wb.addWorksheet("Instrucciones");
  info.getColumn(1).width = 32;
  info.getColumn(2).width = 90;
  INSTRUCCIONES.forEach((t) => info.addRow([t]));
  info.getRow(1).font = { bold: true, size: 14 };
  info.addRow(["categoria", "subcategorias"]).font = { bold: true };
  for (const [cat, subs] of Object.entries(TAXONOMY_SLUGS)) info.addRow([cat, subs.join(", ")]);

  const buf = await wb.xlsx.writeBuffer();
  const name = exportAll ? `productos-${new Date().toISOString().slice(0, 10)}.xlsx` : "plantilla-productos.xlsx";
  return new Response(buf, {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="${name}"`,
    },
  });
});
