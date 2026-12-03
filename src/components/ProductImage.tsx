"use client";

import { useEffect, useRef, useState } from "react";
import { Zap } from "lucide-react";

interface Props {
  src?: string;
  alt: string;
  className?: string;
  fallbackClassName?: string;
}

/** Imagen de producto; si no hay o no carga, muestra el ícono genérico. */
export default function ProductImage({ src, alt, className, fallbackClassName }: Props) {
  const [failed, setFailed] = useState(false);
  const ref = useRef<HTMLImageElement>(null);
  // Si falló antes de hidratar, onError ya no se dispara: revisar al montar.
  useEffect(() => {
    const img = ref.current;
    if (img?.complete && img.naturalWidth === 0 && img.currentSrc) setFailed(true);
  }, [src]);

  if (!src || failed) {
    return <Zap className={fallbackClassName} />;
  }
  return <img ref={ref} src={src} alt={alt} loading="lazy" className={className} onError={() => setFailed(true)} />;
}
