import { WHATSAPP_NUMBERS } from "@/lib/contact";

export const dynamic = "force-dynamic";

// shortcut: contador en memoria; se reinicia con pm2 y no se comparte entre instancias. Basta con una sola instancia.
let next = 0;

export function GET(req: Request) {
  const text = new URL(req.url).searchParams.get("text");
  const n = WHATSAPP_NUMBERS[next++ % WHATSAPP_NUMBERS.length];
  const url = `https://wa.me/${n}` + (text ? `?text=${encodeURIComponent(text)}` : "");
  return new Response(null, { status: 302, headers: { Location: url, "Cache-Control": "no-store" } });
}
