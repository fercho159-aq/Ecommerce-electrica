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
  "Square D": "/marcas/square-d-chico.webp",
  Kobrex: "/marcas/kobrex.webp",
  "Cooper Wiring Devices": "/marcas/arrow-hart.webp",
};

export const brandLogo = (brand: string): string | undefined => BRAND_LOGOS[brand];

export const HOME_BRANDS: { name: string; brand: string; logo: string }[] = [
  { name: "Tecnolite", brand: "Tecnolite", logo: "/marcas/tecnolite.png" },
  { name: "Simon", brand: "Simon", logo: "/marcas/simon.png" },
  { name: "Bticino", brand: "Bticino", logo: "/marcas/bticino.webp" },
  { name: "Crouse Hinds", brand: "Crouse Hinds", logo: "/marcas/crouse-hinds.webp" },
  { name: "Square D", brand: "Square D", logo: "/marcas/square-d.webp" },
  { name: "Arrow Hart", brand: "Cooper Wiring Devices", logo: "/marcas/arrow-hart.webp" },
  { name: "Leviton", brand: "Leviton", logo: "/marcas/leviton.svg" },
  { name: "Condumex", brand: "Condumex", logo: "/marcas/condumex.svg" },
  { name: "Philips", brand: "Philips", logo: "/marcas/philips.svg" },
  { name: "Kobrex", brand: "Kobrex", logo: "/marcas/kobrex.webp" },
  { name: "Klein Tools", brand: "Klein Tools", logo: "/marcas/klein-tools.png" },
  { name: "3M", brand: "3M", logo: "/marcas/3m.svg" },
];
