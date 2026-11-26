// Autoprueba: node scripts/test-import.mjs (carga src/lib/excel-import.ts quitando los tipos)
import { readFileSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";
import assert from "node:assert/strict";
const src = readFileSync(new URL("../src/lib/excel-import.ts", import.meta.url), "utf8");
const m = await import("data:text/javascript," + encodeURIComponent(stripTypeScriptTypes(src)));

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
assert.deepEqual(ops[0].input, { sku: "ESM-1", name: "Foco nuevo nombre" }); // solo celdas no vacías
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
console.log("ok");
