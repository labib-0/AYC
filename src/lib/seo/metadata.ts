import type { Metadata } from "next";
import { CANONICAL_DOMAIN, SITE_CONFIG } from "./config";
import { PublicSiteSettings } from "@/types/settings";

export interface ResolvedGlobalSeo {
  canonicalDomain: string;
  metaTitle: string;
  metaDescription: string;
  ogTitle: string;
  ogDescription: string;
  ogImage: string;
  absoluteOgImage: string;
  robotsIndex: boolean;
  googleVerification: string | null;
}

export interface StorefrontRouteMetadataOptions {
  title?: string | { absolute: string; default?: string; template?: string };
  description?: string;
  canonicalPath?: string;
  ogTitle?: string;
  ogDescription?: string;
  ogImage?: string;
  isPrivate?: boolean;
  customRobots?: {
    index?: boolean;
    follow?: boolean;
  };
}

/**
 * Normalizes an image path to an absolute HTTPS public URL accessible by
 * external web crawlers (WhatsApp, Facebook, Twitter, LinkedIn, GoogleBot).
 */
export function toAbsolutePublicImageUrl(
  imagePath?: string | null,
  canonicalDomain: string = CANONICAL_DOMAIN
): string {
  const cleanDomain = canonicalDomain.replace(/\/$/, "");
  const defaultFallback = `${cleanDomain}/og-image.jpg`;

  if (!imagePath || typeof imagePath !== "string") {
    return defaultFallback;
  }

  const trimmed = imagePath.trim();
  if (
    !trimmed ||
    trimmed === "/placeholder.jpg" ||
    trimmed.includes("placeholder") ||
    trimmed === "/storage" ||
    trimmed === "/storage/" ||
    trimmed === "storage" ||
    trimmed.startsWith("blob:") ||
    trimmed.startsWith("data:")
  ) {
    return defaultFallback;
  }

  // If already absolute external HTTPS URL
  if (/^https:\/\/(?!localhost|127\.0\.0\.1)/i.test(trimmed)) {
    const match = trimmed.match(
      /^https?:\/\/(?:www\.|api\.)?ayaanclothing\.com(?:\/(?:efg27|ayc))?\/storage\/(.+)$/i
    );
    if (match) {
      return `${cleanDomain}/storage/${match[1]}`;
    }
    return trimmed;
  }

  // If localhost / 127.0.0.1 with storage path, strip local host and attach canonical domain
  if (/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?\/(?:(?:efg27|ayc)\/)?storage\/(.+)$/i.test(trimmed)) {
    const match = trimmed.match(
      /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?\/(?:(?:efg27|ayc)\/)?storage\/(.+)$/i
    );
    return `${cleanDomain}/storage/${match![3]}`;
  }

  // Upgrade external HTTP to HTTPS
  if (/^http:\/\/(?!localhost|127\.0\.0\.1)/i.test(trimmed)) {
    return trimmed.replace(/^http:\/\//i, "https://");
  }

  // Relative storage path: /storage/... or storage/...
  if (trimmed.startsWith("/storage/")) {
    return `${cleanDomain}${trimmed}`;
  }
  if (trimmed.startsWith("storage/")) {
    return `${cleanDomain}/${trimmed}`;
  }
  if (/^\/(?:efg27|ayc)\/storage\//i.test(trimmed)) {
    return `${cleanDomain}/storage/${trimmed.replace(/^\/(?:efg27|ayc)\/storage\//i, "")}`;
  }

  // Known subfolders
  if (/^(products|brands|categories|banners|documents|branding)\//i.test(trimmed)) {
    return `${cleanDomain}/storage/${trimmed}`;
  }

  // Relative site path
  if (trimmed.startsWith("/")) {
    return `${cleanDomain}${trimmed}`;
  }

  return `${cleanDomain}/${trimmed}`;
}

/**
 * Normalizes a route path into a strict canonical URL without query parameters or hash fragments.
 */
export function buildAuthoritativeCanonicalUrl(
  path?: string | null,
  canonicalDomain: string = CANONICAL_DOMAIN
): string {
  const cleanBase = canonicalDomain.replace(/\/$/, "");
  if (!path || path === "/" || path === "./" || path === "") {
    return cleanBase;
  }
  const cleanPath = path.split("?")[0].split("#")[0].replace(/^\/?/, "/");
  return `${cleanBase}${cleanPath}`;
}

/**
 * Resolves authoritative Global SEO configuration with sensible production fallbacks.
 */
export function getAuthoritativeGlobalSeo(
  publicSettings?: PublicSiteSettings | null
): ResolvedGlobalSeo {
  const rawCanonical = publicSettings?.seo?.canonical_domain?.trim();
  const canonicalDomain =
    rawCanonical && (rawCanonical.startsWith("http://") || rawCanonical.startsWith("https://"))
      ? rawCanonical.replace(/\/$/, "")
      : CANONICAL_DOMAIN;

  const metaTitle =
    publicSettings?.seo?.meta_title?.trim() ||
    "Ayaan Clothing | Garment Manufacturer & Exporter in Bangladesh";

  const metaDescription =
    publicSettings?.seo?.meta_description?.trim() ||
    "Bangladesh garment manufacturer and exporter supplying wholesale apparel, original-branded stock lots, factory surplus, and custom OEM production to international buyers.";

  const ogTitle =
    publicSettings?.seo?.og_title?.trim() ||
    publicSettings?.seo?.meta_title?.trim() ||
    metaTitle;

  const ogDescription =
    publicSettings?.seo?.og_description?.trim() ||
    publicSettings?.seo?.meta_description?.trim() ||
    metaDescription;

  const ogImage = publicSettings?.seo?.og_image?.trim() || "/og-image.jpg";
  const absoluteOgImage = toAbsolutePublicImageUrl(ogImage, canonicalDomain);

  // Authoritative global indexing restriction
  const robotsIndex = publicSettings?.seo?.robots_index !== false;

  const googleVerification =
    publicSettings?.google_search_console_verification?.trim() || null;

  return {
    canonicalDomain,
    metaTitle,
    metaDescription,
    ogTitle,
    ogDescription,
    ogImage,
    absoluteOgImage,
    robotsIndex,
    googleVerification,
  };
}

/**
 * Generates dynamic root metadata for src/app/layout.tsx.
 * Provides the site-wide baseline title template, default title, default description,
 * global OpenGraph image, canonical metadataBase, and authoritative robots directives.
 */
export function generateGlobalRootMetadata(
  publicSettings?: PublicSiteSettings | null
): Metadata {
  const global = getAuthoritativeGlobalSeo(publicSettings);

  return {
    metadataBase: new URL(global.canonicalDomain),
    title: {
      default: global.metaTitle,
      template: "%s | Ayaan Clothing",
    },
    description: global.metaDescription,
    icons: {
      icon: [
        { url: "/favicon.ico", sizes: "any" },
        { url: "/icon-48x48.png", sizes: "48x48", type: "image/png" },
        { url: "/icon-96x96.png", sizes: "96x96", type: "image/png" },
        { url: "/icon-192x192.png", sizes: "192x192", type: "image/png" },
        { url: "/icon-256x256.png", sizes: "256x256", type: "image/png" },
      ],
      apple: [
        { url: "/apple-touch-icon.png", sizes: "180x180", type: "image/png" },
      ],
      shortcut: "/favicon.ico",
    },
    authors: [{ name: "Ayaan Clothing" }],
    creator: "Ayaan Clothing",
    publisher: "Ayaan Clothing",
    formatDetection: {
      email: false,
      address: false,
      telephone: false,
    },
    alternates: {
      canonical: "./",
    },
    openGraph: {
      type: "website",
      locale: "en_US",
      url: global.canonicalDomain,
      siteName: SITE_CONFIG.name,
      title: global.ogTitle,
      description: global.ogDescription,
      images: [
        {
          url: global.absoluteOgImage,
          width: 1200,
          height: 630,
          alt: global.ogTitle,
        },
      ],
    },
    twitter: {
      card: "summary_large_image",
      title: global.ogTitle,
      description: global.ogDescription,
      images: [global.absoluteOgImage],
    },
    robots: global.robotsIndex
      ? {
          index: true,
          follow: true,
          googleBot: {
            index: true,
            follow: true,
            "max-video-preview": -1,
            "max-image-preview": "large",
            "max-snippet": -1,
          },
        }
      : {
          index: false,
          follow: false,
          googleBot: {
            index: false,
            follow: false,
          },
        },
    verification: global.googleVerification
      ? { google: global.googleVerification }
      : undefined,
  };
}

/**
 * Generates dynamic Homepage metadata for src/app/page.tsx.
 * Follows exact precedence: Homepage SEO override -> Global SEO default -> Application fallback.
 * Global seo_robots_index: false is authoritative and cannot be overridden by homepage setting.
 */
export function generateHomepageMetadataFromSettings(
  publicSettings?: PublicSiteSettings | null
): Metadata {
  const global = getAuthoritativeGlobalSeo(publicSettings);

  // 1. Title Precedence: Homepage Meta Title -> Global Meta Title -> Fallback
  const resolvedTitle =
    publicSettings?.homepage_seo?.meta_title?.trim() || global.metaTitle;

  // 2. Description Precedence: Homepage Meta Description -> Global Meta Description -> Fallback
  const resolvedDescription =
    publicSettings?.homepage_seo?.meta_description?.trim() || global.metaDescription;

  // 3. OpenGraph Title Precedence:
  // Homepage OG Title -> Homepage Meta Title -> Global OG Title -> Global Meta Title -> Resolved Title
  const resolvedOgTitle =
    publicSettings?.homepage_seo?.og_title?.trim() ||
    publicSettings?.homepage_seo?.meta_title?.trim() ||
    global.ogTitle;

  // 4. OpenGraph Description Precedence:
  // Homepage OG Description -> Homepage Meta Description -> Global OG Description -> Global Meta Description -> Resolved Description
  const resolvedOgDescription =
    publicSettings?.homepage_seo?.og_description?.trim() ||
    publicSettings?.homepage_seo?.meta_description?.trim() ||
    global.ogDescription;

  // 5. OpenGraph Image Precedence:
  // Homepage Image Override -> Uploaded Global SEO OG Image -> Application Default /og-image.jpg
  const hpRawOgImage = publicSettings?.homepage_seo?.og_image?.trim();
  const absoluteOgImage = hpRawOgImage
    ? toAbsolutePublicImageUrl(hpRawOgImage, global.canonicalDomain)
    : global.absoluteOgImage;

  // 6. Canonical URL
  const resolvedCanonical =
    publicSettings?.homepage_seo?.canonical_url?.trim() || global.canonicalDomain;

  // 7. Robots Indexing:
  // Global indexing restriction is authoritative; homepage setting can only restrict, never un-restrict
  const hpIndexSetting = publicSettings?.homepage_seo?.robots_index;
  const effectiveIndex = global.robotsIndex && hpIndexSetting !== false;

  return {
    title: resolvedTitle,
    description: resolvedDescription,
    alternates: {
      canonical: resolvedCanonical,
    },
    openGraph: {
      type: "website",
      locale: "en_US",
      url: resolvedCanonical,
      siteName: SITE_CONFIG.name,
      title: resolvedOgTitle,
      description: resolvedOgDescription,
      images: [
        {
          url: absoluteOgImage,
          width: 1200,
          height: 630,
          alt: resolvedOgTitle,
        },
      ],
    },
    twitter: {
      card: "summary_large_image",
      title: resolvedOgTitle,
      description: resolvedOgDescription,
      images: [absoluteOgImage],
    },
    robots: effectiveIndex
      ? {
          index: true,
          follow: true,
          googleBot: {
            index: true,
            follow: true,
            "max-video-preview": -1,
            "max-image-preview": "large",
            "max-snippet": -1,
          },
        }
      : {
          index: false,
          follow: false,
          googleBot: {
            index: false,
            follow: false,
          },
        },
    verification: global.googleVerification
      ? { google: global.googleVerification }
      : undefined,
  };
}

/**
 * Reusable resolver for child storefront routes (e.g. /search, legal pages, CMS pages).
 * Automatically inherits Global SEO settings (canonical origin, fallback description, global OG image, global noindex enforcement).
 */
export function generateStorefrontRouteMetadata(
  options: StorefrontRouteMetadataOptions,
  publicSettings?: PublicSiteSettings | null
): Metadata {
  const global = getAuthoritativeGlobalSeo(publicSettings);

  const resolvedCanonical = buildAuthoritativeCanonicalUrl(
    options.canonicalPath,
    global.canonicalDomain
  );

  const resolvedTitle = options.title || global.metaTitle;
  const resolvedDesc = options.description || global.metaDescription;

  const resolvedOgTitle =
    options.ogTitle ||
    (typeof resolvedTitle === "string" ? resolvedTitle : global.ogTitle);
  const resolvedOgDesc = options.ogDescription || resolvedDesc;

  const absoluteOgImage = options.ogImage
    ? toAbsolutePublicImageUrl(options.ogImage, global.canonicalDomain)
    : global.absoluteOgImage;

  // Private routes (cart, checkout, admin, account) or global noindex enforcement
  const isPrivate = options.isPrivate === true;
  const customIndex = options.customRobots?.index !== false;
  const customFollow = options.customRobots?.follow !== false;

  const effectiveIndex = !isPrivate && global.robotsIndex && customIndex;
  const effectiveFollow = !isPrivate && global.robotsIndex && customFollow;

  return {
    title: resolvedTitle,
    description: resolvedDesc,
    alternates: {
      canonical: resolvedCanonical,
    },
    openGraph: {
      type: "website",
      locale: "en_US",
      url: resolvedCanonical,
      siteName: SITE_CONFIG.name,
      title: resolvedOgTitle,
      description: resolvedOgDesc,
      images: [
        {
          url: absoluteOgImage,
          width: 1200,
          height: 630,
          alt: typeof resolvedOgTitle === "string" ? resolvedOgTitle : global.ogTitle,
        },
      ],
    },
    twitter: {
      card: "summary_large_image",
      title: resolvedOgTitle,
      description: resolvedOgDesc,
      images: [absoluteOgImage],
    },
    robots: effectiveIndex
      ? {
          index: true,
          follow: effectiveFollow,
          googleBot: {
            index: true,
            follow: effectiveFollow,
            "max-video-preview": -1,
            "max-image-preview": "large",
            "max-snippet": -1,
          },
        }
      : {
          index: false,
          follow: false,
          googleBot: {
            index: false,
            follow: false,
          },
        },
  };
}
