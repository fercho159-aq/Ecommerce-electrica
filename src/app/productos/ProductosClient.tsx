"use client";

import { useState, useEffect, useRef, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Search, SlidersHorizontal, ChevronRight, ChevronDown, X } from "lucide-react";
import type { Product, Category } from "@/data/products";
import { TAXONOMY, MAX_LIMIT, PAGE_SIZE, filterParam, type TaxFilter } from "@/data/taxonomy";
import type { FacetOption } from "@/lib/catalog";
import ProductCard from "@/components/ProductCard";
import SearchSuggest from "@/components/SearchSuggest";
import CategoryIcon from "@/components/CategoryIcon";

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
  const [moreChips, setMoreChips] = useState<Record<string, boolean>>({});
  const resultsRef = useRef<HTMLDivElement>(null);
  // Móvil: cierra el panel de filtros y lleva a los resultados.
  const goResults = () => {
    setFiltersOpen(false);
    requestAnimationFrame(() => resultsRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }));
  };
  // Secciones del sidebar: lo que el usuario abrió/cerró manualmente; si no, el valor por defecto de cada una.
  const [openMap, setOpenMap] = useState<Record<string, boolean>>({});
  const isOpen = (key: string, def: boolean) => openMap[key] ?? def;
  const flip = (key: string, def: boolean) => setOpenMap((m) => ({ ...m, [key]: !(m[key] ?? def) }));

  // Cualquier navegación cancela la búsqueda en espera: si no, llegaría después con el estado viejo y borraría el filtro.
  const searchTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const nav = (patch: Partial<CatalogState>) => {
    clearTimeout(searchTimer.current);
    startTransition(() => router.push(toHref({ ...state, limit: PAGE_SIZE, ...patch }), { scroll: false }));
  };
  // Al cambiar de categoría se conserva la marca; los demás filtros dependen de la categoría.
  const brandSel = { brand: state.sel.brand ?? [] };
  const catHref = (cat: string, sub = "") => toHref({ cat, sub, q: state.q, sort: state.sort, limit: PAGE_SIZE, sel: brandSel });

  // Búsqueda con espera corta para no navegar en cada tecla.
  useEffect(() => setQuery(state.q), [state.q]);
  useEffect(() => () => clearTimeout(searchTimer.current), []);
  const search = (q: string) => {
    clearTimeout(searchTimer.current);
    startTransition(() => router.replace(toHref({ ...state, q, limit: PAGE_SIZE }), { scroll: false }));
  };
  const onType = (v: string) => {
    setQuery(v);
    clearTimeout(searchTimer.current);
    if (v.trim() !== state.q) searchTimer.current = setTimeout(() => search(v.trim()), 350);
  };

  // Sugerencia elegida (marca, categoría o filtro): la búsqueda en espera no debe pisar el destino.
  const goSuggestion = (href: string) => {
    clearTimeout(searchTimer.current);
    setQuery("");
    startTransition(() => router.push(href));
  };

  const toggle = (attr: string, value: string) => {
    const cur = state.sel[attr] ?? [];
    nav({ sel: { ...state.sel, [attr]: cur.includes(value) ? cur.filter((v) => v !== value) : [...cur, value] } });
  };

  const clearAll = () => { setQuery(""); nav({ cat: "", sub: "", q: "", sel: {} }); };

  const taxCat = TAXONOMY.find((c) => c.slug === state.cat);
  const taxSub = taxCat?.subcategories.find((s) => s.slug === state.sub);
  const activeCat = categories.find((c) => c.slug === state.cat);
  // Con marca elegida solo se listan las categorías donde tiene productos.
  const cats = brandSel.brand.length ? categories.filter((c) => c.productCount > 0 || c.slug === state.cat) : categories;
  const allCount = categories.reduce((n, c) => n + c.productCount, 0);
  const selected = Object.entries(state.sel).flatMap(([attr, vs]) => vs.map((v) => ({ attr, v })));

  const pill = (active: boolean) =>
    `flex items-center gap-2 break-words rounded-full lg:rounded-lg lg:w-full text-left px-3.5 lg:px-3 py-2 text-sm transition-colors ${
      active ? "bg-brand text-white font-medium" : "bg-gray-100 lg:bg-transparent text-gray-600 hover:bg-gray-100"
    }`;
  // Móvil: chips que envuelven (sin recortes), con "Ver todas" pasado el límite; escritorio: lista.
  const rowScroll = "flex flex-wrap gap-2 lg:block lg:space-y-1";
  const CHIP_LIMIT = 6;
  const chipCls = (key: string, i: number, active: boolean) => (moreChips[key] || active || i < CHIP_LIMIT ? "" : "hidden lg:flex");
  const moreBtn = (key: string, n: number) => n > CHIP_LIMIT && (
    <button type="button" onClick={() => setMoreChips((m) => ({ ...m, [key]: !m[key] }))} aria-expanded={!!moreChips[key]}
      className="lg:hidden px-3.5 py-2 text-sm font-medium text-brand">
      {moreChips[key] ? "Ver menos" : `Ver todas (${n})`}
    </button>
  );
  const activeCount = selected.length + (state.cat ? 1 : 0) + (state.sub ? 1 : 0) + (state.q ? 1 : 0);
  const subs = taxCat ? taxCat.subcategories.filter((s) => subCounts[s.slug]) : [];

  return (
    <div className="max-w-[1600px] mx-auto px-4 py-6">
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
          <div className="lg:sticky lg:top-20 lg:z-20 lg:flex lg:flex-col space-y-3 lg:space-y-6 lg:max-h-[calc(100vh-6rem)]">
            {/* Search */}
            {/* Fuera del área con scroll, para que las sugerencias no se recorten */}
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400 z-10 pointer-events-none" />
              <SearchSuggest
                value={query}
                onChange={onType}
                onSubmit={search}
                onNavigate={goSuggestion}
                className="w-full pl-9 pr-3 py-2.5 text-sm border border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-brand focus:border-brand"
              />
            </div>

            {/* px/py + margen negativo: deja aire para que no se corten casillas ni anillos de foco */}
            <div className="space-y-3 lg:space-y-6 lg:min-h-0 lg:overflow-y-auto lg:-mx-1.5 lg:px-1.5 lg:py-1">
            {/* Filtros aplicados: siempre visibles, también en móvil con el panel cerrado */}
            <div className={activeCount > 0 ? "" : "hidden lg:block"}>
              <div className="flex items-center justify-between gap-2 mb-2">
                <h2 className="text-sm font-bold text-dark">Filtrar por</h2>
                {activeCount > 0 && (
                  <button type="button" onClick={clearAll} className="text-xs font-medium text-brand hover:underline">Limpiar</button>
                )}
              </div>
              {activeCount === 0 && <p className="text-xs text-gray-500">Sin filtros aplicados</p>}
              <div className="flex flex-wrap gap-2">
                {taxCat && <Chip label={taxCat.name} onRemove={() => nav({ cat: "", sub: "", sel: brandSel })} />}
                {taxSub && <Chip label={taxSub.name} onRemove={() => nav({ sub: "", sel: brandSel })} />}
                {state.q && <Chip label={`“${state.q}”`} onRemove={() => { setQuery(""); nav({ q: "" }); }} />}
                {selected.map(({ attr, v }) => <Chip key={attr + v} label={v} onRemove={() => toggle(attr, v)} />)}
              </div>
            </div>

            {/* Móvil: todos los filtros en un panel desplegable (cerrado por defecto) */}
            <button
              type="button"
              onClick={() => setFiltersOpen(!filtersOpen)}
              aria-expanded={filtersOpen}
              className="lg:hidden w-full flex items-center justify-between px-3 py-2.5 text-sm font-medium text-gray-700 border border-gray-200 rounded-xl"
            >
              <span className="flex items-center gap-2"><SlidersHorizontal className="w-4 h-4 text-gray-400" />Filtros{activeCount > 0 && <span className="text-brand">({activeCount})</span>}</span>
              <ChevronDown className={`w-4 h-4 transition-transform ${filtersOpen ? "rotate-180" : ""}`} />
            </button>
            <div className={`${filtersOpen ? "block" : "hidden"} lg:block space-y-4 lg:space-y-6`}>
            {/* Categories */}
            <Section title="Categorías" open={isOpen("cat", true)} onToggle={() => flip("cat", true)}>
              <div className={rowScroll}>
                <Link href={catHref("")} scroll={false} className={pill(!state.cat)}>Todas ({allCount})</Link>
                {cats.map((cat, i) => (
                  <Link key={cat.id} href={catHref(cat.slug)} scroll={false} className={`${pill(state.cat === cat.slug)} ${chipCls("cat", i, state.cat === cat.slug)}`}>
                    <CategoryIcon icon={TAXONOMY.find((c) => c.slug === cat.slug)?.icon ?? ""} className="w-4 h-4 shrink-0" />
                    <span className="min-w-0">{cat.name} ({cat.productCount})</span>
                  </Link>
                ))}
                {moreBtn("cat", cats.length)}
              </div>
            </Section>

            {/* Subcategories */}
            {taxCat && (
              <Section title={taxCat.name} open={isOpen("sub", true)} onToggle={() => flip("sub", true)}>
                <div className={rowScroll}>
                  {subs.map((s, i) => (
                    <Link key={s.slug} href={catHref(taxCat.slug, s.slug)} scroll={false} onClick={goResults}
                      className={`${pill(state.sub === s.slug)} ${chipCls("sub", i, state.sub === s.slug)} lg:text-[13px]`}>
                      {s.name} ({subCounts[s.slug]})
                    </Link>
                  ))}
                  {moreBtn("sub", subs.length)}
                </div>
              </Section>
            )}

            {/* Filtros por atributo (Marca siempre) */}
            {facets.length > 0 && (
              <div>
                <div className="space-y-5">
                  {facets.map(({ filter, options }, idx) => {
                    const sel = state.sel[filter.attr] ?? [];
                    const def = idx < 2 || sel.length > 0; // las 2 primeras y las que tienen selección
                    return (
                      <Section key={filter.attr} title={filter.label} badge={sel.length} open={isOpen(filter.attr, def)} onToggle={() => flip(filter.attr, def)}>
                        <FilterGroup filter={filter} options={options} selected={sel} onToggle={(v) => toggle(filter.attr, v)} />
                      </Section>
                    );
                  })}
                </div>
              </div>
            )}
            {/* Móvil: limpiar y volver a los resultados */}
            <div className="lg:hidden sticky bottom-2 flex gap-2 pr-16">
              {activeCount > 0 && (
                <button type="button" onClick={clearAll}
                  className="px-4 py-2.5 text-sm font-medium bg-white text-gray-700 border border-gray-200 rounded-xl shadow">Limpiar</button>
              )}
              <button type="button" onClick={goResults} className="flex-1 px-4 py-2.5 text-sm font-semibold bg-brand text-white rounded-xl shadow">
                {pending ? "Cargando..." : `Ver ${total} productos`}
              </button>
            </div>
            </div>
            </div>
          </div>
        </aside>

        {/* Product grid */}
        <div ref={resultsRef} className={`flex-1 scroll-mt-20 transition-opacity ${pending ? "opacity-60" : ""}`}>
          {/* Toolbar */}
          <div className="flex items-center justify-between mb-4 gap-3">
            <p className="text-sm text-gray-500 min-w-0">
              <span className="font-semibold text-dark">{total}</span> productos
              {activeCat && <span> en <span className="font-medium">{taxSub?.name ?? activeCat.name}</span></span>}
            </p>
            <div className="flex items-center gap-2 shrink-0">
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

          {/* Grid */}
          {products.length > 0 ? (
            <>
              <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5 gap-4">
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

function Chip({ label, onRemove }: { label: string; onRemove: () => void }) {
  return (
    <span className="flex items-center gap-1 pl-2 bg-brand-50 text-brand text-xs font-medium rounded-lg">
      <span className="min-w-0 break-words">{label}</span>
      <button type="button" onClick={onRemove} aria-label={`Quitar ${label}`} className="p-2"><X className="w-3 h-3" /></button>
    </span>
  );
}

function FilterGroup({ filter, options, selected, onToggle }: {
  filter: TaxFilter; options: FacetOption[]; selected: string[]; onToggle: (v: string) => void;
}) {
  return (
    <div>
      {filter.kind === "check" ? (
        <div className="grid grid-cols-2 gap-x-3 gap-y-2.5 -mx-1 px-1 py-1 max-h-64 overflow-y-auto overscroll-contain lg:block lg:space-y-1.5">
          {options.map(({ value, count }) => (
            <label key={value} className="flex items-center gap-2 text-sm text-gray-600 cursor-pointer hover:text-brand">
              <input
                type="checkbox"
                checked={selected.includes(value)}
                onChange={() => onToggle(value)}
                className="w-4 h-4 shrink-0 rounded border-gray-300 text-brand focus:ring-brand"
              />
              <span className="min-w-0 break-words">{value}</span>
              <span className="text-xs text-gray-400 shrink-0">({count})</span>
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

function Section({ title, open, onToggle, children, badge = 0 }: {
  title: string; open: boolean; onToggle: () => void; children: React.ReactNode; badge?: number;
}) {
  return (
    <div className="border-t border-gray-200 pt-4">
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        className={`flex w-full items-center justify-between gap-2 text-left text-xs font-bold text-gray-400 uppercase tracking-wider mb-2 hover:text-brand`}
      >
        <span>{title}{badge > 0 && <span className="ml-1.5 normal-case text-brand">({badge})</span>}</span>
        <ChevronDown className={`w-3.5 h-3.5 shrink-0 transition-transform ${open ? "" : "-rotate-90"}`} />
      </button>
      <div className={open ? "" : "hidden"}>{children}</div>
    </div>
  );
}
