"use client";

import { useRouter } from "next/navigation";
import { ArrowLeft } from "lucide-react";

export default function BackButton() {
  const router = useRouter();
  const onClick = () => {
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
