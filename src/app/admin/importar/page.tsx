"use client";

import { useRef, useState } from "react";
import { Download, FileSpreadsheet, Images } from "lucide-react";
import type { ApiError, ImportReport, ProductListResponse } from "@/lib/admin-api";
import { uploadFile } from "@/components/admin/upload";
import { parseImageName } from "@/lib/excel-import";

const dl = "inline-flex items-center gap-2 px-4 py-2 border border-gray-200 bg-white rounded-xl text-sm font-medium text-navy hover:bg-gray-50";

export default function AdminImportPage() {
  const ref = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [report, setReport] = useState<ImportReport | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  // f explícito: al elegir archivo, el estado `file` todavía es el anterior.
  const send = async (apply: boolean, f = file) => {
    if (!f) return;
    if (apply && report?.eliminar && !window.confirm(`Se borrarán para siempre ${report.eliminar} producto(s). ¿Aplicar?`)) return;
    setBusy(true);
    setError("");
    const fd = new FormData();
    fd.append("file", f);
    const res = await fetch(`/api/admin/importar${apply ? "?apply=1" : ""}`, { method: "POST", body: fd }).catch(() => null);
    const data = await res?.json().catch(() => null);
    setBusy(false);
    if (res?.ok) setReport(data);
    else setError((data as ApiError | null)?.error ?? "Sin conexión. Intenta de nuevo.");
  };

  const pick = (f?: File) => {
    setFile(f ?? null);
    setReport(null);
    if (f) send(false, f);
  };

  return (
    <div className="max-w-3xl space-y-6">
      <h1 className="text-lg font-bold text-navy">Importar Excel</h1>

      <div className="bg-white border border-gray-200 rounded-2xl p-5 space-y-3 text-sm text-gray-600">
        <ul className="list-disc pl-5 space-y-1">
          <li>La llave de cada fila es el <b>SKU</b> o, si no tiene, el <b>modelo</b>: si existe se actualiza, si no se crea.</li>
          <li>Las celdas vacías no se tocan: solo cambia lo que llenes.</li>
          <li>Con <b>activo = no</b> el producto se desactiva (no se borra).</li>
          <li>Con <b>eliminar = si</b> se borra para siempre (solo administradores).</li>
          <li>La columna <b>filtros</b> alimenta los filtros de la tienda; <b>specs</b>, la tabla de especificaciones.</li>
          <li>El Excel trae las hojas de instrucciones, guía por categoría y ejemplos; solo se importa la hoja &quot;Productos&quot;.</li>
          <li>Primero verás una vista previa; nada se guarda hasta pulsar &quot;Aplicar&quot;.</li>
        </ul>
        <div className="flex flex-wrap gap-2 pt-1">
          <a href="/api/admin/plantilla" className={dl}><Download className="w-4 h-4" /> Plantilla vacía</a>
          <a href="/api/admin/plantilla?export=1" className={dl}><Download className="w-4 h-4" /> Exportar todo</a>
        </div>
      </div>

      <div className="bg-white border border-gray-200 rounded-2xl p-5 space-y-4">
        <input ref={ref} type="file" accept=".xlsx" hidden onChange={(e) => { pick(e.target.files?.[0]); e.target.value = ""; }} />
        <button onClick={() => ref.current?.click()} className={dl}>
          <FileSpreadsheet className="w-4 h-4" /> {file ? file.name : "Elegir archivo .xlsx"}
        </button>
        {busy && <p className="text-sm text-gray-500">Procesando...</p>}
        {error && <p className="text-sm text-brand">{error}</p>}

        {report && (
          <div className="space-y-3">
            <h2 className="text-sm font-semibold text-navy">{report.aplicado ? "Importación aplicada" : "Vista previa (aún no se guardó nada)"}</h2>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-center">
              {([["Crear", report.crear], ["Actualizar", report.actualizar], ["Desactivar", report.desactivar], ["Eliminar", report.eliminar]] as const).map(([l, n]) => (
                <div key={l} className="bg-gray-50 rounded-xl p-3">
                  <div className="text-2xl font-bold text-navy">{n}</div>
                  <div className="text-xs text-gray-500">{l}</div>
                </div>
              ))}
            </div>
            {report.errores.length > 0 && (
              <div className="border border-red-100 rounded-xl overflow-hidden">
                <div className="bg-red-50 text-brand text-xs font-medium px-3 py-2">{report.errores.length} fila(s) con errores (se omiten)</div>
                <table className="w-full text-sm">
                  <tbody>
                    {report.errores.map((e, i) => (
                      <tr key={i} className="border-t border-red-50"><td className="px-3 py-1.5 w-20 text-gray-500">Fila {e.fila}</td><td className="px-3 py-1.5">{e.mensaje}</td></tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            {!report.aplicado && (
              <button disabled={busy || report.crear + report.actualizar + report.desactivar + report.eliminar === 0} onClick={() => send(true)} className="px-5 py-2 bg-brand text-white rounded-xl text-sm font-medium hover:bg-brand-dark disabled:opacity-50">
                Aplicar
              </button>
            )}
          </div>
        )}
      </div>

      <BulkImages />
    </div>
  );
}

/** SKU exacto; la búsqueda también trae coincidencias parciales, por eso se recorren las páginas. */
async function findBySku(sku: string) {
  for (let page = 1; ; page++) {
    const res = await fetch(`/api/admin/products?q=${encodeURIComponent(sku)}&pageSize=200&page=${page}`).catch(() => null);
    if (!res?.ok) throw new Error("No se pudo consultar el producto (revisa la conexión o tu sesión)");
    const { items, total } = (await res.json()) as ProductListResponse;
    const hit = items.find((p) => p.sku === sku);
    if (hit || page * 200 >= total) return hit;
  }
}

function BulkImages() {
  const ref = useRef<HTMLInputElement>(null);
  const [replace, setReplace] = useState(false);
  const [progress, setProgress] = useState("");
  const [results, setResults] = useState<{ name: string; error?: string }[]>([]);
  const [busy, setBusy] = useState(false);

  const run = async (files: File[]) => {
    if (!files.length) return;
    setBusy(true);
    setResults([]);
    const groups = new Map<string, { file: File; orden: number }[]>();
    for (const file of files) {
      const { sku, orden } = parseImageName(file.name);
      groups.set(sku, [...(groups.get(sku) ?? []), { file, orden }]);
    }
    let n = 0;
    for (const [sku, group] of groups) {
      setProgress(`Subiendo ${++n} de ${groups.size}: ${sku}`);
      group.sort((a, b) => a.orden - b.orden);
      let error: string | undefined;
      try {
        const product = await findBySku(sku);
        if (!product) throw new Error(`No existe un producto con SKU "${sku}"`);
        const urls: string[] = [];
        for (const { file } of group) urls.push(await uploadFile(file, "image"));
        const res = await fetch(`/api/admin/products/${encodeURIComponent(product.id)}`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ images: replace ? urls : [...product.images, ...urls] }),
        }).catch(() => null);
        if (!res?.ok) throw new Error(((await res?.json().catch(() => null)) as ApiError | null)?.error ?? "No se pudo guardar el producto");
      } catch (e) {
        error = (e as Error).message;
      }
      // Si una foto del SKU falla no se guarda ninguna: así "reemplazar" no deja el producto incompleto.
      setResults((r) => [...r, ...group.map(({ file }) => ({ name: file.name, error }))]);
    }
    setProgress("");
    setBusy(false);
  };

  const failed = results.filter((r) => r.error).length;
  return (
    <div className="bg-white border border-gray-200 rounded-2xl p-5 space-y-3 text-sm text-gray-600">
      <h2 className="text-sm font-semibold text-navy">Subir imágenes en lote</h2>
      <p>Nombra cada archivo con el SKU (<b>3672.jpg</b>). Para más fotos agrega _2, _3 (<b>3672_2.jpg</b>). JPG, PNG o WEBP de hasta 8 MB.</p>
      <label className="flex items-center gap-2">
        <input type="checkbox" checked={replace} disabled={busy} onChange={(e) => setReplace(e.target.checked)} />
        Reemplazar las fotos actuales
      </label>
      <input ref={ref} type="file" accept="image/jpeg,image/png,image/webp" multiple hidden onChange={(e) => { run(Array.from(e.target.files ?? [])); e.target.value = ""; }} />
      <button disabled={busy} onClick={() => ref.current?.click()} className={`${dl} disabled:opacity-50`}>
        <Images className="w-4 h-4" /> Elegir imágenes
      </button>
      <p aria-live="polite">{progress || (results.length > 0 && `Listo: ${results.length - failed} bien, ${failed} con error.`)}</p>
      {results.length > 0 && (
        <ul className="max-h-72 overflow-auto space-y-1">
          {results.map((r, i) => (
            <li key={i} className={r.error ? "text-brand" : ""}>{r.name}: {r.error ?? "bien"}</li>
          ))}
        </ul>
      )}
    </div>
  );
}
