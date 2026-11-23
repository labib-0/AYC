# AYAAN CLOTHING (AYC) — GLOBAL SEO & DEDICATED HOMEPAGE SEO MANAGEMENT
## Production Implementation, Server-Side Metadata Resolution, Browser Acceptance & Single-Pointer Release Verification

**Authoritative Release**: `release_20261123_184222_7e7566d`  
**Git Commit SHA**: `7e7566dcaa408aa93dbf3839320040d619db57e3`  
**Target Branch**: `main` (authoritative remote: `ayaanclproject26-max/ayaan`)  
**Production VPS**: `200.97.169.230` (`https://ayaanclothing.com`)  
**Stack**: Next.js 16.3.2 (App Router, Turbopack, React 19), Laravel 13.x (PHP 8.4), PostgreSQL 16, Redis 7.x  
**Deployment Model**: Single-Pointer Shared-Release (`/var/www/ayaan/current -> /var/www/ayaan/releases/release_20261123_184222_7e7566d`)  
**Date**: 2026-11-24

---

## 1. Executive Summary

This engineering initiative completes the overhaul of the AYAAN CLOTHING Admin Marketing & SEO management system (`/ayc/marketing`) and unifies it directly with Next.js 16 App Router server-side metadata rendering on the production storefront (`https://ayaanclothing.com`).

Prior to this implementation:
1. Marketing & SEO had 4 tabs, lacking a dedicated workspace for Homepage SEO. Homepage metadata could not be curated independently of site-wide global fallbacks.
2. The Open Graph image configuration in Global SEO required manual text entry of file URLs, lacking interactive file validation, live preview, dimension checks, and automated cleanup.
3. Open Graph image inheritance between Global SEO and Homepage SEO was undefined.
4. Next.js server-rendered metadata on `src/app/page.tsx` was decoupled from dynamic administrative settings.

### Key Deliverables Completed & Verified in Production:
- **5-Tab Marketing & SEO Architecture**: Seamlessly reorganized into:
  1. *SEO Overview*
  2. *Global SEO*
  3. *Homepage SEO* (NEW dedicated workspace immediately beside Global SEO)
  4. *Google Search Console*
  5. *Google Tags & Tracking*
  All existing tabs, tracking cards, and verification integrations were preserved without renaming or regression.
- **Interactive Open Graph Image Uploader (`OgImageUploader.tsx`)**: Replaced raw text inputs with an interactive uploader providing real-time aspect ratio preview (1200 × 630 px), filename display, dimension calculations, MIME validation (JPG/PNG/WebP, max 10MB), progress spinners, and one-click removal with fallback restoration.
- **Dedicated Homepage SEO Form (`HomepageSeoTab.tsx`)**: Implemented dedicated controls for Meta Title, Meta Description, OG Title, OG Description, Canonical URL, Search Indexing Toggle, and Custom OG Image Override. Included character counters, SEO guidance warnings, and live Google Search & Social Sharing previews (`SeoPreviewCards.tsx`).
- **Hierarchical Inheritance & Precedence Engine**: Engineered server-side fallback rules in `SystemSetting::getResolvedHomepageSeo()` guaranteeing seamless inheritance from Global SEO whenever homepage fields are unset, while allowing granular custom overrides.
- **Server-Side Metadata Integration (`src/app/page.tsx`)**: Upgraded `generateMetadata()` to query `siteSettingsService.getPublicSettings(true)`, rendering fully qualified absolute URLs for `og:image` and `twitter:image` directly in the initial SSR HTML for search engine and social media crawlers.
- **Multi-Level Verification & Atomic Deployment**: Passed 21 PHPUnit feature tests (114 assertions), 23 frontend TypeScript tests, 18 regression tests, 75 deployment safety tests, `tsc --noEmit` (0 errors), Next.js production build (71 pages), 6 headless browser visual acceptance captures, and single-pointer release `release_20261123_184222_7e7566d` deployment to Hostinger VPS `200.97.169.230`.

---

## 2. Architectural Design & Hierarchy Invariants

### Precedence Hierarchy Invariants:
1. **Meta Title**: `Homepage Meta Title` $\to$ `Global Default Meta Title` $\to$ Hardcoded Factory Fallback.
2. **Meta Description**: `Homepage Meta Description` $\to$ `Global Default Meta Description` $\to$ Hardcoded Factory Fallback.
3. **Open Graph Title**: `Homepage OG Title` $\to$ `Homepage Meta Title` $\to$ `Global OG Title` $\to$ `Global Meta Title` $\to$ Resolved Title.
4. **Open Graph Description**: `Homepage OG Description` $\to$ `Homepage Meta Description` $\to$ `Global OG Description` $\to$ `Global Meta Description` $\to$ Resolved Description.
5. **Open Graph Image**: `Homepage Custom Override Image` $\to$ `Global Uploaded OG Image` $\to$ Default Application Asset `/og-image.jpg`.
6. **Search Engine Indexing**: The Global SEO indexing setting (`seo_robots_index = false`) is **authoritative and supreme**. If Global SEO disables indexing, the entire site renders `noindex, nofollow`, regardless of individual homepage toggle states.

