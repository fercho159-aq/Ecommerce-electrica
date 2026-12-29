"use client";

import { useRef, useState } from "react";
import { Download, FileSpreadsheet, FileText, Images } from "lucide-react";
import type { ApiError, ImportReport, ImportSheets, ProductListResponse } from "@/lib/admin-api";
import { uploadFile } from "@/components/admin/upload";
import { appendDatasheets, duplicatePosition, parseImageName, replaceByPosition } from "@/lib/excel-import";

const ACCIONES = { crear: "Crear", actualizar: "Actualizar", desactivar: "Desactivar", eliminar: "Eliminar" };
const dl = "inline-flex items-center gap-2 px-4 py-2 border border-gray-200 bg-white rounded-xl text-sm font-medium text-navy hover:bg-gray-50";

export default function AdminImportPage() {
  const ref = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [report, setReport] = useState<ImportReport | null>(null);
  const [sheets, setSheets] = useState<ImportSheets | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  // f y hoja explícitos: al elegirlos, el estado todavía es el anterior.
  const send = async (apply: boolean, f: File | null, hoja?: string) => {
    if (!f) return;
    if (apply && report?.eliminar && !window.confirm(`Se borrarán para siempre ${report.eliminar} producto(s). ¿Aplicar?`)) return;
    setBusy(true);
    setError("");
    const fd = new FormData();
    fd.append("file", f);
    if (hoja !== undefined) fd.append("hoja", hoja);
    const res = await fetch(`/api/admin/importar${apply ? "?apply=1" : ""}`, { method: "POST", body: fd }).catch(() => null);
    const data = await res?.json().catch(() => null);
    setBusy(false);
    if (data?.hojas) setSheets({ hoja: data.hoja, hojas: data.hojas });
    if (res?.ok) setReport(data);
    else setError((data as ApiError | null)?.error ?? "Sin conexión. Intenta de nuevo.");
  };

  const pick = (f?: File) => {
    if (!f) return;
    setFile(f);
    setReport(null);
    setSheets(null);
    send(false, f);
  };
  const pickSheet = (hoja: string) => {
    setSheets((s) => s && { ...s, hoja });
    setReport(null);
    send(false, file, hoja);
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
          <li>El Excel trae las hojas de instrucciones, guía por categoría y ejemplos; se importa la hoja &quot;Productos&quot;. Si tu archivo trae varias hojas, elige cuál importar.</li>
          <li>Primero verás una vista previa; nada se guarda hasta pulsar &quot;Aplicar&quot;.</li>
        </ul>
        <div className="flex flex-wrap gap-2 pt-1">
          <a href="/api/admin/plantilla" className={dl}><Download className="w-4 h-4" /> Plantilla vacía</a>
          <a href="/api/admin/plantilla?export=1" className={dl}><Download className="w-4 h-4" /> Exportar todo</a>
        </div>
      </div>

      <div className="bg-white border border-gray-200 rounded-2xl p-5 space-y-4">
        <input ref={ref} type="file" accept=".xlsx" hidden onChange={(e) => { pick(e.target.files?.[0]); e.target.value = ""; }} />
        <button disabled={busy} onClick={() => ref.current?.click()} className={`${dl} disabled:opacity-50`}>
          <FileSpreadsheet className="w-4 h-4" /> {file ? file.name : "Elegir archivo .xlsx"}
        </button>
        {sheets && sheets.hojas.length > 1 && (
          <label className="flex flex-wrap items-center gap-2 text-sm text-gray-600">
            Hoja a importar
            <select value={sheets.hoja} disabled={busy} onChange={(e) => pickSheet(e.target.value)} className="px-3 py-2 border border-gray-200 bg-white rounded-xl text-sm text-navy max-w-full">
              {sheets.hojas.map((h) => <option key={h}>{h}</option>)}
            </select>
          </label>
        )}
        {busy && <p className="text-sm text-gray-500">Procesando...</p>}
        {error && <p className="text-sm text-brand">{error}</p>}

        {report && (
          <div className="space-y-3">
            <h2 className="text-sm font-semibold text-navy">{report.aplicado ? "Importación aplicada" : "Vista previa (aún no se guardó nada)"}</h2>
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 text-center">
              {([["Crear", report.crear], ["Actualizar", report.actualizar], ["Desactivar", report.desactivar], ["Eliminar", report.eliminar], ["Sin cambios", report.sinCambios]] as const).map(([l, n]) => (
                <div key={l} className="bg-gray-50 rounded-xl p-3">
                  <div className="text-2xl font-bold text-navy">{n}</div>
                  <div className="text-xs text-gray-500">{l}</div>
                </div>
              ))}
            </div>
            {report.ignoradas.length > 0 && (
              <p className="text-xs text-gray-600 bg-gray-50 rounded-xl px-3 py-2 break-words"><b>Columnas que no se importan</b> (no son de la plantilla): {report.ignoradas.join(", ")}</p>
            )}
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
            {report.avisos.length > 0 && (
              <div className="border border-gray-200 rounded-xl overflow-hidden">
                <div className="bg-gray-50 text-navy text-xs font-medium px-3 py-2">{report.avisos.length} aviso(s): lo demás de la fila sí se importa</div>
                <ul className="max-h-60 overflow-auto text-sm">
                  {report.avisos.map((e, i) => <li key={i} className="border-t border-gray-100 px-3 py-1.5"><span className="text-gray-500">Fila {e.fila} · </span>{e.mensaje}</li>)}
                </ul>
              </div>
            )}
            {!!report.detalle?.length && (
              <div className="border border-gray-200 rounded-xl overflow-hidden">
                <div className="bg-gray-50 text-navy text-xs font-medium px-3 py-2">
                  Detalle de lo que cambiará{!!report.omitidos && `: se muestran ${report.detalle.length} artículos; ${report.omitidos} más no se muestran (los conteos de arriba sí los incluyen)`}
                </div>
                <ul className="max-h-96 overflow-auto text-sm">
                  {report.detalle.map((d) => (
                    <li key={d.fila} className="border-t border-gray-100 px-3 py-2 space-y-1">
                      <p className="break-words">
                        <span className="text-gray-500">Fila {d.fila} · </span>
                        <b className={d.accion === "eliminar" || d.accion === "desactivar" ? "text-brand" : "text-navy"}>{ACCIONES[d.accion]}</b>
                        {" · "}{d.sku ? `SKU ${d.sku}` : `Modelo ${d.modelo}`}{d.nombre && ` · ${d.nombre}`}
                      </p>
                      {d.cambios.map((c) => (
                        <div key={c.campo} className="pl-3 text-xs text-gray-600 break-all max-h-24 overflow-auto">
                          <b>{c.campo}:</b> <span className="text-gray-400 line-through">{c.antes || "(vacío)"}</span> → {c.despues || "(vacío)"}
                        </div>
                      ))}
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {!report.aplicado && (
              <button disabled={busy || report.crear + report.actualizar + report.desactivar + report.eliminar === 0} onClick={() => send(true, file, report.hoja)} className="px-5 py-2 bg-brand text-white rounded-xl text-sm font-medium hover:bg-brand-dark disabled:opacity-50">
                Aplicar
              </button>
            )}
          </div>
        )}
      </div>

      <BulkUpload kind="image" />
      <BulkUpload kind="pdf" />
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

const BULK = {
  image: {
    title: "Subir imágenes en lote", ext: "jpg", more: "Para más fotos", limits: "JPG, PNG o WEBP de hasta 8 MB.",
    replace: "Reemplazar la foto del mismo número (3672_2 cambia solo la segunda; sin marcar, se agregan al final)", pick: "Elegir imágenes", accept: "image/jpeg,image/png,image/webp", Icon: Images,
  },
  pdf: {
    title: "Subir fichas en lote", ext: "pdf", more: "Para más fichas", limits: "PDF de hasta 30 MB.",
    replace: "Reemplazar la ficha del mismo número (3672_2 cambia solo la segunda; sin marcar, se agregan al final)", pick: "Elegir fichas", accept: "application/pdf", Icon: FileText,
  },
};

function BulkUpload({ kind }: { kind: "image" | "pdf" }) {
  const t = BULK[kind];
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
        const dup = replace ? duplicatePosition(group) : undefined;
        if (dup !== undefined) throw new Error(`Hay dos archivos con el número ${dup} para el SKU "${sku}" (p. ej. ${sku} y ${sku}_1); deja solo uno`);
        const files: { orden: number; url: string }[] = [];
        for (const { file, orden } of group) files.push({ orden, url: await uploadFile(file, kind) });
        const urls = files.map((f) => f.url);
        const res = await fetch(`/api/admin/products/${encodeURIComponent(product.id)}`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(kind === "image"
            ? { images: replace ? replaceByPosition(product.images, files, (_, url) => url, (list, url) => [...list, url]) : [...product.images, ...urls] }
            : { datasheets: replace
              ? replaceByPosition(product.datasheets, files, (d, url) => ({ ...d, url }), (list, url) => appendDatasheets(list, [url]))
              : appendDatasheets(product.datasheets, urls) }),
        }).catch(() => null);
        if (!res?.ok) throw new Error(((await res?.json().catch(() => null)) as ApiError | null)?.error ?? "No se pudo guardar el producto");
      } catch (e) {
        error = (e as Error).message;
      }
      // Si un archivo del SKU falla no se guarda ninguno: así "reemplazar" no deja el producto incompleto.
      setResults((r) => [...r, ...group.map(({ file }) => ({ name: file.name, error }))]);
    }
    setProgress("");
    setBusy(false);
  };

  const failed = results.filter((r) => r.error).length;
  return (
    <div className="bg-white border border-gray-200 rounded-2xl p-5 space-y-3 text-sm text-gray-600">
      <h2 className="text-sm font-semibold text-navy">{t.title}</h2>
      <p>Nombra cada archivo con el SKU (<b>3672.{t.ext}</b>). {t.more} agrega _2, _3 (<b>3672_2.{t.ext}</b>). {t.limits}</p>
      <label className="flex items-center gap-2">
        <input type="checkbox" checked={replace} disabled={busy} onChange={(e) => setReplace(e.target.checked)} />
        {t.replace}
      </label>
      <input ref={ref} type="file" accept={t.accept} multiple hidden onChange={(e) => { run(Array.from(e.target.files ?? [])); e.target.value = ""; }} />
      <button disabled={busy} onClick={() => ref.current?.click()} className={`${dl} disabled:opacity-50`}>
        <t.Icon className="w-4 h-4" /> {t.pick}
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
