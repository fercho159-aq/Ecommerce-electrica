"use client";

import { useRef, useState } from "react";
import { Download, FileSpreadsheet } from "lucide-react";
import type { ApiError, ImportReport } from "@/lib/admin-api";

const dl = "inline-flex items-center gap-2 px-4 py-2 border border-gray-200 bg-white rounded-xl text-sm font-medium text-navy hover:bg-gray-50";

export default function AdminImportPage() {
  const ref = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [report, setReport] = useState<ImportReport | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const send = async (apply: boolean) => {
    if (!file) return;
    setBusy(true);
    setError("");
    const fd = new FormData();
    fd.append("file", file);
    const res = await fetch(`/api/admin/importar${apply ? "?apply=1" : ""}`, { method: "POST", body: fd }).catch(() => null);
    const data = await res?.json().catch(() => null);
    setBusy(false);
    if (res?.ok) setReport(data);
    else setError((data as ApiError | null)?.error ?? "Sin conexión. Intenta de nuevo.");
  };

  const pick = (f?: File) => {
    setFile(f ?? null);
    setReport(null);
    if (f) setTimeout(() => send(false), 0);
  };

  return (
    <div className="max-w-3xl space-y-6">
      <h1 className="text-lg font-bold text-navy">Importar Excel</h1>

      <div className="bg-white border border-gray-200 rounded-2xl p-5 space-y-3 text-sm text-gray-600">
        <ul className="list-disc pl-5 space-y-1">
          <li>La llave de cada fila es el <b>SKU</b> o, si no tiene, el <b>modelo</b>: si existe se actualiza, si no se crea.</li>
          <li>Las celdas vacías no se tocan: solo cambia lo que llenes.</li>
          <li>Con <b>activo = no</b> el producto se desactiva (no se borra).</li>
          <li>Primero verás una vista previa; nada se guarda hasta pulsar &quot;Aplicar&quot;.</li>
        </ul>
        <div className="flex flex-wrap gap-2 pt-1">
          <a href="/api/admin/plantilla" className={dl}><Download className="w-4 h-4" /> Plantilla vacía</a>
          <a href="/api/admin/plantilla?export=1" className={dl}><Download className="w-4 h-4" /> Exportar todo</a>
        </div>
      </div>

      <div className="bg-white border border-gray-200 rounded-2xl p-5 space-y-4">
        <input ref={ref} type="file" accept=".xlsx" hidden onChange={(e) => pick(e.target.files?.[0])} />
        <button onClick={() => ref.current?.click()} className={dl}>
          <FileSpreadsheet className="w-4 h-4" /> {file ? file.name : "Elegir archivo .xlsx"}
        </button>
        {busy && <p className="text-sm text-gray-500">Procesando...</p>}
        {error && <p className="text-sm text-brand">{error}</p>}

        {report && (
          <div className="space-y-3">
            <h2 className="text-sm font-semibold text-navy">{report.aplicado ? "Importación aplicada" : "Vista previa (aún no se guardó nada)"}</h2>
            <div className="grid grid-cols-3 gap-3 text-center">
              {([["Crear", report.crear], ["Actualizar", report.actualizar], ["Desactivar", report.desactivar]] as const).map(([l, n]) => (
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
              <button disabled={busy || report.crear + report.actualizar + report.desactivar === 0} onClick={() => send(true)} className="px-5 py-2 bg-brand text-white rounded-xl text-sm font-medium hover:bg-brand-dark disabled:opacity-50">
                Aplicar
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
