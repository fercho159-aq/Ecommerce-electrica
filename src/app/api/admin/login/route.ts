import { NextResponse, type NextRequest } from "next/server";
import { allowLoginAttempt, checkCredentials, resetLoginAttempts, setSessionCookies } from "@/lib/auth";

export async function POST(req: NextRequest) {
  // El primer valor de x-forwarded-for lo controla el cliente; el último lo agrega nginx.
  const ip = req.headers.get("x-real-ip") || req.headers.get("x-forwarded-for")?.split(",").pop()?.trim() || "local";
  if (!allowLoginAttempt(ip)) {
    return NextResponse.json({ error: "Demasiados intentos. Espera 15 minutos." }, { status: 429 });
  }
  const body = await req.json().catch(() => null);
  const email = typeof body?.email === "string" ? body.email : "";
  const password = typeof body?.password === "string" ? body.password : "";
  const session = await checkCredentials(email, password);
  if (!session) {
    return NextResponse.json({ error: "Credenciales incorrectas" }, { status: 401 });
  }
  resetLoginAttempts(ip);
  return setSessionCookies(NextResponse.json({ ok: true, role: session.role }), session);
}
