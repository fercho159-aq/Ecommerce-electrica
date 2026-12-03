"use client";

import { useEffect, useState } from "react";
import { Pencil, Plus, Trash2 } from "lucide-react";
import type { AdminUser, AdminUserInput, ApiError } from "@/lib/admin-api";

const inp = "w-full px-3 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-brand";
const empty: AdminUserInput = { email: "", name: "", role: "auxiliar", active: true, password: "" };
const ROLE_LABEL = { admin: "Administrador", auxiliar: "Auxiliar" } as const;

export default function AdminUsersPage() {
  const [list, setList] = useState<AdminUser[]>([]);
  const [form, setForm] = useState<(AdminUserInput & { id?: number }) | null>(null);
  const [err, setErr] = useState<ApiError | null>(null);
  const [busy, setBusy] = useState(false);

  const load = () => fetch("/api/admin/users").then((r) => (r.ok ? r.json() : [])).then(setList).catch(() => null);
  useEffect(() => { load(); }, []);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form) return;
    setBusy(true);
    setErr(null);
    const { id, password, ...rest } = form;
    // Al editar, contraseña vacía = no cambiarla.
    const body = password ? { ...rest, password } : rest;
    const res = await fetch(id ? `/api/admin/users/${id}` : "/api/admin/users", {
      method: id ? "PUT" : "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }).catch(() => null);
    setBusy(false);
    if (res?.ok) { setForm(null); load(); } else setErr((await res?.json().catch(() => null)) ?? { error: "Sin conexión" });
  };

  const remove = async (u: AdminUser) => {
    if (!confirm(`¿Borrar el usuario ${u.email}? Para quitar el acceso sin borrarlo, desactívalo.`)) return;
    const res = await fetch(`/api/admin/users/${u.id}`, { method: "DELETE" }).catch(() => null);
    if (!res?.ok) alert((await res?.json().catch(() => null))?.error ?? "Sin conexión");
    load();
  };

  const fe = (k: string) => err?.field === k && <p className="text-xs text-brand mt-1">{err.error}</p>;

  return (
    <div className="max-w-3xl space-y-6">
      <h1 className="text-lg font-bold text-navy">Usuarios</h1>
      <section className="bg-white border border-gray-200 rounded-2xl p-5 space-y-4">
        <div className="flex items-center justify-between">
          <p className="text-xs text-gray-500">El auxiliar puede editar productos, imágenes, descripciones y estados, e importar Excel. No entra a Configuración ni Usuarios.</p>
          <button onClick={() => { setForm({ ...empty }); setErr(null); }} className="shrink-0 inline-flex items-center gap-1 text-xs font-medium text-navy hover:underline"><Plus className="w-3.5 h-3.5" /> Nuevo usuario</button>
        </div>

        <ul className="divide-y divide-gray-100">
          {list.map((u) => (
            <li key={u.id} className="py-2 flex items-center gap-3 text-sm">
              <div className="flex-1 min-w-0">
                <div className="font-medium truncate">{u.name || u.email} <span className="text-gray-400 font-normal">· {ROLE_LABEL[u.role]}</span></div>
                <div className="text-xs text-gray-500 truncate">{u.email}{!u.active && <span className="ml-2 text-brand">Desactivado</span>}</div>
              </div>
              <button onClick={() => { setForm({ ...u, password: "" }); setErr(null); }} className="p-1.5 text-gray-500 hover:text-navy" aria-label="Editar"><Pencil className="w-4 h-4" /></button>
              <button onClick={() => remove(u)} className="p-1.5 text-gray-500 hover:text-brand" aria-label="Borrar"><Trash2 className="w-4 h-4" /></button>
            </li>
          ))}
          {list.length === 0 && <li className="py-3 text-sm text-gray-500">Aún no hay usuarios.</li>}
        </ul>

        {form && (
          <form onSubmit={save} className="border border-gray-200 rounded-xl p-4 space-y-3 bg-gray-50">
            <div className="grid grid-cols-2 gap-3">
              <div><input type="email" placeholder="Email *" required value={form.email ?? ""} onChange={(e) => setForm({ ...form, email: e.target.value })} className={inp} />{fe("email")}</div>
              <div><input placeholder="Nombre" value={form.name ?? ""} onChange={(e) => setForm({ ...form, name: e.target.value })} className={inp} />{fe("name")}</div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <select value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value as AdminUser["role"] })} className={inp} aria-label="Rol">
                  <option value="auxiliar">Auxiliar</option>
                  <option value="admin">Administrador</option>
                </select>
                {fe("role")}
              </div>
              <label className="flex items-center gap-2 text-sm text-gray-700">
                <input type="checkbox" checked={form.active ?? true} onChange={(e) => setForm({ ...form, active: e.target.checked })} /> Activo
              </label>
            </div>
            <div>
              <input type="password" autoComplete="new-password" minLength={10} required={!form.id}
                placeholder={form.id ? "Nueva contraseña (vacío = no cambiar)" : "Contraseña * (mínimo 10 caracteres)"}
                value={form.password ?? ""} onChange={(e) => setForm({ ...form, password: e.target.value })} className={inp} />
              {fe("password")}
            </div>
            {err && !err.field && <p className="text-xs text-brand">{err.error}</p>}
            <div className="flex gap-2 justify-end">
              <button type="button" onClick={() => setForm(null)} className="px-3 py-1.5 text-sm text-gray-600">Cancelar</button>
              <button disabled={busy} className="px-4 py-1.5 bg-brand text-white rounded-lg text-sm font-medium disabled:opacity-60">Guardar</button>
            </div>
          </form>
        )}
      </section>
    </div>
  );
}
