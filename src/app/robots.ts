import type { MetadataRoute } from "next";
import { BASE } from "@/app/sitemap";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: "*", allow: "/", disallow: ["/admin", "/api", "/wa"] },
    sitemap: `${BASE}/sitemap.xml`,
  };
}
