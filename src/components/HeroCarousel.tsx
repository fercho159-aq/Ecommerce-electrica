"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import type { Banner } from "@/lib/admin-api";

const INTERVAL = 5000;

function Slide({ b, first }: { b: Banner; first: boolean }) {
  // Aspecto fijo (evita saltos de layout); cuadrado en celular solo si hay imagen móvil.
  const ratio = b.imageMobile ? "aspect-[1920/450] max-[640px]:aspect-square" : "aspect-[1920/450]";
  const pic = (
    <picture>
      {b.imageMobile && <source media="(max-width: 640px)" srcSet={b.imageMobile} />}
      <img src={b.image} alt={b.title} loading={first ? "eager" : "lazy"} fetchPriority={first ? "high" : "auto"} className={`block w-full h-full object-cover ${ratio}`} />
    </picture>
  );
  if (!b.href) return pic;
  return b.href.startsWith("/")
    ? <Link href={b.href}>{pic}</Link>
    : <a href={b.href} target="_blank" rel="noopener noreferrer">{pic}</a>;
}

export default function HeroCarousel({ banners }: { banners: Banner[] }) {
  const ref = useRef<HTMLDivElement>(null);
  const [cur, setCur] = useState(0);
  const [paused, setPaused] = useState(false);
  const n = banners.length;

  // scrollTo sobre el contenedor: scrollIntoView movería también la página.
  const go = useCallback((i: number) => {
    const el = ref.current;
    if (el) el.scrollTo({ left: ((i % n) + n) % n * el.clientWidth, behavior: "smooth" });
  }, [n]);

  useEffect(() => {
    if (n < 2 || paused || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const t = setInterval(() => go(cur + 1), INTERVAL);
    return () => clearInterval(t);
  }, [n, paused, cur, go]);

  if (!n) return null;
  const arrow = "absolute top-1/2 -translate-y-1/2 z-10 w-10 h-10 rounded-full bg-white/90 shadow-md flex items-center justify-center text-dark hover:text-brand";

  return (
    <section
      aria-roledescription="carrusel" aria-label="Promociones" className="relative w-full"
      onMouseEnter={() => setPaused(true)} onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)} onBlur={() => setPaused(false)}
    >
      <div
        ref={ref}
        onScroll={(e) => { const el = e.currentTarget; setCur(Math.round(el.scrollLeft / el.clientWidth)); }}
        className="flex overflow-x-auto snap-x snap-mandatory [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {banners.map((b, i) => (
          <div key={b.id} role="group" aria-roledescription="diapositiva" aria-label={`${i + 1} de ${n}`} aria-hidden={i !== cur} inert={i !== cur} className="snap-start shrink-0 w-full">
            <Slide b={b} first={i === 0} />
          </div>
        ))}
      </div>
      {n > 1 && (
        <>
          <button type="button" aria-label="Anterior" onClick={() => go(cur - 1)} className={`${arrow} left-3`}><ChevronLeft className="w-5 h-5" /></button>
          <button type="button" aria-label="Siguiente" onClick={() => go(cur + 1)} className={`${arrow} right-3`}><ChevronRight className="w-5 h-5" /></button>
          <div className="absolute bottom-3 inset-x-0 flex justify-center gap-2">
            {banners.map((b, i) => (
              <button key={b.id} type="button" aria-label={`Ir a la diapositiva ${i + 1}`} aria-current={i === cur} onClick={() => go(i)}
                className={`w-2.5 h-2.5 rounded-full border border-white/80 ${i === cur ? "bg-white" : "bg-white/40"}`} />
            ))}
          </div>
        </>
      )}
    </section>
  );
}
