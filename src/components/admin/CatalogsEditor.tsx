"use client";

import { useEffect, useRef, useState } from "react";
import { Pencil, Plus, Trash2, Upload } from "lucide-react";
import type { ApiError, Catalog, CatalogInput } from "@/lib/admin-api";
import { uploadFile } from "./upload";

const inp = "w-full px-3 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-brand";
const empty: CatalogInput = { brand: "", title: "", description: "", file: "", sortOrder: 0 };

export default function CatalogsEditor() {
  const [list, setList] = useState<Catalog[]>([]);
  const [form, setForm] = useState<(CatalogInput & { id?: number }) | null>(null);
  const [err, setErr] = useState<ApiError | null>(null);
  const [busy, setBusy] = useState(false);
  const ref = useRef<HTMLInputElement>(null);

  const load = () => fetch("/api/admin/catalogs").then((r) => r.json()).then(setList).catch(() => null);
  useEffect(() => { load(); }, []);

  const upload = async (f?: File) => {
    if (!f || !form) return;
    setBusy(true);
    setErr(null);
    try { setForm({ ...form, file: await uploadFile(f, "pdf") }); } catch (e) { setErr({ error: (e as Error).message }); }
    setBusy(false);
    if (ref.current) ref.current.value = "";
  };

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form) return;
    setBusy(true);
    setErr(null);
    const { id, ...body } = form;
    const res = await fetch(id ? `/api/admin/catalogs/${id}` : "/api/admin/catalogs", {
      method: id ? "PUT" : "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }).catch(() => null);
    setBusy(false);
    if (res?.ok) { setForm(null); load(); } else setErr((await res?.json().catch(() => null)) ?? { error: "Sin conexión" });
  };

  const remove = async (c: Catalog) => {
    if (!confirm(`¿Borrar el catálogo "${c.title}"?`)) return;
    await fetch(`/api/admin/catalogs/${c.id}`, { method: "DELETE" }).catch(() => null);
    load();
  };

  const fe = (k: string) => err?.field === k && <p className="text-xs text-brand mt-1">{err.error}</p>;

  return (
    <section className="bg-white border border-gray-200 rounded-2xl p-5 space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-semibold text-navy">Catálogos PDF</h2>
        <button onClick={() => { setForm({ ...empty }); setErr(null); }} className="inline-flex items-center gap-1 text-xs font-medium text-navy hover:underline"><Plus className="w-3.5 h-3.5" /> Nuevo catálogo</button>
      </div>

      <ul className="divide-y divide-gray-100">
        {list.map((c) => (
          <li key={c.id} className="py-2 flex items-center gap-3 text-sm">
            <div className="flex-1 min-w-0">
              <div className="font-medium truncate">{c.title} <span className="text-gray-400 font-normal">· {c.brand}</span></div>
              <div className="text-xs text-gray-500 truncate">{c.file || "Próximamente (sin archivo)"}</div>
            </div>
            <button onClick={() => { setForm(c); setErr(null); }} className="p-1.5 text-gray-500 hover:text-navy" aria-label="Editar"><Pencil className="w-4 h-4" /></button>
            <button onClick={() => remove(c)} className="p-1.5 text-gray-500 hover:text-brand" aria-label="Borrar"><Trash2 className="w-4 h-4" /></button>
          </li>
        ))}
        {list.length === 0 && <li className="py-3 text-sm text-gray-500">Aún no hay catálogos.</li>}
      </ul>

      {form && (
        <form onSubmit={save} className="border border-gray-200 rounded-xl p-4 space-y-3 bg-gray-50">
          <div className="grid grid-cols-2 gap-3">
            <div><input placeholder="Marca" value={form.brand ?? ""} onChange={(e) => setForm({ ...form, brand: e.target.value })} className={inp} />{fe("brand")}</div>
            <div><input placeholder="Título *" required value={form.title ?? ""} onChange={(e) => setForm({ ...form, title: e.target.value })} className={inp} />{fe("title")}</div>
          </div>
          <div><input placeholder="Descripción" value={form.description ?? ""} onChange={(e) => setForm({ ...form, description: e.target.value })} className={inp} />{fe("description")}</div>
          <div className="flex items-center gap-3">
            <input ref={ref} type="file" accept="application/pdf" hidden onChange={(e) => upload(e.target.files?.[0])} />
            <button type="button" disabled={busy} onClick={() => ref.current?.click()} className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-gray-200 bg-white rounded-lg text-xs font-medium text-navy"><Upload className="w-3.5 h-3.5" /> Subir PDF</button>
            <span className="text-xs text-gray-500 truncate flex-1">{form.file || "Sin archivo = Próximamente"}</span>
            {form.file && <button type="button" onClick={() => setForm({ ...form, file: "" })} className="text-xs text-gray-500 hover:text-brand">Quitar</button>}
          </div>
          {fe("file")}
          <div>
            <input type="number" placeholder="Orden" value={form.sortOrder ?? 0} onChange={(e) => setForm({ ...form, sortOrder: Number(e.target.value) || 0 })} className={`${inp} w-28`} />
            <p className="text-[11px] text-gray-400 mt-1">Orden de aparición en la página de catálogos (menor = primero).</p>
          </div>
          {err && !err.field && <p className="text-xs text-brand">{err.error}</p>}
          <div className="flex gap-2 justify-end">
            <button type="button" onClick={() => setForm(null)} className="px-3 py-1.5 text-sm text-gray-600">Cancelar</button>
            <button disabled={busy} className="px-4 py-1.5 bg-brand text-white rounded-lg text-sm font-medium disabled:opacity-60">Guardar</button>
          </div>
        </form>
      )}
    </section>
  );
}
