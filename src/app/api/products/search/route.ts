import { NextResponse } from "next/server";
import { searchProducts } from "@/lib/catalog";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const sp = new URL(req.url).searchParams;
  const q = sp.get("q")?.trim() ?? "";
  const limit = Math.min(20, Math.max(1, Math.floor(Number(sp.get("limit"))) || 8));
  return NextResponse.json(q ? await searchProducts(q.slice(0, 100), limit) : []);
}
