import { NextResponse, type NextRequest } from "next/server";
import type { ProductListQuery } from "@/lib/admin-api";
import { createProduct, handle, listProducts, validate } from "@/lib/admin-products";

export const GET = (req: NextRequest) => handle(async () => {
  const s = req.nextUrl.searchParams;
  const q = Object.fromEntries(["q", "cat", "sub", "status", "active", "page", "pageSize"]
    .map((k) => [k, s.get(k) ?? undefined])) as ProductListQuery;
  return NextResponse.json(await listProducts(q));
});

export const POST = (req: NextRequest) => handle(async () => {
  const data = validate(await req.json().catch(() => null), true);
  return NextResponse.json(await createProduct(data), { status: 201 });
});
