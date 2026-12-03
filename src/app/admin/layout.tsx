"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Package, FileSpreadsheet, Settings, Store, Lock, Menu, X, Users } from "lucide-react";
import { useEffect, useState } from "react";

const navItems = [
  { href: "/admin/productos", label: "Productos", icon: Package },
  { href: "/admin/importar", label: "Importar Excel", icon: FileSpreadsheet },
  { href: "/admin/configuracion", label: "Configuración", icon: Settings, adminOnly: true },
  { href: "/admin/usuarios", label: "Usuarios", icon: Users, adminOnly: true },
];

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  // Solo decide qué enlaces mostrar; el middleware es quien autoriza.
  const [isAdmin, setIsAdmin] = useState(false);
  useEffect(() => setIsAdmin(document.cookie.includes("esm_admin_role=admin")), [pathname]);

  // La pantalla de login no lleva el sidebar; el middleware protege lo demás.
  if (pathname === "/admin/login") return <>{children}</>;

  const handleLogout = async () => {
    await fetch("/api/admin/logout", { method: "POST" }).catch(() => null);
    window.location.href = "/admin/login";
  };
  const linkCls = "flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-sm transition-colors";

  return (
    <div className="min-h-screen bg-gray-50 flex">
      {sidebarOpen && <div className="fixed inset-0 bg-black/40 z-40 lg:hidden" onClick={() => setSidebarOpen(false)} />}

      <aside className={`fixed lg:static inset-y-0 left-0 z-50 w-64 bg-navy text-white flex flex-col transition-transform lg:translate-x-0 ${sidebarOpen ? "translate-x-0" : "-translate-x-full"}`}>
        <div className="p-4 border-b border-white/10 flex items-center justify-between">
          <Link href="/admin/productos">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/logo.png" alt="Eléctrica San Miguel" className="h-9 w-auto rounded-md bg-white p-1" />
          </Link>
          <button onClick={() => setSidebarOpen(false)} className="lg:hidden text-white/60" aria-label="Cerrar menú">
            <X className="w-5 h-5" />
          </button>
        </div>

        <nav className="flex-1 p-3 space-y-1">
          {navItems.filter((item) => isAdmin || !item.adminOnly).map((item) => (
            <Link
              key={item.href}
              href={item.href}
              onClick={() => setSidebarOpen(false)}
              className={`${linkCls} ${pathname.startsWith(item.href) ? "bg-brand text-white font-medium" : "text-white/70 hover:text-white hover:bg-white/10"}`}
            >
              <item.icon className="w-4 h-4" />
              {item.label}
            </Link>
          ))}
        </nav>

        <div className="p-3 border-t border-white/10 space-y-1">
          <Link href="/" className={`${linkCls} text-white/70 hover:text-white hover:bg-white/10`}>
            <Store className="w-4 h-4" />
            Ver tienda
          </Link>
          <button onClick={handleLogout} className={`${linkCls} w-full text-white/70 hover:text-white hover:bg-white/10`}>
            <Lock className="w-4 h-4" />
            Cerrar sesión
          </button>
        </div>
      </aside>

      <div className="flex-1 flex flex-col min-w-0">
        <header className="bg-white border-b border-gray-200 px-4 h-14 flex items-center gap-3 shrink-0 lg:hidden">
          <button onClick={() => setSidebarOpen(true)} className="text-gray-600" aria-label="Abrir menú">
            <Menu className="w-5 h-5" />
          </button>
          <span className="text-sm font-semibold text-navy">Panel de Administración</span>
        </header>
        <main className="flex-1 p-4 md:p-6 overflow-y-auto">{children}</main>
      </div>
    </div>
  );
}
