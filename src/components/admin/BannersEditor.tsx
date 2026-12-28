"use client";

import { useEffect, useRef, useState } from "react";
import { Pencil, Plus, Trash2, Upload } from "lucide-react";
import type { ApiError, Banner, BannerInput } from "@/lib/admin-api";
import { uploadFile } from "./upload";

const inp = "w-full px-3 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-brand";
const empty: BannerInput = { title: "", image: "", imageMobile: "", href: "", active: true, sortOrder: 0 };

export default function BannersEditor() {
  const [list, setList] = useState<Banner[]>([]);
  const [form, setForm] = useState<(BannerInput & { id?: number }) | null>(null);
  const [err, setErr] = useState<ApiError | null>(null);
  const [busy, setBusy] = useState(false);
  const refs = { image: useRef<HTMLInputElement>(null), imageMobile: useRef<HTMLInputElement>(null) };

  const load = () => fetch("/api/admin/banners").then((r) => r.json()).then(setList).catch(() => null);
  useEffect(() => { load(); }, []);

  const upload = async (k: "image" | "imageMobile", f?: File) => {
    if (!f || !form) return;
    setBusy(true);
    setErr(null);
    try { setForm({ ...form, [k]: await uploadFile(f, "image") }); } catch (e) { setErr({ error: (e as Error).message }); }
    setBusy(false);
    if (refs[k].current) refs[k].current.value = "";
  };

  const send = async (id: number | undefined, body: BannerInput) => {
    const res = await fetch(id ? `/api/admin/banners/${id}` : "/api/admin/banners", {
      method: id ? "PUT" : "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }).catch(() => null);
    return res?.ok ? null : ((await res?.json().catch(() => null)) as ApiError | null) ?? { error: "Sin conexión" };
  };

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form) return;
    setBusy(true);
    setErr(null);
    const { id, ...body } = form;
    const e2 = await send(id, body);
    setBusy(false);
    if (e2) setErr(e2); else { setForm(null); load(); }
  };

  const toggle = async (b: Banner) => {
    const e2 = await send(b.id, { active: !b.active });
    if (e2) alert(e2.error);
    load();
  };

  const remove = async (b: Banner) => {
    if (!confirm(`¿Borrar el banner "${b.title}"?`)) return;
    await fetch(`/api/admin/banners/${b.id}`, { method: "DELETE" }).catch(() => null);
    load();
  };

  const fe = (k: string) => err?.field === k && <p className="text-xs text-brand mt-1">{err.error}</p>;
  const picker = (k: "image" | "imageMobile", label: string, hint: string) => (
    <div>
      <div className="flex items-center gap-3">
        <input ref={refs[k]} type="file" accept="image/*" hidden onChange={(e) => upload(k, e.target.files?.[0])} />
        <button type="button" disabled={busy} onClick={() => refs[k].current?.click()} className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-gray-200 bg-white rounded-lg text-xs font-medium text-navy"><Upload className="w-3.5 h-3.5" /> {label}</button>
        {form?.[k] && <img src={form[k]} alt="" className="h-10 w-auto rounded border border-gray-200" />}
        {form?.[k] && k === "imageMobile" && <button type="button" onClick={() => setForm({ ...form, imageMobile: "" })} className="text-xs text-gray-500 hover:text-brand">Quitar</button>}
      </div>
      <p className="text-[11px] text-gray-400 mt-1">{hint}</p>
      {fe(k)}
    </div>
  );

  return (
    <section className="bg-white border border-gray-200 rounded-2xl p-5 space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-semibold text-navy">Banners de la portada</h2>
        <button onClick={() => { setForm({ ...empty }); setErr(null); }} className="inline-flex items-center gap-1 text-xs font-medium text-navy hover:underline"><Plus className="w-3.5 h-3.5" /> Nuevo banner</button>
      </div>
      <p className="text-xs text-gray-500 -mt-2">Medidas recomendadas: computadora 1920×450 px, celular 800×800 px. JPG, PNG o WEBP de hasta 8 MB.</p>

      <ul className="divide-y divide-gray-100">
        {list.map((b) => (
          <li key={b.id} className="py-2 flex items-center gap-3 text-sm">
            <img src={b.image} alt="" className="h-10 w-24 object-cover rounded border border-gray-200" />
            <div className="flex-1 min-w-0">
              <div className="font-medium truncate">{b.title} <span className="text-gray-400 font-normal">· orden {b.sortOrder}</span></div>
              <div className="text-xs text-gray-500 truncate">{b.href || "Sin enlace"}</div>
            </div>
            <label className="flex items-center gap-1 text-xs text-gray-600"><input type="checkbox" checked={b.active} onChange={() => toggle(b)} /> Activo</label>
            <button onClick={() => { setForm(b); setErr(null); }} className="p-1.5 text-gray-500 hover:text-navy" aria-label="Editar"><Pencil className="w-4 h-4" /></button>
            <button onClick={() => remove(b)} className="p-1.5 text-gray-500 hover:text-brand" aria-label="Borrar"><Trash2 className="w-4 h-4" /></button>
          </li>
        ))}
        {list.length === 0 && <li className="py-3 text-sm text-gray-500">Aún no hay banners; la portada muestra el encabezado fijo.</li>}
      </ul>

      {form && (
        <form onSubmit={save} className="border border-gray-200 rounded-xl p-4 space-y-3 bg-gray-50">
          <div><input placeholder="Título (texto alternativo) *" required value={form.title ?? ""} onChange={(e) => setForm({ ...form, title: e.target.value })} className={inp} />{fe("title")}</div>
          {picker("image", "Subir imagen de escritorio *", "1920×450 px.")}
          {picker("imageMobile", "Subir imagen de celular", "800×800 px. Si falta, en celular se usa la de escritorio.")}
          <div><input placeholder="Enlace (/productos o https://…), opcional" value={form.href ?? ""} onChange={(e) => setForm({ ...form, href: e.target.value })} className={inp} />{fe("href")}</div>
          <div className="flex items-center gap-4">
            <div>
              <input type="number" placeholder="Orden" value={form.sortOrder ?? 0} onChange={(e) => setForm({ ...form, sortOrder: Number(e.target.value) || 0 })} className={`${inp} w-28`} />
              <p className="text-[11px] text-gray-400 mt-1">Menor = primero.</p>
            </div>
            <label className="flex items-center gap-1.5 text-sm text-gray-700"><input type="checkbox" checked={form.active ?? true} onChange={(e) => setForm({ ...form, active: e.target.checked })} /> Activo</label>
          </div>
          {err && !err.field && <p className="text-xs text-brand">{err.error}</p>}
          <div className="flex gap-2 justify-end">
            <button type="button" onClick={() => setForm(null)} className="px-3 py-1.5 text-sm text-gray-600">Cancelar</button>
            <button disabled={busy || !form.image} className="px-4 py-1.5 bg-brand text-white rounded-lg text-sm font-medium disabled:opacity-60">Guardar</button>
          </div>
        </form>
      )}
    </section>
  );
}
