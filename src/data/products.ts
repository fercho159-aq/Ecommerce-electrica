import { whatsappUrl } from "@/lib/contact";
import type { CartItem } from "@/store/cart";
import { TAXONOMY } from "@/data/taxonomy";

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
  subcategories?: { slug: string; name: string }[];
}

export const baseCategories: Category[] = TAXONOMY.map((c, i) => ({
  id: String(i + 1), name: c.name, slug: c.slug, description: c.description, icon: c.icon, productCount: 0,
  subcategories: c.subcategories.map((s) => ({ slug: s.slug, name: s.name })),
}));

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
