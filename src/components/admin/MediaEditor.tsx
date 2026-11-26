"use client";

import { useRef, useState } from "react";
import { ArrowDown, ArrowUp, FileText, Trash2, Upload } from "lucide-react";
import type { Datasheet } from "@/lib/admin-api";
import { uploadFile } from "./upload";

const btn = "inline-flex items-center gap-1.5 px-3 py-1.5 border border-gray-200 rounded-lg text-xs font-medium text-navy hover:bg-gray-50";

export function ImagesEditor({ images, onChange }: { images: string[]; onChange: (v: string[]) => void }) {
  const ref = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  const add = async (files: FileList | null) => {
    if (!files?.length) return;
    setBusy(true);
    setErr("");
    const urls: string[] = [];
    try {
      for (const f of Array.from(files)) urls.push(await uploadFile(f, "image"));
    } catch (e) {
      setErr((e as Error).message);
    }
    onChange([...images, ...urls]);
    setBusy(false);
    if (ref.current) ref.current.value = "";
  };
  const move = (i: number, d: number) => {
    const a = [...images];
    [a[i], a[i + d]] = [a[i + d], a[i]];
    onChange(a);
  };

  return (
    <div>
      <div className="grid grid-cols-3 gap-2">
        {images.map((u, i) => (
          <div key={u + i} className="border border-gray-200 rounded-lg p-1.5 bg-white">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={u} alt="" className="w-full h-20 object-contain" />
            <div className="flex items-center justify-between mt-1">
              <span className="text-[10px] text-gray-500">{i === 0 ? "Principal" : `#${i + 1}`}</span>
              <span className="flex">
                <button type="button" disabled={i === 0} onClick={() => move(i, -1)} className="p-1 text-gray-500 disabled:opacity-30" aria-label="Subir"><ArrowUp className="w-3.5 h-3.5" /></button>
                <button type="button" disabled={i === images.length - 1} onClick={() => move(i, 1)} className="p-1 text-gray-500 disabled:opacity-30" aria-label="Bajar"><ArrowDown className="w-3.5 h-3.5" /></button>
                <button type="button" onClick={() => onChange(images.filter((_, n) => n !== i))} className="p-1 text-gray-500 hover:text-brand" aria-label="Quitar"><Trash2 className="w-3.5 h-3.5" /></button>
              </span>
            </div>
          </div>
        ))}
      </div>
      <input ref={ref} type="file" accept="image/*" multiple hidden onChange={(e) => add(e.target.files)} />
      <button type="button" disabled={busy} onClick={() => ref.current?.click()} className={`${btn} mt-2`}>
        <Upload className="w-3.5 h-3.5" /> {busy ? "Subiendo..." : "Subir imágenes"}
      </button>
      {err && <p className="text-xs text-brand mt-1">{err}</p>}
    </div>
  );
}

export function DatasheetsEditor({ items, onChange }: { items: Datasheet[]; onChange: (v: Datasheet[]) => void }) {
  const ref = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  const add = async (f?: File) => {
    if (!f) return;
    setBusy(true);
    setErr("");
    try {
      const url = await uploadFile(f, "pdf");
      onChange([...items, { label: f.name.replace(/\.pdf$/i, ""), url }]);
    } catch (e) {
      setErr((e as Error).message);
    }
    setBusy(false);
    if (ref.current) ref.current.value = "";
  };

  return (
    <div className="space-y-1.5">
      {items.map((d, i) => (
        <div key={d.url + i} className="flex items-center gap-1.5">
          <FileText className="w-4 h-4 text-gray-400 shrink-0" />
          <input
            value={d.label}
            onChange={(e) => onChange(items.map((x, n) => (n === i ? { ...x, label: e.target.value } : x)))}
            placeholder="Etiqueta (ej. Ficha técnica)"
            className="flex-1 min-w-0 px-2.5 py-1.5 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-brand"
          />
          <a href={d.url} target="_blank" rel="noreferrer" className="text-xs text-navy hover:underline">Ver</a>
          <button type="button" onClick={() => onChange(items.filter((_, n) => n !== i))} className="p-1.5 text-gray-400 hover:text-brand" aria-label="Quitar"><Trash2 className="w-4 h-4" /></button>
        </div>
      ))}
      <input ref={ref} type="file" accept="application/pdf" hidden onChange={(e) => add(e.target.files?.[0])} />
      <button type="button" disabled={busy} onClick={() => ref.current?.click()} className={btn}>
        <Upload className="w-3.5 h-3.5" /> {busy ? "Subiendo..." : "Subir PDF"}
      </button>
      {err && <p className="text-xs text-brand">{err}</p>}
    </div>
  );
}
