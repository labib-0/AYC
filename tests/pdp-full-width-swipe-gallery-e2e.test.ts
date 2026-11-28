/**
 * REAL HEADLESS CHROME E2E VERIFICATION SUITE:
 * AYC PDP — Exact 4:5 Portrait Main Gallery & Thumbnails, Zero-Crop Multi-Ratio Presentation,
 * Transparent Container, Swipeable Carousel, Video Integration, and 7-Viewport Responsiveness.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { spawn, type ChildProcess } from "node:child_process";
import puppeteer, { type Browser, type Page } from "puppeteer-core";

const CHROME_PATH =
  process.env.CHROME_PATH ||
  [
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "/usr/bin/google-chrome",
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser",
  ].find((p) => fs.existsSync(p)) ||
  "";

const ARTIFACT_DIR = process.env.ARTIFACT_DIR || path.join(os.tmpdir(), "ayc-pdp-swipe-e2e");
const API_PORT = 4205;
const NEXT_PORT = 3205;
const BASE_URL = `http://127.0.0.1:${NEXT_PORT}`;

const CONTROLLED_FIXTURES: Record<string, { w: number; h: number; bg: string; border: string; label: string }> = {
  "portrait-4x5.svg": { w: 400, h: 500, bg: "#e6f4ea", border: "#176b52", label: "4:5 PORTRAIT" },
  "square-1x1.svg": { w: 500, h: 500, bg: "#fff4e5", border: "#9b5110", label: "1:1 SQUARE" },
  "portrait-3x4.svg": { w: 300, h: 400, bg: "#e8f0fe", border: "#1967d2", label: "3:4 PORTRAIT" },
  "landscape-16x9.svg": { w: 800, h: 450, bg: "#fce8e6", border: "#c5221f", label: "16:9 LANDSCAPE" },
  "tall-2x5.svg": { w: 200, h: 500, bg: "#f3e8fd", border: "#7627bb", label: "2:5 TALL" },
};

function makeFixtureSvg(cfg: { w: number; h: number; bg: string; border: string; label: string }): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${cfg.w}" height="${cfg.h}" viewBox="0 0 ${cfg.w} ${cfg.h}">
    <rect x="0" y="0" width="${cfg.w}" height="${cfg.h}" fill="${cfg.bg}" />
    <rect x="4" y="4" width="${cfg.w - 8}" height="${cfg.h - 8}" fill="none" stroke="${cfg.border}" stroke-width="8" />
    <text x="50%" y="50%" dominant-baseline="middle" text-anchor="middle" font-family="Arial, sans-serif" font-size="24" font-weight="700" fill="${cfg.border}">${cfg.label} (${cfg.w}x${cfg.h})</text>
  </svg>`;
}

const MULTI_MEDIA_IMAGES = [
  `http://127.0.0.1:${API_PORT}/fixtures/portrait-4x5.svg`,
  `http://127.0.0.1:${API_PORT}/fixtures/square-1x1.svg`,
  `http://127.0.0.1:${API_PORT}/fixtures/portrait-3x4.svg`,
  `http://127.0.0.1:${API_PORT}/fixtures/landscape-16x9.svg`,
  `http://127.0.0.1:${API_PORT}/fixtures/tall-2x5.svg`,
  "/brands/zara.svg",
  "/brands/mango.svg",
  "/brands/hm.svg",
];

const PRODUCT_WITH_VIDEO = {
  id: 9501,
  name: "ZARA Heavyweight Export Trench Coat",
  slug: "zara-heavyweight-export-trench-coat",
  sku: "ZARA-TC-9501",
  brand: "ZARA",
  brand_id: "7",
  brand_logo: "/brands/zara.svg",
  brand_data: { id: 7, name: "ZARA", slug: "zara", logo_url: "/brands/zara.svg" },
  category_name: "Coats",
  audience: "WOMEN",
  design_type: "ORIGINAL",
  status: "published",
  is_hidden_from_storefront: false,
  has_valid_price: true,
  moq: 100,
  stock: 800,
  available_stock: 800,
  full_stock_quantity: 800,
  standard_price: 22.0,
  wholesale_price: 22.0,
  bulk_pricing_enabled: true,
  bulk_threshold: 300,
  bulk_price: 19.5,
  full_stock_price: 17.5,
  colors: ["Sand", "Olive", "Black"],
  sizes: ["S", "M", "L", "XL"],
  material: "100% Combed Twill Cotton",
  material_configured: true,
  description: "Export woven cotton gabardine trench coat with full lining and storm flap.",
  video_url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
  package_assortment_visible: true,
  shipping_door_to_door_default_usd: 2.8,
  shipping_sea_cargo_default_usd: 1.15,
  shipping_country_rates: [],
  shipping_package_profiles: [
    {
      is_active: true,
      package_quantity: 100,
      carton_count: 4,
      carton_length: 60,
      carton_width: 40,
      carton_height: 30,
      dimension_unit: "cm",
      gross_weight: 22,
      net_weight: 20,
      weight_unit: "kg",
    },
  ],
  images: MULTI_MEDIA_IMAGES,
};

// Valid 1.5s 320x180 (16:9) faststart H.264 Baseline MP4 fixture for real browser playback & frame preview tests
const MP4_BASE64 =
  "AAAAHGZ0eXBtcDQyAAAAAWlzb21tcDQxbXA0MgAAA9dtb292AAAAbG12aGQAAAAA5zDV6+cw1esAAAJYAAADhQABAAABAAAAAAAAAAAAAAAAAQAAAAAAAAAAAAAAAAAAAAEAAAAAAAAAAAAAAAAAAEAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAACAAADY3RyYWsAAABcdGtoZAAAAAHnMNXr5zDV6wAAAAEAAAAAAAADhQAAAAAAAAAAAAAAAAAAAAAAAQAAAAAAAAAAAAAAAAAAAAEAAAAAAAAAAAAAAAAAAEAAAAABQAAAALQAAAAAACRlZHRzAAAAHGVsc3QAAAAAAAAAAQAAA4UAAAAAAAEAAAAAAtttZGlhAAAAIG1kaGQAAAAA5zDV6+cw1esAAAJYAAADhVXEAAAAAAAxaGRscgAAAAAAAAAAdmlkZQAAAAAAAAAAAAAAAENvcmUgTWVkaWEgVmlkZW8AAAACgm1pbmYAAAAUdm1oZAAAAAEAAAAAAAAAAAAAACRkaW5mAAAAHGRyZWYAAAAAAAAAAQAAAAx1cmwgAAAAAQAAAkJzdGJsAAAAmnN0c2QAAAAAAAAAAQAAAIphdmMxAAAAAAAAAAEAAAAAAAAAAAAAAAAAAAAAAUAAtABIAAAASAAAAAAAAAABAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAGP//AAAAIGF2Y0MBQgAN/+EACSdCAA2rgoM/OgEABCjOPIAAAAAKZmllbAEAAAAACmNocm0AAAAAAMhzdHRzAAAAAAAAABcAAAABAAAAJgAAAAEAAAAlAAAAAQAAACYAAAABAAAAJQAAAAEAAAAmAAAAAQAAACUAAAABAAAAJgAAAAEAAAAlAAAAAQAAACYAAAABAAAAJQAAAAEAAAAmAAAAAQAAACUAAAABAAAAJgAAAAEAAAAlAAAAAQAAACYAAAABAAAAJQAAAAEAAAAmAAAAAQAAACUAAAABAAAAJgAAAAEAAAAlAAAAAQAAACYAAAABAAAAJQAAAAIAAAAmAAAAJHNkdHAAAAAAICAgICAgICAgICAgICAgICAgICAgICAgAAAAKHN0c2MAAAAAAAAAAgAAAAEAAAAQAAAAAQAAAAIAAAAIAAAAAQAAAHRzdHN6AAAAAAAAAAAAAAAYAAABAgAAAOQAAADkAAAA5QAAAOQAAADlAAAA5gAAAOUAAADlAAAA5AAAAOMAAADjAAAA5AAAAOQAAADlAAAA5AAAAOUAAADjAAAA5QAAAOMAAADjAAAA5AAAAOYAAADlAAAAGHN0Y28AAAAAAAAAAgAABAMAABJmAAAAAW1kYXQAAAAAAAAVlQAAADYGBS1HVkrcXExDP5TvxRE80UOoAQAAAwABAwAAAwABAgABOIALAAADAAADAAADAPoMA5E/AYAAAADEJbggA7///giig+jgAF7xW++++++++++++++++++sVrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrwAAAABoGBRVHVkrcXExDP5TvxRE80UOoAwAAAwABgAAAAMIluBAA7///giig+jgAFb77777777777777777766666666666666666666666666666666666666666666666666666666666666666666666666666666666666666666666666666666666666666666666666666666666666666666666666666666666666666666666666666666666666666666666666666666666666666666666666668AAAABoGBRVHVkrcXExDP5TvxRE80UOoAwAAAwABgAAAAMIluCADP//+CKKD6OAAVvd999999999999999999brrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrwAAABoGBRVHVkrcXExDP5TvxRE80UOoAwAAAwABgAAAAMMluBAAr///giigPo4ABW9X333333333333333331quuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuvAAAAAaBgUVR1ZK3FxMQz+U78URPNFDqAMAAAMAAYAAAADCJbggAj///giigP8cAArfffffffffffffffffffXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXgAAAAaBgUVR1ZK3FxMQz+U78URPNFDqAMAAAMAAYAAAADDJbgQAb///giigP8cAAje77777777777777777763XXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXgAAAAGgYFFUdWStxcTEM/lO/FETzRQ6gDAAADAAGAAAAAxCW4IB///4IooA+OxwACd4rffffffffffffffffffWK1111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111114AAAAaBgUVR1ZK3FxMQz+U78URPNFDqAMAAAMAAYAAAADDJbgQB///4IooA+OMcAG93333333333333333331uuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuvAAAAAGgYFFUdWStxcTEM/lO/FETzRQ6gDAAADAAGAAAAAwyW4IB///4IooD44McBvFb777777777777777776xWuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuvAAAABoGBRVHVkrcXExDP5TvxRE80UOoAwAAAwABgAAAAMIluBAH///giigPjgxxvd999999999999999999brrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrwAAAABoGBRVHVkrcXExDP5TvxRE80UOoAwAAAwABgAAAAMEluCAf//+CKKD44NeK3333333333333333331itddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddeAAAAGgYFFUdWStxcTEM/lO/FETzRQ6gDAAADAAGAAAAAwSW4EAf//+CKKD44DH3u++++++++++++++++++t1111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111114AAAAaBgUVR1ZK3FxMQz+U78URPNFDqAMAAAMAAYAAAADCJbggH///giig+OAxw3q++++++++++++++++++tV111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111114AAAAAaBgUVR1ZK3FxMQz+U78URPNFDqAMAAAMAAYAAAADCJbgQB///4Ioo+OAMcA3u++++++++++++++++++t1111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111114AAAAaBgUVR1ZK3FxMQz+U78URPNFDqAMAAAMAAYAAAADDJbggH///giij44AMcADer7777777777777777761XXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXgAAAAGgYFFUdWStxcTEM/lO/FETzRQ6gDAAADAAGAAAAAwiW4EAeIxQAGOADHAAKXu++++++++++++++++++t1111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111114AAAAGgYFFUdWStxcTEM/lO/FETzRQ6gDAAADAAGAAAAAwyW4IB///4Ior44AMcAAxfffffffffffffffffffXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXgAAAABoGBRVHVkrcXExDP5TvxRE80UOoAwAAAwABgAAAAMEluBAHiMUBjgAMcAA5fffffffffffffffffffXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXgAAAAGgYFFUdWStxcTEM/lO/FETzRQ6gDAAADAAGAAAAAwyW4IB///4Ir8cABjgACAFfffffffffffffffffffXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXgAAABoGBRVHVkrcXExDP5TvxRE80UOoAwAAAwABgAAAAMEluBAHiNxwACMcAAQBr77777777777777777766666666666666666666666666666666666666666666666666666666666666666666666666666666666666666666666666666666666666666666666666666666666666666666666666666666666666666666666666666666666666666666666666666666666666666666666666668AAAAGgYFFUdWStxcTEM/lO/FETzRQ6gDAAADAAGAAAAAwSW4IB4jjgAE44AAgFX33333333333333333311111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111111114AAAAAaBgUVR1ZK3FxMQz+U78URPNFDqAMAAAMAAYAAAADCJbgQB4jFxwACccAAQDr77777777777777777766666666666666666666666666666666666666666666666666666666666666666666666666666666666666666666666666666666666666666666666666666666666666666666666666666666666666666666666666666666666666666666666666666666666666666666666666668AAAAAaBgUVR1ZK3FxMQz+U78URPNFDqAMAAAMAAYAAAADEJbggH///girxwACscAAQFL77777777777777777766666666666666666666666666666666666666666666666666666666666666666666666666666666666666666666666666666666666666666666666666666666666666666666666666666666666666666666666666666666666666666666666666666666666666666666666666668AAAABoGBRVHVkrcXExDP5TvxRE80UOoAwAAAwABgAAAAMMluBAHiMUAxwAC8cAAQGL77777777777777777766666666666666666666666666666666666666666666666666666666666666666666666666666666666666666666666666666666666666666666666666666666666666666666666666666666666666666666666666666666666666666666666666666666666666666666666666668A=";
const MP4_BUFFER = Buffer.from(MP4_BASE64, "base64");

const PRODUCT_WITH_DIRECT_VIDEO = {
  ...PRODUCT_WITH_VIDEO,
  id: 9502,
  name: "ZARA Direct MP4 Showcase Coat",
  slug: "zara-direct-mp4-showcase-coat",
  video_url: "/storage/fixtures/sample-product.mp4",
  images: [MULTI_MEDIA_IMAGES[0], MULTI_MEDIA_IMAGES[1], MULTI_MEDIA_IMAGES[3]],
};

const PRODUCT_WITH_POSTER_MP4 = {
  ...PRODUCT_WITH_VIDEO,
  id: 9503,
  name: "ZARA Poster MP4 Trench Coat",
  slug: "zara-poster-mp4-trench-coat",
  video_url: "/storage/fixtures/sample-product.mp4",
  video_poster: MULTI_MEDIA_IMAGES[3],
  images: [MULTI_MEDIA_IMAGES[0], MULTI_MEDIA_IMAGES[1], MULTI_MEDIA_IMAGES[2]],
};

const PRODUCT_WITH_UNSAFE_VIDEO = {
  ...PRODUCT_WITH_VIDEO,
  id: 9504,
  name: "ZARA Unsafe Video Rejection Check",
  slug: "zara-unsafe-video-rejection",
  video_url: "javascript:alert(1)",
  images: [MULTI_MEDIA_IMAGES[0], MULTI_MEDIA_IMAGES[1]],
};

const BRAND_SIBLINGS = [1, 2, 3, 4, 5].map((n) => ({
  id: 9510 + n,
  name: `ZARA Companion Knit #${n}`,
  slug: `zara-companion-knit-${n}`,
  sku: `ZARA-KN-${n}`,
  brand: "ZARA",
  brand_id: "7",
  status: "published",
  is_hidden_from_storefront: false,
  has_valid_price: true,
  moq: 50,
  stock: 400,
  available_stock: 400,
  standard_price: 11.0 + n,
  wholesale_price: 11.0 + n,
  images: ["/brands/zara.svg"],
}));

function startMockApi(): Promise<http.Server> {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const fullUrl = new URL(req.url || "/", `http://127.0.0.1:${API_PORT}`);
      const urlPath = fullUrl.pathname;

      if (urlPath.startsWith("/fixtures/")) {
        const name = urlPath.replace("/fixtures/", "");
        const fixture = CONTROLLED_FIXTURES[name];
        if (fixture) {
          res.setHeader("Content-Type", "image/svg+xml");
          res.setHeader("Cache-Control", "no-store");
          res.end(makeFixtureSvg(fixture));
          return;
        }
      }

      res.setHeader("Content-Type", "application/json");
      res.setHeader("Access-Control-Allow-Origin", BASE_URL);
      res.setHeader("Access-Control-Allow-Credentials", "true");

      if (req.method === "OPTIONS") {
        res.writeHead(204);
        res.end();
        return;
      }

      if (urlPath.includes("/internal/storefront/access-check")) {
        res.end(JSON.stringify({ success: true, allowed: true, blocked: false }));
        return;
      }

      if (urlPath.includes("/site-settings/public") || urlPath.includes("/settings/public")) {
        res.end(JSON.stringify({ success: true, data: { site_name: "AYAAN CLOTHING", logo_url: "/logo.png" } }));
        return;
      }

      if (urlPath.includes("/geolocation")) {
        res.end(
          JSON.stringify({
            success: true,
            detected: true,
            country_code: "US",
            country_name: "United States",
          })
        );
        return;
      }

      if (urlPath.endsWith(`/products/${PRODUCT_WITH_VIDEO.slug}`)) {
        res.end(JSON.stringify({ success: true, data: PRODUCT_WITH_VIDEO }));
        return;
      }

      if (urlPath.endsWith(`/products/${PRODUCT_WITH_DIRECT_VIDEO.slug}`)) {
        res.end(JSON.stringify({ success: true, data: PRODUCT_WITH_DIRECT_VIDEO }));
        return;
      }

      if (urlPath.endsWith(`/products/${PRODUCT_WITH_POSTER_MP4.slug}`)) {
        res.end(JSON.stringify({ success: true, data: PRODUCT_WITH_POSTER_MP4 }));
        return;
      }

      if (urlPath.endsWith(`/products/${PRODUCT_WITH_UNSAFE_VIDEO.slug}`)) {
        res.end(JSON.stringify({ success: true, data: PRODUCT_WITH_UNSAFE_VIDEO }));
        return;
      }

      if (urlPath.endsWith("/products")) {
        res.end(JSON.stringify({ success: true, data: [PRODUCT_WITH_VIDEO, ...BRAND_SIBLINGS] }));
        return;
      }

      if (urlPath.includes("/cart") || urlPath.includes("/wishlist")) {
        res.end(JSON.stringify({ success: true, data: { items: [], subtotal: 0, item_count: 0 } }));
        return;
      }

      if (urlPath.includes("/pricing/shipping")) {
        res.end(
          JSON.stringify({
            success: true,
            data: {
              country_code: "US",
              door_to_door_available: true,
              door_to_door_rate_usd: 2.8,
              sea_cargo_available: true,
              sea_cargo_rate_usd: 1.15,
              fob_available: true,
            },
          })
        );
        return;
      }

      res.end(JSON.stringify({ success: true, data: {} }));
    });
    server.listen(API_PORT, "127.0.0.1", () => resolve(server));
  });
}

async function waitForServer(url: string, timeoutMs = 45000): Promise<void> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.status < 500) return;
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 350));
  }
  throw new Error(`Timed out waiting for ${url}`);
}

async function swipeViewportHorizontally(page: Page, deltaX: number) {
  const rect = await page.$eval(".pdp-ref .photo-carousel-viewport", (el) => {
    const r = el.getBoundingClientRect();
    return { cx: r.left + r.width / 2, cy: r.top + r.height / 2 };
  });
  await page.mouse.move(rect.cx, rect.cy);
  await page.mouse.down();
  await page.mouse.move(rect.cx + deltaX, rect.cy + 4, { steps: 10 });
  await page.mouse.up();
  await new Promise((r) => setTimeout(r, 320));
}

async function run() {
  assert.ok(CHROME_PATH && fs.existsSync(CHROME_PATH), `Chrome missing at ${CHROME_PATH}`);
  fs.mkdirSync(ARTIFACT_DIR, { recursive: true });

  const apiServer = await startMockApi();
  const nextProc: ChildProcess = spawn(
    "npx",
    ["next", "dev", "-p", String(NEXT_PORT), "-H", "127.0.0.1"],
    {
      cwd: process.cwd(),
      env: {
        ...process.env,
        NODE_ENV: "development",
        INTERNAL_API_URL: `http://127.0.0.1:${API_PORT}/api/v1`,
        API_URL: `http://127.0.0.1:${API_PORT}/api/v1`,
        INTERNAL_API_SECRET: "test-internal-secret",
        NEXT_PUBLIC_API_URL: `http://127.0.0.1:${API_PORT}/api/v1`,
        PORT: String(NEXT_PORT),
      },
      stdio: ["ignore", "pipe", "pipe"],
    }
  );

  let browser: Browser | null = null;
  try {
    await waitForServer(`${BASE_URL}/brands/zara.svg`, 60000);
    await waitForServer(`${BASE_URL}/products/${PRODUCT_WITH_VIDEO.slug}`, 60000);

    browser = await puppeteer.launch({
      headless: true,
      executablePath: CHROME_PATH,
      args: ["--no-sandbox", "--disable-setuid-sandbox"],
    });
    const page = await browser.newPage();
    await page.setRequestInterception(true);
    page.on("request", (req) => {
      if (req.url().includes("/storage/fixtures/sample-product.mp4")) {
        const range = req.headers()["range"];
        if (range) {
          const match = /bytes=(\d+)-(\d*)/.exec(range);
          const start = match ? Number(match[1]) : 0;
          const end = match && match[2] ? Math.min(Number(match[2]), MP4_BUFFER.length - 1) : MP4_BUFFER.length - 1;
          const chunk = MP4_BUFFER.subarray(start, end + 1);
          req.respond({
            status: 206,
            headers: {
              "Content-Type": "video/mp4",
              "Accept-Ranges": "bytes",
              "Content-Range": `bytes ${start}-${end}/${MP4_BUFFER.length}`,
              "Content-Length": String(chunk.length),
              "Cache-Control": "no-store",
            },
            body: chunk,
          });
          return;
        }
        req.respond({
          status: 200,
          headers: {
            "Content-Type": "video/mp4",
            "Accept-Ranges": "bytes",
            "Content-Length": String(MP4_BUFFER.length),
            "Cache-Control": "no-store",
          },
          body: MP4_BUFFER,
        });
        return;
      }
      req.continue();
    });
    const pageErrors: string[] = [];
    page.on("pageerror", (e) => pageErrors.push(e instanceof Error ? e.message : String(e)));

    // 1. Desktop 1600px: verify landing-page container parity, 4:5 portrait frame, transparent surfaces & 4:5 thumbnails
    await page.setViewport({ width: 1600, height: 1000 });
    await page.goto(`${BASE_URL}/products/${PRODUCT_WITH_VIDEO.slug}`, { waitUntil: "networkidle2" });
    await page.waitForSelector(".pdp-ref .thumbs .thumb", { timeout: 25000 });

    const desktop1600 = await page.evaluate(() => {
      const wrap = document.querySelector(".pdp-ref .wrap") as HTMLElement;
      const photo = document.querySelector(".pdp-ref .photo") as HTMLElement;
      const viewport = document.querySelector(".pdp-ref .photo-carousel-viewport") as HTMLElement;
      const activeSlide = document.querySelector('.pdp-ref .photo-slide[aria-hidden="false"]') as HTMLElement;
      const activeBtn = activeSlide.querySelector(".photo-media-btn") as HTMLElement;
      const thumbs = Array.from(document.querySelectorAll(".pdp-ref .thumbs .thumb"));
      const thumbsRail = document.querySelector(".pdp-ref .thumbs") as HTMLElement;
      const thumbLabels = thumbs.map((el) => el.getAttribute("aria-label") || "");
      const thumbTexts = thumbs.map((el) => (el.textContent || "").trim());
      const thumbRatios = thumbs.map((el) => {
        const r = el.getBoundingClientRect();
        const img = el.querySelector("img");
        return {
          w: Math.round(r.width),
          h: Math.round(r.height),
          ratio: Number((r.width / r.height).toFixed(3)),
          imgFit: img ? getComputedStyle(img).objectFit : null,
        };
      });
      const photoRect = photo.getBoundingClientRect();
      const vpRect = viewport.getBoundingClientRect();
      return {
        wrapWidth: Math.round(wrap.getBoundingClientRect().width),
        photoWidth: Math.round(photoRect.width),
        photoHeight: Math.round(photoRect.height),
        photoRatio: Number((photoRect.width / photoRect.height).toFixed(3)),
        vpRatio: Number((vpRect.width / vpRect.height).toFixed(3)),
        photoBg: getComputedStyle(photo).backgroundColor,
        vpBg: getComputedStyle(viewport).backgroundColor,
        slideBg: getComputedStyle(activeSlide).backgroundColor,
        btnBg: getComputedStyle(activeBtn).backgroundColor,
        photoBorder: getComputedStyle(photo).borderTopWidth,
        thumbCount: thumbs.length,
        lastThumbLabel: thumbLabels[thumbLabels.length - 1],
        hasPlusOverflowTile: thumbTexts.some((t) => /^\+\s*\d+$/.test(t)),
        flexWrap: getComputedStyle(thumbsRail).flexWrap,
        thumbRatios,
        overflowPx: document.documentElement.scrollWidth - window.innerWidth,
      };
    });

    assert.ok(desktop1600.wrapWidth >= 1580, `Expected wide PDP wrap matching landing page, got ${desktop1600.wrapWidth}`);
    assert.ok(
      desktop1600.photoWidth >= 460 && desktop1600.photoWidth <= 560,
      `Expected balanced portrait gallery max-width <=560px at 1600px, got ${desktop1600.photoWidth}`
    );
    assert.ok(Math.abs(desktop1600.photoRatio - 0.8) <= 0.015, `Expected .photo ratio 0.80 (4:5), got ${desktop1600.photoRatio}`);
    assert.ok(Math.abs(desktop1600.vpRatio - 0.8) <= 0.015, `Expected .photo-carousel-viewport ratio 0.80 (4:5), got ${desktop1600.vpRatio}`);
    assert.equal(desktop1600.photoBg, "rgba(0, 0, 0, 0)");
    assert.equal(desktop1600.vpBg, "rgba(0, 0, 0, 0)");
    assert.equal(desktop1600.slideBg, "rgba(0, 0, 0, 0)");
    assert.equal(desktop1600.btnBg, "rgba(0, 0, 0, 0)");
    assert.equal(desktop1600.photoBorder, "0px");
    assert.equal(desktop1600.thumbCount, MULTI_MEDIA_IMAGES.length + 1);
    assert.equal(desktop1600.lastThumbLabel, "Play product video");
    assert.equal(desktop1600.hasPlusOverflowTile, false);
    assert.equal(desktop1600.flexWrap, "nowrap");
    assert.equal(desktop1600.overflowPx, 0);
    for (const tr of desktop1600.thumbRatios) {
      assert.equal(tr.w, 68);
      assert.equal(tr.h, 85);
      assert.ok(Math.abs(tr.ratio - 0.8) <= 0.02, `Expected 4:5 thumbnail tile, got ${tr.w}x${tr.h}`);
      if (tr.imgFit !== null) {
        assert.equal(tr.imgFit, "contain", "Thumbnail image must never use cover/crop");
      }
    }

    // 2. Verify controlled multi-ratio images (4:5, 1:1, 3:4, 16:9, 2:5):
    //    frame NEVER changes size & EVERY image is 100% contained without cropping
    const initialFrame = { width: desktop1600.photoWidth, height: desktop1600.photoHeight };
    const ratioTests = [
      { idx: 1, expectedNatRatio: 0.8, label: "4:5 portrait" },
      { idx: 2, expectedNatRatio: 1.0, label: "1:1 square" },
      { idx: 3, expectedNatRatio: 0.75, label: "3:4 portrait" },
      { idx: 4, expectedNatRatio: 16 / 9, label: "16:9 landscape" },
      { idx: 5, expectedNatRatio: 0.4, label: "2:5 tall portrait" },
    ];
    for (const tc of ratioTests) {
      await page.click(`.pdp-ref .thumbs button[aria-label="Show photo ${tc.idx}"]`);
      await page.waitForFunction(
        (expected) => document.querySelector(".pdp-ref .photo-counter")?.textContent?.trim() === `${expected} / 9`,
        { timeout: 5000 },
        tc.idx
      );
      await new Promise((r) => setTimeout(r, 150));
      const slideCheck = await page.evaluate((slideIdx) => {
        const photo = document.querySelector(".pdp-ref .photo") as HTMLElement;
        const slide = document.querySelectorAll(".pdp-ref .photo-slide")[slideIdx - 1] as HTMLElement;
        const img = slide.querySelector("img.photo-img") as HTMLImageElement;
        const pr = photo.getBoundingClientRect();
        const ir = img.getBoundingClientRect();
        const cs = getComputedStyle(img);
        const natRatio = img.naturalWidth / img.naturalHeight;
        const boxRatio = ir.width / ir.height;
        // Compute exact painted rect under object-fit: contain; object-position: center
        const scale = Math.min(ir.width / img.naturalWidth, ir.height / img.naturalHeight);
        const paintedW = img.naturalWidth * scale;
        const paintedH = img.naturalHeight * scale;
        return {
          frameW: Math.round(pr.width),
          frameH: Math.round(pr.height),
          complete: img.complete && img.naturalWidth > 0,
          objectFit: cs.objectFit,
          objectPosition: cs.objectPosition,
          natRatio,
          boxRatio,
          paintedW,
          paintedH,
          slideW: ir.width,
          slideH: ir.height,
        };
      }, tc.idx);

      assert.equal(slideCheck.frameW, initialFrame.width, `Frame width shifted on ${tc.label}`);
      assert.equal(slideCheck.frameH, initialFrame.height, `Frame height shifted on ${tc.label}`);
      assert.equal(slideCheck.complete, true, `${tc.label} image failed to load`);
      assert.equal(slideCheck.objectFit, "contain", `${tc.label} must use object-fit: contain`);
      assert.equal(slideCheck.objectPosition, "50% 50%", `${tc.label} must center inside 4:5 frame`);
      assert.ok(
        Math.abs(slideCheck.natRatio - tc.expectedNatRatio) <= 0.02,
        `${tc.label} expected natural ratio ${tc.expectedNatRatio}, got ${slideCheck.natRatio}`
      );
      assert.ok(
        slideCheck.paintedW <= slideCheck.slideW + 0.5 && slideCheck.paintedH <= slideCheck.slideH + 0.5,
        `${tc.label} overflowed frame bounds (would crop)`
      );
      if (tc.idx === 2 || tc.idx === 4) {
        // 1:1 square & 16:9 landscape must leave transparent vertical space above & below inside 4:5 frame
        assert.ok(
          slideCheck.paintedH < slideCheck.slideH - 20,
          `${tc.label} must keep vertical transparent letterbox inside 4:5 portrait frame`
        );
      }
      if (tc.idx === 5) {
        // 2:5 tall portrait must leave transparent horizontal space left & right inside 4:5 frame
        assert.ok(
          slideCheck.paintedW < slideCheck.slideW - 20,
          `${tc.label} must keep horizontal transparent space inside 4:5 portrait frame`
        );
      }
    }

    // Return to photo 1 and capture key aspect screenshots (4:5 portrait + 16:9 landscape + 1:1 square)
    await page.click('.pdp-ref .thumbs button[aria-label="Show photo 4"]');
    await new Promise((r) => setTimeout(r, 250));
    await page.screenshot({ path: path.join(ARTIFACT_DIR, "pdp_4x5_landscape_1600.png"), fullPage: false });
    await page.click('.pdp-ref .thumbs button[aria-label="Show photo 1"]');
    await new Promise((r) => setTimeout(r, 250));

    // 3. Desktop Mouse-Drag Lifecycle (Tests A–F)
    const stageCenter = await page.$eval(".pdp-ref .photo-carousel-viewport", (el) => {
      const r = el.getBoundingClientRect();
      return { cx: r.left + r.width / 2, cy: r.top + r.height / 2 };
    });

    // Test A — Hover & cursor feedback: moving mouse without pressing must never change image
    const idleCursor = await page.$eval(
      '.pdp-ref .photo-slide[aria-hidden="false"] .photo-media-btn',
      (el) => getComputedStyle(el).cursor
    );
    assert.equal(idleCursor, "grab", `Expected cursor: grab on idle gallery, got ${idleCursor}`);
    await page.mouse.move(stageCenter.cx - 120, stageCenter.cy);
    await page.mouse.move(stageCenter.cx + 120, stageCenter.cy, { steps: 10 });
    await page.mouse.move(stageCenter.cx, stageCenter.cy, { steps: 8 });
    await new Promise((r) => setTimeout(r, 150));
    assert.equal(
      await page.$eval(".pdp-ref .photo-counter", (el) => el.textContent?.trim()),
      "1 / 9",
      "Hovering and moving mouse over gallery must never switch slides"
    );

    // Test B — Left-button drag left: cursor -> grabbing while held, track follows, advances to photo 2 without lightbox
    await page.mouse.move(stageCenter.cx + 40, stageCenter.cy);
    await page.mouse.down({ button: "left" });
    await page.mouse.move(stageCenter.cx - 120, stageCenter.cy, { steps: 10 });
    const midDragState = await page.evaluate(() => {
      const vp = document.querySelector(".pdp-ref .photo-carousel-viewport") as HTMLElement;
      const btn = vp.querySelector('.photo-slide[aria-hidden="false"] .photo-media-btn') as HTMLElement;
      const track = vp.querySelector(".photo-carousel-track") as HTMLElement;
      return {
        isDragging: vp.classList.contains("is-dragging"),
        cursor: getComputedStyle(btn).cursor,
        transform: getComputedStyle(track).transform,
      };
    });
    assert.equal(midDragState.isDragging, true, "Viewport must enter is-dragging while holding & dragging left button");
    assert.equal(midDragState.cursor, "grabbing", "Cursor must show grabbing during active left-button drag");
    assert.notEqual(midDragState.transform, "none", "Track must visually follow active drag");
    await page.mouse.up({ button: "left" });
    await new Promise((r) => setTimeout(r, 320));

    const afterSwipeLeft = await page.evaluate(() => ({
      activeLabel: document.querySelector(".pdp-ref .thumb.active")?.getAttribute("aria-label"),
      lightboxOpen: Boolean(document.querySelector('div[aria-label$="image lightbox"]')),
      counterText: document.querySelector(".pdp-ref .photo-counter")?.textContent?.trim(),
      isDraggingAfterRelease: document.querySelector(".pdp-ref .photo-carousel-viewport")?.classList.contains("is-dragging"),
    }));
    assert.equal(afterSwipeLeft.activeLabel, "Show photo 2");
    assert.equal(afterSwipeLeft.lightboxOpen, false, "Dragging must not accidentally open lightbox");
    assert.equal(afterSwipeLeft.counterText, "2 / 9");
    assert.equal(afterSwipeLeft.isDraggingAfterRelease, false);

    // Test C — Reverse left-button drag right: returns to photo 1 cleanly without opening lightbox
    await swipeViewportHorizontally(page, 140);
    assert.equal(
      await page.$eval(".pdp-ref .thumb.active", (el) => el.getAttribute("aria-label")),
      "Show photo 1"
    );
    assert.equal(await page.$eval(".pdp-ref", () => Boolean(document.querySelector('div[aria-label$="image lightbox"]'))), false);

    // Test D — Small movement & sub-threshold drag:
    // D1: Tiny 3px micro-jitter click stays on slide 1 and preserves normal click -> lightbox open
    await page.mouse.move(stageCenter.cx, stageCenter.cy);
    await page.mouse.down({ button: "left" });
    await page.mouse.move(stageCenter.cx + 3, stageCenter.cy + 1, { steps: 2 });
    await page.mouse.up({ button: "left" });
    await page.waitForSelector('div[aria-label$="image lightbox"]', { timeout: 5000 });
    assert.equal(await page.$eval(".pdp-ref .photo-counter", (el) => el.textContent?.trim()), "1 / 9");
    await page.click('button[aria-label="Close lightbox"]');
    await page.waitForFunction(() => !document.querySelector('div[aria-label$="image lightbox"]'));

    // D2: Slow sub-threshold movement (20px > 8px drag intent, < 44px threshold, > 240ms) neither switches nor opens lightbox
    await page.mouse.move(stageCenter.cx, stageCenter.cy);
    await page.mouse.down({ button: "left" });
    await new Promise((r) => setTimeout(r, 270));
    await page.mouse.move(stageCenter.cx - 20, stageCenter.cy, { steps: 6 });
    await page.mouse.up({ button: "left" });
    await new Promise((r) => setTimeout(r, 150));
    assert.equal(await page.$eval(".pdp-ref .photo-counter", (el) => el.textContent?.trim()), "1 / 9");
    assert.equal(Boolean(await page.$('div[aria-label$="image lightbox"]')), false);

    // Test E — Right mouse button drag must never navigate or activate drag state
    await page.mouse.move(stageCenter.cx + 40, stageCenter.cy);
    await page.mouse.down({ button: "right" });
    await page.mouse.move(stageCenter.cx - 120, stageCenter.cy, { steps: 8 });
    const rightDragging = await page.$eval(".pdp-ref .photo-carousel-viewport", (el) =>
      el.classList.contains("is-dragging")
    );
    await page.mouse.up({ button: "right" });
    await new Promise((r) => setTimeout(r, 150));
    assert.equal(rightDragging, false, "Right mouse button must never enter dragging state");
    assert.equal(await page.$eval(".pdp-ref .photo-counter", (el) => el.textContent?.trim()), "1 / 9");

    // Test G (keyboard, trackpad horizontal wheel, arrow & zoom controls)
    await page.focus(".pdp-ref .gallery");
    await page.keyboard.press("ArrowRight");
    await page.waitForFunction(() => document.querySelector(".pdp-ref .photo-counter")?.textContent?.trim() === "2 / 9");
    await page.keyboard.press("ArrowLeft");
    await page.waitForFunction(() => document.querySelector(".pdp-ref .photo-counter")?.textContent?.trim() === "1 / 9");

    // Trackpad horizontal wheel scroll next -> 2 / 9
    await page.evaluate(() => {
      document
        .querySelector(".pdp-ref .photo-carousel-viewport")
        ?.dispatchEvent(new WheelEvent("wheel", { deltaX: 120, deltaY: 0, bubbles: true }));
    });
    await page.waitForFunction(() => document.querySelector(".pdp-ref .photo-counter")?.textContent?.trim() === "2 / 9");
    await page.click('.pdp-ref button[aria-label="Previous photo"]');
    await page.waitForFunction(() => document.querySelector(".pdp-ref .photo-counter")?.textContent?.trim() === "1 / 9");

    await page.click(".pdp-ref .photo-zoom-btn");
    await page.waitForSelector('div[aria-label$="image lightbox"]');
    await page.click('button[aria-label="Close lightbox"]');
    await page.waitForFunction(() => !document.querySelector('div[aria-label$="image lightbox"]'));

    // 4. Video embed slide uses the same 4:5 frame without cropping or autoplay audio
    await page.click('.pdp-ref .thumbs button[aria-label="Show photo 8"]');
    await new Promise((r) => setTimeout(r, 200));
    await page.click('.pdp-ref button[aria-label="Next photo"]');
    await page.waitForSelector(".pdp-ref .photo-video-wrap iframe");
    const videoCheck = await page.evaluate(() => {
      const photo = document.querySelector(".pdp-ref .photo") as HTMLElement;
      const iframe = document.querySelector(".pdp-ref .photo-video-wrap iframe") as HTMLIFrameElement;
      const pr = photo.getBoundingClientRect();
      const ir = iframe.getBoundingClientRect();
      return {
        frameW: Math.round(pr.width),
        frameH: Math.round(pr.height),
        src: iframe.getAttribute("src") || "",
        iframeW: Math.round(ir.width),
        iframeH: Math.round(ir.height),
        fitsWithoutCrop: ir.width <= pr.width + 1 && ir.height <= pr.height + 1 && ir.height < pr.height - 20,
      };
    });
    assert.equal(videoCheck.frameW, initialFrame.width);
    assert.equal(videoCheck.frameH, initialFrame.height);
    assert.equal(videoCheck.fitsWithoutCrop, true, `16:9 video iframe must fit uncropped inside 4:5 frame: ${JSON.stringify(videoCheck)}`);
    assert.ok(!videoCheck.src.includes("autoplay=1") && !videoCheck.src.includes("autoplay=true"));

    await page.click(".pdp-ref .photo-back-btn");
    await new Promise((r) => setTimeout(r, 200));
    assert.equal(
      await page.$eval(".pdp-ref .thumb.active", (el) => el.getAttribute("aria-label")),
      "Show photo 8"
    );

    // 5. Lightbox open on clean click
    await page.click('.pdp-ref .photo-slide[aria-hidden="false"] .photo-media-btn');
    await page.waitForSelector('div[aria-label$="image lightbox"]');
    await page.click('button[aria-label="Close lightbox"]');
    await page.waitForFunction(() => !document.querySelector('div[aria-label$="image lightbox"]'));

    // 6A. Verify HTML5 direct MP4 path WITHOUT poster:
    //     metadata preview in 4:5 thumbnail (never autoplaying), actual play, timeupdate, pause, and stop on switch to image
    await page.goto(`${BASE_URL}/products/${PRODUCT_WITH_DIRECT_VIDEO.slug}`, { waitUntil: "networkidle2" });
    await page.waitForSelector('button[aria-label="Play product video"]', { timeout: 25000 });

    const directThumbCheck = await page.evaluate(() => {
      const thumbs = Array.from(document.querySelectorAll(".pdp-ref .thumbs .thumb"));
      const lastThumb = thumbs[thumbs.length - 1] as HTMLElement;
      const thumbVideo = lastThumb.querySelector("video.thumb-video-poster") as HTMLVideoElement | null;
      const tr = lastThumb.getBoundingClientRect();
      return {
        thumbCount: thumbs.length,
        videoThumbCount: document.querySelectorAll(".pdp-ref .thumbs .thumb-video").length,
        lastIsVideo: lastThumb.classList.contains("thumb-video"),
        thumbRatio: Number((tr.width / tr.height).toFixed(3)),
        thumbHasVideoPreview: Boolean(thumbVideo),
        thumbVideoPaused: thumbVideo ? thumbVideo.paused : true,
        thumbVideoMuted: thumbVideo ? thumbVideo.muted : true,
        thumbVideoFit: thumbVideo ? getComputedStyle(thumbVideo).objectFit : null,
      };
    });
    assert.equal(directThumbCheck.thumbCount, 4, "All 3 images + 1 final video = 4 items");
    assert.equal(directThumbCheck.videoThumbCount, 1, "No duplicate video thumbnail allowed");
    assert.equal(directThumbCheck.lastIsVideo, true, "Video must be final thumbnail");
    assert.ok(Math.abs(directThumbCheck.thumbRatio - 0.8) <= 0.02);
    assert.equal(directThumbCheck.thumbHasVideoPreview, true, "Direct MP4 without poster should render muted metadata preview");
    assert.equal(directThumbCheck.thumbVideoPaused, true, "Mini gallery preview must never autoplay");
    assert.equal(directThumbCheck.thumbVideoMuted, true);
    assert.equal(directThumbCheck.thumbVideoFit, "contain");

    // Select final video thumbnail -> verify main player, no autoplay, real playback & pause, then stop on image switch
    await page.click('button[aria-label="Play product video"]');
    await page.waitForSelector(".pdp-ref video.photo-video-player");
    await page.waitForFunction(
      () => ((document.querySelector(".pdp-ref video.photo-video-player") as HTMLVideoElement)?.readyState || 0) >= 1,
      { timeout: 10000 }
    );
    await new Promise((r) => setTimeout(r, 340));

    const beforePlayState = await page.evaluate(() => {
      const video = document.querySelector(".pdp-ref video.photo-video-player") as HTMLVideoElement;
      const photo = document.querySelector(".pdp-ref .photo") as HTMLElement;
      const pr = photo.getBoundingClientRect();
      const events = {
        play: 0,
        pause: 0,
        pauseCalls: 0,
        timeupdate: 0,
      };
      (window as unknown as { __vidEvents: typeof events; __activeVideoEl: HTMLVideoElement }).__vidEvents = events;
      (window as unknown as { __activeVideoEl: HTMLVideoElement }).__activeVideoEl = video;
      const origPause = video.pause.bind(video);
      video.pause = () => {
        events.pauseCalls += 1;
        origPause();
      };
      video.addEventListener("play", () => {
        events.play += 1;
      });
      video.addEventListener("pause", () => {
        events.pause += 1;
      });
      video.addEventListener("timeupdate", () => {
        events.timeupdate += 1;
      });
      return {
        frameRatio: Number((pr.width / pr.height).toFixed(3)),
        objectFit: getComputedStyle(video).objectFit,
        autoplayAttr: video.hasAttribute("autoplay"),
        pausedInitially: video.paused,
        controlsEnabled: video.controls,
        videoWidth: video.videoWidth,
        videoHeight: video.videoHeight,
      };
    });
    assert.ok(Math.abs(beforePlayState.frameRatio - 0.8) <= 0.015);
    assert.equal(beforePlayState.objectFit, "contain");
    assert.equal(beforePlayState.autoplayAttr, false);
    assert.equal(beforePlayState.pausedInitially, true, "Main video must not autoplay before user action");
    assert.equal(beforePlayState.controlsEnabled, true);
    assert.equal(beforePlayState.videoWidth, 320);
    assert.equal(beforePlayState.videoHeight, 180);

    // Start real playback & verify currentTime progresses
    await page.evaluate(async () => {
      const video = document.querySelector(".pdp-ref video.photo-video-player") as HTMLVideoElement;
      await video.play();
    });
    await page.waitForFunction(
      () => ((document.querySelector(".pdp-ref video.photo-video-player") as HTMLVideoElement)?.currentTime || 0) > 0.1,
      { timeout: 10000 }
    );
    const duringPlayState = await page.evaluate(() => {
      const video = document.querySelector(".pdp-ref video.photo-video-player") as HTMLVideoElement;
      return {
        paused: video.paused,
        currentTime: video.currentTime,
        events: (window as unknown as { __vidEvents: { play: number; pause: number; pauseCalls: number; timeupdate: number } }).__vidEvents,
      };
    });
    assert.equal(duringPlayState.paused, false);
    assert.ok(duringPlayState.currentTime > 0.1);
    assert.ok(duringPlayState.events.play >= 1);

    // Pause explicitly & verify pause event fires
    await page.evaluate(() => {
      (document.querySelector(".pdp-ref video.photo-video-player") as HTMLVideoElement).pause();
    });
    await new Promise((r) => setTimeout(r, 80));
    const afterPauseState = await page.evaluate(() => ({
      paused: (document.querySelector(".pdp-ref video.photo-video-player") as HTMLVideoElement).paused,
      pauseEvents: (window as unknown as { __vidEvents: { pause: number } }).__vidEvents.pause,
      pauseCalls: (window as unknown as { __vidEvents: { pauseCalls: number } }).__vidEvents.pauseCalls,
    }));
    assert.equal(afterPauseState.paused, true);
    assert.ok(afterPauseState.pauseEvents >= 1);
    assert.equal(afterPauseState.pauseCalls, 1);

    // Resume playback, switch back to image slide -> must immediately pause & unmount player
    await page.evaluate(async () => {
      const video = document.querySelector(".pdp-ref video.photo-video-player") as HTMLVideoElement;
      video.currentTime = 0.05;
      await video.play();
    });
    await page.screenshot({ path: path.join(ARTIFACT_DIR, "pdp_4x5_video_player.png"), fullPage: false });
    await page.click(".pdp-ref .photo-back-btn");
    await page.waitForFunction(() => !document.querySelector(".pdp-ref video.photo-video-player"));
    const afterStopSwitch = await page.evaluate(() => {
      const w = window as unknown as {
        __vidEvents: { pause: number; pauseCalls: number };
        __activeVideoEl: HTMLVideoElement;
      };
      return {
        videoPaused: w.__activeVideoEl.paused,
        pauseCalls: w.__vidEvents.pauseCalls,
        counterText: document.querySelector(".pdp-ref .photo-counter")?.textContent?.trim(),
      };
    });
    assert.equal(afterStopSwitch.videoPaused, true, "Switching back to an image must pause active video element");
    assert.ok(afterStopSwitch.pauseCalls >= 2, "Switching back to an image must call pause() before unmounting video");
    assert.equal(afterStopSwitch.counterText, "1 / 4");

    // 6B. Verify HTML5 direct MP4 WITH configured 16:9 poster renders uncropped transparent poster in 4:5 thumbnail
    await page.goto(`${BASE_URL}/products/${PRODUCT_WITH_POSTER_MP4.slug}`, { waitUntil: "networkidle2" });
    await page.waitForSelector(".pdp-ref .thumb.thumb-video img.thumb-video-poster", { timeout: 25000 });
    await page.screenshot({ path: path.join(ARTIFACT_DIR, "pdp_4x5_video_poster_thumb.png"), fullPage: false });
    const posterThumbCheck = await page.evaluate(() => {
      const thumb = document.querySelector(".pdp-ref .thumb.thumb-video") as HTMLElement;
      const img = thumb.querySelector("img.thumb-video-poster") as HTMLImageElement;
      const badge = thumb.querySelector(".thumb-video-badge") as HTMLElement;
      return {
        thumbBg: getComputedStyle(thumb).backgroundColor,
        imgSrc: img.getAttribute("src"),
        imgComplete: img.complete && img.naturalWidth > 0,
        imgFit: getComputedStyle(img).objectFit,
        badgeVisible: Boolean(badge && badge.textContent?.toLowerCase().includes("video")),
      };
    });
    assert.equal(posterThumbCheck.thumbBg, "rgba(0, 0, 0, 0)", "Poster thumbnail container must keep transparent margins around non-4:5 poster");
    assert.equal(posterThumbCheck.imgSrc, MULTI_MEDIA_IMAGES[3]);
    assert.equal(posterThumbCheck.imgComplete, true);
    assert.equal(posterThumbCheck.imgFit, "contain");
    assert.equal(posterThumbCheck.badgeVisible, true);

    // 6C. Verify unsafe / invalid video URL is rejected cleanly (no broken or unsafe thumbnail rendered)
    await page.goto(`${BASE_URL}/products/${PRODUCT_WITH_UNSAFE_VIDEO.slug}`, { waitUntil: "networkidle2" });
    await page.waitForSelector(".pdp-ref .thumbs .thumb", { timeout: 25000 });
    const unsafeCheck = await page.evaluate(() => ({
      thumbCount: document.querySelectorAll(".pdp-ref .thumbs .thumb").length,
      videoThumbs: document.querySelectorAll(".pdp-ref .thumbs .thumb-video").length,
      videos: document.querySelectorAll(".pdp-ref video, .pdp-ref iframe").length,
    }));
    assert.equal(unsafeCheck.thumbCount, 2);
    assert.equal(unsafeCheck.videoThumbs, 0, "Invalid javascript: video URL must not render a video thumbnail");
    assert.equal(unsafeCheck.videos, 0);

    // Return to 9-item multi-ratio product for all 7 viewport checks + screenshots
    await page.goto(`${BASE_URL}/products/${PRODUCT_WITH_VIDEO.slug}`, { waitUntil: "networkidle2" });
    await page.waitForSelector(".pdp-ref .thumbs .thumb", { timeout: 25000 });

    // 7. All 7 viewports check (1600, 1440, 1280, 1024, 850, 480, 375) + mobile touch swipe on 375px
    for (const vp of [1600, 1440, 1280, 1024, 850, 480, 375]) {
      await page.setViewport({
        width: vp,
        height: 900,
        hasTouch: vp <= 480,
        isMobile: vp <= 480,
      });
      await new Promise((r) => setTimeout(r, 250));
      if (vp === 375) {
        // Reload after switching to isMobile + hasTouch so Chromium initializes its touch event pipeline
        await page.goto(`${BASE_URL}/products/${PRODUCT_WITH_VIDEO.slug}`, { waitUntil: "networkidle2" });
        await page.waitForSelector(".pdp-ref .photo-carousel-viewport", { timeout: 25000 });
        await new Promise((r) => setTimeout(r, 200));

        // Test touch swipe on mobile stage (1/9 -> 2/9) without opening lightbox, then click thumb 8 for scroll check
        const tb = await page.$eval(".pdp-ref .photo-carousel-viewport", (el) => {
          const r = el.getBoundingClientRect();
          return { cx: r.left + r.width / 2, cy: r.top + r.height / 2 };
        });
        await page.touchscreen.touchStart(tb.cx + 90, tb.cy);
        await page.touchscreen.touchMove(tb.cx, tb.cy);
        await page.touchscreen.touchMove(tb.cx - 100, tb.cy);
        await page.touchscreen.touchEnd();
        await new Promise((r) => setTimeout(r, 320));
        assert.equal(
          await page.$eval(".pdp-ref .photo-counter", (el) => el.textContent?.trim()),
          "2 / 9",
          "Mobile touch swipe must advance carousel"
        );
        assert.equal(Boolean(await page.$('div[aria-label$="image lightbox"]')), false);

        await page.click('.pdp-ref .thumbs button[aria-label="Show photo 8"]');
        await new Promise((r) => setTimeout(r, 350));
        const thumbScrollLeft = await page.$eval(".pdp-ref .thumbs", (el) => el.scrollLeft);
        assert.ok(thumbScrollLeft > 0, `Expected thumbnail rail to scroll horizontally at 375px, got ${thumbScrollLeft}`);
      }
      await page.screenshot({ path: path.join(ARTIFACT_DIR, `pdp_4x5_gallery_${vp}.png`), fullPage: false });
      const metrics = await page.evaluate(() => {
        const photo = document.querySelector(".pdp-ref .photo") as HTMLElement;
        const thumb = document.querySelector(".pdp-ref .thumbs .thumb") as HTMLElement;
        const thumbs = document.querySelector(".pdp-ref .thumbs") as HTMLElement;
        const desc = document.querySelector(".pdp-ref .pdp-desc-section") as HTMLElement;
        const order = document.querySelector(".pdp-ref .order") as HTMLElement;
        const brand = document.querySelector(".pdp-ref .pdp-brand-carousel-section") as HTMLElement;
        const pr = photo.getBoundingClientRect();
        const tr = thumb.getBoundingClientRect();
        return {
          overflowPx: document.documentElement.scrollWidth - window.innerWidth,
          photoWidth: Math.round(pr.width),
          photoHeight: Math.round(pr.height),
          photoRatio: Number((pr.width / pr.height).toFixed(3)),
          thumbRatio: Number((tr.width / tr.height).toFixed(3)),
          photoBg: getComputedStyle(photo).backgroundColor,
          photoTop: Math.round(pr.top),
          thumbsTop: Math.round(thumbs.getBoundingClientRect().top),
          descTop: Math.round(desc.getBoundingClientRect().top),
          orderTop: Math.round(order.getBoundingClientRect().top),
          brandTop: Math.round(brand.getBoundingClientRect().top),
        };
      });
      console.log(`VP ${vp}:`, JSON.stringify(metrics));
      assert.equal(metrics.overflowPx, 0, `Horizontal overflow at ${vp}px: ${metrics.overflowPx}`);
      assert.ok(Math.abs(metrics.photoRatio - 0.8) <= 0.015, `${vp}px: expected 4:5 .photo ratio, got ${metrics.photoRatio}`);
      assert.ok(Math.abs(metrics.thumbRatio - 0.8) <= 0.02, `${vp}px: expected 4:5 .thumb ratio, got ${metrics.thumbRatio}`);
      assert.equal(metrics.photoBg, "rgba(0, 0, 0, 0)");
      assert.ok(metrics.photoTop < metrics.thumbsTop, `${vp}px: photo above thumbs`);
      assert.ok(metrics.thumbsTop < metrics.descTop, `${vp}px: thumbs above description`);
      if (vp <= 850) {
        assert.ok(metrics.descTop < metrics.orderTop, `${vp}px mobile: description above purchase panel`);
        assert.ok(metrics.orderTop < metrics.brandTop, `${vp}px mobile: purchase panel above More from Brand`);
      }
    }

    assert.deepEqual(pageErrors, [], `Expected 0 page errors, got ${JSON.stringify(pageErrors)}`);
    console.log("PASS: Real Chrome 4:5 Portrait Uncropped Gallery & Multi-Ratio E2E passed!");
  } finally {
    if (browser) await browser.close();
    nextProc.kill("SIGTERM");
    apiServer.close();
  }
}

run().catch((err) => {
  console.error("PDP 4:5 Gallery E2E FAILED:", err);
  process.exit(1);
});
