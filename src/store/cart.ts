"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";
import { productCode, type Product } from "@/data/products";

export interface CartItem {
  id: string;
  name: string;
  price: number;
  quantity: number;
  image: string;
  slug: string;
  brand: string;
  sku: string;
}

interface CartState {
  items: CartItem[];
  isOpen: boolean;
  addItem: (item: Omit<CartItem, "quantity">, quantity?: number) => void;
  removeItem: (id: string) => void;
  updateQuantity: (id: string, quantity: number) => void;
  clearCart: () => void;
  toggleCart: () => void;
  setOpen: (open: boolean) => void;
  totalItems: () => number;
  refresh: () => Promise<void>;
}

let refreshed = false; // una sola vez por carga de página

export const useCart = create<CartState>()(
  persist(
    (set, get) => ({
  items: [],
  isOpen: false,

  addItem: (item, quantity = 1) => {
    set((state) => {
      const existing = state.items.find((i) => i.id === item.id);
      if (existing) {
        return {
          items: state.items.map((i) =>
            i.id === item.id ? { ...i, quantity: i.quantity + quantity } : i
          ),
        };
      }
      return { items: [...state.items, { ...item, quantity }] };
    });
  },

  removeItem: (id) => {
    set((state) => ({ items: state.items.filter((i) => i.id !== id) }));
  },

  updateQuantity: (id, quantity) => {
    if (quantity <= 0) {
      get().removeItem(id);
      return;
    }
    set((state) => ({
      items: state.items.map((i) => (i.id === id ? { ...i, quantity } : i)),
    }));
  },

  clearCart: () => set({ items: [] }),
  toggleCart: () => set((state) => ({ isOpen: !state.isOpen })),
  setOpen: (open) => set({ isOpen: open }),

  totalItems: () => get().items.reduce((sum, i) => sum + i.quantity, 0),

  // Sincroniza el snapshot guardado con el catálogo; quita lo que ya no está activo. Conserva cantidades.
  refresh: async () => {
    if (refreshed || get().items.length === 0) return;
    refreshed = true;
    try {
      const asked = new Set(get().items.slice(0, 200).map((i) => i.id)); // by-ids acepta hasta 200
      const r = await fetch(`/api/products/by-ids?ids=${encodeURIComponent([...asked].join(","))}`);
      if (!r.ok) return;
      const fresh: Product[] = await r.json();
      const byId = new Map(fresh.map((p) => [p.id, p]));
      set((state) => ({
        items: state.items.flatMap((i) => {
          const p = byId.get(i.id);
          if (!p) return asked.has(i.id) ? [] : [i]; // solo quita lo que se pidió y no volvió
          if (p.active === false) return [];
          return [{ ...i, name: p.name, price: p.price, image: p.images[0] || "", slug: p.slug, brand: p.brand, sku: productCode(p) }];
        }),
      }));
    } catch {
      refreshed = false; // sin red: reintenta en la próxima carga
    }
  },
}),
    { name: "esm-cotizacion", partialize: (s) => ({ items: s.items }) }
  )
);
