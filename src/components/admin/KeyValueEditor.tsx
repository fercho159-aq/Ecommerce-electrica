"use client";

import { Plus, X } from "lucide-react";

// Pares clave/valor editables; se guardan como array para permitir claves vacías mientras se escribe.
export type Pair = [string, string];

export const toPairs = (o: Record<string, string> | undefined): Pair[] => Object.entries(o ?? {});
export const fromPairs = (p: Pair[]): Record<string, string> =>
  Object.fromEntries(p.filter(([k]) => k.trim()).map(([k, v]) => [k.trim(), v]));

export default function KeyValueEditor({ pairs, onChange, keyHint }: { pairs: Pair[]; onChange: (p: Pair[]) => void; keyHint: string }) {
  const set = (i: number, j: 0 | 1, v: string) => onChange(pairs.map((p, n) => (n === i ? (j ? [p[0], v] : [v, p[1]]) : p)));
  const input = "px-2.5 py-1.5 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-brand min-w-0";
  return (
    <div className="space-y-1.5">
      {pairs.map(([k, v], i) => (
        <div key={i} className="flex gap-1.5">
          <input value={k} onChange={(e) => set(i, 0, e.target.value)} placeholder={keyHint} className={`${input} w-2/5`} />
          <input value={v} onChange={(e) => set(i, 1, e.target.value)} placeholder="Valor" className={`${input} flex-1`} />
          <button type="button" onClick={() => onChange(pairs.filter((_, n) => n !== i))} className="p-1.5 text-gray-400 hover:text-brand" aria-label="Quitar">
            <X className="w-4 h-4" />
          </button>
        </div>
      ))}
      <button type="button" onClick={() => onChange([...pairs, ["", ""]])} className="text-xs font-medium text-navy hover:underline inline-flex items-center gap-1">
        <Plus className="w-3.5 h-3.5" /> Agregar
      </button>
    </div>
  );
}
