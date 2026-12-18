// Autoprueba: node scripts/test-banners.mjs (extrae isBannerHref de admin-products.ts)
import { readFileSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";
import assert from "node:assert/strict";
const src = readFileSync(new URL("../src/lib/admin-products.ts", import.meta.url), "utf8");
const fn = src.match(/export const isBannerHref[^\n]*\n/)[0].replace("export ", "");
const ok = new Function(stripTypeScriptTypes(fn) + "; return isBannerHref;")();
for (const s of ["", "/", "/productos", "/productos?marca=Simon", "https://ejemplo.com/x"]) assert.ok(ok(s), s);
for (const s of ["//evil.com", "/\\evil.com", "javascript:alert(1)", "http://x.com", "https://", "ftp://x", "productos", "/a b", "data:text/html,x", " /x"]) assert.ok(!ok(s), s);
console.log("ok");
