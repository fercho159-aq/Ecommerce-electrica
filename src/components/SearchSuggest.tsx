"use client";

import { useEffect, useId, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import type { Product } from "@/data/products";
import ProductImage from "@/components/ProductImage";

type Props = {
  value: string;
  onChange: (v: string) => void;
  onSubmit?: (v: string) => void; // por defecto navega a /productos?q=
  onBrand?: (brand: string) => void; // por defecto navega a /productos?marca=
  className?: string;
  boxClassName?: string;
  autoFocus?: boolean;
  placeholder?: string;
};

/** Input con desplegable de sugerencias (productos) tipo Amazon. */
export default function SearchSuggest({ value, onChange, onSubmit, onBrand, className, boxClassName = "", autoFocus, placeholder = "Buscar productos..." }: Props) {
  const router = useRouter();
  const box = useRef<HTMLDivElement>(null);
  const [items, setItems] = useState<Product[]>([]);
  const [brands, setBrands] = useState<{ brand: string; count: number }[]>([]);
  const [open, setOpen] = useState(false);
  const listId = useId();
  const [active, setActive] = useState(-1);
  const [emptyFor, setEmptyFor] = useState(""); // consulta que volvió sin resultados

  useEffect(() => {
    const q = value.trim();
    if (q.length < 2) { setItems([]); setBrands([]); setEmptyFor(""); return; }
    const ctrl = new AbortController();
    const t = setTimeout(() => {
      fetch(`/api/products/search?q=${encodeURIComponent(q)}&limit=8`, { signal: ctrl.signal })
        .then((r) => (r.ok ? r.json() : { brands: [], products: [] }))
        .then((d: { brands: { brand: string; count: number }[]; products: Product[] }) => {
          setBrands(d.brands); setItems(d.products); setActive(-1); setEmptyFor(d.brands.length || d.products.length ? "" : q);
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

  const total = brands.length + items.length; // opciones: primero marcas, luego productos
  const noResults = open && total === 0 && emptyFor !== "" && emptyFor === value.trim();
  const show = open && total > 0;
  const pickBrand = (b: string) => {
    setOpen(false);
    if (onBrand) return onBrand(b);
    onChange("");
    router.push(`/productos?marca=${encodeURIComponent(b)}`);
  };
  const pick = (i: number) => (i < brands.length ? pickBrand(brands[i].brand) : go(`/producto/${items[i - brands.length].slug}`));
  const go = (href: string) => { setOpen(false); router.push(href); };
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
        <ul id={listId} role="listbox" className="absolute left-0 top-full mt-1 w-[min(22rem,calc(100vw-2rem))] max-h-[50vh] overscroll-contain overflow-y-auto bg-white border border-gray-200 rounded-xl shadow-xl z-50 py-1">
          {brands.map((b, i) => (
            <li key={b.brand} id={`${listId}-${i}`} role="option" aria-selected={i === active}>
              <a
                href={`/productos?marca=${encodeURIComponent(b.brand)}`}
                onClick={(e) => { e.preventDefault(); pickBrand(b.brand); }}
                onMouseEnter={() => setActive(i)}
                className={`flex items-center justify-between gap-3 px-3 py-2 ${i === active ? "bg-brand-50" : ""}`}
              >
                <span className="text-sm text-gray-800 truncate">{b.brand} <span className="text-xs text-gray-500">· Marca</span></span>
                <span className="text-xs text-gray-500 shrink-0">{b.count} productos</span>
              </a>
            </li>
          ))}
          {items.map((p, k) => { const i = brands.length + k; return (
            <li key={p.id} id={`${listId}-${i}`} role="option" aria-selected={i === active}>
              <a
                href={`/producto/${p.slug}`}
                onClick={(e) => { e.preventDefault(); go(`/producto/${p.slug}`); }}
                onMouseEnter={() => setActive(i)}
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
          <li>
            <button type="button" onClick={submit} className="w-full text-left px-3 py-2 text-sm font-medium text-brand hover:bg-brand-50">
              Ver todos los resultados de &ldquo;{value.trim()}&rdquo;
            </button>
          </li>
        </ul>
      )}
      {/* role=status siempre montado: el lector de pantalla anuncia cuando se llena */}
      <div role="status" className={noResults ? "absolute left-0 top-full mt-1 w-[min(22rem,calc(100vw-2rem))] bg-white border border-gray-200 rounded-xl shadow-xl z-50 px-3 py-3 text-sm text-gray-600" : "sr-only"}>
        {noResults && <>Sin resultados para &ldquo;{value.trim()}&rdquo;. Prueba con otra palabra o escríbenos por WhatsApp.</>}
      </div>
    </div>
  );
}
