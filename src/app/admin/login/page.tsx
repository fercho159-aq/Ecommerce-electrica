"use client";

import Image from "next/image";
import { useState } from "react";
import { Lock } from "lucide-react";

export default function AdminLoginPage() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError("");
    const res = await fetch("/api/admin/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, password }),
    }).catch(() => null);
    if (res?.ok) {
      const next = new URLSearchParams(window.location.search).get("next") ?? "";
      // Solo rutas internas del admin (evita redirecciones abiertas).
      window.location.href = /^\/admin(\/|$|\?)/.test(next) && next !== "/admin/login" ? next : "/admin/productos";
      return;
    }
    setLoading(false);
    setError(res ? ((await res.json().catch(() => null))?.error ?? "Credenciales incorrectas") : "Sin conexión. Intenta de nuevo.");
  };

  return (
    <div className="min-h-screen bg-[#0B3A6E] flex items-center justify-center p-4">
      <div className="w-full max-w-sm">
        <div className="text-center mb-6">
          <div className="bg-white rounded-2xl px-6 py-4 inline-block mb-3">
            <Image src="/logo.png" alt="Eléctrica San Miguel" width={180} height={60} className="h-12 w-auto" priority />
          </div>
          <p className="text-sm text-white/70">Panel de Administración</p>
        </div>
        <form onSubmit={handleSubmit} className="bg-white rounded-2xl p-6 space-y-4 shadow-lg">
          <div className="flex items-center gap-2 text-sm font-semibold text-dark mb-2">
            <Lock className="w-4 h-4 text-brand" />
            Iniciar sesión
          </div>
          {error && (
            <div role="alert" className="bg-red-50 border border-red-100 text-brand text-xs font-medium rounded-lg p-3">
              {error}
            </div>
          )}
          <div>
            <label htmlFor="email" className="block text-xs font-medium text-gray-600 mb-1">Email</label>
            <input
              id="email"
              type="email"
              autoComplete="username"
              value={email}
              onChange={(e) => { setEmail(e.target.value); setError(""); }}
              className="w-full px-3 py-2.5 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-brand"
              required
            />
          </div>
          <div>
            <label htmlFor="password" className="block text-xs font-medium text-gray-600 mb-1">Contraseña</label>
            <input
              id="password"
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => { setPassword(e.target.value); setError(""); }}
              className="w-full px-3 py-2.5 border border-gray-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-brand"
              required
            />
          </div>
          <button
            type="submit"
            disabled={loading}
            className="w-full py-2.5 bg-brand text-white font-semibold rounded-xl hover:bg-brand-dark transition-colors disabled:opacity-60"
          >
            {loading ? "Entrando…" : "Entrar"}
          </button>
        </form>
      </div>
    </div>
  );
}
