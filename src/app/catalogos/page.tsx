import Link from "next/link";
import { ChevronRight, Download, FileText, Eye } from "lucide-react";
import { getCatalogs } from "@/lib/catalogs";

export const dynamic = "force-dynamic";

const slug = (s: string) => s.toLowerCase().normalize("NFD").replace(/[^a-z0-9]+/g, "-");

export default async function CatalogosPage({ searchParams }: { searchParams: Promise<{ marca?: string }> }) {
  const { marca } = await searchParams; // el chip de marca abre su grupo (un <a href="#x"> solo hace scroll)
  const catalogos = await getCatalogs();
  const porMarca = new Map<string, typeof catalogos>();
  for (const c of catalogos) porMarca.set(c.brand, [...(porMarca.get(c.brand) ?? []), c]);
  const marcas = [...porMarca.entries()].sort((a, b) => a[0].localeCompare(b[0], "es"));
  return (
    <div className="max-w-7xl mx-auto px-4 py-6">
      <nav className="flex items-center gap-1.5 text-xs text-gray-400 mb-6">
        <Link href="/" className="hover:text-brand">Inicio</Link>
        <ChevronRight className="w-3 h-3" />
        <span className="text-dark font-medium">Catálogos</span>
      </nav>

      <div className="text-center mb-10">
        <h1 className="text-3xl font-bold text-dark">Catálogos PDF</h1>
        <p className="text-gray-500 mt-2 max-w-lg mx-auto">
          Descarga los catálogos de las marcas que manejamos
        </p>
      </div>

      {/* Índice de marcas + una sección plegable por marca (con cientos de PDFs sigue navegable) */}
      <div className="flex flex-wrap justify-center gap-2 mb-8">
        {marcas.map(([brand, items]) => (
          <a key={brand} href={`?marca=${slug(brand)}#${slug(brand)}`} className="px-3 py-1 bg-gray-100 hover:bg-brand hover:text-white text-gray-600 text-xs font-medium rounded-full transition-colors">
            {brand} <span className="opacity-60">{items.length}</span>
          </a>
        ))}
      </div>

      <div className="space-y-3">
        {marcas.map(([brand, items]) => (
          <details key={brand} id={slug(brand)} open={marcas.length === 1 || slug(brand) === marca} className="group bg-white rounded-2xl border border-gray-100 scroll-mt-24">
            <summary className="flex items-center justify-between px-5 py-4 cursor-pointer list-none font-bold text-dark">
              <span>{brand} <span className="text-xs font-medium text-gray-400">({items.length})</span></span>
              <ChevronRight className="w-4 h-4 text-gray-400 transition-transform group-open:rotate-90" />
            </summary>
            <ul className="divide-y divide-gray-100 border-t border-gray-100">
              {items.map((cat) => (
                <li key={cat.id} className="flex items-center gap-3 px-5 py-3">
                  <FileText className="w-5 h-5 text-navy/40 shrink-0" />
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-semibold text-dark truncate">{cat.title}</div>
                    {cat.description && <div className="text-xs text-gray-500 line-clamp-1">{cat.description}</div>}
                  </div>
                  {cat.file ? (
                    <>
                      <a href={cat.file} target="_blank" rel="noopener noreferrer" aria-label="Ver catálogo"
                        className="py-2 px-3 border border-gray-200 text-gray-600 rounded-xl hover:border-brand hover:text-brand transition-colors">
                        <Eye className="w-3.5 h-3.5" />
                      </a>
                      <a href={cat.file} download target="_blank" rel="noopener noreferrer"
                        className="py-2 px-3 bg-brand text-white text-xs font-semibold rounded-xl hover:bg-brand-dark transition-colors flex items-center gap-1.5">
                        <Download className="w-3.5 h-3.5" /> PDF
                      </a>
                    </>
                  ) : (
                    <span className="text-xs font-semibold text-gray-500 bg-gray-100 rounded-xl px-3 py-2">Próximamente</span>
                  )}
                </li>
              ))}
            </ul>
          </details>
        ))}
      </div>
    </div>
  );
}
