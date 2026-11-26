import { whatsappUrl } from "@/lib/contact";
import type { CartItem } from "@/store/cart";

export interface Product {
  id: string;
  name: string;
  slug: string;
  description: string;
  price: number;
  comparePrice?: number;
  category: string;
  subcategory: string;
  brand: string;
  /** SKU interno de Eléctrica San Miguel; null mientras no lo asignen. */
  sku: string | null;
  /** Código / modelo del fabricante. */
  model: string;
  stock: number;
  images: string[];
  specs: Record<string, string>;
  featured?: boolean;
  isNew?: boolean;
  /** Sin precio de lista: se vende por cotización (WhatsApp), no por carrito. */
  quoteOnly?: boolean;
  /** Productos que son el mismo artículo en otro color/acabado. */
  variantGroup?: string;
  variantLabel?: string;
  longDescription: string;
  status: ProductStatus;
  active: boolean;
  datasheets: Datasheet[];
  sortOrder: number;
  /** Atributos normalizados para filtros (claves = `attr` de src/data/taxonomy.ts). */
  attrs: Record<string, string>;
}

export type ProductStatus = "linea" | "pedido" | "descontinuado";
export interface Datasheet { label: string; url: string }

/** Código para mostrar/cotizar: nuestro SKU o, si falta, el modelo. */
export const productCode = (p: Pick<Product, "sku" | "model">) => p.sku || p.model;

export interface Category {
  id: string;
  name: string;
  slug: string;
  description: string;
  icon: string;
  productCount: number;
}

export const baseCategories: Category[] = [
  { id: "1", name: "Cables y Conductores", slug: "cables-conductores", description: "Cables THW, THHW, uso rudo, multiconductores y más", icon: "cable", productCount: 8 },
  { id: "2", name: "Iluminación", slug: "iluminacion", description: "LED, paneles, reflectores, luminarias industriales", icon: "lightbulb", productCount: 7 },
  { id: "3", name: "Canalización", slug: "canalizacion", description: "Tubería conduit, charolas, canaletas y ductos", icon: "pipe", productCount: 5 },
  { id: "4", name: "Interruptores y Contactos", slug: "interruptores-contactos", description: "Apagadores, contactos, placas decorativas", icon: "switch", productCount: 6 },
  { id: "5", name: "Tableros y Protección", slug: "tableros-proteccion", description: "Centros de carga, interruptores termomagnéticos, fusibles", icon: "shield", productCount: 7 },
  { id: "6", name: "Herramientas", slug: "herramientas", description: "Pinzas, desarmadores, multímetros, cintas", icon: "wrench", productCount: 7 },
];

export function getQuoteUrl(product: Product, quantity = 1): string {
  const text = `Hola, quiero cotizar ${quantity} pza de: ${product.name} (${product.brand}, ${product.sku ? `SKU ${product.sku} · ` : ""}Modelo ${product.model})`;
  return whatsappUrl(text);
}

export function cartQuoteText(items: CartItem[]): string {
  return (
    "Hola, deseo cotizar los siguientes productos:\n\n" +
    items.map((i) => `*${i.quantity} pza — ${i.name}*\nMarca: ${i.brand} · SKU: ${i.sku}\n`).join("\n")
  );
}

export function getCartQuoteUrl(items: CartItem[]): string {
  return whatsappUrl(cartQuoteText(items));
}

export function formatPrice(price: number): string {
  return new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' }).format(price);
}
