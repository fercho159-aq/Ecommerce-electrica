"use client";

import { useEffect, useState } from "react";
import { Trash2, X } from "lucide-react";
import { baseCategories } from "@/data/products";
import { findSubcategory } from "@/data/taxonomy";
import type { ApiError, Product, ProductInput, ProductStatus, StatusLabels } from "@/lib/admin-api";
import KeyValueEditor, { fromPairs, toPairs, type Pair } from "./KeyValueEditor";
import { DatasheetsEditor, ImagesEditor } from "./MediaEditor";

// La taxonomía puede traer subcategorías en cada categoría; si no, se escribe el slug a mano.
type Cat = { slug: string; name: string; subcategories?: { slug: string; name: string }[] };
const cats = baseCategories as Cat[];

const inputCls = "w-full px-3 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-brand";

function Field({ label, hint, error, children }: { label: string; hint?: string; error?: string; children: React.ReactNode }) {
  return (
    <div>
      <label className="block text-xs font-medium text-gray-600 mb-1">{label}</label>
      {children}
      {hint && !error && <p className="text-[11px] text-gray-400 mt-1">{hint}</p>}
      {error && <p className="text-xs text-brand mt-1">{error}</p>}
    </div>
  );
}

export default function ProductForm({ product, labels, onClose, onSaved, onDeleted }: {
  product: Product | null; // null = nuevo
  labels: StatusLabels | null;
  onClose: () => void;
  onSaved: (p: Product) => void;
  onDeleted: (id: string) => void;
}) {
  const [f, setF] = useState({
    sku: product?.sku ?? "",
    model: product?.model ?? "",
    name: product?.name ?? "",
    description: product?.description ?? "",
    longDescription: product?.longDescription ?? "",
    brand: product?.brand ?? "",
    category: product?.category ?? "",
    subcategory: product?.subcategory ?? "",
    status: (product?.status ?? "linea") as ProductStatus,
    active: product?.active ?? true,
    featured: product?.featured ?? false,
    isNew: product?.isNew ?? false,
    sortOrder: product?.sortOrder ?? 0,
    images: product?.images ?? [],
    datasheets: product?.datasheets ?? [],
    variantGroup: product?.variantGroup ?? "",
    variantLabel: product?.variantLabel ?? "",
  });
  const [specs, setSpecs] = useState<Pair[]>(toPairs(product?.specs));
  const [attrs, setAttrs] = useState<Pair[]>(toPairs(product?.attrs));
  const [err, setErr] = useState<ApiError | null>(null);
  const [saving, setSaving] = useState(false);
  // Solo pista de UI (como en admin/layout.tsx); el servidor autoriza el DELETE.
  const [isAdmin, setIsAdmin] = useState(false);
  useEffect(() => setIsAdmin(document.cookie.includes("esm_admin_role=admin")), []);

  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((s) => ({ ...s, [k]: v }));
  const fe = (k: string) => (err?.field === k ? err.error : undefined);
  const subs = cats.find((c) => c.slug === f.category)?.subcategories;
  const filterAttrs = [...new Set(findSubcategory(f.category, f.subcategory)?.filters.filter((x) => x.attr !== "brand").map((x) => x.attr))];
  const attrsHint = filterAttrs.length ? `Alimentan los filtros de la tienda. Disponibles: ${filterAttrs.join(", ")}.`
    : findSubcategory(f.category, f.subcategory) ? "Esta subcategoría no tiene filtros." : "Elige una subcategoría para ver los disponibles.";

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setErr(null);
    const body: ProductInput = {
      ...f, sku: f.sku.trim() || null, specs: fromPairs(specs), attrs: fromPairs(attrs),
      variantGroup: f.variantGroup.trim() || null, variantLabel: f.variantLabel.trim() || null,
    };
    const res = await fetch(product ? `/api/admin/products/${product.id}` : "/api/admin/products", {
      method: product ? "PUT" : "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }).catch(() => null);
    const data = await res?.json().catch(() => null);
    setSaving(false);
    if (res?.ok) return onSaved(data as Product);
    setErr(data ?? { error: "Sin conexión. Intenta de nuevo." });
  };

  const remove = async () => {
    if (!product || !window.confirm(`¿Eliminar definitivamente "${product.name}"? No se puede deshacer. Para ocultarlo de la tienda, basta con desactivarlo.`)) return;
    setSaving(true);
    setErr(null);
    const res = await fetch(`/api/admin/products/${product.id}`, { method: "DELETE" }).catch(() => null);
    setSaving(false);
    if (res?.ok) return onDeleted(product.id);
    setErr((await res?.json().catch(() => null)) ?? { error: "Sin conexión. Intenta de nuevo." });
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <div className="absolute inset-0 bg-black/40" onClick={onClose} />
      <form onSubmit={save} className="relative w-full max-w-xl bg-white h-full flex flex-col shadow-xl">
        <div className="px-5 h-14 border-b border-gray-200 flex items-center justify-between shrink-0">
          <h2 className="text-sm font-semibold text-navy">{product ? "Editar producto" : "Nuevo producto"}</h2>
          <button type="button" onClick={onClose} className="text-gray-500" aria-label="Cerrar"><X className="w-5 h-5" /></button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <Field label="SKU (interno)" error={fe("sku")}><input value={f.sku} onChange={(e) => set("sku", e.target.value)} className={inputCls} /></Field>
            <Field label="Modelo (fabricante)" error={fe("model")}><input value={f.model} onChange={(e) => set("model", e.target.value)} className={inputCls} /></Field>
          </div>
          <Field label="Nombre *" hint="Título en el listado, el buscador y la ficha." error={fe("name")}><input value={f.name} onChange={(e) => set("name", e.target.value)} className={inputCls} required /></Field>
          <Field label="Descripción corta" hint="Se ve bajo el nombre en el listado y en la ficha." error={fe("description")}><input value={f.description} onChange={(e) => set("description", e.target.value)} className={inputCls} /></Field>
          <Field label="Descripción larga" hint="Sección «Descripción» al final de la ficha." error={fe("longDescription")}><textarea value={f.longDescription} onChange={(e) => set("longDescription", e.target.value)} rows={5} className={inputCls} /></Field>
          <Field label="Marca" error={fe("brand")}><input value={f.brand} onChange={(e) => set("brand", e.target.value)} className={inputCls} /></Field>

          <div className="grid grid-cols-2 gap-3">
            <Field label="Grupo de variantes" hint="Mismo texto en todos los artículos de la familia" error={fe("variantGroup")}>
              <input value={f.variantGroup} onChange={(e) => set("variantGroup", e.target.value)} className={inputCls} />
            </Field>
            <Field label="Opción" hint={'Ej. Blanco, 3/4"'} error={fe("variantLabel")}>
              <input value={f.variantLabel} onChange={(e) => set("variantLabel", e.target.value)} className={inputCls} />
            </Field>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <Field label="Categoría *" error={fe("category")}>
              <select value={f.category} onChange={(e) => setF((s) => ({ ...s, category: e.target.value, subcategory: "" }))} className={inputCls} required>
                <option value="">Selecciona...</option>
                {f.category && !cats.some((c) => c.slug === f.category) && <option value={f.category}>{f.category}</option>}
                {cats.map((c) => <option key={c.slug} value={c.slug}>{c.name}</option>)}
              </select>
            </Field>
            <Field label="Subcategoría" error={fe("subcategory")}>
              {subs ? (
                <select value={f.subcategory} onChange={(e) => set("subcategory", e.target.value)} className={inputCls}>
                  <option value="">Ninguna</option>
                  {f.subcategory && !subs.some((s) => s.slug === f.subcategory) && <option value={f.subcategory}>{f.subcategory}</option>}
                  {subs.map((s) => <option key={s.slug} value={s.slug}>{s.name}</option>)}
                </select>
              ) : (
                <input value={f.subcategory} onChange={(e) => set("subcategory", e.target.value)} placeholder="slug" className={inputCls} />
              )}
            </Field>
          </div>

          <Field label="Estado" error={fe("status")}>
            <div className="flex flex-wrap gap-2">
              {(["linea", "pedido", "descontinuado"] as const).map((s) => (
                <label key={s} className={`flex items-center gap-2 px-3 py-1.5 border rounded-lg text-sm cursor-pointer ${f.status === s ? "border-navy bg-navy/5" : "border-gray-200"}`}>
                  <input type="radio" name="status" checked={f.status === s} onChange={() => set("status", s)} className="sr-only" />
                  <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: labels?.[s].color ?? "#999" }} />
                  {labels?.[s].label ?? s}
                </label>
              ))}
            </div>
          </Field>

          <div className="flex flex-wrap gap-x-5 gap-y-2 text-sm text-gray-700">
            {([["active", "Activo (visible en la tienda)"], ["featured", "Destacado"], ["isNew", "Nuevo"]] as const).map(([k, l]) => (
              <label key={k} className="flex items-center gap-2"><input type="checkbox" checked={f[k]} onChange={(e) => set(k, e.target.checked)} /> {l}</label>
            ))}
          </div>

          <Field label="Orden" hint="Mayor número = aparece primero." error={fe("sortOrder")}>
            <input type="number" value={f.sortOrder} onChange={(e) => set("sortOrder", Number(e.target.value) || 0)} className={`${inputCls} w-32`} />
          </Field>

          <Field label="Imágenes (la primera es la principal)" error={fe("images")}><ImagesEditor images={f.images} onChange={(v) => set("images", v)} /></Field>
          <Field label="Fichas técnicas (PDF)" error={fe("datasheets")}><DatasheetsEditor items={f.datasheets} onChange={(v) => set("datasheets", v)} /></Field>
          <Field label="Especificaciones" hint="Tabla de la ficha técnica; no filtra." error={fe("specs")}><KeyValueEditor pairs={specs} onChange={setSpecs} keyHint="Ej. Potencia" /></Field>
          <Field label="Atributos (para filtros)" hint={attrsHint} error={fe("attrs")}><KeyValueEditor pairs={attrs} onChange={setAttrs} keyHint="Atributo" /></Field>
        </div>

        <div className="px-5 py-3 border-t border-gray-200 flex items-center gap-3 shrink-0">
          {product && isAdmin && (
            <button type="button" onClick={remove} disabled={saving} className="inline-flex items-center gap-1.5 px-3 py-2 text-sm text-brand hover:bg-brand/5 rounded-xl disabled:opacity-60">
              <Trash2 className="w-4 h-4" /> Eliminar definitivamente
            </button>
          )}
          {err && !err.field && <p className="text-xs text-brand flex-1">{err.error}</p>}
          {err?.field && <p className="text-xs text-brand flex-1">Revisa el campo marcado.</p>}
          <span className="flex-1" />
          <button type="button" onClick={onClose} className="px-4 py-2 text-sm text-gray-600">Cancelar</button>
          <button disabled={saving} className="px-5 py-2 bg-brand text-white rounded-xl text-sm font-medium hover:bg-brand-dark disabled:opacity-60">
            {saving ? "Guardando..." : "Guardar"}
          </button>
        </div>
      </form>
    </div>
  );
}
