import { NextResponse, type NextRequest } from "next/server";
import { denyUnlessAdmin } from "@/lib/auth";
import { AdminError, deleteProduct, getProduct, handle, updateProduct, validate } from "@/lib/admin-products";

type Ctx = { params: Promise<{ id: string }> };

async function find(ctx: Ctx) {
  const p = await getProduct((await ctx.params).id);
  if (!p) throw new AdminError(404, "Producto no encontrado");
  return p;
}

export const GET = (_req: NextRequest, ctx: Ctx) => handle(async () => NextResponse.json(await find(ctx)));

export const PUT = (req: NextRequest, ctx: Ctx) => handle(async () => {
  const current = await find(ctx);
  const data = validate(await req.json().catch(() => null), false, current);
  return NextResponse.json(await updateProduct(current.id, data));
});

export const DELETE = (_req: NextRequest, ctx: Ctx) => handle(async () => {
  const deny = await denyUnlessAdmin();
  if (deny) return deny;
  await deleteProduct((await ctx.params).id);
  return NextResponse.json({ ok: true });
});
