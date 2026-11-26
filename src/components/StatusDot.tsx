"use client";

import { useEffect, useState } from "react";
import type { ProductStatus } from "@/data/products";

type Labels = Record<string, { label: string; color: string }>;

// Un solo fetch por página, compartido por todos los puntos.
let cache: Promise<Labels> | null = null;
const load = () => (cache ??= fetch("/api/status-labels").then((r) => r.json()).catch(() => ((cache = null), {})));

export default function StatusDot({ status }: { status: ProductStatus }) {
  const [labels, setLabels] = useState<Labels>({});
  const [admin, setAdmin] = useState(false);
  useEffect(() => {
    load().then(setLabels);
    setAdmin(document.cookie.includes("esm_admin_ui=1"));
  }, []);

  const s = labels[status];
  if (!s) return null;
  return (
    <span
      title={admin ? s.label : undefined}
      className="inline-block w-2 h-2 rounded-full shrink-0"
      style={{ backgroundColor: s.color }}
    />
  );
}
