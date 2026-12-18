import { NextResponse } from "next/server";
import { searchBrands, searchProducts } from "@/lib/catalog";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const sp = new URL(req.url).searchParams;
  const q = sp.get("q")?.trim() ?? "";
  const limit = Math.min(20, Math.max(1, Math.floor(Number(sp.get("limit"))) || 8));
  if (!q) return NextResponse.json({ brands: [], products: [] });
  const [brands, products] = await Promise.all([searchBrands(q.slice(0, 100)), searchProducts(q.slice(0, 100), limit)]);
  return NextResponse.json({ brands, products });
}
