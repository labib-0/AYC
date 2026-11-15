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
  let googleVerification: string | null = null;
  try {
    const settings = await siteSettingsService.getPublicSettings(true);
    googleVerification = settings.google_search_console_verification || null;
  } catch (err) {
    console.warn("Notice: Homepage metadata fetch failed, using fallback:", err);
  }

  const cleanToken = googleVerification ? googleVerification.trim() : null;

  return {
    title: "Ayaan Clothing | Garment Manufacturer & Exporter in Bangladesh",
    description:
      "Bangladesh garment manufacturer and exporter supplying wholesale apparel, original-branded stock lots, factory surplus, and custom OEM production to international buyers.",
    alternates: {
      canonical: CANONICAL_DOMAIN,
    },
    openGraph: {
      type: "website",
      locale: "en_US",
      url: CANONICAL_DOMAIN,
      siteName: SITE_CONFIG.name,
      title: "Ayaan Clothing | Garment Manufacturer & Exporter in Bangladesh",
      description:
        "Bangladesh garment manufacturer and exporter supplying wholesale apparel, original-branded stock lots, factory surplus, and custom OEM production to international buyers.",
      images: [
        {
          url: `${CANONICAL_DOMAIN}/og-image.jpg`,
          width: 1200,
          height: 630,
          alt: "Ayaan Clothing | Garment Manufacturer & Exporter in Bangladesh",
        },
      ],
    },
    twitter: {
      card: "summary_large_image",
      title: "Ayaan Clothing | Garment Manufacturer & Exporter in Bangladesh",
      description:
        "Bangladesh garment manufacturer and exporter supplying wholesale apparel, original-branded stock lots, factory surplus, and custom OEM production to international buyers.",
      images: [`${CANONICAL_DOMAIN}/og-image.jpg`],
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
