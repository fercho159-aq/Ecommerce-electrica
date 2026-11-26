"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";

// Solo guarda ids; /favoritos pide los productos a /api/products/by-ids.
interface FavoritesState {
  ids: string[];
  toggle: (id: string) => void;
}

export const useFavorites = create<FavoritesState>()(
  persist(
    (set) => ({
      ids: [],
      toggle: (id) => set((s) => ({ ids: s.ids.includes(id) ? s.ids.filter((i) => i !== id) : [...s.ids, id] })),
    }),
    { name: "esm-favoritos" }
  )
);
