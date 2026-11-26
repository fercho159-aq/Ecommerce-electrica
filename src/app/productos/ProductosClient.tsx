"use client";

import { useState, useEffect, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Search, SlidersHorizontal, ChevronRight, ChevronDown, X } from "lucide-react";
import type { Product, Category } from "@/data/products";
import { TAXONOMY, MAX_LIMIT, PAGE_SIZE, filterParam, type TaxFilter } from "@/data/taxonomy";
import type { FacetOption } from "@/lib/catalog";
import ProductCard from "@/components/ProductCard";

export interface CatalogState {
  cat: string; sub: string; q: string; sort: string; limit: number;
  sel: Record<string, string[]>;
}

type Props = {
  products: Product[];
  total: number;
  facets: { filter: TaxFilter; options: FacetOption[] }[];
  subCounts: Record<string, number>;
  categories: Category[];
  state: CatalogState;
};

// Color de los swatches: temperatura (cálido → frío) y color/acabado.
const SWATCH: Record<string, string> = {
  "2200K Ámbar": "#FFA94D", "2700K Cálida": "#FFC078", "3000K Cálida": "#FFD8A8", "4000K Neutra": "#FFF4E0",
  "5000K Blanca": "#F1F5FF", "6500K Fría": "#D0E2FF",
  "CCT seleccionable": "linear-gradient(90deg,#FFD8A8,#FFF4E0,#D0E2FF)",
  RGB: "conic-gradient(#ef4444,#facc15,#22c55e,#3b82f6,#a855f7,#ef4444)",
  Blanco: "#FFFFFF", "Marfil/hueso": "#F3EBD3", Gris: "#7D838C", Negro: "#111111",
  "Plata/aluminio": "linear-gradient(135deg,#F1F3F5,#9CA3AF)", "Café": "#6B4423", Cava: "#B9A27F",
  Dorado: "#C9A227", Rojo: "#DC2626", Verde: "#16A34A", Azul: "#2563EB", Amarillo: "#FACC15", Naranja: "#F97316",
};

/** URL de /productos para un estado (los filtros van como query params para poder compartir el link). */
function toHref(s: CatalogState) {
  const u = new URLSearchParams();
  if (s.cat) u.set("cat", s.cat);
  if (s.sub) u.set("sub", s.sub);
  if (s.q) u.set("q", s.q);
  for (const [attr, vs] of Object.entries(s.sel)) vs.forEach((v) => u.append(filterParam(attr), v));
  if (s.sort) u.set("orden", s.sort);
  if (s.limit > PAGE_SIZE) u.set("n", String(s.limit));
  const qs = u.toString();
  return qs ? `/productos?${qs}` : "/productos";
}

