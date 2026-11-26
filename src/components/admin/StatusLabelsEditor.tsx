"use client";

import { useEffect, useState } from "react";
import type { ApiError, StatusLabels } from "@/lib/admin-api";

const KEYS = ["linea", "pedido", "descontinuado"] as const;
const NAMES = { linea: "En línea", pedido: "Sobre pedido", descontinuado: "Descontinuado" };

export default function StatusLabelsEditor() {
  const [v, setV] = useState<StatusLabels | null>(null);
  const [msg, setMsg] = useState("");

  useEffect(() => { fetch("/api/admin/settings/status-labels").then((r) => r.json()).then(setV).catch(() => null); }, []);

  const save = async () => {
    setMsg("");
    const res = await fetch("/api/admin/settings/status-labels", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(v),
    }).catch(() => null);
    setMsg(res?.ok ? "Guardado" : ((await res?.json().catch(() => null)) as ApiError | null)?.error ?? "Sin conexión");
  };

  if (!v) return null;
  return (
    <section className="bg-white border border-gray-200 rounded-2xl p-5 space-y-4">
      <div>
        <h2 className="text-sm font-semibold text-navy">Semáforo de disponibilidad</h2>
        <p className="text-xs text-gray-500">El cliente solo ve el punto de color; el texto lo ves tú al pasar el cursor.</p>
      </div>
      {KEYS.map((k) => (
        <div key={k} className="flex items-center gap-3">
          <span className="w-3.5 h-3.5 rounded-full shrink-0" style={{ backgroundColor: v[k].color }} />
          <span className="w-28 text-xs text-gray-500 shrink-0">{NAMES[k]}</span>
          <input
            value={v[k].label}
            onChange={(e) => setV({ ...v, [k]: { ...v[k], label: e.target.value } })}
            className="flex-1 min-w-0 px-3 py-2 border border-gray-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-brand"
          />
          <input type="color" value={v[k].color} onChange={(e) => setV({ ...v, [k]: { ...v[k], color: e.target.value } })} className="w-10 h-9 p-0.5 border border-gray-200 rounded-lg bg-white" aria-label="Color" />
        </div>
      ))}
      <div className="flex items-center gap-3">
        <button onClick={save} className="px-4 py-2 bg-brand text-white rounded-xl text-sm font-medium hover:bg-brand-dark">Guardar</button>
        {msg && <span className="text-xs text-gray-600">{msg}</span>}
      </div>
    </section>
  );
}
