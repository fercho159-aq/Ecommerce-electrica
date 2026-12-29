import ExcelJS from "exceljs";
import { NextResponse, type NextRequest } from "next/server";
import type { ImportReport } from "@/lib/admin-api";
import { findSubcategory } from "@/data/taxonomy";
import { AdminError, createProduct, deleteProduct, handle, TAXONOMY_SLUGS, updateProduct } from "@/lib/admin-products";
import { denyUnlessAdmin, denyUnlessSession } from "@/lib/auth";
import { pool, toProduct } from "@/lib/catalog";
import { COLUMNS, planImport, previewDetail, type Cells, type Column, type Existing } from "@/lib/excel-import";

export const POST = (req: NextRequest) => handle(async () => {
  const noSession = await denyUnlessSession();
  if (noSession) return noSession;
  const apply = req.nextUrl.searchParams.get("apply") === "1";
  const file = (await req.formData().catch(() => null))?.get("file");
  if (!(file instanceof File)) throw new AdminError(400, "Falta el archivo (campo file)", "file");
  if (file.size > 10 * 1024 * 1024) throw new AdminError(413, "El Excel supera 10 MB", "file");

  const wb = new ExcelJS.Workbook();
  try { await wb.xlsx.load(await file.arrayBuffer()); } catch { throw new AdminError(400, "No se pudo leer el archivo; debe ser .xlsx", "file"); }
  const ws = wb.getWorksheet("Productos") ?? wb.worksheets[0];
  if (!ws) throw new AdminError(400, "El archivo no tiene hojas", "file");

  const header = new Map<number, Column>();
  ws.getRow(1).eachCell((c, i) => {
    const h = c.text.trim().toLowerCase();
    if ((COLUMNS as readonly string[]).includes(h)) header.set(i, h as Column);
  });
  if (![...header.values()].some((h) => h === "sku" || h === "modelo"))
    throw new AdminError(400, "La fila 1 debe traer los encabezados de la plantilla (al menos sku o modelo)", "file");

  const rows: { fila: number; cells: Cells }[] = [];
  ws.eachRow((row, fila) => {
    if (fila === 1) return;
    const cells: Cells = {};
    for (const [i, col] of header) {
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
  if (!apply) return NextResponse.json({ ...report, ...previewDetail(ops), aplicado: false } satisfies ImportReport);

  if (report.eliminar) {
    const denied = await denyUnlessAdmin();
    if (denied) return denied;
  }

  // Una transacción; cada fila en su savepoint para que una falla de BD no tumbe a las demás.
  const out: ImportReport = { crear: 0, actualizar: 0, desactivar: 0, eliminar: 0, sinCambios: report.sinCambios, errores: [...report.errores], aplicado: true };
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
