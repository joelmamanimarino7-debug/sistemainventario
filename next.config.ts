import type { NextConfig } from "next";

// Dirección pública cuando el sistema se abre desde internet con Cloudflare Tunnel
// (ej. DOMINIO_REMOTO=modavalentina.jmsoluciones.com en el archivo .env.local).
// Se pueden poner varias separadas por coma. Ver docs/acceso-remoto.md.
const dominiosRemotos = (process.env.DOMINIO_REMOTO ?? "")
  .split(",")
  .map((d) => d.trim().replace(/^https?:\/\//, "").replace(/\/.*$/, ""))
  .filter(Boolean);

const nextConfig: NextConfig = {
  serverExternalPackages: ["better-sqlite3", "sharp"],
  poweredByHeader: false,
  // Permite abrir el modo desarrollo desde celulares de la red local (npm run movil).
  allowedDevOrigins: ["192.168.*.*", "10.*.*.*", "172.*.*.*", "*.local", ...dominiosRemotos],
  experimental: {
    serverActions: {
      // Permite subir fotos tomadas con el celular (suelen pesar varios MB).
      bodySizeLimit: "20mb",
      // Los formularios también funcionan cuando se entra por la dirección del túnel.
      allowedOrigins: dominiosRemotos,
    },
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          // Nadie puede meter el sistema dentro de otra página (engaños de "clic").
          { key: "X-Frame-Options", value: "DENY" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "same-origin" },
        ],
      },
    ];
  },
};

export default nextConfig;
