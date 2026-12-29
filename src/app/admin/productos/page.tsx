"use client";

import { useCallback, useEffect, useState } from "react";
import { Download, Plus, Search } from "lucide-react";
import { baseCategories } from "@/data/products";
import type { BrandCount, Product, ProductListResponse, ProductStatus, StatusLabels } from "@/lib/admin-api";
import ProductForm from "@/components/admin/ProductForm";

const PAGE_SIZE = 50;
type Cat = { slug: string; name: string; subcategories?: { slug: string; name: string }[] };
const cats = baseCategories as Cat[];
const sel = "px-3 py-2 border border-gray-200 rounded-xl text-sm bg-white focus:outline-none focus:ring-2 focus:ring-brand";

export default function AdminProductsPage() {
  const [q, setQ] = useState("");
  const [dq, setDq] = useState("");
  const [cat, setCat] = useState("");
  const [sub, setSub] = useState("");
  const [status, setStatus] = useState("");
  const [active, setActive] = useState("");
  const [marca, setMarca] = useState(""); // índice en `marcas`
  const [linea, setLinea] = useState("");
  const [brands, setBrands] = useState<BrandCount[]>([]);
  const [page, setPage] = useState(1);
  const [data, setData] = useState<ProductListResponse>({ items: [], total: 0 });
  const [loading, setLoading] = useState(true);
  const [labels, setLabels] = useState<StatusLabels | null>(null);
  const [editing, setEditing] = useState<Product | "new" | null>(null);

  useEffect(() => {
    fetch("/api/admin/settings/status-labels").then((r) => r.json()).then(setLabels).catch(() => null);
  }, []);
  useEffect(() => {
    fetch("/api/admin/products?marcas=1").then((r) => (r.ok ? r.json() : [])).then(setBrands).catch(() => null);
  }, []);
  useEffect(() => {
    const t = setTimeout(() => { setDq(q); setPage(1); }, 300);
    return () => clearTimeout(t);
  }, [q]);

  const marcas = brands.filter((b) => !b.linea);
  const { brand = "", submarca = "" } = marcas[Number(marca || -1)] ?? {};
  const lineas = brands.filter((b) => b.linea && b.brand === brand && b.submarca === submarca);
  // Mismos filtros para la lista y para "Exportar estos N".
  const filters = new URLSearchParams(
    Object.entries({ q: dq, brand, submarca, linea, cat, sub, status, active }).filter(([, v]) => v),
  ).toString();

  const load = useCallback(async () => {
    setLoading(true);
    const p = new URLSearchParams(filters);
    p.set("page", String(page));
    p.set("pageSize", String(PAGE_SIZE));
    const res = await fetch(`/api/admin/products?${p}`).catch(() => null);
    if (res?.status === 401) window.location.href = "/admin/login";
    else if (res?.ok) setData(await res.json());
    setLoading(false);
  }, [filters, page]);
  useEffect(() => { load(); }, [load]);

  const filter = (fn: () => void) => { fn(); setPage(1); };
  const replaceRow = (p: Product) => setData((d) => ({ ...d, items: d.items.map((x) => (x.id === p.id ? p : x)) }));

  const toggleActive = async (p: Product) => {
    const res = await fetch(`/api/admin/products/${p.id}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ active: !p.active }),
    }).catch(() => null);
    if (res?.ok) replaceRow(await res.json());
  };

  const subs = cats.find((c) => c.slug === cat)?.subcategories;
  // Al borrar el último de una página (que no es la primera), regresa una página; load() corre al cambiar page.
  const deleted = () => {
    setEditing(null);
    if (page > 1 && data.items.length === 1) setPage(page - 1); else load();
  };
  const pages = Math.max(1, Math.ceil(data.total / PAGE_SIZE));

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-lg font-bold text-navy">Productos <span className="text-sm font-normal text-gray-500">({data.total})</span></h1>
        <div className="flex flex-wrap justify-end gap-2">
          {data.total > 0 && (
            <a href={`/api/admin/plantilla?export=1&${filters}`} className="inline-flex items-center gap-1.5 px-4 py-2 border border-gray-200 bg-white rounded-xl text-sm font-medium text-navy hover:bg-gray-50">
              <Download className="w-4 h-4" /> Exportar estos {data.total}
            </a>
          )}
          <button onClick={() => setEditing("new")} className="inline-flex items-center gap-1.5 px-4 py-2 bg-brand text-white rounded-xl text-sm font-medium hover:bg-brand-dark">
            <Plus className="w-4 h-4" /> Nuevo producto
          </button>
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar por SKU, modelo, nombre o marca" className={`${sel} w-full pl-9`} />
        </div>
        <select aria-label="Marca" value={marca} onChange={(e) => filter(() => { setMarca(e.target.value); setLinea(""); })} className={sel}>
          <option value="">Todas las marcas</option>
          {marcas.map((b, i) => (
            <option key={`${b.brand}/${b.submarca}`} value={i}>{b.brand}{b.submarca && ` › ${b.submarca}`} ({b.count})</option>
          ))}
        </select>
        {lineas.length > 0 && (
          <select aria-label="Línea" value={linea} onChange={(e) => filter(() => setLinea(e.target.value))} className={sel}>
            <option value="">Todas las líneas</option>
            {lineas.map((l) => <option key={l.linea} value={l.linea}>{l.linea} ({l.count})</option>)}
          </select>
        )}
        <select value={cat} onChange={(e) => filter(() => { setCat(e.target.value); setSub(""); })} className={sel}>
          <option value="">Todas las categorías</option>
          {cats.map((c) => <option key={c.slug} value={c.slug}>{c.name}</option>)}
        </select>
        {subs && (
          <select value={sub} onChange={(e) => filter(() => setSub(e.target.value))} className={sel}>
            <option value="">Todas las subcategorías</option>
            {subs.map((s) => <option key={s.slug} value={s.slug}>{s.name}</option>)}
          </select>
        )}
        <select value={status} onChange={(e) => filter(() => setStatus(e.target.value))} className={sel}>
          <option value="">Todos los estados</option>
          {(["linea", "pedido", "descontinuado"] as ProductStatus[]).map((s) => <option key={s} value={s}>{labels?.[s].label ?? s}</option>)}
        </select>
        <select value={active} onChange={(e) => filter(() => setActive(e.target.value))} className={sel}>
          <option value="">Activos e inactivos</option>
          <option value="1">Solo activos</option>
          <option value="0">Solo inactivos</option>
        </select>
      </div>

      <div className={`bg-white border border-gray-200 rounded-2xl overflow-x-auto ${loading ? "opacity-60" : ""}`}>
        <table className="w-full text-sm">
          <thead className="bg-gray-50 text-xs text-gray-500 text-left">
            <tr>
              <th className="p-3 w-14"></th>
              <th className="p-3">SKU</th>
              <th className="p-3">Modelo</th>
              <th className="p-3">Nombre</th>
              <th className="p-3">Marca</th>
              <th className="p-3">Categoría</th>
              <th className="p-3">Estado</th>
              <th className="p-3">Activo</th>
            </tr>
          </thead>
          <tbody>
            {data.items.map((p) => (
              <tr key={p.id} onClick={() => setEditing(p)} className={`border-t border-gray-100 cursor-pointer hover:bg-gray-50 ${p.active ? "" : "text-gray-400"}`}>
                <td className="p-2">
                  {p.images[0] && /* eslint-disable-next-line @next/next/no-img-element */ <img src={p.images[0]} alt="" className="w-10 h-10 object-contain" />}
                </td>
                <td className="p-3 whitespace-nowrap">{p.sku ?? "—"}</td>
                <td className="p-3 whitespace-nowrap">{p.model}</td>
                <td className="p-3 min-w-[220px]">{p.name}</td>
                <td className="p-3 whitespace-nowrap">{p.brand}</td>
                <td className="p-3 whitespace-nowrap">{p.category}{p.subcategory && <span className="text-gray-400"> / {p.subcategory}</span>}</td>
                <td className="p-3">
                  <span className="inline-block w-2.5 h-2.5 rounded-full" title={labels?.[p.status].label} style={{ backgroundColor: labels?.[p.status].color ?? "#999" }} />
                </td>
                <td className="p-3" onClick={(e) => e.stopPropagation()}>
                  <button
                    role="switch"
                    aria-checked={p.active}
                    aria-label={p.active ? "Desactivar" : "Activar"}
                    onClick={() => toggleActive(p)}
                    className={`w-9 h-5 rounded-full relative transition-colors ${p.active ? "bg-navy" : "bg-gray-300"}`}
                  >
                    <span className={`absolute top-0.5 w-4 h-4 bg-white rounded-full transition-all ${p.active ? "left-[18px]" : "left-0.5"}`} />
                  </button>
                </td>
              </tr>
            ))}
            {!loading && data.items.length === 0 && (
              <tr><td colSpan={8} className="p-8 text-center text-gray-500">Sin resultados</td></tr>
            )}
          </tbody>
        </table>
      </div>

      <div className="flex items-center justify-between text-sm text-gray-600">
        <span>Página {page} de {pages}</span>
        <div className="flex gap-2">
          <button disabled={page <= 1} onClick={() => setPage(page - 1)} className="px-3 py-1.5 border border-gray-200 rounded-lg disabled:opacity-40">Anterior</button>
          <button disabled={page >= pages} onClick={() => setPage(page + 1)} className="px-3 py-1.5 border border-gray-200 rounded-lg disabled:opacity-40">Siguiente</button>
        </div>
      </div>

      {editing && (
        <ProductForm
          key={editing === "new" ? "new" : editing.id}
          product={editing === "new" ? null : editing}
          labels={labels}
          onClose={() => setEditing(null)}
          onSaved={(p) => { setEditing(null); if (editing === "new") load(); else replaceRow(p); }}
          onDeleted={deleted}
        />
      )}
    </div>
  );
}
