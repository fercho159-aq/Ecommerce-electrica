"use client";

import { usePathname, useRouter } from "next/navigation";
import { ArrowLeft } from "lucide-react";

type NavEntry = { key: string; url: string | null };
type NavApi = { currentEntry: { index: number } | null; entries(): NavEntry[]; traverseTo(key: string): unknown };

export default function BackButton() {
  const router = useRouter();
  const pathname = usePathname();
  const onClick = () => {
    // En una ficha se vuelve a la última página que no sea otra ficha (listado, favoritos…), con sus filtros y su scroll.
    const nav = (window as unknown as { navigation?: NavApi }).navigation;
    if (pathname.startsWith("/producto/") && nav?.currentEntry) {
      const prev = nav.entries().slice(0, nav.currentEntry.index).reverse()
        .find((e) => e.url && !new URL(e.url).pathname.startsWith("/producto/"));
      if (prev) nav.traverseTo(prev.key);
      else router.push("/productos");
      return;
    }
    // Sin historial previo (entrada directa a la página) no hay a dónde regresar
    if (window.history.length > 1) router.back();
    else router.push("/productos");
  };

  return (
    <button
      type="button"
      onClick={onClick}
      className="inline-flex items-center gap-2 min-h-[44px] px-3 text-sm font-semibold text-navy border border-gray-200 rounded-xl hover:text-brand hover:border-brand transition-colors"
    >
      <ArrowLeft className="w-4 h-4" />
      Regresar
    </button>
  );
}
