"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Heart } from "lucide-react";
import ProductCard from "@/components/ProductCard";
import { useFavorites } from "@/store/favorites";
import type { Product } from "@/data/products";

export default function FavoritosPage() {
  const ids = useFavorites((f) => f.ids);
  const [products, setProducts] = useState<Product[] | null>(null);
  const key = ids.join(",");

  useEffect(() => {
    if (!key) return setProducts([]);
    fetch(`/api/products/by-ids?ids=${encodeURIComponent(key)}`)
      .then((r) => r.json())
      .then(setProducts)
      .catch(() => setProducts([]));
  }, [key]);

  // al quitar un favorito desaparece al instante, sin esperar al fetch
  const shown = (products ?? []).filter((p) => ids.includes(p.id));

  return (
    <div className="max-w-7xl mx-auto px-4 py-6">
      <h1 className="text-3xl font-bold text-dark mb-6">Favoritos</h1>
      {products === null ? (
        <p className="text-gray-400 text-sm">Cargando…</p>
      ) : shown.length === 0 ? (
        <div className="text-center py-16 text-gray-400">
          <Heart className="w-12 h-12 mx-auto mb-3 opacity-30" />
          <p className="text-sm">Aún no tienes favoritos</p>
          <Link href="/productos" className="inline-block mt-3 text-sm font-medium text-brand hover:underline">Ver productos</Link>
        </div>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
          {shown.map((p) => <ProductCard key={p.id} product={p} />)}
        </div>
      )}
    </div>
  );
}
