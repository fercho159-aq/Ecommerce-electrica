// Autoprueba: node scripts/test-catalog-filters.mjs (extrae searchCodes y pickFilters de catalog.ts)
import { readFileSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";
import assert from "node:assert/strict";
import { TAXONOMY } from "../src/data/taxonomy.ts";
const src = readFileSync(new URL("../src/lib/catalog.ts", import.meta.url), "utf8");
const get = (name) => new Function(stripTypeScriptTypes(src.match(new RegExp(`export function ${name}[\\s\\S]*?\\n}\\n`))[0].replace("export ", "")) + `; return ${name};`)();
const searchCodes = get("searchCodes"), pickFilters = get("pickFilters");

assert.deepEqual(searchCodes("CNPL-1"), ["cnpl1"]);
assert.deepEqual(searchCodes("127"), ["127"]);
assert.deepEqual(searchCodes("interruptor QO-120"), ["interruptorqo120", "qo120"]);
assert.deepEqual(searchCodes("3/4"), []); // medida, no SKU 34
assert.deepEqual(searchCodes("  "), []);

const row = (category, subcategory, key, value, count) => ({ category, subcategory, key, value, count });
const rows = [
  row("iluminacion", "focos", "potencia", "9W", 5), row("iluminacion", "focos", "potencia", "12W", 3),
  row("iluminacion", "focos", "casquillo", "E27", 8), // un solo valor: no sirve para filtrar
  row("iluminacion", "focos", "submarca", "X", 8),    // no es un filtro de la taxonomía
];
assert.deepEqual(pickFilters(rows, [], TAXONOMY).map((f) => f.attr), ["potencia"]);
assert.deepEqual(pickFilters(rows, ["casquillo"], TAXONOMY).map((f) => f.attr), ["casquillo", "potencia"]);
assert.deepEqual(pickFilters([], ["potencia"], TAXONOMY).map((f) => f.attr), ["potencia"]); // elegido: siempre visible
assert.equal(pickFilters(rows, [], TAXONOMY).some((f) => f.attr === "brand"), false);
console.log("ok");
