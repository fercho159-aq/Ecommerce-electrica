import { getCatalogPage, getCategories } from "@/lib/catalog";
import { BRAND_FILTER, MAX_LIMIT, PAGE_SIZE, TAXONOMY, filterParam } from "@/data/taxonomy";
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
  const filters = sub?.filters ?? [BRAND_FILTER];
  const state: CatalogState = {
    cat: cat?.slug ?? "", sub: sub?.slug ?? "", q: one("q").trim(), sort: one("orden"),
    limit: Math.min(Math.max(Number(one("n")) || PAGE_SIZE, PAGE_SIZE), MAX_LIMIT),
    sel: Object.fromEntries(filters.map((f) => [f.attr, all(filterParam(f.attr))])),
  };

  const [page, categories] = await Promise.all([getCatalogPage(state, filters), getCategories()]);
  return <ProductosClient {...page} categories={categories} state={state} />;
}
