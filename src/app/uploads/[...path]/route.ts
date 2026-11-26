// Sirve lo subido desde el admin (Next no sirve archivos agregados a public/ después del build).
import { readFile } from "node:fs/promises";
import path from "node:path";

const TYPES: Record<string, string> = { jpg: "image/jpeg", png: "image/png", webp: "image/webp", pdf: "application/pdf" };

export async function GET(_req: Request, ctx: { params: Promise<{ path: string[] }> }) {
  const parts = (await ctx.params).path;
  // Solo nombres generados por /api/admin/upload: sin subcarpetas ni "..".
  const m = parts.length === 1 ? parts[0].match(/^[a-f0-9]{32}\.(jpg|png|webp|pdf)$/) : null;
  if (!m) return new Response("No encontrado", { status: 404 });
  const dir = process.env.UPLOAD_DIR || path.join(process.cwd(), "uploads");
  const data = await readFile(path.join(dir, parts[0])).catch(() => null);
  if (!data) return new Response("No encontrado", { status: 404 });
  return new Response(data, {
    headers: {
      "Content-Type": TYPES[m[1]],
      "Cache-Control": "public, max-age=31536000, immutable", // nombre aleatorio: nunca cambia
      "X-Content-Type-Options": "nosniff",
    },
  });
}
