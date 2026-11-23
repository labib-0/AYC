import type { Metadata } from "next";
import { Suspense } from "react";
import TopBanner from "@/components/home/TopBanner";
import ServiceStrip from "@/components/home/ServiceStrip";
import ShopByBrand from "@/components/home/ShopByBrand";
import AudienceSection from "@/components/home/AudienceSection";
import DesignTypeSection from "@/components/home/DesignTypeSection";
import CategoriesSection from "@/components/home/CategoriesSection";
import HotSaleProducts from "@/components/home/HotSaleProducts";
import FeaturedProducts from "@/components/home/FeaturedProducts";
import BrandTrust from "@/components/home/BrandTrust";
import { siteSettingsService } from "@/services/site-settings.service";
import { homepageService } from "@/services/homepage.service";
import { CANONICAL_DOMAIN, SITE_CONFIG } from "@/lib/seo/config";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  let publicSettings: any = null;
  try {
    publicSettings = await siteSettingsService.getPublicSettings(true);
  } catch (err) {
    console.warn("Notice: Homepage metadata fetch failed, using fallback:", err);
  }

  const globalCanonical = publicSettings?.seo?.canonical_domain || CANONICAL_DOMAIN;
  const canonicalDomain = (globalCanonical ? globalCanonical.replace(/\/$/, "") : CANONICAL_DOMAIN);

  // 1. Meta Title Precedence: Homepage Title -> Global Default Meta Title -> Fallback
  const resolvedTitle =
    publicSettings?.homepage_seo?.meta_title?.trim() ||
    publicSettings?.seo?.meta_title?.trim() ||
    "Ayaan Clothing | Garment Manufacturer & Exporter in Bangladesh";

  // 2. Meta Description Precedence: Homepage Description -> Global Default Meta Description -> Fallback
  const resolvedDescription =
    publicSettings?.homepage_seo?.meta_description?.trim() ||
    publicSettings?.seo?.meta_description?.trim() ||
    "Bangladesh garment manufacturer and exporter supplying wholesale apparel, original-branded stock lots, factory surplus, and custom OEM production to international buyers.";

  // 3. Open Graph Title Precedence: Homepage OG Title -> Homepage Meta Title -> Global OG Title -> Global Meta Title -> Resolved Title
  const resolvedOgTitle =
    publicSettings?.homepage_seo?.og_title?.trim() ||
    publicSettings?.homepage_seo?.meta_title?.trim() ||
    publicSettings?.seo?.og_title?.trim() ||
    publicSettings?.seo?.meta_title?.trim() ||
    resolvedTitle;

  // 4. Open Graph Description Precedence: Homepage OG Description -> Homepage Meta Description -> Global OG Description -> Global Meta Description -> Resolved Description
  const resolvedOgDescription =
    publicSettings?.homepage_seo?.og_description?.trim() ||
    publicSettings?.homepage_seo?.meta_description?.trim() ||
    publicSettings?.seo?.og_description?.trim() ||
    publicSettings?.seo?.meta_description?.trim() ||
    resolvedDescription;

  // 5. Open Graph Image Precedence: Homepage Image Override -> Uploaded Global SEO OG Image -> Application Default /og-image.jpg
  const rawOgImage =
    publicSettings?.homepage_seo?.og_image?.trim() ||
    publicSettings?.seo?.og_image?.trim() ||
    "/og-image.jpg";

  // Construct absolute public URL for social sharing bots
  const absoluteOgImage = rawOgImage.startsWith("http://") || rawOgImage.startsWith("https://")
    ? rawOgImage
    : `${canonicalDomain}${rawOgImage.startsWith("/") ? "" : "/"}${rawOgImage}`;

  // 6. Canonical URL
  const resolvedCanonical =
    publicSettings?.homepage_seo?.canonical_url?.trim() ||
    canonicalDomain;

  // 7. Robots Indexing: Global indexing restriction is authoritative
  const globalIndex = publicSettings?.seo?.robots_index !== false;
  const homepageIndexSetting = publicSettings?.homepage_seo?.robots_index;
  const effectiveIndex = globalIndex && (homepageIndexSetting !== false);

  const googleVerification = publicSettings?.google_search_console_verification || null;
  const cleanToken = googleVerification ? googleVerification.trim() : null;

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
    robots: {
      index: effectiveIndex,
      follow: effectiveIndex,
      googleBot: {
        index: effectiveIndex,
        follow: effectiveIndex,
        "max-video-preview": -1,
        "max-image-preview": "large",
        "max-snippet": -1,
      },
    },
    ...(cleanToken ? { verification: { google: cleanToken } } : {}),
  };
}

export default async function Home() {
  let hotSaleVisible = true;
  try {
    const data = await homepageService.getStorefrontHomepageData();
    if (data && data.hot_sale_visible !== undefined) {
      hotSaleVisible = Boolean(data.hot_sale_visible);
    }
  } catch {
    hotSaleVisible = true;
  }

  return (
    <div className="flex flex-col gap-4 sm:gap-6 lg:gap-8">
      {/* 1. BANNER */}
      <TopBanner />

      {/* 2. SCROLLING STRIP */}
      <ServiceStrip />

      {/* 3. SHOP BY BRAND */}
      <ShopByBrand />

      {/* 4. AUDIENCE */}
      <AudienceSection />

      {/* 4.5. DESIGN TYPE */}
      <DesignTypeSection />

      {/* 5. CATEGORIES */}
      <CategoriesSection />

      {/* 5.5. HOT SALE RANDOMIZED PRODUCTS (12 products in 2 rows of 6) */}
      {hotSaleVisible && (
        <Suspense fallback={<div className="h-64 bg-background" />}>
          <HotSaleProducts initialVisible={hotSaleVisible} />
        </Suspense>
      )}

      {/* 6. FEATURED PRODUCTS */}
      <Suspense fallback={<div className="h-64 bg-background" />}>
        <FeaturedProducts />
      </Suspense>

      {/* 7. CERTIFICATE & TRUST */}
      <BrandTrust />
    </div>
  );
}
