import type { NextConfig } from "next";
import { ADMIN_BASE_PATH } from "./src/config/site-urls";

const nextConfig: NextConfig = {
  distDir: process.env.NEXT_DIST_DIR || ".next",
  // Keep bound origin (`127.0.0.1:<port>`) intact across Proxy/Middleware rewrites
  // so `resolve-routes` treats them as internal instead of proxying https://localhost:<port>.
  skipProxyUrlNormalize: true,
  typescript: {
    ignoreBuildErrors: false,
  },
  async headers() {
    const isProd = process.env.NODE_ENV === "production";
    const strictScriptSrc = isProd
      ? "script-src 'self' 'unsafe-inline' https://accounts.google.com https://js.stripe.com https://www.googletagmanager.com https://www.google-analytics.com https://www.googleadservices.com https://googleads.g.doubleclick.net https://www.google.com"
      : "script-src 'self' 'unsafe-inline' 'unsafe-eval' https://accounts.google.com https://js.stripe.com https://www.googletagmanager.com https://www.google-analytics.com https://www.googleadservices.com https://googleads.g.doubleclick.net https://www.google.com";
    // Storefront pages permit admin-configured external HTTPS chat/tracking widgets
    // (including REVE Chat, which calls eval() for widget config parsing and loads fonts/styles/WebSockets)
    // while keeping admin/dashboard routes strictly locked down.
    const storefrontScriptSrc = isProd
      ? `${strictScriptSrc} 'unsafe-eval' https:`
      : `${strictScriptSrc} https:`;
    const strictStyleSrc = "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com https://accounts.google.com";
    const storefrontStyleSrc = `${strictStyleSrc} https://static.revechat.ai https://unpkg.com`;
    const strictFontSrc = "font-src 'self' data: https://fonts.gstatic.com";
    const storefrontFontSrc = `${strictFontSrc} https://static.revechat.ai https://unpkg.com`;
    const strictConnectSrc = "connect-src 'self' https: http://127.0.0.1:* http://localhost:*";
    const storefrontConnectSrc = `${strictConnectSrc} wss://*.revechat.ai`;

    const buildSecurityHeaders = (allowBlobFrames: boolean, allowStorefrontWidgets: boolean) => [
      { key: "X-Content-Type-Options", value: "nosniff" },
      { key: "X-Frame-Options", value: "SAMEORIGIN" },
      { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
      {
        key: "Permissions-Policy",
        value: "camera=(), microphone=(), geolocation=()",
      },
      { key: "X-DNS-Prefetch-Control", value: "on" },
      {
        key: "Content-Security-Policy",
        value: [
          "default-src 'self'",
          "base-uri 'self'",
          "object-src 'none'",
          "frame-ancestors 'self'",
          "form-action 'self' https://accounts.google.com",
          "img-src 'self' data: blob: https: http://127.0.0.1:* http://localhost:*",
          "media-src 'self' data: blob: https: http://127.0.0.1:* http://localhost:*",
          allowStorefrontWidgets ? storefrontScriptSrc : strictScriptSrc,
          allowStorefrontWidgets ? storefrontStyleSrc : strictStyleSrc,
          allowStorefrontWidgets ? storefrontFontSrc : strictFontSrc,
          allowStorefrontWidgets ? storefrontConnectSrc : strictConnectSrc,
          allowBlobFrames
            ? "frame-src 'self' blob: https://accounts.google.com https://js.stripe.com https://www.googletagmanager.com"
            : "frame-src 'self' https://accounts.google.com https://js.stripe.com https://www.googletagmanager.com",
        ].join("; "),
      },
    ];

    const storefrontHeaders = buildSecurityHeaders(false, true);
    // Scoped frame-src blob: and strict script-src allowlist for authenticated admin and customer document preview routes; keep object-src 'none'.
    const documentPreviewHeaders = buildSecurityHeaders(true, false);

    return [
      {
        source: "/:path*",
        headers: storefrontHeaders,
      },
      {
        source: `${ADMIN_BASE_PATH}/:path*`,
        headers: documentPreviewHeaders,
      },
      {
        source: "/dashboard/:path*",
        headers: documentPreviewHeaders,
      },
      {
        source: "/:path*",
        has: [{ type: "header", key: "x-admin-app", value: "true" }],
        headers: documentPreviewHeaders,
      },
    ];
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
    dangerouslyAllowLocalIP: process.env.NODE_ENV !== "production",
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
