# AYAAN CLOTHING (AYC) — SEO, Social Sharing & Structured Data Reference

**Document Purpose**: Comprehensive technical reference for Search Engine Optimization (SEO), dynamic Open Graph metadata generation, XML sitemaps, robots.txt directives, and Schema.org JSON-LD structured data.
**Audience**: Frontend Engineers, SEO Specialists, Digital Marketers, and Technical Architects.
**Authoritative Baseline Date**: October 30, 2026
**Active Production Baseline**: Hostinger VPS `200.97.169.230`, Release `release_20261030_114858_5c85912` (Commit SHA `5c859120a7ae4520eabc7ed0638eacd655c52e42`).
**Authoritative Repository**: [`ayaanclproject26-max/ayaan`](https://github.com/ayaanclproject26-max/ayaan) (Branch: `main`).

---

## 1. Search Engine Optimization (SEO) Architecture

The AYC platform incorporates automated, metadata-driven SEO to maximize visibility for garment manufacturing, apparel wholesale sourcing, and export stock lot keywords across Google, Bing, and international B2B sourcing directories:

```mermaid
flowchart TD
    Request["Crawler Request (Googlebot, Bingbot, Social Crawlers)"] --> RouteHandler["Next.js App Router Page Component"]
    RouteHandler --> MetaGen["generateMetadata() Dynamic Helper"]
    RouteHandler --> SchemaGen["JSON-LD Schema.org Structured Data Block"]

    MetaGen --> Head["HTML Head Tags: Title, Canonical URL, Open Graph, Twitter"]
    SchemaGen --> JSONLD["Embedded Script: application/ld+json"]

    Head --> Indexer["Search Engine Indexer & Rich Social Cards"]
    JSONLD --> Indexer
```

---

## 2. Dynamic Metadata Generation (`generateMetadata`)

Every public catalog page and product detail page dynamically computes metadata at request time based on authoritative database attributes:

### A. Title & Canonical URL Hierarchy
* **Homepage**: `Ayaan Clothing | Garment Manufacturer & Exporter in Bangladesh`
* **Wholesale Catalog**: `Wholesale Apparel & Stock Lots | Ayaan Clothing`
* **Product Detail Page (PDP)**:
  - Title: `{Product Name} | Ayaan Clothing`
  - Canonical URL: Enforces strict canonical tags to prevent duplicate content indexing:
    ```html
    <link rel="canonical" href="https://ayaanclothing.com/products/{slug}" />
    ```

### B. Factual Specification Interpolation (Anti-Fabrication Policy)
In historical revisions, generic fabric claims (such as *"Premium 200+ GSM garments manufactured for bulk B2B orders..."*) were erroneously appended to all apparel items.
* Current implementation strictly follows **Factual Specification Interpolation**:
  - If authentic GSM exists in `products.specifications`, it is explicitly included.
  - If GSM is missing, the description highlights the verified fabric composition, weave, audience, and Bangladesh export origin without guessing fabric weights.

---

## 3. Social Media Sharing & Open Graph (OG) Cards

When buyers or sales agents share product links via WhatsApp, Facebook, LinkedIn, or Twitter/X, the system generates high-impact preview cards:

### A. Open Graph & Twitter Card Specifications
* `og:site_name`: `Ayaan Clothing`
* `og:type`: `website` / `product`
* `og:title`: `{Product Name} | Garment Manufacturer & Exporter in Bangladesh`
* `og:description`: Factual excerpt of garment specifications, MOQ, and wholesale carton details.
* `og:image`: Direct absolute URL to the primary product photo (`https://ayaanclothing.com/storage/products/...`).
* `og:image:width`: `1200`
* `og:image:height`: `630`
* `twitter:card`: `summary_large_image`
* `twitter:site`: `@AyaanClothing`

### B. Crawler Media Ingress
Social media crawlers (`facebookexternalhit`, `Twitterbot`, `LinkedInBot`, `WhatsApp/2.x`) fetch preview images without authentication:
* Product media in `/storage/products/` is served directly by Nginx with aggressive public caching headers (`expires 30d; add_header Cache-Control "public";`).

---

## 4. XML Sitemap & Robots Directives

### A. Dynamic XML Sitemap ([`src/app/sitemap.ts`](file:///Users/labibhasan/Documents/AYC/src/app/sitemap.ts))
The platform generates dynamic sitemaps with 1-hour ISR revalidation (`revalidate = 3600`):
* Includes static commercial routes (`/`, `/products`, `/compliance`, `/rfq`, `/terms-and-conditions`, `/privacy-policy`).
* Dynamically fetches all active, published product slugs from the backend API:
  ```typescript
  export const revalidate = 3600; // Cache sitemap for 1 hour

  export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
    const baseUrl = process.env.NEXT_PUBLIC_SITE_URL || 'https://ayaanclothing.com';
    // Fetches active published products
    const products = await fetchPublishedProductSlugs();

    const productUrls = products.map((product) => ({
      url: `${baseUrl}/products/${product.slug}`,
      lastModified: product.updated_at || new Date(),
      changeFrequency: 'daily' as const,
      priority: 0.8,
    }));

    return [
      { url: baseUrl, lastModified: new Date(), changeFrequency: 'always', priority: 1.0 },
      { url: `${baseUrl}/products`, lastModified: new Date(), changeFrequency: 'hourly', priority: 0.9 },
      ...productUrls,
    ];
  }
  ```

### B. Robots Directives ([`src/app/robots.ts`](file:///Users/labibhasan/Documents/AYC/src/app/robots.ts))
Directs web crawlers while safeguarding private and administrative paths:
```typescript
export default function robots(): MetadataRoute.Robots {
  const baseUrl = process.env.NEXT_PUBLIC_SITE_URL || 'https://ayaanclothing.com';
  return {
    rules: [
      {
        userAgent: '*',
        allow: ['/', '/products', '/compliance', '/rfq'],
        disallow: ['/ayc/', '/dashboard/', '/api/', '/auth/'],
      },
    ],
    sitemap: `${baseUrl}/sitemap.xml`,
  };
}
```

---

## 5. JSON-LD Structured Data (Schema.org)

The application embeds schema markup directly into the HTML:

### A. Organization Schema (Root Layout)
```json
{
  "@context": "https://schema.org",
  "@type": "ClothingStore",
  "name": "Ayaan Clothing",
  "url": "https://ayaanclothing.com",
  "logo": "https://ayaanclothing.com/logo.png",
  "description": "Leading wholesale garment manufacturer and exporter in Bangladesh.",
  "address": {
    "@type": "PostalAddress",
    "streetAddress": "House 12, Road 4, Sector 3, Uttara",
    "addressLocality": "Dhaka",
    "postalCode": "1230",
    "addressCountry": "BD"
  },
  "contactPoint": {
    "@type": "ContactPoint",
    "telephone": "+880 1620-853502",
    "contactType": "sales",
    "areaServed": ["US", "GB", "EU", "AE", "CA", "AU"],
    "availableLanguage": ["en"]
  }
}
```

### B. Product Schema (Product Detail Pages)
```json
{
  "@context": "https://schema.org",
  "@type": "Product",
  "name": "Baby Long Sleeve Cotton Romper",
  "image": "https://ayaanclothing.com/storage/products/romper-main.webp",
  "description": "100% Cotton wholesale export baby romper.",
  "sku": "AYN-ROMP-01",
  "offers": {
    "@type": "AggregateOffer",
    "priceCurrency": "USD",
    "lowPrice": "13.90",
    "highPrice": "18.50",
    "offerCount": "3",
    "availability": "https://schema.org/InStock"
  }
}
```

---

## 6. Related Documentation

* **[`FRONTEND.md`](FRONTEND.md)**: Next.js App Router architecture and design tokens.
* **[`CUSTOMER_STOREFRONT.md`](CUSTOMER_STOREFRONT.md)**: Storefront browsing and homepage featured products.
* **[`PRODUCTS_AND_CATALOG.md`](PRODUCTS_AND_CATALOG.md)**: Product catalog lifecycle and specifications.
