// Autoprueba: node scripts/test-auth.mjs (cookie de sesión con rol; Node ≥22.18 quita los tipos de auth.ts)
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
process.env.SESSION_SECRET = "s".repeat(32);
const { sessionValue, verifySession, hashPassword, verifyPassword } = await import("../src/lib/auth.ts");

const aux = sessionValue({ role: "auxiliar", uid: 7 });
assert.deepEqual(verifySession(aux), { role: "auxiliar", uid: 7 });
assert.deepEqual(verifySession(sessionValue({ role: "admin", uid: 0 })), { role: "admin", uid: 0 });

// Manipulada: cambiar rol o uid sin re-firmar, o la firma misma.
assert.equal(verifySession(aux.replace(".auxiliar.", ".admin.")), null);
assert.equal(verifySession(aux.replace(".7.", ".1.")), null);
assert.equal(verifySession(aux.slice(0, -1) + (aux.endsWith("0") ? "1" : "0")), null);
// Rol desconocido aunque esté bien firmado.
const exp = Math.floor(Date.now() / 1000) + 60;
const mac = (p) => createHmac("sha256", process.env.SESSION_SECRET).update(p).digest("hex");
assert.equal(verifySession(`${exp}.root.1.${mac(`${exp}.root.1`)}`), null);
// Formato viejo `<exp>.<hmac>` (válidamente firmado) ya no vale.
assert.equal(verifySession(`${exp}.${mac(String(exp))}`), null);
// Expirada, vacía, basura.
assert.equal(verifySession(sessionValue({ role: "admin", uid: 0 }, Math.floor(Date.now() / 1000) - 1)), null);
assert.equal(verifySession(undefined), null);
assert.equal(verifySession("a.b.c.d"), null);
// Otro secreto invalida todo.
process.env.SESSION_SECRET = "t".repeat(32);
assert.equal(verifySession(aux), null);

const h = hashPassword("contraseña-larga");
assert.ok(verifyPassword("contraseña-larga", h));
assert.ok(!verifyPassword("otra-contraseña", h));
console.log("ok");
