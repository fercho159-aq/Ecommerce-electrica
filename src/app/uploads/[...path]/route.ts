// Sirve lo subido desde el admin (Next no sirve archivos agregados a public/ después del build).
import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { Readable } from "node:stream";
import path from "node:path";

const TYPES: Record<string, string> = { jpg: "image/jpeg", png: "image/png", webp: "image/webp", pdf: "application/pdf" };

export async function GET(req: Request, ctx: { params: Promise<{ path: string[] }> }) {
  const parts = (await ctx.params).path;
  // Nombres de /api/admin/upload (hex plano) o fichas/catálogos importados del Drive
  // (fichas|catalogos/<marca>/<archivo>.pdf, ver scripts/import_drive_media.py). Nunca "..".
  const name = parts.at(-1) ?? "";
  const m = parts.length === 1
    ? name.match(/^[a-f0-9]{32}\.(jpg|png|webp|pdf)$/)
    : parts.length === 3 && /^(fichas|catalogos)$/.test(parts[0]) && /^[a-z0-9-]+$/.test(parts[1])
      ? name.match(/^[A-Za-z0-9][A-Za-z0-9_-]*\.(pdf)$/)
      : null;
  if (!m) return new Response("No encontrado", { status: 404 });
  const dir = process.env.UPLOAD_DIR || path.join(process.cwd(), "uploads");
  const file = path.join(dir, ...parts);
  const st = await stat(file).catch(() => null);
  if (!st?.isFile()) return new Response("No encontrado", { status: 404 });
  const headers: Record<string, string> = {
    "Content-Type": TYPES[m[1]],
    "Accept-Ranges": "bytes",
    // Hex aleatorio nunca cambia; los del Drive pueden reimportarse con el mismo nombre.
    "Cache-Control": parts.length === 1 ? "public, max-age=31536000, immutable" : "public, max-age=86400",
    "X-Content-Type-Options": "nosniff",
  };
  // Range de un solo tramo (visor PDF del navegador, descargas reanudables); multi-rango se sirve completo.
  const r = req.headers.get("range")?.match(/^bytes=(\d*)-(\d*)$/);
  let start = 0, end = st.size - 1, status = 200;
  if (r && (r[1] || r[2])) {
    start = r[1] ? Number(r[1]) : Math.max(0, st.size - Number(r[2]));
    end = r[1] && r[2] ? Math.min(Number(r[2]), st.size - 1) : st.size - 1;
    if (start > end || start >= st.size) {
      return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${st.size}` } });
    }
    status = 206;
    headers["Content-Range"] = `bytes ${start}-${end}/${st.size}`;
  }
  headers["Content-Length"] = String(end - start + 1);
  // HEAD (Next lo deriva de GET) y archivo vacío: sin stream; abrirlo dejaría un fd sin leer o lanzaría con end=-1.
  if (req.method === "HEAD" || st.size === 0) return new Response(null, { status, headers });
  // En stream: los catálogos llegan a ~150 MB y no deben cargarse completos en memoria.
  return new Response(Readable.toWeb(createReadStream(file, { start, end })) as ReadableStream, { status, headers });
}
