import type { AdminUserInput } from "@/lib/admin-api";
import { AdminError } from "@/lib/admin-products";
import { ROLES, type Role } from "@/lib/auth";

// Nunca incluye password_hash.
export const USER_FIELDS = `id, email, name, role, active, created_at as "createdAt"`;
export const MIN_PASSWORD = 10;

/** Valida el body; en `create` email, role y password son obligatorios. */
export function validateUser(body: unknown, create: boolean): AdminUserInput {
  if (!body || typeof body !== "object") throw new AdminError(400, "Body inválido");
  const b = body as Record<string, unknown>;
  const out: AdminUserInput = {};
  if (create || b.email !== undefined) {
    const email = typeof b.email === "string" ? b.email.trim().toLowerCase() : "";
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 200) throw new AdminError(400, "Email inválido", "email");
    out.email = email;
  }
  if (b.name !== undefined) {
    if (typeof b.name !== "string" || b.name.length > 120) throw new AdminError(400, "Nombre inválido (hasta 120 caracteres)", "name");
    out.name = b.name.trim();
  }
  if (create || b.role !== undefined) {
    if (!ROLES.includes(b.role as Role)) throw new AdminError(400, "Rol inválido", "role");
    out.role = b.role as Role;
  }
  if (b.active !== undefined) {
    if (typeof b.active !== "boolean") throw new AdminError(400, "Activo inválido", "active");
    out.active = b.active;
  }
  if (create || b.password !== undefined) {
    if (typeof b.password !== "string" || b.password.length < MIN_PASSWORD || b.password.length > 200)
      throw new AdminError(400, `La contraseña debe tener al menos ${MIN_PASSWORD} caracteres`, "password");
    out.password = b.password;
  }
  return out;
}