export default function ProductosClient({ products, total, facets, subCounts, categories, state }: Props) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [query, setQuery] = useState(state.q);
  const [filtersOpen, setFiltersOpen] = useState(false);

  const nav = (patch: Partial<CatalogState>) =>
    startTransition(() => router.push(toHref({ ...state, limit: PAGE_SIZE, ...patch }), { scroll: false }));
  const catHref = (cat: string, sub = "") => toHref({ cat, sub, q: state.q, sort: state.sort, limit: PAGE_SIZE, sel: {} });

  // Búsqueda con espera corta para no navegar en cada tecla.
  useEffect(() => setQuery(state.q), [state.q]);
  useEffect(() => {
    if (query.trim() === state.q) return;
    const t = setTimeout(() => startTransition(() => router.replace(toHref({ ...state, q: query.trim(), limit: PAGE_SIZE }), { scroll: false })), 350);
    return () => clearTimeout(t);
  }, [query]); // eslint-disable-line react-hooks/exhaustive-deps

  const toggle = (attr: string, value: string) => {
    const cur = state.sel[attr] ?? [];
    nav({ sel: { ...state.sel, [attr]: cur.includes(value) ? cur.filter((v) => v !== value) : [...cur, value] } });
  };

  const taxCat = TAXONOMY.find((c) => c.slug === state.cat);
  const taxSub = taxCat?.subcategories.find((s) => s.slug === state.sub);
  const activeCat = categories.find((c) => c.slug === state.cat);
  const allCount = categories.reduce((n, c) => n + c.productCount, 0);
  const selected = Object.entries(state.sel).flatMap(([attr, vs]) => vs.map((v) => ({ attr, v })));

  const pill = (active: boolean) =>
    `shrink-0 whitespace-nowrap rounded-full lg:rounded-lg lg:w-full text-left px-3.5 lg:px-3 py-2 text-sm transition-colors ${
      active ? "bg-brand text-white font-medium" : "bg-gray-100 lg:bg-transparent text-gray-600 hover:bg-gray-100"
    }`;
  const rowScroll = "flex gap-2 overflow-x-auto -mx-4 px-4 pb-1 [scrollbar-width:none] lg:block lg:mx-0 lg:px-0 lg:pb-0 lg:space-y-1";

  return (
    <div className="max-w-7xl mx-auto px-4 py-6">
      {/* Breadcrumb */}
      <nav className="flex items-center gap-1.5 text-xs text-gray-400 mb-4">
        <Link href="/" className="hover:text-brand">Inicio</Link>
        <ChevronRight className="w-3 h-3" />
        {taxCat ? (
          <>
            <Link href={catHref(taxCat.slug)} className={taxSub ? "hover:text-brand" : "text-dark font-medium"}>{taxCat.name}</Link>
            {taxSub && (<><ChevronRight className="w-3 h-3" /><span className="text-dark font-medium">{taxSub.name}</span></>)}
          </>
        ) : (
          <span className="text-dark font-medium">Todos los productos</span>
        )}
      </nav>

      <div className="flex flex-col lg:flex-row gap-6">
        {/* Sidebar filters */}
        <aside className="lg:w-60 shrink-0">
          <div className="lg:sticky lg:top-20 space-y-3 lg:space-y-6 lg:max-h-[calc(100vh-6rem)] lg:overflow-y-auto lg:pr-1">
            {/* Search */}
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
              <input
                type="text"
                placeholder="Buscar productos..."
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                className="w-full pl-9 pr-3 py-2.5 text-sm border border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-brand focus:border-brand"
              />
            </div>

            {/* Categories */}
            <div>
              <h3 className="hidden lg:block text-xs font-bold text-gray-400 uppercase tracking-wider mb-2">Categorías</h3>
              {/* Móvil: fila con scroll horizontal; escritorio: lista */}
              <div className={rowScroll}>
                <Link href={catHref("")} scroll={false} className={pill(!state.cat)}>Todas ({allCount})</Link>
                {categories.map((cat) => (
                  <Link key={cat.id} href={catHref(cat.slug)} scroll={false} className={pill(state.cat === cat.slug)}>
                    {cat.name} ({cat.productCount})
                  </Link>
                ))}
              </div>
            </div>

            {/* Subcategories */}
            {taxCat && (
              <div>
                <h3 className="hidden lg:block text-xs font-bold text-gray-400 uppercase tracking-wider mb-2">{taxCat.name}</h3>
                <div className={rowScroll}>
                  {taxCat.subcategories.filter((s) => subCounts[s.slug]).map((s) => (
                    <Link key={s.slug} href={catHref(taxCat.slug, s.slug)} scroll={false}
                      className={`${pill(state.sub === s.slug)} lg:text-[13px]`}>
                      {s.name} ({subCounts[s.slug]})
                    </Link>
                  ))}
                </div>
              </div>
            )}

            {/* Filtros por atributo (Marca siempre) */}
            {facets.length > 0 && (
              <div>
                <button
                  onClick={() => setFiltersOpen(!filtersOpen)}
                  aria-expanded={filtersOpen}
                  className="lg:hidden w-full flex items-center justify-between px-3 py-2.5 text-sm font-medium text-gray-700 border border-gray-200 rounded-xl"
                >
                  <span>Filtrar{taxSub ? "" : " por marca"}{selected.length > 0 && ` (${selected.length})`}</span>
                  <ChevronDown className={`w-4 h-4 transition-transform ${filtersOpen ? "rotate-180" : ""}`} />
                </button>
                <div className={`${filtersOpen ? "block" : "hidden"} lg:block mt-3 lg:mt-0 space-y-5`}>
                  {facets.map(({ filter, options }) => (
                    <FilterGroup key={filter.attr} filter={filter} options={options}
                      selected={state.sel[filter.attr] ?? []} onToggle={(v) => toggle(filter.attr, v)} />
                  ))}
                </div>
              </div>
            )}
          </div>
        </aside>

        {/* Product grid */}
        <div className={`flex-1 transition-opacity ${pending ? "opacity-60" : ""}`}>
          {/* Toolbar */}
          <div className="flex items-center justify-between mb-4 gap-3">
            <p className="text-sm text-gray-500">
              <span className="font-semibold text-dark">{total}</span> productos
              {activeCat && <span> en <span className="font-medium">{taxSub?.name ?? activeCat.name}</span></span>}
            </p>
            <div className="flex items-center gap-2">
              <SlidersHorizontal className="w-4 h-4 text-gray-400" />
              <select
                value={state.sort || "relevance"}
                onChange={(e) => nav({ sort: e.target.value === "relevance" ? "" : e.target.value })}
                className="text-sm border border-gray-200 rounded-lg px-2 py-1.5 focus:outline-none focus:ring-2 focus:ring-brand"
              >
                <option value="relevance">Relevancia</option>
                <option value="name">Nombre A-Z</option>
              </select>
            </div>
          </div>

          {/* Active filters */}
          {(selected.length > 0 || state.q) && (
            <div className="flex flex-wrap items-center gap-2 mb-4">
              {state.q && (
                <span className="flex items-center gap-1 px-2 py-1 bg-brand-50 text-brand text-xs font-medium rounded-lg">
                  &ldquo;{state.q}&rdquo;
                  <button onClick={() => { setQuery(""); nav({ q: "" }); }} aria-label="Quitar búsqueda"><X className="w-3 h-3" /></button>
                </span>
              )}
              {selected.map(({ attr, v }) => (
                <span key={attr + v} className="flex items-center gap-1 px-2 py-1 bg-brand-50 text-brand text-xs font-medium rounded-lg">
                  {v}
                  <button onClick={() => toggle(attr, v)} aria-label={`Quitar ${v}`}><X className="w-3 h-3" /></button>
                </span>
              ))}
              <button
                onClick={() => { setQuery(""); nav({ q: "", sel: {} }); }}
                className="text-xs text-gray-500 hover:text-brand"
              >
                Limpiar filtros
              </button>
            </div>
          )}

          {/* Grid */}
          {products.length > 0 ? (
            <>
              <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 gap-4">
                {products.map((product) => (
                  <ProductCard key={product.id} product={product} />
                ))}
              </div>
              {products.length < total && state.limit >= MAX_LIMIT && (
                <p className="mt-8 text-center text-sm text-gray-500">Usa los filtros o la búsqueda para ver los {total - products.length} productos restantes.</p>
              )}
              {products.length < total && state.limit < MAX_LIMIT && (
                <div className="mt-8 text-center">
                  <button
                    onClick={() => startTransition(() => router.replace(toHref({ ...state, limit: state.limit + PAGE_SIZE }), { scroll: false }))}
                    disabled={pending}
                    className="px-6 py-2.5 border border-gray-200 text-sm font-semibold text-dark rounded-xl hover:border-brand hover:text-brand transition-colors disabled:opacity-60"
                  >
                    {pending ? "Cargando..." : `Ver más productos (${total - products.length} restantes)`}
                  </button>
                </div>
              )}
            </>
          ) : (
            <div className="text-center py-16">
              <p className="text-gray-400 text-lg">No se encontraron productos</p>
              <p className="text-sm text-gray-400 mt-1">Intenta con otros filtros o palabras clave</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function FilterGroup({ filter, options, selected, onToggle }: {
  filter: TaxFilter; options: FacetOption[]; selected: string[]; onToggle: (v: string) => void;
}) {
  return (
    <div>
      <h3 className="text-xs font-bold text-gray-400 uppercase tracking-wider mb-2">{filter.label}</h3>
      {filter.kind === "check" ? (
        <div className="grid grid-cols-2 gap-x-3 gap-y-2.5 px-1 lg:block lg:px-0 lg:space-y-1.5 lg:max-h-64 lg:overflow-y-auto">
          {options.map(({ value, count }) => (
            <label key={value} className="flex items-center gap-2 text-sm text-gray-600 cursor-pointer hover:text-brand">
              <input
                type="checkbox"
                checked={selected.includes(value)}
                onChange={() => onToggle(value)}
                className="w-4 h-4 rounded border-gray-300 text-brand focus:ring-brand"
              />
              <span className="truncate">{value}</span>
              <span className="text-xs text-gray-400">({count})</span>
            </label>
          ))}
        </div>
      ) : (
        <div className="flex flex-wrap gap-1.5">
          {options.map(({ value, count }) => {
            const on = selected.includes(value);
            return (
              <button
                key={value}
                onClick={() => onToggle(value)}
                aria-pressed={on}
                className={`flex items-center gap-1.5 px-2.5 py-1.5 text-xs rounded-lg border transition-colors ${
                  on ? "border-brand bg-brand-50 text-brand font-medium" : "border-gray-200 text-gray-600 hover:border-brand hover:text-brand"
                }`}
              >
                {filter.kind === "swatch" && SWATCH[value] && (
                  <span className="w-3.5 h-3.5 rounded-full border border-gray-300 shrink-0" style={{ background: SWATCH[value] }} />
                )}
                {value}
                <span className="text-gray-400">({count})</span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
