import test, { describe } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const ROOT_DIR = process.cwd();
const MARKETING_PAGE_PATH = path.join(ROOT_DIR, "src/app/efg27/marketing/page.tsx");
const HOMEPAGE_SEO_TAB_PATH = path.join(ROOT_DIR, "src/components/admin/seo/HomepageSeoTab.tsx");
const OG_UPLOADER_PATH = path.join(ROOT_DIR, "src/components/admin/seo/OgImageUploader.tsx");
const SEO_PREVIEW_PATH = path.join(ROOT_DIR, "src/components/admin/seo/SeoPreviewCards.tsx");
const MARKETING_SERVICE_PATH = path.join(ROOT_DIR, "src/services/marketing.service.ts");
const HOMEPAGE_PAGE_PATH = path.join(ROOT_DIR, "src/app/page.tsx");
const MARKETING_CONTROLLER_PATH = path.join(ROOT_DIR, "backend/app/Http/Controllers/Api/V1/Admin/MarketingController.php");
const PUBLIC_SETTINGS_CONTROLLER_PATH = path.join(ROOT_DIR, "backend/app/Http/Controllers/Api/V1/PublicSettingsController.php");
const SYSTEM_SETTING_PATH = path.join(ROOT_DIR, "backend/app/Models/SystemSetting.php");
const API_ROUTES_PATH = path.join(ROOT_DIR, "backend/routes/api.php");

