"use client";

import Link from "next/link";
import { ChevronLeft, ChevronRight, Shield, MessageCircle, Minus, Plus, ClipboardList, FileText } from "lucide-react";
import { getQuoteUrl, productCode, type Product, type Category } from "@/data/products";
import { brandLogo } from "@/data/brands";
import { useCart } from "@/store/cart";
import ProductCard, { FavoriteButton } from "@/components/ProductCard";
import StatusDot from "@/components/StatusDot";
import ProductImage from "@/components/ProductImage";
import { flyToCart } from "@/lib/flyToCart";
import { useEffect, useRef, useState } from "react";

type Props = { product: Product; category?: Category; variants: Product[]; related: Product[] };

export default function ProductoClient({ product, category, variants, related }: Props) {
  const [quantity, setQuantity] = useState(1);
  const [imgIdx, setImgIdx] = useState(0);
  const cart = useCart();
  const photos = product.images.length;
  const touch = useRef<{ x: number; y: number } | null>(null);
  const step = (d: number) => setImgIdx((i) => (i + d + photos) % photos);

  // Flechas del teclado, salvo al escribir, con un atajo del navegador o con el carrito abierto.
  useEffect(() => {
    if (photos < 2) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
      if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || cart.isOpen) return;
      if ((e.target as HTMLElement).closest?.("input, textarea, select, [contenteditable]")) return;
      setImgIdx((i) => (i + (e.key === "ArrowRight" ? 1 : -1) + photos) % photos);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [photos, cart.isOpen]);

  const handleAddToCart = () => {
    cart.addItem({
      id: product.id,
      name: product.name,
      price: product.price,
      image: product.images[0] || "",
      slug: product.slug,
      brand: product.brand,
      sku: productCode(product),
    }, quantity);
    flyToCart(document.querySelector("[data-product-image]")).then(() => cart.setOpen(true));
  };

  return (
    <div className="max-w-7xl mx-auto px-4 py-6 pb-24 md:pb-6">
      {/* Breadcrumb */}
      <nav className="flex items-center gap-1.5 text-xs text-gray-400 mb-6">
        <Link href="/" className="hover:text-brand">Inicio</Link>
        <ChevronRight className="w-3 h-3" />
        <Link href="/productos" className="hover:text-brand">Productos</Link>
        <ChevronRight className="w-3 h-3" />
        {category && (
          <>
            <Link href={`/productos?cat=${category.slug}`} className="hover:text-brand">{category.name}</Link>
            <ChevronRight className="w-3 h-3" />
          </>
        )}
        <span className="text-dark font-medium truncate">{product.name}</span>
      </nav>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
        {/* Image */}
        <div>
        <div
          data-product-image
          onTouchStart={(e) => { touch.current = e.touches.length === 1 ? { x: e.touches[0].clientX, y: e.touches[0].clientY } : null; }}
          onTouchEnd={(e) => {
            const from = touch.current;
            touch.current = null;
            if (!from || photos < 2) return;
            const dx = e.changedTouches[0].clientX - from.x, dy = e.changedTouches[0].clientY - from.y;
            if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy) * 1.5) step(dx < 0 ? 1 : -1);
          }}
          className="group bg-gray-50 rounded-2xl aspect-square flex items-center justify-center relative overflow-hidden touch-pan-y touch-pinch-zoom">
          <ProductImage
            key={product.id + imgIdx}
            src={product.images[imgIdx]}
            alt={product.name}
            className="w-full h-full object-contain p-8"
            fallbackClassName="w-32 h-32 text-gray-200"
          />
          {product.isNew && (
            <span className="absolute top-4 right-4 px-3 py-1 bg-blue-600 text-white text-sm font-bold rounded-lg">
              NUEVO
            </span>
          )}
          {/* Solo con mouse; en pantallas táctiles se desliza. */}
          {photos > 1 && ([[-1, "Foto anterior", "left-3", ChevronLeft], [1, "Foto siguiente", "right-3", ChevronRight]] as const).map(([d, label, side, Icon]) => (
            <button key={d} type="button" onClick={() => step(d)} aria-label={label}
              className={`hidden [@media(hover:hover)]:flex absolute ${side} top-1/2 -translate-y-1/2 w-11 h-11 items-center justify-center rounded-full bg-white text-navy shadow-md opacity-0 group-hover:opacity-100 focus-visible:opacity-100 hover:bg-gray-100 transition-opacity`}>
              <Icon className="w-6 h-6" />
            </button>
          ))}
        </div>
        {product.images.length > 1 && (
          <div className="flex gap-2 mt-3 overflow-x-auto">
            {product.images.map((src, i) => (
              <button
                key={src}
                onClick={() => setImgIdx(i)}
                aria-label={`Foto ${i + 1}`}
                aria-current={i === imgIdx}
                className={`w-16 h-16 shrink-0 bg-gray-50 rounded-lg border-2 overflow-hidden ${i === imgIdx ? "border-brand" : "border-transparent hover:border-gray-300"}`}
              >
                <ProductImage src={src} alt="" className="w-full h-full object-contain p-1" fallbackClassName="w-6 h-6 text-gray-200" />
              </button>
            ))}
          </div>
        )}
        </div>

        {/* Details */}
        <div>
          <div className="flex items-center gap-4">
            {brandLogo(product.brand) ? (
              <img src={brandLogo(product.brand)} alt={product.brand} className="h-10 max-w-[140px] object-contain object-left" />
            ) : (
              <span className="text-xs font-medium text-gray-400 uppercase tracking-wider">{product.brand}</span>
            )}
            {product.attrs.submarca && (brandLogo(product.attrs.submarca) ? (
              <img src={brandLogo(product.attrs.submarca)} alt={product.attrs.submarca} className="h-10 max-w-[90px] object-contain object-left" />
            ) : (
              <span className="text-xs font-medium text-gray-500 uppercase tracking-wider">{product.attrs.submarca}</span>
            ))}
          </div>
          <h1 className="text-2xl md:text-3xl font-bold text-dark mt-1 break-words">{product.name}</h1>

          <div className="flex items-center gap-2 mt-2">
            <StatusDot status={product.status} />
            <span className="text-xs text-gray-400">
              {product.sku && <>SKU: {product.sku} · </>}Modelo: {product.model}
            </span>
          </div>

          {/* Price */}
          <div className="mt-6 p-4 bg-gray-50 rounded-xl">
            <span className="text-xl font-bold text-dark">Precio a cotizar</span>
            <p className="text-xs text-gray-400 mt-1">Te confirmamos precio y disponibilidad por WhatsApp</p>
          </div>

          {/* Variants */}
          {variants.length > 1 && (
            <div className="mt-6">
              <h2 className="text-xs font-bold text-gray-400 uppercase tracking-wider mb-2">Opciones</h2>
              <div className="flex flex-wrap gap-2">
                {variants.map((v) => (
                  <Link
                    key={v.id}
                    href={`/producto/${v.slug}`}
                    replace
                    className={`px-3 py-1.5 text-sm rounded-lg border transition-colors ${
                      v.id === product.id
                        ? "border-brand bg-brand text-white font-medium"
                        : "border-gray-200 text-gray-600 hover:border-brand hover:text-brand"
                    }`}
                  >
                    {v.variantLabel}
                  </Link>
                ))}
              </div>
            </div>
          )}

          {/* Description */}
          <p className="mt-6 text-gray-600 text-sm leading-relaxed">{product.description}</p>

          {/* Quantity + Add to cart */}
          <div className="mt-6 flex flex-wrap gap-3">
            <div className="flex items-center border border-gray-200 rounded-xl overflow-hidden">
              <button
                onClick={() => setQuantity(Math.max(1, quantity - 1))}
                className="p-3 hover:bg-gray-100 transition-colors"
              >
                <Minus className="w-4 h-4" />
              </button>
              <span className="w-12 text-center font-semibold">{quantity}</span>
              <button
                onClick={() => setQuantity(quantity + 1)}
                className="p-3 hover:bg-gray-100 transition-colors"
              >
                <Plus className="w-4 h-4" />
              </button>
            </div>
            <a
              href={getQuoteUrl(product, quantity)}
              target="_blank"
              rel="noopener noreferrer"
              className="flex-1 min-w-[200px] py-3 bg-brand text-white font-semibold rounded-xl hover:bg-brand-dark transition-colors flex items-center justify-center gap-2"
            >
              <MessageCircle className="w-5 h-5" />
              Cotizar por WhatsApp
            </a>
            <button
              onClick={handleAddToCart}
              className="flex-1 min-w-[200px] py-3 border border-brand text-brand font-semibold rounded-xl hover:bg-brand hover:text-white transition-colors flex items-center justify-center gap-2"
            >
              <ClipboardList className="w-5 h-5" />
              Agregar a cotización
            </button>
            <FavoriteButton id={product.id} className="w-12 h-12 p-3 border border-gray-200 rounded-xl hover:border-brand hover:text-brand transition-colors" />
          </div>

          {/* Trust badges */}
          <div className="mt-6 grid grid-cols-2 gap-3">
            {[
              { icon: MessageCircle, title: "Cotización", desc: "Respuesta por WhatsApp" },
              { icon: Shield, title: "Garantía", desc: "De fábrica" },
            ].map(({ icon: Icon, title, desc }) => (
              <div key={title} className="text-center p-3 bg-gray-50 rounded-xl">
                <Icon className="w-5 h-5 text-brand mx-auto mb-1" />
                <div className="text-xs font-semibold">{title}</div>
                <div className="text-[10px] text-gray-400">{desc}</div>
              </div>
            ))}
          </div>

          {product.datasheets.length > 0 && (
            <div className="mt-8">
              <h2 className="text-lg font-bold text-dark mb-3">Fichas técnicas</h2>
              <ul className="space-y-2">
                {product.datasheets.map((d) => (
                  <li key={d.url}>
                    <a href={d.url} target="_blank" rel="noopener noreferrer"
                      className="flex items-center gap-2 px-4 py-3 border border-brand rounded-xl text-sm font-semibold text-brand hover:bg-brand hover:text-white transition-colors break-words">
                      <FileText className="w-4 h-4 shrink-0" /> {d.label || "Ficha técnica"} (PDF)
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* Specs */}
          {Object.keys(product.specs).length > 0 && (
          <div className="mt-8">
            <h2 className="text-lg font-bold text-dark mb-3">Especificaciones</h2>
            <div className="border border-gray-100 rounded-xl overflow-hidden">
              {Object.entries(product.specs).map(([key, value], i) => (
                <div key={key} className={`flex text-sm ${i % 2 === 0 ? "bg-gray-50" : "bg-white"}`}>
                  <span className="w-32 sm:w-40 shrink-0 px-4 py-2.5 font-medium text-gray-600">{key}</span>
                  <span className="px-4 py-2.5 text-gray-800 min-w-0 break-words">{value}</span>
                </div>
              ))}
            </div>
          </div>
          )}

          {product.longDescription && (
            <div className="mt-8">
              <h2 className="text-lg font-bold text-dark mb-3">Descripción</h2>
              <p className="text-sm text-gray-600 leading-relaxed whitespace-pre-line">{product.longDescription}</p>
            </div>
          )}
        </div>
      </div>

      {/* Related */}
      {related.length > 0 && (
        <section className="mt-16">
          <h2 className="text-xl font-bold text-dark mb-4">Productos relacionados</h2>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">
            {related.map((p) => (
              <ProductCard key={p.id} product={p} />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
