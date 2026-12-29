import { getBrandFilters, getCatalogPage, getCategories } from "@/lib/catalog";
import { BRAND_FILTER, MAX_LIMIT, PAGE_SIZE, TAXONOMY, filterParam } from "@/data/taxonomy";
import { canonicalBrand } from "@/data/brands";
import ProductosClient, { type CatalogState } from "./ProductosClient";

export const dynamic = "force-dynamic";

type SP = Record<string, string | string[] | undefined>;

// Filtrado, facetas y paginación en servidor: con ~28k productos no se manda el catálogo al navegador.
export default async function ProductosPage({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams;
  const all = (k: string) => [sp[k] ?? []].flat().filter(Boolean);
  const one = (k: string) => all(k)[0] ?? "";

  const cat = TAXONOMY.find((c) => c.slug === one("cat"));
  const sub = cat?.subcategories.find((s) => s.slug === one("sub"));
  const brands = [...new Set(all(filterParam("brand")).map((v) => canonicalBrand(v).brand))];
  // Con marca y sin subcategoría se aceptan todos los filtros; getBrandFilters elige cuáles mostrar.
  const byBrand = !sub && brands.length > 0;
  const attrs = byBrand
    ? [...new Set(TAXONOMY.flatMap((c) => c.subcategories.flatMap((s) => s.filters.map((f) => f.attr))))]
    : (sub?.filters ?? [BRAND_FILTER]).map((f) => f.attr);
  const state: CatalogState = {
    cat: cat?.slug ?? "", sub: sub?.slug ?? "", q: one("q").trim(), sort: one("orden"),
    limit: Math.min(Math.max(Number(one("n")) || PAGE_SIZE, PAGE_SIZE), MAX_LIMIT),
    // Enlaces viejos (?marca=Square D / Telemecanique) caen en la marca principal.
    sel: Object.fromEntries(attrs.map((attr) => [attr, attr === "brand" ? brands : all(filterParam(attr))])),
  };

  const filters = byBrand ? [BRAND_FILTER, ...await getBrandFilters(state)] : sub?.filters ?? [BRAND_FILTER];
  const [page, categories] = await Promise.all([getCatalogPage(state, filters), getCategories(brands)]);
  return <ProductosClient {...page} categories={categories} state={state} />;
}
