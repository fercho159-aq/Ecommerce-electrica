"use client";

import { useState, useMemo, useEffect, Suspense } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { Search, SlidersHorizontal, ChevronRight, ChevronDown, X } from "lucide-react";
import type { Product, Category } from "@/data/products";
import ProductCard from "@/components/ProductCard";

const PAGE_SIZE = 24;

type Props = { products: Product[]; categories: Category[] };

export default function ProductosClient(props: Props) {
  return (
    <Suspense fallback={<div className="max-w-7xl mx-auto px-4 py-12 text-center text-gray-400">Cargando productos...</div>}>
      <ProductosContent {...props} />
    </Suspense>
  );
}

function ProductosContent({ products, categories }: Props) {
  const searchParams = useSearchParams();
  const initialCat = searchParams.get("cat") || "";
  const initialQuery = searchParams.get("q") || "";

  const [selectedCategory, setSelectedCategory] = useState(initialCat);
  const [query, setQuery] = useState(initialQuery);
  const [sortBy, setSortBy] = useState("relevance");
  const [selectedBrands, setSelectedBrands] = useState<string[]>([]);
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const [brandsOpen, setBrandsOpen] = useState(false);

  useEffect(() => {
    setVisibleCount(PAGE_SIZE);
  }, [selectedCategory, query, sortBy, selectedBrands]);

  const filteredProducts = useMemo(() => {
    let result = products;

    if (selectedCategory) {
      result = result.filter((p) => p.category === selectedCategory);
    }
    if (query) {
      const q = query.toLowerCase();
      result = result.filter((p) => [p.name, p.description, p.brand, p.sku ?? "", p.model].some((f) => f.toLowerCase().includes(q)));
    }
    if (selectedBrands.length > 0) {
      result = result.filter((p) => selectedBrands.includes(p.brand));
    }

    switch (sortBy) {
      case "name": result = [...result].sort((a, b) => a.name.localeCompare(b.name)); break;
    }

    return result;
  }, [products, selectedCategory, query, sortBy, selectedBrands]);

  const availableBrands = useMemo(() => {
    const base = selectedCategory ? products.filter((p) => p.category === selectedCategory) : products;
    return [...new Set(base.map((p) => p.brand))].sort();
  }, [products, selectedCategory]);

  const activeCat = categories.find((c) => c.slug === selectedCategory);

  const toggleBrand = (brand: string) => {
    setSelectedBrands((prev) =>
      prev.includes(brand) ? prev.filter((b) => b !== brand) : [...prev, brand]
    );
  };

  return (
    <div className="max-w-7xl mx-auto px-4 py-6">
      {/* Breadcrumb */}
      <nav className="flex items-center gap-1.5 text-xs text-gray-400 mb-4">
        <Link href="/" className="hover:text-brand">Inicio</Link>
        <ChevronRight className="w-3 h-3" />
        <span className="text-dark font-medium">{activeCat ? activeCat.name : "Todos los productos"}</span>
      </nav>

      <div className="flex flex-col lg:flex-row gap-6">
        {/* Sidebar filters */}
        <aside className="lg:w-60 shrink-0">
          <div className="lg:sticky lg:top-20 space-y-3 lg:space-y-6">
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
              <div className="flex gap-2 overflow-x-auto -mx-4 px-4 pb-1 [scrollbar-width:none] lg:block lg:mx-0 lg:px-0 lg:pb-0 lg:space-y-1">
                <button
                  onClick={() => setSelectedCategory("")}
                  className={`shrink-0 whitespace-nowrap rounded-full lg:rounded-lg lg:w-full text-left px-3.5 lg:px-3 py-2 text-sm transition-colors ${
                    !selectedCategory ? "bg-brand text-white font-medium" : "bg-gray-100 lg:bg-transparent text-gray-600 hover:bg-gray-100"
                  }`}
                >
                  Todas ({products.length})
                </button>
                {categories.map((cat) => (
                  <button
                    key={cat.id}
                    onClick={() => setSelectedCategory(cat.slug)}
                    className={`shrink-0 whitespace-nowrap rounded-full lg:rounded-lg lg:w-full text-left px-3.5 lg:px-3 py-2 text-sm transition-colors ${
                      selectedCategory === cat.slug ? "bg-brand text-white font-medium" : "bg-gray-100 lg:bg-transparent text-gray-600 hover:bg-gray-100"
                    }`}
                  >
                    {cat.name} ({cat.productCount})
                  </button>
                ))}
              </div>
            </div>

            {/* Brands */}
            <div>
              <button
                onClick={() => setBrandsOpen(!brandsOpen)}
                aria-expanded={brandsOpen}
                className="lg:hidden w-full flex items-center justify-between px-3 py-2.5 text-sm font-medium text-gray-700 border border-gray-200 rounded-xl"
              >
                <span>Filtrar por marca{selectedBrands.length > 0 && ` (${selectedBrands.length})`}</span>
                <ChevronDown className={`w-4 h-4 transition-transform ${brandsOpen ? "rotate-180" : ""}`} />
              </button>
              <h3 className="hidden lg:block text-xs font-bold text-gray-400 uppercase tracking-wider mb-2">Marcas</h3>
              <div className={`${brandsOpen ? "grid" : "hidden"} grid-cols-2 gap-x-3 gap-y-2.5 mt-3 px-1 lg:block lg:mt-0 lg:px-0 lg:space-y-1.5`}>
                {availableBrands.map((brand) => (
                  <label key={brand} className="flex items-center gap-2 text-sm text-gray-600 cursor-pointer hover:text-brand">
                    <input
                      type="checkbox"
                      checked={selectedBrands.includes(brand)}
                      onChange={() => toggleBrand(brand)}
                      className="w-4 h-4 rounded border-gray-300 text-brand focus:ring-brand"
                    />
                    {brand}
                  </label>
                ))}
              </div>
            </div>
          </div>
        </aside>

        {/* Product grid */}
        <div className="flex-1">
          {/* Toolbar */}
          <div className="flex items-center justify-between mb-4 gap-3">
            <p className="text-sm text-gray-500">
              <span className="font-semibold text-dark">{filteredProducts.length}</span> productos
              {activeCat && <span> en <span className="font-medium">{activeCat.name}</span></span>}
            </p>
            <div className="flex items-center gap-2">
              <SlidersHorizontal className="w-4 h-4 text-gray-400" />
              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value)}
                className="text-sm border border-gray-200 rounded-lg px-2 py-1.5 focus:outline-none focus:ring-2 focus:ring-brand"
              >
                <option value="relevance">Relevancia</option>
                <option value="name">Nombre A-Z</option>
              </select>
            </div>
          </div>

          {/* Active filters */}
          {(selectedBrands.length > 0 || query) && (
            <div className="flex flex-wrap items-center gap-2 mb-4">
              {query && (
                <span className="flex items-center gap-1 px-2 py-1 bg-brand-50 text-brand text-xs font-medium rounded-lg">
                  &ldquo;{query}&rdquo;
                  <button onClick={() => setQuery("")}><X className="w-3 h-3" /></button>
                </span>
              )}
              {selectedBrands.map((brand) => (
                <span key={brand} className="flex items-center gap-1 px-2 py-1 bg-brand-50 text-brand text-xs font-medium rounded-lg">
                  {brand}
                  <button onClick={() => toggleBrand(brand)}><X className="w-3 h-3" /></button>
                </span>
              ))}
              <button
                onClick={() => { setSelectedBrands([]); setQuery(""); }}
                className="text-xs text-gray-500 hover:text-brand"
              >
                Limpiar filtros
              </button>
            </div>
          )}

          {/* Grid */}
          {filteredProducts.length > 0 ? (
            <>
              <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 gap-4">
                {filteredProducts.slice(0, visibleCount).map((product) => (
                  <ProductCard key={product.id} product={product} />
                ))}
              </div>
              {visibleCount < filteredProducts.length && (
                <div className="mt-8 text-center">
                  <button
                    onClick={() => setVisibleCount((c) => c + PAGE_SIZE)}
                    className="px-6 py-2.5 border border-gray-200 text-sm font-semibold text-dark rounded-xl hover:border-brand hover:text-brand transition-colors"
                  >
                    Ver más productos ({filteredProducts.length - visibleCount} restantes)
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
