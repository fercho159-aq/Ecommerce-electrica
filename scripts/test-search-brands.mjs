// Autoprueba: node scripts/test-search-brands.mjs (extrae matchBrands de catalog.ts)
import { readFileSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";
import assert from "node:assert/strict";
const src = readFileSync(new URL("../src/lib/catalog.ts", import.meta.url), "utf8");
const fn = src.match(/export function matchBrands[\s\S]*?\n}\n/)[0].replace("export ", "");
const matchBrands = new Function(stripTypeScriptTypes(fn) + "; return matchBrands;")();
const rows = [
  { brand: "Tecnolite", count: 40 }, { brand: "Jach Iluminación", count: 5 },
  { brand: "Square D", count: 12 }, { brand: "Klein Tools", count: 7 },
  { brand: "Bticino", count: 9 }, { brand: "Iluminación Total", count: 3 },
  { brand: "Tecno Plus", count: 1 }, { brand: "Tecnor", count: 2 },
];
const names = (q) => matchBrands(rows, q).map((r) => r.brand);
assert.deepEqual(names("tecno"), ["Tecnolite", "Tecnor", "Tecno Plus"]);
assert.deepEqual(names("TECNO").slice(0, 1), ["Tecnolite"]);
assert.deepEqual(names("iluminacion"), ["Iluminación Total", "Jach Iluminación"]); // prefijo primero
assert.deepEqual(names("square d"), ["Square D"]);
assert.deepEqual(names("klein to"), ["Klein Tools"]);
assert.deepEqual(names("tools"), ["Klein Tools"]);
assert.deepEqual(names("zzz"), []);
assert.deepEqual(names("t"), []);
assert.equal(matchBrands(rows, "te").length, 3);
console.log("ok");
// Submarca: conserva la marca principal en parent.
assert.deepEqual(matchBrands([{ brand: "Schneider", count: 9 }, { brand: "Telemecanique", count: 3, parent: "Schneider" }], "telem"),
  [{ brand: "Telemecanique", count: 3, parent: "Schneider" }]);
console.log("ok submarca");
