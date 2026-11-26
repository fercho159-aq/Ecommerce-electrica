
/** @type {import("next").NextConfig} */
const nextConfig = {
  images: {
    unoptimized: true,
  },
  async redirects() {
    return [
      { source: "/checkout", destination: "/productos", permanent: false },
      // Ocultos por ahora (las páginas se conservan)
      { source: "/nosotros", destination: "/", permanent: false },
      { source: "/blog", destination: "/", permanent: false },
      { source: "/blog/:path*", destination: "/", permanent: false },
      { source: "/politicas/envio", destination: "/", permanent: false },
    ];
  },
};

export default nextConfig;
