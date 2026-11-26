import { NextResponse } from "next/server";
import { getProductsByIds } from "@/lib/catalog";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const ids = (new URL(req.url).searchParams.get("ids") ?? "").split(",").filter(Boolean).slice(0, 200);
  return NextResponse.json(ids.length ? await getProductsByIds(ids) : []);
}
