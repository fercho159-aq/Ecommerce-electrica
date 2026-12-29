import ExcelJS from "exceljs";
import { NextResponse, type NextRequest } from "next/server";
import type { ImportError, ImportReport } from "@/lib/admin-api";
import { findSubcategory } from "@/data/taxonomy";
import { AdminError, createProduct, deleteProduct, handle, TAXONOMY_SLUGS, updateProduct } from "@/lib/admin-products";
import { denyUnlessAdmin, denyUnlessSession } from "@/lib/auth";
import { pool, toProduct } from "@/lib/catalog";
import { cellError, COLUMNS, planImport, previewDetail, type Cells, type Column, type Existing } from "@/lib/excel-import";

const toColumn = (header: string) => COLUMNS.find((c) => c === header.trim().toLowerCase());
/** Cuántos encabezados de la plantilla trae la hoja: así se abre la correcta en un Excel con varias. */
const templateHeaders = (ws: ExcelJS.Worksheet) => {
  let n = 0;
  ws.getRow(1).eachCell((c) => { if (toColumn(c.text)) n++; });
  return n;
};

export const POST = (req: NextRequest) => handle(async () => {
  const noSession = await denyUnlessSession();
  if (noSession) return noSession;
  const apply = req.nextUrl.searchParams.get("apply") === "1";
  const form = (await req.formData().catch(() => null)) ?? new FormData();
  const file = form.get("file"), pedida = form.get("hoja");
  if (!(file instanceof File)) throw new AdminError(400, "Falta el archivo (campo file)", "file");
  if (file.size > 10 * 1024 * 1024) throw new AdminError(413, "El Excel supera 10 MB", "file");

  const wb = new ExcelJS.Workbook();
  try { await wb.xlsx.load(await file.arrayBuffer()); } catch { throw new AdminError(400, "No se pudo leer el archivo; debe ser .xlsx", "file"); }
  const ws = typeof pedida === "string" ? wb.worksheets.find((s) => s.name === pedida) : wb.getWorksheet("Productos") ?? [...wb.worksheets].sort((a, b) => templateHeaders(b) - templateHeaders(a))[0];
  if (!ws) throw new AdminError(400, typeof pedida === "string" ? `El archivo no tiene la hoja "${pedida}"` : "El archivo no tiene hojas", "file");
  const sheets = { hoja: ws.name, hojas: wb.worksheets.map((s) => s.name) };

  const header = new Map<number, Column>();
  const ignoradas: string[] = [];
  ws.getRow(1).eachCell((c, i) => {
    const h = c.text.trim(), col = toColumn(h);
    if (col) header.set(i, col);
    else if (h && !ignoradas.includes(h)) ignoradas.push(h);
  });
  if (![...header.values()].some((h) => h === "sku" || h === "modelo"))
    return NextResponse.json({ error: `La fila 1 de la hoja "${ws.name}" debe traer los encabezados de la plantilla (al menos sku o modelo)`, field: "file", ...sheets }, { status: 400 });

  const rows: { fila: number; cells: Cells }[] = [];
  const conError: ImportError[] = [];
  ws.eachRow((row, fila) => {
    if (fila === 1) return;
    const cells: Cells = {};
    for (const [i, col] of header) {
      const err = cellError(row.getCell(i).value);
      if (err) return void conError.push({ fila, mensaje: `La columna ${col} tiene un error de Excel (${err})` });
      const t = row.getCell(i).text.trim();
      if (t) cells[col] = t;
    }
    if (Object.keys(cells).length) rows.push({ fila, cells });
  });

  const existing = (await pool.query("select * from products")).rows.map(toProduct);
  const bySku = new Map<string, Existing[]>(), byModel = new Map<string, Existing[]>();
  for (const e of existing) {
    if (e.sku) bySku.set(e.sku, [...(bySku.get(e.sku) ?? []), e]);
    if (e.model) byModel.set(e.model, [...(byModel.get(e.model) ?? []), e]);
  }
  const { ops, report } = planImport(rows, (k, v) => (k === "sku" ? bySku : byModel).get(v) ?? [], TAXONOMY_SLUGS,
    (cat, sub) => findSubcategory(cat, sub)?.filters ?? []);
  report.errores = [...conError, ...report.errores].sort((a, b) => a.fila - b.fila);
  if (!apply) return NextResponse.json({ ...report, ...previewDetail(ops), ...sheets, ignoradas, aplicado: false } satisfies ImportReport);

  if (report.eliminar) {
    const denied = await denyUnlessAdmin();
    if (denied) return denied;
  }

  // Una transacción; cada fila en su savepoint para que una falla de BD no tumbe a las demás.
  const out: ImportReport = { crear: 0, actualizar: 0, desactivar: 0, eliminar: 0, sinCambios: report.sinCambios, errores: [...report.errores], avisos: report.avisos, ...sheets, ignoradas, aplicado: true };
  const db = await pool.connect();
  try {
    await db.query("begin");
    for (const op of ops) {
      await db.query("savepoint fila");
      try {
        if (op.action === "crear") await createProduct(op.input, db);
        else if (op.action === "eliminar") await deleteProduct(op.id!, db);
        else await updateProduct(op.id!, op.input, db);
        await db.query("release savepoint fila");
        out[op.action]++;
      } catch (e) {
        await db.query("rollback to savepoint fila");
        out.errores.push({ fila: op.fila, mensaje: e instanceof AdminError ? e.message : "Error al guardar la fila" });
      }
    }
    await db.query("commit");
  } catch (e) {
    await db.query("rollback").catch(() => {});
    throw e;
  } finally {
    db.release();
  }
  out.errores.sort((a, b) => a.fila - b.fila);
  return NextResponse.json(out);
});