---

## 3. Implementation Details

### 3.1 Backend Endpoints & Models
- **`backend/app/Models/SystemSetting.php`**:
  - Implemented `getResolvedHomepageSeo()` returning effective homepage values alongside inheritance flags (`is_og_image_overridden`, `inherited_og_image`, `global_robots_index`).
  - Corrected boolean serialization in `SystemSetting::set()` using `filter_var($value, FILTER_VALIDATE_BOOLEAN) ? '1' : '0'` to handle string-encoded booleans.
- **`backend/app/Http/Controllers/Api/V1/Admin/MarketingController.php`**:
  - `uploadGlobalOgImage`: Validates image MIME type (`jpg`, `jpeg`, `png`, `webp`), limits size to 10MB, stores in `public/seo/`, persists setting, and safe-deletes prior custom file.
  - `removeGlobalOgImage`: Resets `seo_og_image` to `/og-image.jpg`, purges custom file, and strictly preserves `/og-image.jpg`.
  - `getHomepageSeoSettings` & `updateHomepageSeoSettings`: Handles dedicated homepage configuration and cache invalidation.
  - `uploadHomepageOgImage` & `removeHomepageOgImage`: Granular custom override upload and restoration to global inheritance.
  - `deleteManagedSeoFile`: Safety barrier that verifies files reside in `storage/app/public/seo/` and rejects any path containing `/og-image.jpg`.
- **`backend/app/Http/Controllers/Api/V1/PublicSettingsController.php`**:
  - Added public endpoints `GET /api/v1/seo/global` and `GET /api/v1/seo/homepage`.
  - Enriched `getPublicSettings()` with resolved SEO configurations.

### 3.2 Frontend Components & Services
- **`src/components/admin/seo/OgImageUploader.tsx`**:
  - Visual 1200 × 630 preview card.
  - Filename and dimension badges.
  - Format badges: Default Asset, Inherited from Global, Custom Homepage Override.
  - Action buttons: Upload New Image, Replace Image, Remove & Restore Default / Restore Global Inheritance.
- **`src/components/admin/seo/SeoPreviewCards.tsx`**:
  - Real-time Google Search Result Snippet (title, URL path, description).
  - Social Sharing Card (1200 × 630 aspect ratio, Facebook / WhatsApp / LinkedIn preview).
- **`src/components/admin/seo/HomepageSeoTab.tsx`**:
  - Form controls for Meta Title (with character counter, recommended 50–60 chars).
  - Meta Description (character counter, recommended 150–160 chars).
  - OG Title & Description inputs.
  - Search Engine Indexing toggle with Global Restriction Banner when indexing is disabled globally.
  - Independent save workflow with top-right global toast notifications.
- **`src/app/page.tsx` (`generateMetadata`)**:
  - Server-side asynchronous metadata generation querying `siteSettingsService.getPublicSettings(true)`.
  - Constructs absolute URLs for Open Graph and Twitter images (`https://ayaanclothing.com/storage/seo/...` or `https://ayaanclothing.com/og-image.jpg`).
  - Sets canonical URL and robots indexing directives dynamically.

---

## 4. Test Suite Certification

| Test Suite | Command | Tests Run | Passed | Status |
| :--- | :--- | :---: | :---: | :---: |
| **Backend PHPUnit (RBAC & SEO)** | `./vendor/bin/phpunit tests/Feature/Admin/MarketingRbacAndSeoTest.php` | 21 (114 assertions) | 21 | **100% PASS** |
| **Frontend TypeScript (SEO Architecture)** | `npx tsx tests/global-and-homepage-seo-management.test.ts` | 23 | 23 | **100% PASS** |
| **Marketing & SEO CI Regression** | `npx tsx tests/marketing-seo-workspace-and-ci-settlement.test.ts` | 18 | 18 | **100% PASS** |
| **Deployment Safety Guard** | `node --test tests/deploy-production-script.test.mjs` | 75 | 75 | **100% PASS** |
| **Frontend Typecheck** | `npx tsc --noEmit` | Clean | Clean | **0 ERRORS** |
| **Production Build** | `npm run build` | 71 pages | 71 | **100% PASS** |

---

## 5. Visual Acceptance Evidence (Headless Browser)

Six full-page acceptance screenshots were captured and verified during local browser testing:

| Step | Screenshot Artifact | Verification Focus |
| :---: | :--- | :--- |
| **01** | `01_marketing_seo_5_tabs_overview.png` | Marketing & SEO 5-tab bar (`SEO Overview`, `Global SEO`, `Homepage SEO`, `Google Search Console`, `Google Tags & Tracking`). |
| **02** | `02_global_seo_tab_og_uploader.png` | Global SEO tab displaying `OgImageUploader` with 1200×630 preview, filename, dimensions, and action buttons. |
| **03** | `03_homepage_seo_tab_default_inheritance.png` | Homepage SEO tab displaying default global inheritance banner, source badge, and live Google & Social preview cards. |
| **04** | `04_homepage_seo_custom_override_and_preview.png` | Homepage SEO tab with custom title, description, and custom OG image override actively updating live preview cards. |
| **05** | `05_homepage_seo_saved_persistence.png` | Successful save toast notification and persisted configuration values after page reload. |
| **06** | `06_storefront_homepage_rendered_metadata.png` | Storefront homepage (`/`) inspecting initial server-rendered HTML `<head>` showing resolved `<title>`, `<meta property="og:image">`, and canonical tags. |

