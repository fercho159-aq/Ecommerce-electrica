// Uso: node scripts/hash-password.mjs <contraseña>  → valor para ADMIN_PASSWORD_HASH
import { randomBytes, scryptSync } from "node:crypto";
const pw = process.argv[2];
if (!pw) { console.error("Uso: node scripts/hash-password.mjs <contraseña>"); process.exit(1); }
const salt = randomBytes(16);
const hash = `scrypt$${salt.toString("hex")}$${scryptSync(pw, salt, 64).toString("hex")}`;
console.log(hash);
// Next expande $VAR dentro de .env*, por eso en el archivo los $ van escapados.
console.error(`\nEn .env.local:\nADMIN_PASSWORD_HASH=${hash.replaceAll("$", "\\$")}`);
