import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE, currentSession } from "@/lib/auth";

// Solo rol admin. El auxiliar puede productos, upload, importar y plantilla (todo lo demás).
const ADMIN_ONLY = ["/admin/configuracion", "/admin/usuarios", "/api/admin/catalogs", "/api/admin/banners", "/api/admin/users"];
const under = (path: string, prefix: string) => path === prefix || path.startsWith(prefix + "/");

function adminOnly(pathname: string, method: string) {
  // El editor de productos lee las etiquetas de estado; cambiarlas es configuración.
  if (under(pathname, "/api/admin/settings")) return method !== "GET" && method !== "HEAD";
  return ADMIN_ONLY.some((p) => under(pathname, p));
}

function redirectTo(req: NextRequest, path: string) {
  // Tras nginx, req.url trae el host interno (localhost:3067); se arma con Host y X-Forwarded-Proto.
  const proto = req.headers.get("x-forwarded-proto") ?? req.nextUrl.protocol.replace(":", "");
  return NextResponse.redirect(new URL(path, `${proto}://${req.headers.get("host") ?? req.nextUrl.host}`));
}

export async function middleware(req: NextRequest) {
  const { pathname, search } = req.nextUrl;
  // logout solo borra cookies: debe funcionar aunque la sesión ya no valga.
  if (pathname === "/admin/login" || pathname === "/api/admin/login" || pathname === "/api/admin/logout") return NextResponse.next();
  // Consulta admin_users en cada petición (sin cache): revocar o cambiar rol aplica al instante.
  const session = await currentSession(req.cookies.get(SESSION_COOKIE)?.value);
  const api = pathname.startsWith("/api/");

  if (!session) {
    if (api) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
    return redirectTo(req, `/admin/login?next=${encodeURIComponent(pathname + search)}`);
  }
  if (session.role !== "admin" && adminOnly(pathname, req.method)) {
    if (api) return NextResponse.json({ error: "Sin permiso" }, { status: 403 });
    return redirectTo(req, "/admin/productos");
  }
  return NextResponse.next();
}

export const config = {
  // upload e importar validan la sesión en su propia ruta: con middleware en Node, Next 15.5 responde 500
  // ("Response body object should not be disturbed or locked") a los cuerpos de varios MB.
  matcher: ["/admin/:path*", "/api/admin/((?!(?:upload|importar)$).*)"],
  runtime: "nodejs", // Next 15.5: middleware en Node para usar node:crypto y pg
};
