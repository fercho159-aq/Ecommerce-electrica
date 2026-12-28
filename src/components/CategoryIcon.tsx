import { Lightbulb, Wrench, Zap } from "lucide-react";

// Mismo trazo que lucide (24×24, línea de 2) para que convivan con Lightbulb y Wrench.
const DRAWN: Record<string, React.ReactNode> = {
  // Contacto dúplex
  switch: (
    <>
      <rect x="5" y="1.5" width="14" height="21" rx="2.5" />
      <rect x="8" y="4.5" width="8" height="6" rx="2.5" />
      <rect x="8" y="13.5" width="8" height="6" rx="2.5" />
      <path d="M10.75 6.75v1.5M13.25 6.75v1.5M10.75 15.75v1.5M13.25 15.75v1.5" strokeWidth="1.5" />
    </>
  ),
  // Rollo de cable
  cable: (
    <>
      <circle cx="11" cy="11" r="9" />
      <circle cx="11" cy="11" r="6" />
      <circle cx="11" cy="11" r="3" />
      <path d="M11 20h7a3 3 0 0 1 3 3" />
    </>
  ),
  // Tubo en L con condulet en la esquina
  pipe: (
    <>
      <path d="M4.5 1.5v11M9.5 1.5v11M12.5 15.5h10M12.5 20.5h10" />
      <path d="M3 12.5h8a1.5 1.5 0 0 1 1.5 1.5v8H6a3 3 0 0 1-3-3z" />
      <path d="M6.5 16v2.5" />
    </>
  ),
  // Centro de carga abierto
  shield: (
    <>
      <rect x="9" y="2" width="13" height="20" rx="1.5" />
      <path d="M9 3.5 2 1.5v21l7-2M4.5 11v2" />
      <path d="M15.5 5.5v13M12 7.5h1.5M12 12h1.5M12 16.5h1.5M17.5 7.5H19M17.5 12H19M17.5 16.5H19" />
    </>
  ),
};

/** Ícono de una categoría según `TaxCategory.icon`. */
export default function CategoryIcon({ icon, className }: { icon: string; className?: string }) {
  if (icon === "lightbulb") return <Lightbulb className={className} aria-hidden />;
  if (icon === "wrench") return <Wrench className={className} aria-hidden />;
  if (!DRAWN[icon]) return <Zap className={className} aria-hidden />;
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden>
      {DRAWN[icon]}
    </svg>
  );
}
