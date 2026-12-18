// Banners activos de la portada (tabla banners). Solo servidor.
import type { Banner } from "@/lib/admin-api";
import { pool } from "@/lib/catalog";

export async function getBanners(): Promise<Banner[]> {
  try {
    const { rows } = await pool.query(
      `select id, title, image, image_mobile as "imageMobile", href, active, sort_order as "sortOrder" from banners where active order by sort_order, id`);
    return rows;
  } catch (e) {
    console.error("getBanners:", e); // tabla ausente o BD caída: la portada cae al hero fijo
    return [];
  }
}
