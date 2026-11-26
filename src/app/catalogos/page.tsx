import Link from "next/link";
import { ChevronRight, Download, FileText, Eye } from "lucide-react";
import { getCatalogs } from "@/lib/catalogs";

export const dynamic = "force-dynamic";

export default async function CatalogosPage() {
  const catalogos = await getCatalogs();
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

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
        {catalogos.map((cat) => (
          <div key={cat.id} className="bg-white rounded-2xl border border-gray-100 overflow-hidden hover:shadow-lg transition-shadow">
            {/* Cover */}
            <div className="bg-gradient-to-br from-navy to-navy-dark h-36 flex items-center justify-center relative">
              <FileText className="w-16 h-16 text-white/30" />
            </div>
            {/* Info */}
            <div className="p-5">
              <h3 className="font-bold text-dark">{cat.title}</h3>
              <p className="text-sm text-gray-500 mt-1 line-clamp-2">{cat.description}</p>
              <div className="flex flex-wrap gap-1.5 mt-3">
                <span className="px-2 py-0.5 bg-gray-100 text-gray-600 text-[10px] font-medium rounded-md">{cat.brand}</span>
              </div>
              {cat.file ? (
              <div className="flex gap-2 mt-4">
                  <a href={cat.file} target="_blank" rel="noopener noreferrer"
                    className="flex-1 py-2.5 bg-brand text-white text-xs font-semibold rounded-xl hover:bg-brand-dark transition-colors flex items-center justify-center gap-1.5">
                    <Download className="w-3.5 h-3.5" /> Descargar PDF
                  </a>
                  <a href={cat.file} target="_blank" rel="noopener noreferrer"
                    className="py-2.5 px-3 border border-gray-200 text-gray-600 text-xs rounded-xl hover:border-brand hover:text-brand transition-colors flex items-center gap-1">
                    <Eye className="w-3.5 h-3.5" />
                  </a>
                </div>
              ) : (
                <p className="mt-4 py-2.5 text-center text-xs font-semibold text-gray-500 bg-gray-100 rounded-xl">Próximamente</p>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
