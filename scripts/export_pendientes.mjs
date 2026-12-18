// Excel de pendientes: productos activos sin foto o sin ficha técnica.
//   DATABASE_URL=... node scripts/export_pendientes.mjs salida.xlsx
// Solo lectura (la sesión se abre con default_transaction_read_only). Hojas: Resumen, Schneider, Otras marcas.
import ExcelJS from "exceljs";
import pg from "pg";

const out = process.argv[2];
if (!out || !process.env.DATABASE_URL) { console.error("uso: DATABASE_URL=... node scripts/export_pendientes.mjs salida.xlsx"); process.exit(1); }

const SITE = "https://tienda-electrica.appsoluciones.duckdns.org/producto/";
const SCHNEIDER = ["Square D", "Telemecanique"];
const OTRAS = ["Tecnolite", "Simon", "Leviton", "Lummi Mustri", "Royer", "Anclo", "Electromagg", "Crouse Hinds", "Jach Iluminación", "Poliflex", "Tishman", "3M", "Amanco", "Fijación varios"];
const ESTADO = { linea: "En línea", pedido: "Bajo pedido", descontinuado: "Descontinuado" };

const db = new pg.Client({ connectionString: process.env.DATABASE_URL, options: "-c default_transaction_read_only=on" });
await db.connect();
const { rows } = await db.query(`
  select case when brand = '' and subcategory = 'soporteria-fijacion' then 'Fijación varios' else brand end as marca,
         sku, model, name, status, slug,
         images = '[]'::jsonb as sin_foto, datasheets = '[]'::jsonb as sin_ficha
  from products where active order by 1, sku::text`);
await db.end();

const wb = new ExcelJS.Workbook();
const head = (ws, cols) => {
  ws.columns = cols.map(([header, width]) => ({ header, key: header, width }));
  ws.getRow(1).font = { bold: true };
  ws.views = [{ state: "frozen", ySplit: 1 }];
  ws.autoFilter = { from: "A1", to: { row: 1, column: cols.length } };
};

// Resumen: todas las marcas (la marca vacía fuera de fijación aparece como "(sin marca)")
const by = new Map();
for (const r of rows) {
  const k = r.marca || "(sin marca)";
  const s = by.get(k) ?? { activos: 0, foto: 0, ficha: 0, ambas: 0 };
  s.activos++; s.foto += r.sin_foto; s.ficha += r.sin_ficha; s.ambas += r.sin_foto && r.sin_ficha;
  by.set(k, s);
}
const res = wb.addWorksheet("Resumen");
head(res, [["Marca", 28], ["Activos", 10], ["Sin foto", 10], ["Sin ficha", 10], ["Sin ambas", 10]]);
for (const [k, s] of [...by].sort((a, b) => b[1].activos - a[1].activos)) res.addRow([k, s.activos, s.foto, s.ficha, s.ambas]);
const tot = [...by.values()].reduce((a, s) => ({ activos: a.activos + s.activos, foto: a.foto + s.foto, ficha: a.ficha + s.ficha, ambas: a.ambas + s.ambas }));
res.addRow(["TOTAL", tot.activos, tot.foto, tot.ficha, tot.ambas]).font = { bold: true };

const COLS = [["Marca", 20], ["SKU", 10], ["Modelo", 22], ["Nombre", 60], ["Estado", 14], ["Falta foto", 10], ["Falta ficha", 11], ["Enlace", 70]];
const sheet = (name, brands) => {
  const ws = wb.addWorksheet(name);
  head(ws, COLS);
  let n = 0;
  for (const r of rows) {
    if (!brands.includes(r.marca) || !(r.sin_foto || r.sin_ficha)) continue;
    const row = ws.addRow([r.marca, r.sku, r.model ?? "", r.name, ESTADO[r.status] ?? r.status, r.sin_foto ? "Sí" : "No", r.sin_ficha ? "Sí" : "No", SITE + r.slug]);
    row.getCell(8).value = { text: SITE + r.slug, hyperlink: SITE + r.slug };
    n++;
  }
  return n;
};
const a = sheet("Schneider", SCHNEIDER), b = sheet("Otras marcas", OTRAS);
await wb.xlsx.writeFile(out);
console.log(`${out}: Schneider ${a} renglones, Otras marcas ${b} renglones, activos ${tot.activos}`);