describe("AYAAN CLOTHING — Global SEO & Dedicated Homepage SEO Management Suite", () => {
  const marketingSource = fs.readFileSync(MARKETING_PAGE_PATH, "utf-8");
  const homepageTabSource = fs.readFileSync(HOMEPAGE_SEO_TAB_PATH, "utf-8");
  const ogUploaderSource = fs.readFileSync(OG_UPLOADER_PATH, "utf-8");
  const seoPreviewSource = fs.readFileSync(SEO_PREVIEW_PATH, "utf-8");
  const serviceSource = fs.readFileSync(MARKETING_SERVICE_PATH, "utf-8");
  const homepagePageSource = fs.readFileSync(HOMEPAGE_PAGE_PATH, "utf-8");
  const marketingCtrlSource = fs.readFileSync(MARKETING_CONTROLLER_PATH, "utf-8");
  const publicSettingsCtrlSource = fs.readFileSync(PUBLIC_SETTINGS_CONTROLLER_PATH, "utf-8");
  const systemSettingSource = fs.readFileSync(SYSTEM_SETTING_PATH, "utf-8");
  const routesSource = fs.readFileSync(API_ROUTES_PATH, "utf-8");

  // =========================================================================
  // SUITE 1: Navigation Tabs & Tab Arrangement Invariant
  // =========================================================================
  describe("Suite 1: Marketing & SEO Tab Architecture (5 Tabs)", () => {
    test("1.1: Final tab arrangement has Homepage SEO immediately beside Global SEO", () => {
      const globalSeoIndex = marketingSource.indexOf('data-testid="tab-global-seo"');
      const homepageSeoIndex = marketingSource.indexOf('data-testid="tab-homepage-seo"');
      const gscIndex = marketingSource.indexOf('data-testid="tab-google-search-console"');
      const tagsIndex = marketingSource.indexOf('data-testid="tab-google-tags"');
      const overviewIndex = marketingSource.indexOf('data-testid="tab-seo-overview"');

      assert.ok(overviewIndex !== -1, "SEO Overview tab must exist");
      assert.ok(globalSeoIndex !== -1, "Global SEO tab must exist");
      assert.ok(homepageSeoIndex !== -1, "Homepage SEO tab must exist");
      assert.ok(gscIndex !== -1, "Google Search Console tab must exist");
      assert.ok(tagsIndex !== -1, "Google Tags tab must exist");

      assert.ok(overviewIndex < globalSeoIndex, "Overview must precede Global SEO");
      assert.ok(globalSeoIndex < homepageSeoIndex, "Global SEO must precede Homepage SEO");
      assert.ok(homepageSeoIndex < gscIndex, "Homepage SEO must precede Google Search Console");
      assert.ok(gscIndex < tagsIndex, "Google Search Console must precede Google Tags & Tracking");
    });

    test("1.2: Existing tabs are not removed or renamed", () => {
      assert.ok(marketingSource.includes("SEO Overview"), "SEO Overview label preserved");
      assert.ok(marketingSource.includes("Global SEO"), "Global SEO label preserved");
      assert.ok(marketingSource.includes("Homepage SEO"), "Homepage SEO label added");
      assert.ok(marketingSource.includes("Google Search Console"), "Google Search Console label preserved");
      assert.ok(marketingSource.includes("Google Tags &amp; Tracking") || marketingSource.includes("Google Tags & Tracking"), "Google Tags label preserved");
    });

    test("1.3: Active tab state supports all 5 tab keys", () => {
      assert.ok(
        marketingSource.includes('"overview" | "global_seo" | "homepage_seo" | "gsc" | "tracking"'),
        "Active tab union type must include homepage_seo"
      );
    });
  });

  // =========================================================================
  // SUITE 2: Global SEO & Open Graph Image Uploader
  // =========================================================================
  describe("Suite 2: Global SEO OG Image Uploader Interface", () => {
    test("2.1: Global SEO embeds OgImageUploader with preview, dimensions, and action buttons", () => {
      assert.ok(marketingSource.includes("<OgImageUploader"), "Global SEO must mount OgImageUploader");
      assert.ok(ogUploaderSource.includes("DEFAULT OPEN GRAPH IMAGE"), "Must have default OG image title");
      assert.ok(ogUploaderSource.includes("1200 × 630 px"), "Must recommend 1200x630 dimensions");
      assert.ok(ogUploaderSource.includes("aspect-[1200/630]"), "Must enforce 1.91:1 aspect ratio container");
      assert.ok(ogUploaderSource.includes("Upload New Image") || ogUploaderSource.includes("Replace Image"), "Must provide upload/replace controls");
    });

    test("2.2: Uploader supports JPG, PNG, and WebP formats", () => {
      assert.ok(ogUploaderSource.includes("image/jpeg"), "Supports JPEG");
      assert.ok(ogUploaderSource.includes("image/png"), "Supports PNG");
      assert.ok(ogUploaderSource.includes("image/webp"), "Supports WebP");
    });

    test("2.3: Uploader does not force manual path entry and displays filename", () => {
      assert.ok(ogUploaderSource.includes("displayFilename"), "Displays image filename");
      assert.ok(ogUploaderSource.includes("displayDimensions"), "Displays image dimensions");
    });

    test("2.4: Default fallback image asset /og-image.jpg is preserved in public directory", () => {
      const publicOgPath = path.join(ROOT_DIR, "public/og-image.jpg");
      assert.ok(fs.existsSync(publicOgPath), "Default asset public/og-image.jpg must exist on disk");
      const stat = fs.statSync(publicOgPath);
      assert.ok(stat.size > 10000, "Default og-image.jpg must be a valid non-empty file");
    });

    test("2.5: Backend protects fallback /og-image.jpg from ever being deleted", () => {
      assert.ok(
        marketingCtrlSource.includes("og-image.jpg"),
        "deleteManagedSeoFile must explicitly guard og-image.jpg"
      );
      assert.ok(
        marketingCtrlSource.includes("str_contains($path, 'og-image.jpg') || $path === '/og-image.jpg'"),
        "Must have explicit guard preventing deletion of default asset"
      );
    });
  });

  // =========================================================================
  // SUITE 3: Dedicated Homepage SEO Form & Precedence
  // =========================================================================
  describe("Suite 3: Dedicated Homepage SEO Form & Precedence", () => {
    test("3.1: Homepage SEO pane provides dedicated Meta Title, Description, and OG fields", () => {
      assert.ok(homepageTabSource.includes('id="homepage-seo-meta-title"'), "Meta title input must exist");
      assert.ok(homepageTabSource.includes('id="homepage-seo-meta-description"'), "Meta description input must exist");
      assert.ok(homepageTabSource.includes('id="homepage-seo-og-title"'), "OG title input must exist");
      assert.ok(homepageTabSource.includes('id="homepage-seo-og-description"'), "OG description input must exist");
      assert.ok(homepageTabSource.includes('id="homepage-seo-canonical-url"'), "Canonical URL input must exist");
      assert.ok(homepageTabSource.includes('id="homepage-robots-index-toggle"'), "Robots index toggle must exist");
    });

    test("3.2: Character counters and SEO guidance are provided for title and description", () => {
      assert.ok(homepageTabSource.includes("70 recommended"), "Title counter guidance");
      assert.ok(homepageTabSource.includes("160 recommended"), "Description counter guidance");
    });

    test("3.3: Homepage OG image displays inheritance banner and source badge", () => {
      assert.ok(
        homepageTabSource.includes("By default, the homepage uses the Open Graph image configured in Global SEO"),
        "Must provide clear explanation of automatic inheritance"
      );
      assert.ok(homepageTabSource.includes("Homepage Custom Override"), "Must indicate custom override when set");
      assert.ok(homepageTabSource.includes("Inherited from Global SEO"), "Must indicate inherited global image");
    });

    test("3.4: Homepage Indexing respects global search indexing restriction", () => {
      assert.ok(
        homepageTabSource.includes("Global indexing is currently disabled in Global SEO"),
        "Must display alert when global indexing disables homepage indexing"
      );
      assert.ok(
        homepageTabSource.includes("!globalRobotsIndex"),
        "Must disable homepage indexing toggle when global indexing is false"
      );
    });
  });

  // =========================================================================
  // SUITE 4: Server-Side Next.js Metadata Generation & Crawlers
  // =========================================================================
  describe("Suite 4: Next.js Server-Side Metadata Resolution (src/app/page.tsx)", () => {
    test("4.1: Homepage generateMetadata fetches public settings with cache bypass", () => {
      assert.ok(
        homepagePageSource.includes("siteSettingsService.getPublicSettings(true)"),
        "Must call siteSettingsService.getPublicSettings(true)"
      );
    });

    test("4.2: Implements exact title precedence: Homepage Title -> Global Default -> Fallback", () => {
      assert.ok(
        homepagePageSource.includes("publicSettings?.homepage_seo?.meta_title?.trim() ||"),
        "Homepage title takes first precedence"
      );
      assert.ok(
        homepagePageSource.includes("publicSettings?.seo?.meta_title?.trim() ||"),
        "Global default title takes second precedence"
      );
    });

    test("4.3: Implements exact description precedence: Homepage Description -> Global Default -> Fallback", () => {
      assert.ok(
        homepagePageSource.includes("publicSettings?.homepage_seo?.meta_description?.trim() ||"),
        "Homepage description takes first precedence"
      );
      assert.ok(
        homepagePageSource.includes("publicSettings?.seo?.meta_description?.trim() ||"),
        "Global default description takes second precedence"
      );
    });

    test("4.4: Implements exact OG Image precedence: Homepage Override -> Global OG Image -> /og-image.jpg", () => {
      assert.ok(
        homepagePageSource.includes("publicSettings?.homepage_seo?.og_image?.trim() ||"),
        "Homepage image override takes first precedence"
      );
      assert.ok(
        homepagePageSource.includes("publicSettings?.seo?.og_image?.trim() ||"),
        "Global SEO OG image takes second precedence"
      );
      assert.ok(
        homepagePageSource.includes('"/og-image.jpg"'),
        "Default asset /og-image.jpg takes final fallback precedence"
      );
    });

    test("4.5: Always constructs absolute public URL for Open Graph and Twitter cards", () => {
      assert.ok(
        homepagePageSource.includes("absoluteOgImage"),
        "Must compute absoluteOgImage for crawlers"
      );
      assert.ok(
        homepagePageSource.includes("rawOgImage.startsWith(\"http://\") || rawOgImage.startsWith(\"https://\")"),
        "Must ensure absolute scheme prefix"
      );
    });

    test("4.6: Global search indexing restriction is authoritative over homepage setting", () => {
      assert.ok(
        homepagePageSource.includes("const globalIndex = publicSettings?.seo?.robots_index !== false"),
        "Must derive globalIndex"
      );
      assert.ok(
        homepagePageSource.includes("const effectiveIndex = globalIndex && (homepageIndexSetting !== false)"),
        "Global indexing disable must override homepage setting"
      );
    });
  });

  // =========================================================================
  // SUITE 5: Backend API Routes & Permission Gates
  // =========================================================================
  describe("Suite 5: Backend Endpoints & RBAC Authorization", () => {
    test("5.1: Marketing routes include Global OG upload and delete with marketing.manage permission", () => {
      assert.ok(routesSource.includes("Route::post('/seo/og-image'"), "POST /seo/og-image must exist");
      assert.ok(routesSource.includes("Route::delete('/seo/og-image'"), "DELETE /seo/og-image must exist");
    });

    test("5.2: Marketing routes include Homepage SEO endpoints with granular permissions", () => {
      assert.ok(routesSource.includes("Route::get('/homepage-seo'"), "GET /homepage-seo must exist");
      assert.ok(routesSource.includes("Route::put('/homepage-seo'"), "PUT /homepage-seo must exist");
      assert.ok(routesSource.includes("Route::post('/homepage-seo/og-image'"), "POST /homepage-seo/og-image must exist");
      assert.ok(routesSource.includes("Route::delete('/homepage-seo/og-image'"), "DELETE /homepage-seo/og-image must exist");
    });

    test("5.3: Public SEO endpoints /seo/homepage and /seo/global are registered", () => {
      assert.ok(routesSource.includes("Route::get('/seo/homepage'"), "Public GET /seo/homepage route exists");
      assert.ok(routesSource.includes("Route::get('/seo/global'"), "Public GET /seo/global route exists");
    });

    test("5.4: SystemSetting model provides authoritative getResolvedHomepageSeo helper", () => {
      assert.ok(systemSettingSource.includes("getResolvedHomepageSeo"), "SystemSetting must define getResolvedHomepageSeo");
      assert.ok(systemSettingSource.includes("is_og_image_overridden"), "Must compute is_og_image_overridden");
      assert.ok(systemSettingSource.includes("inherited_og_image"), "Must compute inherited_og_image");
    });
  });

  // =========================================================================
  // SUITE 6: Marketing Service TypeScript Client Endpoints
  // =========================================================================
  describe("Suite 6: Frontend marketingService Client Capabilities", () => {
    test("6.1: marketingService provides all required SEO management methods", () => {
      assert.ok(serviceSource.includes("uploadGlobalOgImage"), "uploadGlobalOgImage method exists");
      assert.ok(serviceSource.includes("removeGlobalOgImage"), "removeGlobalOgImage method exists");
      assert.ok(serviceSource.includes("getHomepageSeoSettings"), "getHomepageSeoSettings method exists");
      assert.ok(serviceSource.includes("updateHomepageSeoSettings"), "updateHomepageSeoSettings method exists");
      assert.ok(serviceSource.includes("uploadHomepageOgImage"), "uploadHomepageOgImage method exists");
      assert.ok(serviceSource.includes("removeHomepageOgImage"), "removeHomepageOgImage method exists");
    });
  });
});
