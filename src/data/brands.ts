// Claves = nombre exacto de la marca en la BD (Product.brand)
const BRAND_LOGOS: Record<string, string> = {
  Tecnolite: "/marcas/tecnolite.png",
  Simon: "/marcas/simon.png",
  Leviton: "/marcas/leviton.svg",
  Condumex: "/marcas/condumex.svg",
  Philips: "/marcas/philips.svg",
  "Klein Tools": "/marcas/klein-tools.png",
  "3M": "/marcas/3m.svg",
  Bticino: "/marcas/bticino.webp",
  "Crouse Hinds": "/marcas/crouse-hinds.webp",
  Schneider: "/marcas/schneider.webp",
  "Square D": "/marcas/square-d.webp",
  Kobrex: "/marcas/kobrex.webp",
  "Cooper Wiring Devices": "/marcas/arrow-hart.webp",
};

// Submarcas que se venden bajo la marca principal; la original queda en attrs.submarca, donde el buscador la encuentra.
const SUBBRANDS: Record<string, string> = { "square d": "Square D", squared: "Square D", telemecanique: "Telemecanique" };

/** "Square D" → { brand: "Schneider", submarca: "Square D" }; cualquier otra marca queda igual. */
export function canonicalBrand(brand: string): { brand: string; submarca?: string } {
  const submarca = SUBBRANDS[brand.trim().toLowerCase()];
  if (submarca) return { brand: "Schneider", submarca };
  return { brand: brand.trim().toLowerCase() === "schneider electric" ? "Schneider" : brand };
}

export const brandLogo = (brand: string): string | undefined => BRAND_LOGOS[brand];

export const HOME_BRANDS: { name: string; brand: string; logo: string }[] = [
  { name: "Tecnolite", brand: "Tecnolite", logo: "/marcas/tecnolite.png" },
  { name: "Simon", brand: "Simon", logo: "/marcas/simon.png" },
  { name: "Bticino", brand: "Bticino", logo: "/marcas/bticino.webp" },
  { name: "Crouse Hinds", brand: "Crouse Hinds", logo: "/marcas/crouse-hinds.webp" },
  { name: "Schneider", brand: "Schneider", logo: "/marcas/schneider.webp" },
  { name: "Arrow Hart", brand: "Cooper Wiring Devices", logo: "/marcas/arrow-hart.webp" },
  { name: "Leviton", brand: "Leviton", logo: "/marcas/leviton.svg" },
  { name: "Condumex", brand: "Condumex", logo: "/marcas/condumex.svg" },
  { name: "Philips", brand: "Philips", logo: "/marcas/philips.svg" },
  { name: "Kobrex", brand: "Kobrex", logo: "/marcas/kobrex.webp" },
  { name: "Klein Tools", brand: "Klein Tools", logo: "/marcas/klein-tools.png" },
  { name: "3M", brand: "3M", logo: "/marcas/3m.svg" },
];
