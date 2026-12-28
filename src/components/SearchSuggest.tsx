"use client";

import { useEffect, useId, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import type { Product } from "@/data/products";
import type { BrandHit, CategoryHit, FilterHit } from "@/lib/catalog";
import ProductImage from "@/components/ProductImage";

type Props = {
  value: string;
  onChange: (v: string) => void;
  onSubmit?: (v: string) => void; // por defecto navega a /productos?q=
  onNavigate?: (href: string) => void; // marcas, categorías y filtros; por defecto limpia el texto y navega
  className?: string;
  boxClassName?: string;
  autoFocus?: boolean;
  placeholder?: string;
};

type Results = { brands: BrandHit[]; categories: CategoryHit[]; filters: FilterHit[]; products: Product[] };
const NONE: Results = { brands: [], categories: [], filters: [], products: [] };
const PANEL = "absolute left-0 top-full mt-1 w-[min(22rem,calc(100vw-2rem))] bg-white border border-gray-200 rounded-xl shadow-xl z-50";

/** Input con desplegable de sugerencias (marcas, categorías, filtros y productos) tipo Amazon. */
export default function SearchSuggest({ value, onChange, onSubmit, onNavigate, className, boxClassName = "", autoFocus, placeholder = "Buscar productos..." }: Props) {
  const router = useRouter();
  const box = useRef<HTMLDivElement>(null);
  const [results, setResults] = useState<Results>(NONE);
  const [open, setOpen] = useState(false);
  const listId = useId();
  const [active, setActive] = useState(-1);
  const [emptyFor, setEmptyFor] = useState(""); // consulta que volvió sin resultados

  useEffect(() => {
    const q = value.trim();
    if (q.length < 2) { setResults(NONE); setEmptyFor(""); return; }
    const ctrl = new AbortController();
    const t = setTimeout(() => {
      fetch(`/api/products/search?q=${encodeURIComponent(q)}&limit=8`, { signal: ctrl.signal })
        .then((r) => (r.ok ? r.json() : NONE))
        .then((d: Results) => {
          setResults(d); setActive(-1); setEmptyFor(Object.values(d).some((v) => v.length) ? "" : q);
        })
        .catch(() => {});
    }, 200);
    return () => { clearTimeout(t); ctrl.abort(); };
  }, [value]);

  useEffect(() => {
    const out = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("mousedown", out);
    return () => document.removeEventListener("mousedown", out);
  }, []);

  // Orden pedido por el cliente: marcas, categorías, filtros y al final productos.
  const links = [
    ...results.brands.map((b) => ({
      title: b.brand,
      meta: ["Marca", b.parent],
      count: b.count,
      // Una submarca no es marca en la base: se busca por texto.
      href: `/productos?${b.parent ? "q" : "marca"}=${encodeURIComponent(b.brand)}`,
    })),
    ...results.categories.map((c) => ({ title: c.name, meta: ["Categoría", c.parent], count: c.count, href: c.href })),
    ...results.filters.map((f) => ({ title: f.label, meta: ["Filtro", f.sub], count: f.count, href: f.href })),
  ];
  const items = results.products;
  const total = links.length + items.length;
  const noResults = open && total === 0 && emptyFor !== "" && emptyFor === value.trim();
  const show = open && total > 0;

  useEffect(() => {
    if (show && active >= 0) document.getElementById(`${listId}-${active}`)?.scrollIntoView({ block: "nearest" });
  }, [active, show, listId]);

  const go = (href: string) => { setOpen(false); router.push(href); };
  const navigate = (href: string) => {
    setOpen(false);
    if (onNavigate) return onNavigate(href);
    onChange("");
    router.push(href);
  };
  const pick = (i: number) => (i < links.length ? navigate(links[i].href) : go(`/producto/${items[i - links.length].slug}`));
  const option = (i: number) => ({
    id: `${listId}-${i}`, role: "option", "aria-selected": i === active, tabIndex: -1, onMouseEnter: () => setActive(i),
  });
  const submit = () => {
    const q = value.trim();
    if (!q) return;
    setOpen(false);
    if (onSubmit) onSubmit(q); else router.push(`/productos?q=${encodeURIComponent(q)}`);
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      if (!total) return;
      e.preventDefault();
      setOpen(true);
      const n = total;
      setActive((a) => (e.key === "ArrowDown" ? (a + 1) % n : (a - 1 + n) % n));
    } else if (e.key === "Escape") setOpen(false);
    else if (e.key === "Enter") {
      e.preventDefault();
      if (show && active >= 0) pick(active); else submit();
    }
  };

  return (
    <div ref={box} className={`relative ${boxClassName}`}>
      <input
        type="text"
        role="combobox"
        aria-expanded={show}
        aria-controls={show ? listId : undefined}
        aria-autocomplete="list"
        aria-activedescendant={active >= 0 ? `${listId}-${active}` : undefined}
        aria-label="Buscar productos"
        autoComplete="off"
        placeholder={placeholder}
        value={value}
        autoFocus={autoFocus}
        onChange={(e) => { onChange(e.target.value); setOpen(true); }}
        onFocus={() => setOpen(true)}
        onKeyDown={onKeyDown}
        className={className}
      />
      {show && (
        <div className={`${PANEL} overflow-hidden`}>
          <ul id={listId} role="listbox" aria-label="Sugerencias" className="max-h-[50vh] overscroll-contain overflow-y-auto py-1">
            {links.map((l, i) => (
              <li key={l.href} role="presentation">
                <a
                  {...option(i)}
                  href={l.href}
                  onClick={(e) => { e.preventDefault(); navigate(l.href); }}
                  className={`block px-3 py-2 ${i === active ? "bg-brand-50" : ""}`}
                >
                  <span className="block text-sm text-gray-800 break-words">{l.title}</span>
                  <span className="block text-xs text-gray-500">{[...l.meta, `${l.count} ${l.count === 1 ? "producto" : "productos"}`].filter(Boolean).join(" · ")}</span>
                </a>
              </li>
            ))}
            {items.map((p, k) => { const i = links.length + k; return (
              <li key={p.id} role="presentation">
                <a
                  {...option(i)}
                  href={`/producto/${p.slug}`}
                  onClick={(e) => { e.preventDefault(); go(`/producto/${p.slug}`); }}
                  className={`flex items-center gap-3 px-3 py-2 ${i === active ? "bg-brand-50" : ""}`}
                >
                  <span className="w-10 h-10 shrink-0 bg-gray-50 rounded flex items-center justify-center overflow-hidden">
                    <ProductImage src={p.images[0] || ""} alt="" className="w-full h-full object-contain" fallbackClassName="w-4 h-4 text-gray-300" />
                  </span>
                  <span className="min-w-0">
                    <span className="block text-sm text-gray-800 line-clamp-2">{p.name}</span>
                    <span className="block text-xs text-gray-500 truncate">{[p.brand, p.model].filter(Boolean).join(" · ")}</span>
                  </span>
                </a>
              </li>
            ); })}
          </ul>
          <button type="button" onClick={submit} className="w-full text-left px-3 py-2 text-sm font-medium text-brand border-t border-gray-100 hover:bg-brand-50">
            Ver todos los resultados de &ldquo;{value.trim()}&rdquo;
          </button>
        </div>
      )}
      {/* role=status siempre montado: el lector de pantalla anuncia cuando se llena */}
      <div role="status" className={noResults ? `${PANEL} px-3 py-3 text-sm text-gray-600` : "sr-only"}>
        {noResults && <>Sin resultados para &ldquo;{value.trim()}&rdquo;. Prueba con otra palabra o escríbenos por WhatsApp.</>}
      </div>
    </div>
  );
}
