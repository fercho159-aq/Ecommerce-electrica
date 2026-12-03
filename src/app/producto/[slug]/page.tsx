import { notFound } from "next/navigation";
import { headers } from "next/headers";
import { getProductBySlug, addClick, getVariants, getRelated, getCategories } from "@/lib/catalog";
import ProductoClient from "./ProductoClient";

export const dynamic = "force-dynamic";

export default async function ProductoPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const product = await getProductBySlug(slug);
  if (!product) notFound();
  // shortcut: cuenta recargas del mismo visitante; deduplicar por cookie si ensucia el orden.
  const h = await headers();
  const ua = h.get("user-agent") ?? "";
  const human = /Mozilla/.test(ua) && !/(?<!cu)bot|crawl|spider|slurp|headless|lighthouse|preview|curl|wget|python|facebookexternalhit|whatsapp/i.test(ua);
  if (human && !h.get("next-router-prefetch") && h.get("purpose") !== "prefetch") addClick(product.id);
  const [variants, related, categories] = await Promise.all([getVariants(product), getRelated(product), getCategories()]);
  return (
    <ProductoClient
      product={product}
      category={categories.find((c) => c.slug === product.category)}
      variants={variants}
      related={related}
    />
  );
}
