// Contrato de la API del admin (/api/admin/**). Solo tipos: se puede importar desde el cliente.
// Todas las rutas (salvo login) responden 401 {error} sin sesión. Los errores son siempre ApiError.
import type { Datasheet, Product, ProductStatus } from "@/data/products";

export type { Product, ProductStatus, Datasheet };

export interface ApiError {
  error: string;
  /** Campo inválido, cuando aplica (nombre camelCase de ProductInput / CatalogInput). */
  field?: string;
}
/** Hojas del Excel recibido; también viene en el error si la hoja leída no sirve, para poder elegir otra. */
export interface ImportSheets { hoja: string; hojas: string[] }

// POST /api/admin/login → 200 {ok:true} + cookies | 401 | 429
export interface LoginRequest { email: string; password: string }
export interface OkResponse { ok: true }

// GET /api/admin/products
export interface ProductListQuery {
  q?: string;            // busca en sku, model, name, brand
  brand?: string;        // marca exacta (columna brand)
  submarca?: string;     // attrs.submarca (Square D, Telemecanique)
  linea?: string;        // attrs.linea (Línea 25, Zenit, Living Now…)
  cat?: string;          // slug de categoría
  sub?: string;          // slug de subcategoría
  status?: ProductStatus;
  active?: "1" | "0";    // omitido = todos
  page?: number;         // desde 1
  pageSize?: number;     // default 50, máx 200
}
export interface ProductListResponse { items: Product[]; total: number }
// GET /api/admin/products?marcas=1 → BrandCount[] (todos los productos; submarca "" = la marca completa, linea "" = todas)
export interface BrandCount { brand: string; submarca: string; linea: string; count: number }

/** Body de POST (crear: name y category requeridos) y PUT (parcial: solo lo enviado). */
export interface ProductInput {
  sku?: string | null;
  model?: string;
  name?: string;
  description?: string;
  longDescription?: string;
  brand?: string;
  category?: string;
  subcategory?: string;
  status?: ProductStatus;
  active?: boolean;
  featured?: boolean;
  isNew?: boolean;
  sortOrder?: number;
  images?: string[];         // URLs que empiezan con / o https://
  datasheets?: Datasheet[];  // url igual que images
  specs?: Record<string, string>;
  attrs?: Record<string, string>;
  variantGroup?: string | null;
  variantLabel?: string | null;
}
// POST → 201 Product | 400 | 409 (sku repetido). PUT /[id] → 200 Product | 400 | 404 | 409.
// GET /[id] → 200 Product | 404. DELETE /[id] → 200 {ok} | 401/403 | 404 (solo admin; guarda copia en productos_borrados). Para ocultar: PUT {active:false}.

// POST /api/admin/upload (multipart: file, kind=image|pdf) → 201 UploadResponse | 400 | 413
export interface UploadResponse { url: string }

// POST /api/admin/importar (multipart: file, hoja opcional; ?apply=1 aplica) → 200 ImportReport | 400 (con ImportSheets si se pudo abrir)
export interface ImportError { fila: number; mensaje: string }
export interface ImportChange { campo: string; antes: string; despues: string } // campo = columna del Excel
export interface ImportDetail {
  fila: number;
  accion: "crear" | "actualizar" | "desactivar" | "eliminar";
  sku: string;
  modelo: string;
  nombre: string;
  cambios: ImportChange[]; // solo en actualizar / desactivar
}
export interface ImportReport extends ImportSheets {
  ignoradas: string[];      // encabezados que no son de la plantilla: no se importan
  crear: number;
  actualizar: number;
  desactivar: number;
  eliminar: number;
  sinCambios: number;       // filas iguales a lo guardado: no se escriben
  errores: ImportError[];   // filas que se omiten
  avisos: ImportError[];    // filas que sí se importan, sin el filtro que no aplica
  aplicado: boolean;
  detalle?: ImportDetail[]; // solo vista previa: máx. 500, primero eliminar y desactivar
  omitidos?: number;        // artículos que no caben en detalle
}

// GET/PUT /api/admin/settings/status-labels → StatusLabels
export type StatusLabels = Record<ProductStatus, { label: string; color: string }>;

// GET /api/admin/catalogs → Catalog[]; POST → 201 Catalog; PUT /[id] (parcial) → Catalog; DELETE /[id] → OkResponse
export interface Catalog {
  id: number;
  brand: string;
  title: string;
  description: string;
  file: string; // URL del PDF; "" = "Próximamente"
  sortOrder: number;
}
export type CatalogInput = Partial<Omit<Catalog, "id">>;

// GET /api/admin/banners → Banner[] (todos); POST → 201 Banner; PUT /[id] (parcial) → Banner; DELETE /[id] → OkResponse
export interface Banner { id: number; title: string; image: string; imageMobile: string; href: string; active: boolean; sortOrder: number }
export type BannerInput = Partial<Omit<Banner, "id">>;

// Solo rol admin (el auxiliar recibe 403). Nunca se devuelve el hash de contraseña.
// GET /api/admin/users → AdminUser[]; POST (email, role, password ≥10 requeridos) → 201 AdminUser | 400 | 409
// PUT /[id] (parcial; password = restablecer) → AdminUser | 400 | 404 | 409; DELETE /[id] → OkResponse
export type AdminRole = "admin" | "auxiliar";
export interface AdminUser {
  id: number;
  email: string;
  name: string;
  role: AdminRole;
  active: boolean;
  createdAt: string;
}
export interface AdminUserInput {
  email?: string;
  name?: string;
  role?: AdminRole;
  active?: boolean;
  password?: string;
}
