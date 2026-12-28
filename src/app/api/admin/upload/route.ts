import { randomBytes } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { NextResponse, type NextRequest } from "next/server";
import { AdminError, handle } from "@/lib/admin-products";
import { denyUnlessSession } from "@/lib/auth";

const MB = 1024 * 1024;
const LIMITS = { image: 8 * MB, pdf: 30 * MB };

/** Extensión según los primeros bytes (no confiamos en el nombre ni en el content-type). */
function sniff(b: Buffer): "jpg" | "png" | "webp" | "pdf" | null {
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "jpg";
  if (b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "png";
  if (b.toString("latin1", 0, 4) === "RIFF" && b.toString("latin1", 8, 12) === "WEBP") return "webp";
  if (b.toString("latin1", 0, 5) === "%PDF-") return "pdf";
  return null;
}

export const POST = (req: NextRequest) => handle(async () => {
  const denied = await denyUnlessSession();
  if (denied) return denied;
  // formData() lee todo a memoria: corta antes los cuerpos claramente excesivos.
  if (Number(req.headers.get("content-length")) > LIMITS.pdf + MB) throw new AdminError(413, "El archivo supera 30 MB", "file");
  const form = await req.formData().catch(() => null);
  const file = form?.get("file");
  const kind = form?.get("kind");
  if (kind !== "image" && kind !== "pdf") throw new AdminError(400, 'kind debe ser "image" o "pdf"', "kind");
  if (!(file instanceof File)) throw new AdminError(400, "Falta el archivo (campo file)", "file");
  if (file.size > LIMITS[kind]) throw new AdminError(413, `El archivo supera ${LIMITS[kind] / MB} MB`, "file");
  const buf = Buffer.from(await file.arrayBuffer());
  const ext = sniff(buf);
  if (!ext || (kind === "pdf") !== (ext === "pdf"))
    throw new AdminError(400, kind === "pdf" ? "El archivo no es un PDF" : "La imagen debe ser JPG, PNG o WEBP", "file");
  const dir = process.env.UPLOAD_DIR || path.join(process.cwd(), "uploads");
  await mkdir(dir, { recursive: true });
  const name = `${randomBytes(16).toString("hex")}.${ext}`;
  await writeFile(path.join(dir, name), buf);
  return NextResponse.json({ url: `/uploads/${name}` }, { status: 201 });
});
