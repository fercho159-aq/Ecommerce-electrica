import { NextResponse, type NextRequest } from "next/server";
import { createProduct, handle, listBrands, listProducts, listQuery, validate } from "@/lib/admin-products";

export const GET = (req: NextRequest) => handle(async () => {
  const s = req.nextUrl.searchParams;
  if (s.get("marcas") === "1") return NextResponse.json(await listBrands());
  return NextResponse.json(await listProducts(listQuery(s)));
});

export const POST = (req: NextRequest) => handle(async () => {
  const data = validate(await req.json().catch(() => null), true);
  return NextResponse.json(await createProduct(data), { status: 201 });
});
