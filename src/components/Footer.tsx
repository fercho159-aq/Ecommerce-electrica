import Link from "next/link";
import { Phone, Mail, MapPin, Clock } from "lucide-react";
import { baseCategories } from "@/data/products";
import { CALL_PHONES, HOURS, SOCIAL, WHATSAPP_DISPLAY, WHATSAPP_NUMBER } from "@/lib/contact";

const social = [
  { name: "Facebook", href: SOCIAL.facebook, path: "M24 12.073c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.99 4.388 10.954 10.125 11.854v-8.385H7.078v-3.47h3.047V9.43c0-3.007 1.792-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.47h-2.796v8.385C19.612 23.027 24 18.062 24 12.073z" },
  { name: "Instagram", href: SOCIAL.instagram, path: "M12 2.163c3.204 0 3.584.012 4.85.07 3.252.148 4.771 1.691 4.919 4.919.058 1.265.069 1.645.069 4.849 0 3.205-.012 3.584-.069 4.849-.149 3.225-1.664 4.771-4.919 4.919-1.266.058-1.644.07-4.85.07-3.204 0-3.584-.012-4.849-.07-3.26-.149-4.771-1.699-4.919-4.92-.058-1.265-.07-1.644-.07-4.849 0-3.204.013-3.583.07-4.849.149-3.227 1.664-4.771 4.919-4.919 1.266-.057 1.645-.069 4.849-.069zM12 0C8.741 0 8.333.014 7.053.072 2.695.272.273 2.69.073 7.052.014 8.333 0 8.741 0 12c0 3.259.014 3.668.072 4.948.2 4.358 2.618 6.78 6.98 6.98C8.333 23.986 8.741 24 12 24c3.259 0 3.668-.014 4.948-.072 4.354-.2 6.782-2.618 6.979-6.98.059-1.28.073-1.689.073-4.948 0-3.259-.014-3.667-.072-4.947-.196-4.354-2.617-6.78-6.979-6.98C15.668.014 15.259 0 12 0zm0 5.838a6.162 6.162 0 100 12.324 6.162 6.162 0 000-12.324zM12 16a4 4 0 110-8 4 4 0 010 8zm6.406-11.845a1.44 1.44 0 100 2.881 1.44 1.44 0 000-2.881z" },
  { name: "TikTok", href: SOCIAL.tiktok, path: "M19.59 6.69a4.83 4.83 0 01-3.77-4.25V2h-3.45v13.67a2.89 2.89 0 01-5.2 1.74 2.89 2.89 0 012.31-4.64 2.93 2.93 0 01.88.13V9.4a6.84 6.84 0 00-1-.05A6.33 6.33 0 005 20.1a6.34 6.34 0 0010.86-4.43v-7a8.16 8.16 0 004.77 1.52v-3.4a4.85 4.85 0 01-1.04-.1z" },
];

export default function Footer() {
  return (
    <footer className="bg-navy text-white pb-36 md:pb-0">
      {/* Main footer */}
      <div className="max-w-7xl mx-auto px-4 py-12">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-8">
          {/* Brand */}
          <div>
            <img src="/logo.png" alt="Eléctrica San Miguel" className="h-14 w-auto mb-4" />
            <p className="text-sm text-white/70 mb-4">
              Tu proveedor de confianza en material eléctrico. Distribuidores autorizados de las mejores marcas.
            </p>
            <div className="flex gap-3">
              {social.map((n) => (
                <a key={n.name} href={n.href} target="_blank" rel="noopener noreferrer" aria-label={n.name}
                  className="w-8 h-8 bg-white/10 rounded-lg flex items-center justify-center hover:bg-brand transition-colors">
                  <svg className="w-4 h-4" fill="currentColor" viewBox="0 0 24 24" aria-hidden="true"><path d={n.path} /></svg>
                </a>
              ))}
            </div>
          </div>

          {/* Products */}
          <div>
            <h3 className="font-semibold mb-4 text-sm">Catálogo</h3>
            <ul className="space-y-2 text-sm text-white/70">
              {baseCategories.map((c) => (
                <li key={c.slug}><Link href={`/productos?cat=${c.slug}`} className="hover:text-white transition-colors">{c.name}</Link></li>
              ))}
            </ul>
          </div>

          {/* Company */}
          <div>
            <h3 className="font-semibold mb-4 text-sm">Empresa</h3>
            <ul className="space-y-2 text-sm text-white/70">
              <li><Link href="/calculadoras" className="hover:text-white transition-colors">Calculadoras</Link></li>
              <li><Link href="/catalogos" className="hover:text-white transition-colors">Catálogos PDF</Link></li>
              <li><Link href="/contacto" className="hover:text-white transition-colors">Contacto</Link></li>
              <li><Link href="/politicas/privacidad" className="hover:text-white transition-colors">Aviso de Privacidad</Link></li>
            </ul>
          </div>

          {/* Contact */}
          <div>
            <h3 className="font-semibold mb-4 text-sm">Contacto</h3>
            <ul className="space-y-3 text-sm text-white/70">
              <li className="flex items-start gap-2">
                <MapPin className="w-4 h-4 mt-0.5 shrink-0 text-brand" />
                <span>Calz. Ermita Iztapalapa 111, El Prado, Iztapalapa, 09410, CDMX</span>
              </li>
              <li className="flex items-start gap-2">
                <Phone className="w-4 h-4 mt-0.5 shrink-0 text-brand" />
                <span className="flex flex-col gap-1">
                  {CALL_PHONES.map((p) => (
                    <a key={p.tel} href={`tel:${p.tel}`} className="hover:text-white transition-colors">{p.display}</a>
                  ))}
                  <a href={`https://wa.me/${WHATSAPP_NUMBER}`} target="_blank" rel="noopener noreferrer" className="hover:text-white transition-colors">WhatsApp: {WHATSAPP_DISPLAY}</a>
                </span>
              </li>
              <li className="flex items-center gap-2">
                <Mail className="w-4 h-4 shrink-0 text-brand" />
                <span>ventas@electricasanmiguel.com.mx</span>
              </li>
              <li className="flex items-start gap-2">
                <Clock className="w-4 h-4 mt-0.5 shrink-0 text-brand" />
                <span>{HOURS}</span>
              </li>
            </ul>
          </div>
        </div>
      </div>

      {/* Copyright */}
      <div className="border-t border-white/10">
        <div className="max-w-7xl mx-auto px-4 py-4 flex flex-col sm:flex-row items-center justify-center gap-3">
          <p className="text-xs text-white/60">
            &copy; 2026 Eléctrica San Miguel. Todos los derechos reservados.
          </p>
        </div>
      </div>
    </footer>
  );
}
