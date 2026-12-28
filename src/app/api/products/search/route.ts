import { NextResponse } from "next/server";
import { searchBrands, searchFacets, searchProducts } from "@/lib/catalog";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const sp = new URL(req.url).searchParams;
  const q = sp.get("q")?.trim() ?? "";
  const limit = Math.min(20, Math.max(1, Math.floor(Number(sp.get("limit"))) || 8));
  if (!q) return NextResponse.json({ brands: [], categories: [], filters: [], products: [] });
  const term = q.slice(0, 100);
  const [brands, facets, products] = await Promise.all([searchBrands(term), searchFacets(term), searchProducts(term, limit)]);
  return NextResponse.json({ brands, ...facets, products });
}
