import type { NextConfig } from "next";
import { ADMIN_BASE_PATH } from "./src/config/site-urls";

const nextConfig: NextConfig = {
  distDir: process.env.NEXT_DIST_DIR || ".next",
  // Keep bound origin (`127.0.0.1:<port>`) intact across Proxy/Middleware rewrites
  // so `resolve-routes` treats them as internal instead of proxying https://localhost:<port>.
  skipProxyUrlNormalize: true,
  typescript: {
    ignoreBuildErrors: true,
  },
  async redirects() {
    return [
      {
        source: "/register",
        destination: "/signup",
        permanent: false,
      },
      {
        source: "/orders",
        destination: "/dashboard/orders",
        permanent: false,
      },
      {
        source: "/account",
        destination: "/profile",
        permanent: false,
      },
      {
        source: "/addresses",
        destination: "/dashboard/addresses",
        permanent: false,
      },
      {
        source: "/quotations",
        destination: "/dashboard/quotes",
        permanent: false,
      },
      {
        source: "/dashboard/reorder",
        destination: "/dashboard/orders",
        permanent: false,
      },
    ];
  },
  async rewrites() {
    const rawApiUrl = process.env.NEXT_PUBLIC_API_URL || "http://127.0.0.1:8000/api/v1";
    const apiBase = rawApiUrl.replace(/\/api\/v1\/?$/, "/api").replace(/\/$/, "");
    return [
      {
        source: "/api/:path*",
        destination: `${apiBase}/:path*`,
      },
      {
        source: `${ADMIN_BASE_PATH}/api/:path*`,
        destination: `${apiBase}/:path*`,
      },
      {
        source: `${ADMIN_BASE_PATH}/storage/:path*`,
        destination: "/storage/:path*",
      },
    ];
  },
  images: {
    dangerouslyAllowLocalIP: true,
    dangerouslyAllowSVG: true,
    contentDispositionType: "attachment",
    contentSecurityPolicy: "default-src 'self'; script-src 'none'; sandbox;",
    remotePatterns: [
      {
        protocol: "https",
        hostname: "ayaanclothing.com",
      },
      {
        protocol: "https",
        hostname: "www.ayaanclothing.com",
      },
      {
        protocol: "https",
        hostname: "images.unsplash.com",
      },
      {
        protocol: "https",
        hostname: "images.pexels.com",
      },
      {
        protocol: "https",
        hostname: "placehold.co",
      },
      {
        protocol: "https",
        hostname: "via.placeholder.com",
      },
      {
        protocol: "http",
        hostname: "127.0.0.1",
        port: "8000",
      },
      {
        protocol: "http",
        hostname: "localhost",
        port: "8000",
      },
      {
        protocol: "http",
        hostname: "127.0.0.1",
        port: "3000",
      },
      {
        protocol: "http",
        hostname: "localhost",
        port: "3000",
      },
      {
        protocol: "http",
        hostname: "127.0.0.1",
      },
      {
        protocol: "http",
        hostname: "localhost",
      },
      {
        protocol: "https",
        hostname: "**.amazonaws.com",
      },
    ],
  },
};

export default nextConfig;
