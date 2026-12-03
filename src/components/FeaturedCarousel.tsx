"use client";

import { useRef } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import type { Product } from "@/data/products";
import ProductCard from "@/components/ProductCard";

// 2 visibles en móvil, 3 en tablet, 5 en escritorio; las flechas avanzan una "página".
export default function FeaturedCarousel({ products }: { products: Product[] }) {
  const ref = useRef<HTMLDivElement>(null);
  const go = (dir: number) => ref.current?.scrollBy({ left: dir * ref.current.clientWidth, behavior: "smooth" });
  const arrow = "absolute top-1/2 -translate-y-1/2 z-10 w-10 h-10 rounded-full bg-white shadow-md border border-gray-100 flex items-center justify-center text-dark hover:text-brand";

  const mobileArrow = "w-11 h-11 rounded-full bg-white border border-gray-200 shadow-sm flex items-center justify-center text-dark active:bg-gray-100";

  return (
    <div className="relative">
      <button type="button" aria-label="Anterior" onClick={() => go(-1)} className={`${arrow} -left-3 hidden sm:flex`}><ChevronLeft className="w-5 h-5" /></button>
      <div ref={ref} className="flex gap-4 overflow-x-auto snap-x snap-mandatory scroll-smooth pb-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {products.map((p) => (
          <div key={p.id} className="snap-start shrink-0 min-w-0 basis-[calc((100%-1rem)/2)] sm:basis-[calc((100%-2rem)/3)] lg:basis-[calc((100%-4rem)/5)]">
            <ProductCard product={p} />
          </div>
        ))}
      </div>
      <button type="button" aria-label="Siguiente" onClick={() => go(1)} className={`${arrow} -right-3 hidden sm:flex`}><ChevronRight className="w-5 h-5" /></button>
      {/* Móvil: flechas debajo para no tapar las tarjetas */}
      <div className="flex sm:hidden justify-center gap-3 mt-3">
        <button type="button" aria-label="Anterior" onClick={() => go(-1)} className={mobileArrow}><ChevronLeft className="w-5 h-5" /></button>
        <button type="button" aria-label="Siguiente" onClick={() => go(1)} className={mobileArrow}><ChevronRight className="w-5 h-5" /></button>
      </div>
    </div>
  );
}
