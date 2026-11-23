import test, { describe } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  generateGlobalRootMetadata,
  generateHomepageMetadataFromSettings,
  generateStorefrontRouteMetadata,
  getAuthoritativeGlobalSeo,
  toAbsolutePublicImageUrl,
  buildAuthoritativeCanonicalUrl,
} from "../src/lib/seo/metadata";
import { generateProductMetadata } from "../src/lib/seo/product";
import { PublicSiteSettings } from "../src/types/settings";

const ROOT_DIR = process.cwd();
const ROOT_LAYOUT_PATH = path.join(ROOT_DIR, "src/app/layout.tsx");

describe("AYAAN CLOTHING — Global SEO Storefront Propagation & Inheritance Suite", () => {
  // =========================================================================
  // SUITE 1: Root Layout Static Metadata Elimination
  // =========================================================================
  describe("Suite 1: Root Layout Dynamic generateMetadata Verification", () => {
    test("1.1: Static export const metadata has been eliminated from root layout", () => {
      const layoutSource = fs.readFileSync(ROOT_LAYOUT_PATH, "utf-8");
      assert.ok(
        !layoutSource.includes("export const metadata: Metadata = {"),
        "Root layout must not export static metadata object"
      );
    });

    test("1.2: Dynamic export async function generateMetadata is exported from root layout", () => {
      const layoutSource = fs.readFileSync(ROOT_LAYOUT_PATH, "utf-8");
      assert.ok(
        layoutSource.includes("export async function generateMetadata(): Promise<Metadata>"),
        "Root layout must export async function generateMetadata(): Promise<Metadata>"
      );
      assert.ok(
        layoutSource.includes("generateGlobalRootMetadata(publicSettings)"),
        "Root layout generateMetadata must call generateGlobalRootMetadata"
      );
    });
  });

  // =========================================================================
  // SUITE 2: Global Root Metadata Resolution & Fallbacks
  // =========================================================================
  describe("Suite 2: Global Root Metadata Resolution", () => {
    test("2.1: Resolves default Global SEO when public settings are null", () => {
      const meta = generateGlobalRootMetadata(null);
      assert.strictEqual(
        (meta.title as any)?.default,
        "Ayaan Clothing | Garment Manufacturer & Exporter in Bangladesh"
      );
      assert.strictEqual(
        (meta.title as any)?.template,
        "%s | Ayaan Clothing"
      );
      assert.ok(
        typeof meta.description === "string" &&
          meta.description.includes("Bangladesh garment manufacturer and exporter")
      );
      assert.strictEqual(
        (meta.openGraph as any)?.url,
        "https://ayaanclothing.com"
      );
      assert.strictEqual(
        (meta.openGraph as any)?.images?.[0]?.url,
        "https://ayaanclothing.com/og-image.jpg"
      );
      assert.strictEqual((meta.robots as any)?.index, true);
      assert.strictEqual((meta.robots as any)?.follow, true);
    });

    test("2.2: Applies custom Global SEO settings across title, description, OG, canonical, and robots", () => {
      const customSettings: PublicSiteSettings = {
        site_title: "Ayaan Custom Title",
        site_logo: null,
        whatsapp: { display: "+880 1620-853502", number: "8801620853502", url: "https://wa.me/8801620853502" },
        social_links: [],
        legal_pages: [],
        seo: {
          meta_title: "Custom Global Brand Title",
          meta_description: "Custom Global Meta Description for B2B exporters worldwide.",
          og_title: "Custom Global OG Title",
          og_description: "Custom Global OG Description",
          og_image: "/storage/branding/global-hero.webp",
          canonical_domain: "https://custom.ayaanclothing.com",
          robots_index: true,
        },
      };

      const meta = generateGlobalRootMetadata(customSettings);
      assert.strictEqual((meta.title as any)?.default, "Custom Global Brand Title");
      assert.strictEqual((meta.title as any)?.template, "%s | Ayaan Clothing");
      assert.strictEqual(meta.description, "Custom Global Meta Description for B2B exporters worldwide.");
      assert.strictEqual((meta.openGraph as any)?.title, "Custom Global OG Title");
      assert.strictEqual((meta.openGraph as any)?.description, "Custom Global OG Description");
      assert.strictEqual((meta.openGraph as any)?.url, "https://custom.ayaanclothing.com");
      assert.strictEqual(
        (meta.openGraph as any)?.images?.[0]?.url,
        "https://custom.ayaanclothing.com/storage/branding/global-hero.webp"
      );
      assert.strictEqual((meta.robots as any)?.index, true);
    });

    test("2.3: Global robots_index: false forces noindex, nofollow on root metadata", () => {
      const noIndexSettings: PublicSiteSettings = {
        site_title: "Ayaan Clothing",
        site_logo: null,
        whatsapp: { display: "", number: "", url: "" },
        social_links: [],
        legal_pages: [],
        seo: {
          meta_title: "Ayaan Title",
          meta_description: "Ayaan Desc",
          og_title: "Ayaan OG",
          og_description: "Ayaan OG Desc",
          og_image: "/og-image.jpg",
          canonical_domain: "https://ayaanclothing.com",
          robots_index: false,
        },
      };

      const meta = generateGlobalRootMetadata(noIndexSettings);
      assert.strictEqual((meta.robots as any)?.index, false, "Global robots index must be false");
      assert.strictEqual((meta.robots as any)?.follow, false, "Global robots follow must be false");
      assert.strictEqual((meta.robots as any)?.googleBot?.index, false);
      assert.strictEqual((meta.robots as any)?.googleBot?.follow, false);
    });
  });

  // =========================================================================
  // SUITE 3: Homepage SEO Overrides & Precedence
  // =========================================================================
  describe("Suite 3: Homepage SEO Overrides & Precedence", () => {
    test("3.1: Homepage inherits Global SEO when homepage fields are unset", () => {
      const settingsWithGlobal: PublicSiteSettings = {
        site_title: "Ayaan Clothing",
        site_logo: null,
        whatsapp: { display: "", number: "", url: "" },
        social_links: [],
        legal_pages: [],
        seo: {
          meta_title: "Global Meta Title",
          meta_description: "Global Meta Description",
          og_title: "Global OG Title",
          og_description: "Global OG Description",
          og_image: "/storage/branding/global.png",
          canonical_domain: "https://ayaanclothing.com",
          robots_index: true,
        },
        homepage_seo: {
          meta_title: null,
          meta_description: null,
          og_title: null,
          og_description: null,
          og_image: null,
          canonical_url: null,
          robots_index: true,
        },
      };

      const hpMeta = generateHomepageMetadataFromSettings(settingsWithGlobal);
      assert.strictEqual(hpMeta.title, "Global Meta Title", "Homepage must inherit Global title");
      assert.strictEqual(hpMeta.description, "Global Meta Description", "Homepage must inherit Global description");
      assert.strictEqual((hpMeta.openGraph as any)?.title, "Global OG Title", "Homepage must inherit Global OG title");
      assert.strictEqual(
        (hpMeta.openGraph as any)?.images?.[0]?.url,
        "https://ayaanclothing.com/storage/branding/global.png",
        "Homepage must inherit Global OG image"
      );
    });

    test("3.2: Homepage custom overrides take precedence over Global SEO", () => {
      const settingsWithOverrides: PublicSiteSettings = {
        site_title: "Ayaan Clothing",
        site_logo: null,
        whatsapp: { display: "", number: "", url: "" },
        social_links: [],
        legal_pages: [],
        seo: {
          meta_title: "Global Title",
          meta_description: "Global Description",
          og_title: "Global OG Title",
          og_description: "Global OG Description",
          og_image: "/og-image.jpg",
          canonical_domain: "https://ayaanclothing.com",
          robots_index: true,
        },
        homepage_seo: {
          meta_title: "Homepage Specific Title",
          meta_description: "Homepage Specific Description",
          og_title: "Homepage Specific OG Title",
          og_description: "Homepage Specific OG Description",
          og_image: "/storage/banners/homepage-hero.jpg",
          canonical_url: "https://ayaanclothing.com",
          robots_index: true,
        },
      };

      const hpMeta = generateHomepageMetadataFromSettings(settingsWithOverrides);
      assert.strictEqual(hpMeta.title, "Homepage Specific Title", "Homepage override title must win");
      assert.strictEqual(hpMeta.description, "Homepage Specific Description", "Homepage override description must win");
      assert.strictEqual((hpMeta.openGraph as any)?.title, "Homepage Specific OG Title");
      assert.strictEqual(
        (hpMeta.openGraph as any)?.images?.[0]?.url,
        "https://ayaanclothing.com/storage/banners/homepage-hero.jpg",
        "Homepage custom image must override Global OG image"
      );
    });

    test("3.3: Global robots_index: false strictly overrides Homepage robots_index: true", () => {
      const conflictSettings: PublicSiteSettings = {
        site_title: "Ayaan Clothing",
        site_logo: null,
        whatsapp: { display: "", number: "", url: "" },
        social_links: [],
        legal_pages: [],
        seo: {
          meta_title: "Global Title",
          meta_description: "Global Description",
          og_title: "Global OG Title",
          og_description: "Global OG Description",
          og_image: "/og-image.jpg",
          canonical_domain: "https://ayaanclothing.com",
          robots_index: false, // Authoritative NOINDEX
        },
        homepage_seo: {
          meta_title: "Homepage Title",
          meta_description: "Homepage Desc",
          robots_index: true, // Attempted index
        },
      };

      const hpMeta = generateHomepageMetadataFromSettings(conflictSettings);
      assert.strictEqual(
        (hpMeta.robots as any)?.index,
        false,
        "Homepage robots index MUST be false when global robots_index is false"
      );
      assert.strictEqual(
        (hpMeta.robots as any)?.follow,
        false,
        "Homepage robots follow MUST be false when global robots_index is false"
      );
    });
  });

  // =========================================================================
  // SUITE 4: Reusable Storefront Route Metadata Resolver
  // =========================================================================
  describe("Suite 4: Reusable Storefront Route Metadata Resolver", () => {
    test("4.1: Normalizes canonical URL stripping query params and fragments", () => {
      const meta = generateStorefrontRouteMetadata(
        {
          canonicalPath: "/search?q=polo+shirt&category=1#top",
          title: "Search Results",
        },
        null
      );
      assert.strictEqual(
        meta.alternates?.canonical,
        "https://ayaanclothing.com/search",
        "Canonical URL must strip query parameters and hash fragments"
      );
    });

    test("4.2: Uses custom Global canonical domain as authoritative origin", () => {
      const customOriginSettings: PublicSiteSettings = {
        site_title: "Ayaan Clothing",
        site_logo: null,
        whatsapp: { display: "", number: "", url: "" },
        social_links: [],
        legal_pages: [],
        seo: {
          meta_title: "Title",
          meta_description: "Desc",
          og_title: "OG",
          og_description: "OG Desc",
          og_image: "/og.png",
          canonical_domain: "https://b2b.ayaanclothing.com",
          robots_index: true,
        },
      };

      const meta = generateStorefrontRouteMetadata(
        { canonicalPath: "/privacy-policy" },
        customOriginSettings
      );
      assert.strictEqual(
        meta.alternates?.canonical,
        "https://b2b.ayaanclothing.com/privacy-policy",
        "Must use custom Global canonical domain as origin"
      );
      assert.strictEqual(
        (meta.openGraph as any)?.images?.[0]?.url,
        "https://b2b.ayaanclothing.com/og.png",
        "Must use custom Global canonical domain for absolute OG image"
      );
    });

    test("4.3: Global robots_index: false strictly forces noindex on public child routes", () => {
      const noIndexSettings: PublicSiteSettings = {
        site_title: "Ayaan Clothing",
        site_logo: null,
        whatsapp: { display: "", number: "", url: "" },
        social_links: [],
        legal_pages: [],
        seo: {
          meta_title: "Title",
          meta_description: "Desc",
          og_title: "OG",
          og_description: "OG Desc",
          og_image: "/og.png",
          canonical_domain: "https://ayaanclothing.com",
          robots_index: false, // Global noindex
        },
      };

      const searchMeta = generateStorefrontRouteMetadata(
        { canonicalPath: "/search", title: "Search" },
        noIndexSettings
      );
      assert.strictEqual((searchMeta.robots as any)?.index, false);
      assert.strictEqual((searchMeta.robots as any)?.follow, false);

      const privacyMeta = generateStorefrontRouteMetadata(
        { canonicalPath: "/privacy-policy", title: "Privacy" },
        noIndexSettings
      );
      assert.strictEqual((privacyMeta.robots as any)?.index, false);
      assert.strictEqual((privacyMeta.robots as any)?.follow, false);
    });

    test("4.4: Private routes are always marked noindex, nofollow regardless of global setting", () => {
      const indexableSettings: PublicSiteSettings = {
        site_title: "Ayaan Clothing",
        site_logo: null,
        whatsapp: { display: "", number: "", url: "" },
        social_links: [],
        legal_pages: [],
        seo: {
          meta_title: "Title",
          meta_description: "Desc",
          og_title: "OG",
          og_description: "OG Desc",
          og_image: "/og.png",
          canonical_domain: "https://ayaanclothing.com",
          robots_index: true, // Global index is ON
        },
      };

      const cartMeta = generateStorefrontRouteMetadata(
        { canonicalPath: "/cart", title: "Cart", isPrivate: true },
        indexableSettings
      );
      assert.strictEqual((cartMeta.robots as any)?.index, false);
      assert.strictEqual((cartMeta.robots as any)?.follow, false);
    });
  });

  // =========================================================================
  // SUITE 5: Product Detail Page (PDP) Dynamic Integration
  // =========================================================================
  describe("Suite 5: Product Metadata Dynamic Integration", () => {
    const mockProduct: any = {
      id: "prod_test_1",
      name: "Men's Organic Cotton Crewneck T-Shirt",
      slug: "mens-organic-cotton-crewneck-t-shirt",
      status: "published",
      categoryName: "T-Shirts",
      brand: "Ayaan Prime",
      moq: 300,
    };

    test("5.1: PDP uses dynamic globalOgImage when product has no custom thumbnail", () => {
      const meta = generateProductMetadata(mockProduct, mockProduct.slug, {
        globalOgImage: "/storage/branding/company-og.jpg",
        canonicalDomain: "https://ayaanclothing.com",
        globalRobotsIndex: true,
      });

      const ogImages = (meta.openGraph as any)?.images;
      assert.ok(Array.isArray(ogImages) && ogImages.length > 0);
      assert.strictEqual(
        ogImages[0].url,
        "https://ayaanclothing.com/storage/branding/company-og.jpg",
        "Must use dynamic global OG image when no thumbnail exists"
      );
    });

    test("5.2: PDP strictly enforces noindex when globalRobotsIndex is false", () => {
      const meta = generateProductMetadata(mockProduct, mockProduct.slug, {
        globalRobotsIndex: false, // Global indexing disabled
      });

      assert.strictEqual(
        (meta.robots as any)?.index,
        false,
        "PDP must have index: false when globalRobotsIndex is false"
      );
      assert.strictEqual(
        (meta.robots as any)?.follow,
        false,
        "PDP must have follow: false when globalRobotsIndex is false"
      );
    });
  });
});
