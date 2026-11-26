import type { ApiError, UploadResponse } from "@/lib/admin-api";

/** Sube un archivo a /api/admin/upload y devuelve la URL pública; lanza Error con el mensaje del servidor. */
export async function uploadFile(file: File, kind: "image" | "pdf"): Promise<string> {
  const fd = new FormData();
  fd.append("file", file);
  fd.append("kind", kind);
  const res = await fetch("/api/admin/upload", { method: "POST", body: fd }).catch(() => null);
  if (!res) throw new Error("Sin conexión");
  const data = (await res.json().catch(() => ({}))) as UploadResponse & ApiError;
  if (!res.ok) throw new Error(data.error || "No se pudo subir el archivo");
  return data.url;
}
