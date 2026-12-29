// Autoprueba: node scripts/test-import.mjs (carga src/lib/excel-import.ts quitando los tipos)
import { readFileSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";
import assert from "node:assert/strict";
const load = (path) => "data:text/javascript," + encodeURIComponent(stripTypeScriptTypes(readFileSync(new URL(path, import.meta.url), "utf8")));
const m = await import(load("../src/lib/excel-import.ts").replace(encodeURIComponent('"@/data/brands"'), encodeURIComponent(JSON.stringify(load("../src/data/brands.ts")))));

assert.deepEqual(m.parseSpecs("A: 1; B: 2"), { A: "1", B: "2" });
assert.deepEqual(m.parseSpecs("Hora: 10:30;"), { Hora: "10:30" });
assert.throws(() => m.parseSpecs("sin dos puntos"));
assert.equal(m.formatSpecs({ A: "1", B: "2" }), "A: 1; B: 2");
assert.deepEqual(m.parseList(" /a.png | https://x.com/b.jpg ||"), ["/a.png", "https://x.com/b.jpg"]);
assert.equal(m.parseBool("Sí"), true);
assert.equal(m.parseBool("no"), false);
assert.throws(() => m.parseBool("tal vez"));

const tax = { iluminacion: ["focos"] };
const db = [
  { id: "p1", sku: "ESM-1", model: "M1", active: true, category: "iluminacion", subcategory: "focos" },
  { id: "p2", sku: null, model: "M2", active: true, category: "iluminacion", subcategory: "focos" },
];
const find = (k, v) => db.filter((p) => p[k] === v);
const { ops, report } = m.planImport([
  { fila: 2, cells: { sku: "ESM-1", nombre: "Foco nuevo nombre" } },          // update por sku
  { fila: 3, cells: { modelo: "M2", activo: "no" } },                         // desactivar por modelo
  { fila: 4, cells: { sku: "ESM-9", modelo: "M2", nombre: "Nuevo", categoria: "iluminacion", imagenes: "/a.png|/b.png", fichas: "/f/ficha%20x.pdf", specs: "Potencia: 9 W" } }, // sku nuevo + modelo sin sku: se le asigna a p2
  { fila: 5, cells: { modelo: "M3", nombre: "Sin categoría" } },              // error: crear sin categoria
  { fila: 6, cells: { modelo: "M4", nombre: "X", categoria: "iluminacion", estado: "agotado" } }, // error estado
  { fila: 7, cells: { sku: "ESM-1", destacado: "si" } },                      // error: repetido
  { fila: 8, cells: { nombre: "Sin llave" } },                                // error: sin sku ni modelo
], find, tax);

assert.deepEqual(ops.map((o) => [o.fila, o.action, o.id]), [[2, "actualizar", "p1"], [3, "desactivar", "p2"], [4, "actualizar", "p2"]]);
assert.deepEqual(ops[0].input, { name: "Foco nuevo nombre" }); // solo lo que cambia
assert.deepEqual(ops[2].input.images, ["/a.png", "/b.png"]);
assert.deepEqual(ops[2].input.datasheets, [{ label: "ficha x.pdf", url: "/f/ficha%20x.pdf" }]);
assert.deepEqual(ops[2].input.specs, { Potencia: "9 W" });
assert.deepEqual(report.errores.map((e) => e.fila), [5, 6, 7, 8]);
assert.match(report.errores[0].mensaje, /categoría/);
assert.equal(report.crear + report.actualizar + report.desactivar, 3);

// Validación de la API
const v = (body, create = false) => m.validateProductInput(body, { create, taxonomy: tax });
assert.equal(v({ name: "x" }, true).ok, false);
assert.equal(v({ images: ["javascript:alert(1)"] }).ok, false);
assert.equal(v({ images: ["//evil.com/x.png"] }).ok, false);
assert.deepEqual(v({ sku: "  ", active: false }), { ok: true, data: { sku: null, active: false } });
assert.equal(v({ images: ["/\t/evil.com/x.png"] }).ok, false);
assert.deepEqual(m.parseDatasheet("Ficha técnica=/uploads/a.pdf"), { label: "Ficha técnica", url: "/uploads/a.pdf" });
assert.deepEqual(m.parseDatasheet("https://x.com/a.pdf?b=1"), { label: "a.pdf", url: "https://x.com/a.pdf?b=1" });
assert.deepEqual(m.parseSpecs(m.formatSpecs({ Montaje: "Techo;Suspender", W: "9" })), { Montaje: "Techo,Suspender", W: "9" });

// filtros, variantes, eliminar
const filters = [
  { label: "Marca", attr: "brand" },
  { label: "Tipo de casquillo/base", attr: "casquillo", options: ["E27", "GU10"] },
  { label: "Temperatura de color", attr: "temperatura", options: ["3000K Cálida"] },
];
const db2 = [{ id: "p1", sku: "A", model: "M1", active: true, category: "iluminacion", subcategory: "focos", attrs: { potencia: "9W", casquillo: "E14" } }];
const plan = (...cells) => m.planImport(cells.map((c, i) => ({ fila: i + 2, cells: c })), (k, v) => db2.filter((p) => p[k] === v), tax,
  (c, s) => (c === "iluminacion" && s === "focos" ? filters : []));

let r = plan({ sku: "A", filtros: "tipo de casquillo/BASE: gu10; temperatura: 3000k calida; submarca: Square D", grupo_variantes: "fam-1", variante: "Blanco" });
assert.deepEqual(r.ops[0].input, { variantGroup: "fam-1", variantLabel: "Blanco", attrs: { potencia: "9W", casquillo: "GU10", temperatura: "3000K Cálida", submarca: "Square D" } });
assert.deepEqual(plan({ sku: "A", filtros: "casquillo: Raro" }).ops[0].input.attrs, { potencia: "9W", casquillo: "Raro" });
assert.deepEqual(m.parseFilters("casquillo: gu10", filters, { casquillo: "gu10" }), { casquillo: "gu10" }); // lo guardado no se reescribe
r = plan({ sku: "A", nombre: "N", filtros: "Voltaje: 127V; casquillo: gu10" }); // el filtro que no aplica se salta; lo demás entra
assert.match(r.report.avisos[0].mensaje, /"Voltaje" no se importa.*Válidos: Tipo de casquillo\/base, Temperatura de color/);
assert.deepEqual([r.report.errores, r.ops[0].input.name, r.ops[0].input.attrs], [[], "N", { potencia: "9W", casquillo: "GU10" }]);
assert.match(plan({ sku: "A", filtros: "Marca: Philips" }).report.errores[0].mensaje, /columna marca/);
assert.match(plan({ sku: "A", filtros: "sin dos puntos" }).report.errores[0].mensaje, /Filtro sin/);

r = plan({ sku: "A", eliminar: "Sí", categoria: "no-existe", orden: "x" });
assert.deepEqual(r.ops, [{ fila: 2, action: "eliminar", id: "p1", input: {}, ficha: { sku: "A", modelo: "M1", nombre: "" }, cambios: [] }]);
assert.equal(r.report.eliminar, 1);
r = plan({ sku: "Z", modelo: "M1", eliminar: "si" }, { eliminar: "si" }, { sku: "A", eliminar: "quizá" });
assert.equal(r.ops.length, 0);
assert.deepEqual(r.report.errores.map((e) => e.fila), [2, 3, 4]);
assert.match(r.report.errores[0].mensaje, /no existe/);
assert.equal(plan({ sku: "A", nombre: "x", eliminar: "no" }).ops[0].action, "actualizar");

assert.deepEqual(m.parseImageName("3672.jpg"), { sku: "3672", orden: 1 });
assert.deepEqual(m.parseImageName("3672_3.JPG"), { sku: "3672", orden: 3 });
assert.deepEqual(m.parseImageName("AB-12-X_2.webp"), { sku: "AB-12-X", orden: 2 });
assert.deepEqual(m.parseImageName("LED.9W.png"), { sku: "LED.9W", orden: 1 });
assert.deepEqual(m.parseImageName("3672_2.pdf"), { sku: "3672", orden: 2 });
assert.deepEqual(m.appendDatasheets([], ["/a.pdf", "/b.pdf"]), [{ label: "Ficha técnica", url: "/a.pdf" }, { label: "Ficha técnica 2", url: "/b.pdf" }]);
assert.deepEqual(m.appendDatasheets([{ label: "Manual", url: "/m.pdf" }], ["/a.pdf"]), [{ label: "Manual", url: "/m.pdf" }, { label: "Ficha técnica 2", url: "/a.pdf" }]);

// vista previa: compara contra lo que quedaría guardado
const db3 = [{
  id: "p1", sku: "A", model: "M1", name: "Pastilla", brand: "Schneider", active: true, category: "iluminacion", subcategory: "focos",
  status: "linea", sortOrder: 0, images: ["/a.png", "/b.png"], datasheets: [{ label: "Manual", url: "/m.pdf" }],
  specs: { B: "2", A: "x;y" }, longDescription: "uno\r\ndos ", attrs: { submarca: "Square D", casquillo: "E27", oculto: "1" },
}];
const plan3 = (...cells) => m.planImport(cells.map((c, i) => ({ fila: i + 2, cells: c })), (k, v) => db3.filter((p) => p[k] === v), tax, () => filters);
const same = {
  sku: "A", modelo: "M1", nombre: "Pastilla", marca: "Square D", categoria: "iluminacion", subcategoria: "focos", estado: "linea",
  activo: "si", destacado: "no", orden: "0", imagenes: "/a.png|/b.png", fichas: "Manual=/m.pdf", specs: "A: x,y; B: 2",
  descripcion_larga: "uno\ndos", filtros: "Tipo de casquillo/base: E27; submarca: Square D",
};
r = plan3(same);
assert.equal(r.ops.length, 0);
assert.deepEqual([r.report.sinCambios, r.report.actualizar, r.report.errores.length], [1, 0, 0]);
r = plan3({ ...same, nombre: "Pastilla 2", filtros: "Tipo de casquillo/base: gu10" });
assert.deepEqual(r.ops[0].input, { name: "Pastilla 2", attrs: { submarca: "Square D", casquillo: "GU10", oculto: "1" } });
assert.deepEqual(r.ops[0].cambios, [
  { campo: "nombre", antes: "Pastilla", despues: "Pastilla 2" },
  { campo: "filtros", antes: "Tipo de casquillo/base: E27", despues: "Tipo de casquillo/base: GU10" },
]);
r = plan3({ sku: "A", marca: "Telemecanique" }); // marca sigue Schneider; cambia la submarca
assert.deepEqual(r.ops[0].cambios, [{ campo: "filtros", antes: "submarca: Square D", despues: "submarca: Telemecanique" }]);
r = plan3({ sku: "N", nombre: "Nuevo", categoria: "iluminacion", marca: "Square D" });
assert.deepEqual([r.ops[0].input.brand, r.ops[0].input.attrs], ["Schneider", { submarca: "Square D" }]);
const many = m.previewDetail([...plan3({ sku: "A", nombre: "Z" }).ops, ...plan3({ sku: "A", eliminar: "si" }).ops], 1);
assert.deepEqual([many.detalle[0].accion, many.omitidos], ["eliminar", 1]);

// Excel de trabajo: estado como se ve en la tienda y celdas con error de fórmula
assert.deepEqual(["En línea", "LINEA", "Sobre pedido", "Descontinuado"].map((estado) => m.cellsToInput({ estado }).status), ["linea", "linea", "pedido", "descontinuado"]);
assert.deepEqual([{ formula: "A1", result: { error: "#N/A" } }, { error: "#REF!" }, { formula: "A1", result: "x" }, "x", null].map(m.cellError), ["#N/A", "#REF!", undefined, undefined, undefined]);

// reemplazo por posición
const photos = (current, ...ordenes) => m.replaceByPosition(current, ordenes.map((n) => ({ orden: n, url: `/n${n}` })), (_, u) => u, (l, u) => [...l, u]);
assert.deepEqual(photos(["/1", "/2", "/3"], 2), ["/1", "/n2", "/3"]);
assert.deepEqual(photos(["/1", "/2"], 1), ["/n1", "/2"]);
assert.deepEqual(photos(["/1"], 4), ["/1", "/n4"]);
assert.deepEqual(photos([], 3, 2), ["/n2", "/n3"]);
assert.deepEqual(m.replaceByPosition([{ label: "Manual", url: "/m.pdf" }], [{ orden: 2, url: "/b.pdf" }, { orden: 1, url: "/a.pdf" }],
  (d, url) => ({ ...d, url }), (l, url) => m.appendDatasheets(l, [url])), [{ label: "Manual", url: "/a.pdf" }, { label: "Ficha técnica 2", url: "/b.pdf" }]);
assert.equal(m.duplicatePosition([m.parseImageName("3672.jpg"), m.parseImageName("3672_1.jpg")]), 1);
assert.equal(m.duplicatePosition([{ orden: 1 }, { orden: 2 }]), undefined);
console.log("ok");