---

## 6. Atomic Production Deployment & Live Verification

The release was deployed to Hostinger VPS `200.97.169.230` via `scripts/deploy-production.sh --execute --branch main --commit 7e7566d`.

### Mandatory Release Gates Verification:
- **[Gate 0/5] Release Metadata & SHA**: `release_20261123_184222_7e7566d` (SHA: `7e7566d`) &mdash; **PASS**
- **[Gate 1/5] PM2 Daemons (`ayaan-customer`, `ayaan-admin`)**: ONLINE, reloaded with `--update-env` &mdash; **PASS**
- **[Gate 2/5] Backend API Health (`/api/v1/health`)**: Database `ok`, Redis `ok`, Queue `ok`, Commit SHA `7e7566d` &mdash; **PASS**
- **[Gate 3/4] HTML Route Audit**: 7 core routes returned HTTP 200/307 &mdash; **PASS**
- **[Gate 4/4] Static Asset HTTP 200**: 41/41 unique Next.js static chunks verified &mdash; **PASS**
- **[Gate 5/5] Supervisor Queue Worker Health**: PID 2448761 running on commit `7e7566d` &mdash; **PASS**

### Live Production Inspection:
```bash
$ curl -sS https://ayaanclothing.com/api/v1/health
{"success":true,"message":"API is healthy","data":{"status":"ok","app_name":"AYAAN CLOTHING","environment":"production","api_version":"v1","commit_sha":"7e7566d","release_id":"release_20261123_184222_7e7566d","services":{"database":"ok","cache":"ok","queue":"ok"},"database":"ok","redis":"ok","timestamp":"2026-11-23T18:45:01+00:00"}}

$ curl -sS https://ayaanclothing.com/api/v1/seo/homepage
{"status":"success","data":{"title":"Ayaan Clothing | Garment Manufacturer & Exporter in Bangladesh","description":"Bangladesh garment manufacturer and exporter supplying wholesale apparel, original-branded stock lots, factory surplus, and custom OEM production to international buyers.","og_title":"Ayaan Clothing | Garment Manufacturer & Exporter in Bangladesh","og_description":"Wholesale apparel, original-branded stock lots, factory surplus, and custom OEM production from Bangladesh.","og_image":"/og-image.jpg","canonical_url":"https://ayaanclothing.com","robots_index":true,"is_og_image_overridden":false,"inherited_og_image":"/og-image.jpg","global_robots_index":true}}

$ curl -sS https://ayaanclothing.com | grep -E '<title>|<meta property="og:image"|<meta name="twitter:image"'
<title>Ayaan Clothing | Garment Manufacturer &amp; Exporter in Bangladesh</title>
<meta property="og:image" content="https://ayaanclothing.com/og-image.jpg"/>
<meta property="og:image:width" content="1200"/>
<meta property="og:image:height" content="630"/>
<meta name="twitter:image" content="https://ayaanclothing.com/og-image.jpg"/>
```

---

## 7. Operational Runbook & File Reference

### Key Modified and Created Files:
- [MarketingController.php](file:///Users/labibhasan/Documents/AYC/backend/app/Http/Controllers/Api/V1/Admin/MarketingController.php) &mdash; Admin SEO upload/delete/update controller.
- [PublicSettingsController.php](file:///Users/labibhasan/Documents/AYC/backend/app/Http/Controllers/Api/V1/PublicSettingsController.php) &mdash; Public SEO resolution endpoints.
- [SystemSetting.php](file:///Users/labibhasan/Documents/AYC/backend/app/Models/SystemSetting.php) &mdash; Authoritative `getResolvedHomepageSeo` fallback model helper.
- [OgImageUploader.tsx](file:///Users/labibhasan/Documents/AYC/src/components/admin/seo/OgImageUploader.tsx) &mdash; Interactive 1200×630 Open Graph image uploader component.
- [SeoPreviewCards.tsx](file:///Users/labibhasan/Documents/AYC/src/components/admin/seo/SeoPreviewCards.tsx) &mdash; Live Google Search & Social Sharing preview component.
- [HomepageSeoTab.tsx](file:///Users/labibhasan/Documents/AYC/src/components/admin/seo/HomepageSeoTab.tsx) &mdash; Dedicated Homepage SEO form component.
- [marketing/page.tsx](file:///Users/labibhasan/Documents/AYC/src/app/ayc/marketing/page.tsx) &mdash; Admin 5-tab marketing workspace.
- [src/app/page.tsx](file:///Users/labibhasan/Documents/AYC/src/app/page.tsx) &mdash; Server-side `generateMetadata()` resolution for storefront homepage.
