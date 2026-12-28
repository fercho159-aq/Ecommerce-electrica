// Autoprueba: node scripts/test-search-suggest.mjs (categorías y filtros sugeridos; extrae las funciones de catalog.ts)
import { readFileSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";
import assert from "node:assert/strict";
import { TAXONOMY, filterParam } from "../src/data/taxonomy.ts";
const src = readFileSync(new URL("../src/lib/catalog.ts", import.meta.url), "utf8");
const names = ["searchWords", "wordHit", "matchCategories", "matchFilters"];
const code = names.map((n) => src.match(new RegExp(`export function ${n}\\([\\s\\S]*?\\n}\\n`))[0].replace("export ", "")).join("");
const { searchWords, matchCategories, matchFilters } =
  new Function("filterParam", `${stripTypeScriptTypes(code)}; return { ${names} };`)(filterParam);

const row = (category, subcategory, key, value, count) => ({ category, subcategory, key, value, count });
const rows = [
  row("iluminacion", "focos", "", "", 100), row("iluminacion", "iluminacion-interior", "", "", 0),
  row("cables-conductores", "cable-thw-thhw", "", "", 50), row("cables-conductores", "cable-duplex", "", "", 5),
  row("placas-apagadores-contactos", "apagadores-placas-contactos", "", "", 30),
  row("iluminacion", "focos", "casquillo", "E27", 40), row("iluminacion", "focos", "forma", "Vela", 8),
  row("iluminacion", "focos", "potencia", "12W", 9), row("iluminacion", "focos", "potencia", "120W", 2),
  row("iluminacion", "focos", "submarca", "Vela", 99), // no es filtro de la taxonomía
];
const cats = (q) => matchCategories(rows, q, TAXONOMY).map((c) => c.name);
const filters = (q) => matchFilters(rows, q, TAXONOMY).map((f) => f.label);

assert.deepEqual(searchWords("12 Watts de Plafón/sobreponer 1/2\""), ["12w", "plafon", "sobreponer", "1/2"]);
assert.deepEqual(cats("cables"), ["Cables y conductores", "Cable THW/THHW", "Cable dúplex (POT)"]);
assert.deepEqual(cats("apagador"), ["Apagadores, contactos y accesorios", "Apagadores, placas y contactos"]);
assert.deepEqual(cats("interior"), []); // sin productos activos
assert.deepEqual(cats("e"), []);
assert.deepEqual(filters("e27"), ["Tipo de casquillo/base: E27"]);
assert.deepEqual(filters("VELA"), ["Forma: Vela"]);
assert.deepEqual(filters("foco velas"), ["Forma: Vela"]);
assert.deepEqual(filters("foco"), []); // ninguna palabra en el valor
assert.deepEqual(filters("12 watts"), ["Potencia: 12W"]);
assert.deepEqual(filters("12w"), ["Potencia: 12W"]);
assert.deepEqual(filters("12"), ["Potencia: 12W"]);
assert.equal(matchFilters(rows, "e27", TAXONOMY)[0].href, "/productos?cat=iluminacion&sub=focos&casquillo=E27");
console.log("ok");
