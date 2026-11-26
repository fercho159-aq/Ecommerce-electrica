import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE, verifySession } from "@/lib/auth";

export function middleware(req: NextRequest) {
  const { pathname, search } = req.nextUrl;
  if (pathname === "/admin/login" || pathname === "/api/admin/login") return NextResponse.next();
  if (verifySession(req.cookies.get(SESSION_COOKIE)?.value)) return NextResponse.next();

  if (pathname.startsWith("/api/")) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  // Location relativo: tras nginx, req.url trae el host interno (localhost:3067).
  const location = `/admin/login?next=${encodeURIComponent(pathname + search)}`;
  return new NextResponse(null, { status: 307, headers: { Location: location } });
}

export const config = {
  matcher: ["/admin/:path*", "/api/admin/:path*"],
  runtime: "nodejs", // Next 15.5: middleware en Node para usar node:crypto
};
