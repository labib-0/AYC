import assert from "node:assert/strict";
import path from "node:path";
import { spawn, ChildProcess } from "node:child_process";
import puppeteer, { Browser, Page } from "puppeteer-core";

const CHROME_PATH =
  process.env.PUPPETEER_EXECUTABLE_PATH ||
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";

const PORT = 3314;
const BASE_URL = `http://127.0.0.1:${PORT}`;
const ARTIFACT_DIR = process.env.SAVE_VERIFICATION_SCREENSHOTS || "";

interface MockProductRecord {
  id: number;
  product_id: string;
  name: string;
  slug: string;
  sku: string;
  status: "published" | "draft";
  wholesale_price: number;
  standard_price: number;
  full_stock_price: number;
  cost_price: number | null;
  purchase_price_updated_at: string | null;
  stock: number;
  available_stock: number;
  moq: number;
  is_pinned: boolean;
  is_featured: boolean;
  pinned_order: number;
  sort_order: number;
  catalog_position: number;
  is_hidden_from_storefront: boolean;
  is_packaging_complete: boolean;
  packaging_missing_fields: string[];
  is_below_moq: boolean;
  is_ready_to_publish: boolean;
  publish_readiness: Record<string, unknown>;
  brand: { id: number; name: string; slug: string };
  categories: Array<{ id: number; name: string; slug: string }>;
  images: Array<{ image_url: string; is_primary: boolean }>;
  shipping_package_profiles: Array<Record<string, unknown>>;
  shipping_door_to_door_default_usd: number | null;
  shipping_fob_default_usd: null;
  has_door_to_door_pricing: boolean;
  shipping_pricing_complete: boolean;
  shipping_country_rates: Array<{ country_code: string; door_to_door_price_usd: number | null }>;
}

function makeProduct(overrides: Partial<MockProductRecord> & { id: number; product_id: string }): MockProductRecord {
  const moq = overrides.moq ?? 200;
  const availableStock = overrides.available_stock ?? 300;
  const isPackagingComplete = overrides.is_packaging_complete ?? true;
  const isBelowMoq = availableStock < moq;
  const hasD2d =
    (overrides.shipping_door_to_door_default_usd !== undefined && overrides.shipping_door_to_door_default_usd !== null) ||
    Boolean(overrides.shipping_country_rates?.some((r) => r.door_to_door_price_usd !== null));
  const blockers: Array<{ code: string; severity: string; label: string; message: string }> = [];
  if (!isPackagingComplete) {
    blockers.push({
      code: "missing_packaging",
      severity: "error",
      label: "Missing Packaging",
      message: "Carton dimensions and weight are required.",
    });
  }
  if (isBelowMoq) {
    blockers.push({
      code: "below_moq",
      severity: "warning",
      label: "BELOW MOQ",
      message: `Cannot publish this product: available stock (${availableStock} pcs) is below the minimum order quantity (${moq} pcs).`,
    });
  }
  const isReady = isPackagingComplete && !isBelowMoq;
  const sortOrder = overrides.sort_order ?? overrides.id;

  return {
    name: `Garment Sample ${overrides.product_id}`,
    slug: `garment-${overrides.product_id.toLowerCase()}`,
    sku: `SKU-${overrides.product_id}`,
    status: "published",
    wholesale_price: 8.5,
    standard_price: 8.5,
    full_stock_price: 7.5,
    cost_price: null,
    purchase_price_updated_at: null,
    stock: availableStock,
    available_stock: availableStock,
    moq,
    is_pinned: false,
    is_featured: false,
    pinned_order: 0,
    sort_order: sortOrder,
    catalog_position: sortOrder,
    is_hidden_from_storefront: false,
    is_packaging_complete: isPackagingComplete,
    packaging_missing_fields: isPackagingComplete ? [] : ["carton_count", "shipping_weight"],
    is_below_moq: isBelowMoq,
    is_ready_to_publish: isReady,
    publish_readiness: {
      valid: isReady,
      is_ready_to_publish: isReady,
      packaging_valid: isPackagingComplete,
      is_below_moq: isBelowMoq,
      stock_meets_moq: !isBelowMoq,
      available_stock: availableStock,
      moq,
      missing_fields: isBelowMoq ? ["available_stock"] : [],
      blockers,
      primary_blocker: blockers[0] ?? null,
      message: blockers[0]?.message ?? "Ready to publish.",
      summary: {
        has_weight: isPackagingComplete,
        has_carton_count: isPackagingComplete,
        has_dimensions: isPackagingComplete,
        has_door_to_door_pricing: hasD2d,
      },
    },
    brand: { id: 1, name: "Nexa", slug: "nexa" },
    categories: [{ id: 1, name: "Underwear", slug: "underwear" }],
    images: [],
    shipping_package_profiles: isPackagingComplete
      ? [
          {
            package_quantity: moq,
            carton_count: 1,
            carton_length: 60,
            carton_width: 40,
            carton_height: 30,
            dimension_unit: "cm",
            gross_weight: 10,
            weight_unit: "kg",
          },
        ]
      : [],
    shipping_door_to_door_default_usd: null,
    shipping_fob_default_usd: null,
    has_door_to_door_pricing: hasD2d,
    shipping_pricing_complete: true,
    shipping_country_rates: [],
    ...overrides,
  };
}

function buildTestCatalog(): MockProductRecord[] {
  const list: MockProductRecord[] = [];
  // 1-4: Specific behavior test items at top of table
  list.push(
    makeProduct({
      id: 43,
      product_id: "AYC44",
      name: "Men's Brief / Men's Underwear",
      sku: "NEX-UND-MEN-6979",
      status: "draft",
      moq: 200,
      available_stock: 100,
      stock: 4598, // stale DB stock column
      is_packaging_complete: true,
      shipping_door_to_door_default_usd: null,
      sort_order: 1,
      catalog_position: 1,
    })
  );
  list.push(
    makeProduct({
      id: 45,
      product_id: "AYC45",
      name: "Ready Draft Polo",
      sku: "RDY-POL-4500",
      status: "draft",
      moq: 200,
      available_stock: 250,
      is_packaging_complete: true,
      shipping_door_to_door_default_usd: 2.5,
      sort_order: 2,
      catalog_position: 2,
    })
  );
  list.push(
    makeProduct({
      id: 46,
      product_id: "AYC46",
      name: "Unpackaged Below-MOQ Draft",
      sku: "UNP-MOQ-4600",
      status: "draft",
      moq: 200,
      available_stock: 50,
      is_packaging_complete: false,
      shipping_door_to_door_default_usd: null,
      sort_order: 3,
      catalog_position: 3,
    })
  );
  list.push(
    makeProduct({
      id: 47,
      product_id: "AYC47",
      name: "Published Below-MOQ Warning Tee",
      sku: "PUB-LOW-4700",
      status: "published",
      moq: 200,
      available_stock: 100,
      is_packaging_complete: true,
      shipping_door_to_door_default_usd: 0.0, // explicit $0.00 D2D -> Configured
      sort_order: 4,
      catalog_position: 4,
    })
  );
  list.push(
    makeProduct({
      id: 48,
      product_id: "AYC48",
      name: "Country Override Configured Jacket",
      sku: "CTY-OVR-4800",
      status: "published",
      moq: 100,
      available_stock: 400,
      is_packaging_complete: true,
      shipping_door_to_door_default_usd: null,
      shipping_country_rates: [{ country_code: "US", door_to_door_price_usd: 3.5 }],
      sort_order: 5,
      catalog_position: 5,
    })
  );

  // Fill up to 169 total records with 108 total shipping_fee_pending
  // Currently in 1-5: 2 shipping pending (#43, #46) and 3 configured (#45, #47, #48)
  for (let i = 6; i <= 169; i++) {
    const stillNeedPending = i <= 111; // 106 more pending => 2 + 106 = 108 total pending!
    list.push(
      makeProduct({
        id: 1000 + i,
        product_id: `AYC-${String(i).padStart(4, "0")}`,
        name: `Catalog Item ${i}`,
        sku: `CAT-${String(i).padStart(4, "0")}`,
        status: i <= 8 ? "draft" : "published",
        moq: 200,
        available_stock: i >= 133 ? 100 : 400, // 37 low stock + 4 from top = 41
        is_packaging_complete: true,
        is_featured: i <= 26,
        is_pinned: i <= 26,
        shipping_door_to_door_default_usd: stillNeedPending ? null : 2.0,
        sort_order: i,
        catalog_position: i,
      })
    );
  }
  return list;
}

async function waitForServer(url: string, timeoutMs = 30000): Promise<void> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.status < 500) return;
    } catch {
      // Wait for Next server
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`Timed out waiting for server at ${url}`);
}

async function run() {
  const catalog = buildTestCatalog();
  const capturedQueries: URLSearchParams[] = [];

  const counts = {
    total: catalog.length,
    published: catalog.filter((p) => p.status === "published").length,
    draft: catalog.filter((p) => p.status === "draft").length,
    archived: 0,
    low_stock: catalog.filter((p) => p.available_stock < p.moq).length,
    shipping_fee_pending: catalog.filter(
      (p) =>
        p.shipping_door_to_door_default_usd === null &&
        !p.shipping_country_rates.some((r) => r.door_to_door_price_usd !== null)
    ).length,
    price_pending: catalog.length - 1,
    featured: catalog.filter((p) => p.is_featured).length,
    pinned: catalog.filter((p) => p.is_pinned).length,
  };

  assert.equal(counts.total, 169);
  assert.equal(counts.shipping_fee_pending, 108);

  const serverProc: ChildProcess = spawn(
    "npx",
    ["next", "start", "-p", String(PORT), "-H", "127.0.0.1"],
    {
      cwd: process.cwd(),
      stdio: ["ignore", "pipe", "pipe"],
      env: { ...process.env, NODE_ENV: "production" },
    }
  );

  let browser: Browser | null = null;

  try {
    await waitForServer(`${BASE_URL}/efg27/products`);

    browser = await puppeteer.launch({
      executablePath: CHROME_PATH,
      headless: true,
      args: ["--no-sandbox", "--disable-setuid-sandbox", "--disable-dev-shm-usage"],
      defaultViewport: { width: 1440, height: 900 },
    });

    const page: Page = await browser.newPage();
    await page.setRequestInterception(true);

    page.on("request", (req) => {
      const urlStr = req.url();
      const method = req.method();

      if (urlStr.startsWith(BASE_URL) && !urlStr.includes("/api/v1/")) {
        return req.continue();
      }

      const respondJson = (body: unknown, status = 200) => {
        req.respond({
          status,
          contentType: "application/json",
          headers: {
            "Access-Control-Allow-Origin": BASE_URL,
            "Access-Control-Allow-Credentials": "true",
          },
          body: JSON.stringify(body),
        });
      };

      if (method === "OPTIONS") {
        return req.respond({
          status: 204,
          headers: {
            "Access-Control-Allow-Origin": BASE_URL,
            "Access-Control-Allow-Methods": "GET,POST,PUT,PATCH,DELETE,OPTIONS",
            "Access-Control-Allow-Headers": "Content-Type,Authorization",
          },
          body: "",
        });
      }

      if (urlStr.includes("/auth/me")) {
        return respondJson({
          success: true,
          data: {
            id: 1,
            name: "Test Super Admin",
            email: "admin@ayaanclothing.test",
            role: "admin",
            is_super_admin: true,
            status: "active",
          },
        });
      }

      if (urlStr.includes("/admin/rbac/me")) {
        return respondJson({
          success: true,
          data: {
            is_super_admin: true,
            assigned_roles: ["super_admin"],
            effective_permissions: [
              "product.view",
              "product.create",
              "product.edit",
              "product.delete",
              "product.publish",
              "product.reorder",
              "inventory.adjust",
            ],
          },
        });
      }

      if (urlStr.includes("/products/statistics")) {
        return respondJson({
          success: true,
          data: {
            total: counts.total,
            total_products: counts.total,
            published: counts.published,
            published_products: counts.published,
            draft: counts.draft,
            draft_products: counts.draft,
            low_stock: counts.low_stock,
            low_stock_products: counts.low_stock,
            shipping_fee_pending: counts.shipping_fee_pending,
            shipping_fee_pending_products: counts.shipping_fee_pending,
            price_pending: counts.price_pending,
            purchase_price_pending: counts.price_pending,
            featured: counts.featured,
            featured_products: counts.featured,
          },
        });
      }

      if (urlStr.match(/\/api\/v1\/products\/43(\?|$)/) && method === "GET") {
        return respondJson({ success: true, data: catalog[0] });
      }

      if (
        method === "GET" &&
        new URL(urlStr).pathname.replace(/\/+$/, "").endsWith("/api/v1/products")
      ) {
        const parsed = new URL(urlStr);
        const qp = parsed.searchParams;
        capturedQueries.push(qp);

        let filtered = [...catalog];
        const status = (qp.get("status") || "").toLowerCase();
        if (status && status !== "all") {
          if (status === "featured") {
            filtered = filtered.filter((p) => p.is_featured);
          } else {
            filtered = filtered.filter((p) => p.status === status);
          }
        }

        const shipStatus = (qp.get("shipping_fee_status") || "").toLowerCase();
        if (shipStatus === "pending") {
          filtered = filtered.filter(
            (p) =>
              p.shipping_door_to_door_default_usd === null &&
              !p.shipping_country_rates.some((r) => r.door_to_door_price_usd !== null)
          );
        } else if (shipStatus === "configured") {
          filtered = filtered.filter(
            (p) =>
              p.shipping_door_to_door_default_usd !== null ||
              p.shipping_country_rates.some((r) => r.door_to_door_price_usd !== null)
          );
        }

        const perPage = Math.max(1, Number(qp.get("per_page") || 10));
        const total = filtered.length;
        const lastPage = Math.max(1, Math.ceil(total / perPage));
        const pageNum = Math.min(lastPage, Math.max(1, Number(qp.get("page") || 1)));
        const sliceStart = (pageNum - 1) * perPage;
        const pageItems = filtered.slice(sliceStart, sliceStart + perPage);

        return respondJson({
          success: true,
          data: pageItems,
          meta: {
            current_page: pageNum,
            last_page: lastPage,
            per_page: perPage,
            is_all: false,
            truncated: false,
            total,
            from: pageItems.length > 0 ? sliceStart + 1 : null,
            to: pageItems.length > 0 ? sliceStart + pageItems.length : null,
            has_previous: pageNum > 1,
            prev_page: pageNum > 1 ? pageNum - 1 : null,
            has_more: pageNum < lastPage,
            next_page: pageNum < lastPage ? pageNum + 1 : null,
            counts,
          },
        });
      }

      if (urlStr.includes("/brands")) {
        return respondJson({ success: true, data: [{ id: 1, name: "Nexa", slug: "nexa" }] });
      }
      if (urlStr.includes("/categories")) {
        return respondJson({ success: true, data: [{ id: 1, name: "Underwear", slug: "underwear" }] });
      }
      if (urlStr.includes("/suppliers")) {
        return respondJson({ success: true, data: [] });
      }
      if (urlStr.includes("/api/v1/")) {
        return respondJson({ success: true, data: [] });
      }

      return req.abort();
    });

    await page.evaluateOnNewDocument(() => {
      localStorage.setItem("ayaan_admin_token", "test-valid-admin-token");
      localStorage.setItem(
        "ayaan_admin_session",
        JSON.stringify({
          id: 1,
          name: "Test Super Admin",
          email: "admin@ayaanclothing.test",
          role: "admin",
          is_super_admin: true,
        })
      );
    });

    console.log("1. Navigating to /efg27/products (1440x900)...");
    await page.goto(`${BASE_URL}/efg27/products`, { waitUntil: "networkidle2" });
    await page.waitForSelector("#card-metric-shipping-fee-pending");
    await page.waitForSelector('[data-testid="badge-below-moq-43"]');

    // Check 7 KPI card ordering & single-row desktop alignment without overflow
    const kpiLayout = await page.evaluate(() => {
      const container = document.querySelector('[aria-label="Product Catalog Metrics and Filters"]');
      if (!container) return null;
      const cards = Array.from(container.children) as HTMLElement[];
      return {
        order: cards.map((c) => c.getAttribute("data-metric")),
        shipPendingText: document.querySelector("#card-metric-shipping-fee-pending")?.textContent?.replace(/\s+/g, " ").trim(),
        scrollWidth: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth,
        tops: cards.map((c) => Math.round(c.getBoundingClientRect().top)),
      };
    });
    assert.ok(kpiLayout, "KPI container must exist");
    assert.deepEqual(kpiLayout.order, [
      "all",
      "published",
      "draft",
      "low_stock",
      "shipping_fee_pending",
      "cost_pending",
      "featured",
    ]);
    assert.ok(kpiLayout.shipPendingText?.includes("108"), `Expected 108 in card, got: ${kpiLayout.shipPendingText}`);
    assert.ok(kpiLayout.scrollWidth <= kpiLayout.innerWidth, `No horizontal overflow at 1440px: ${kpiLayout.scrollWidth} vs ${kpiLayout.innerWidth}`);
    assert.equal(new Set(kpiLayout.tops).size, 1, "All 7 KPI tiles must align cleanly on one row at 1440px");

    // Verify readiness badges across AYC44, AYC45, AYC46, AYC47
    const badgesCheck = await page.evaluate(() => {
      return {
        ayc44BelowMoq: Boolean(document.querySelector('[data-testid="badge-below-moq-43"]')),
        ayc44Ready: Boolean(document.querySelector('[data-testid="badge-ready-to-publish-43"]')),
        ayc45Ready: Boolean(document.querySelector('[data-testid="badge-ready-to-publish-45"]')),
        ayc46BelowMoq: Boolean(document.querySelector('[data-testid="badge-below-moq-46"]')),
        ayc46Ready: Boolean(document.querySelector('[data-testid="badge-ready-to-publish-46"]')),
        ayc47BelowMoq: Boolean(document.querySelector('[data-testid="badge-below-moq-47"]')),
      };
    });
    assert.equal(badgesCheck.ayc44BelowMoq, true, "AYC44 draft must show BELOW MOQ badge");
    assert.equal(badgesCheck.ayc44Ready, false, "AYC44 draft must NEVER show Ready to Publish");
    assert.equal(badgesCheck.ayc45Ready, true, "AYC45 ready draft must show Ready to Publish");
    assert.equal(badgesCheck.ayc46BelowMoq, true, "AYC46 must show BELOW MOQ badge");
    assert.equal(badgesCheck.ayc46Ready, false, "AYC46 must NEVER show Ready to Publish");
    assert.equal(badgesCheck.ayc47BelowMoq, true, "Already-published below-MOQ AYC47 must show BELOW MOQ warning");

    // Open AYC44 row action menu and confirm Publish button is disabled with "(Below MOQ)"
    await page.click("#btn-product-actions-43");
    await page.waitForFunction(() => document.body.innerText.includes("Publish (Below MOQ)"));
    const menuPublishDisabled = await page.evaluate(() => {
      const buttons = Array.from(document.querySelectorAll('button[role="menuitem"]')) as HTMLButtonElement[];
      const pubBtn = buttons.find((b) => b.textContent?.includes("Publish"));
      return pubBtn ? { disabled: pubBtn.disabled, text: pubBtn.textContent?.trim(), title: pubBtn.title } : null;
    });
    assert.ok(menuPublishDisabled?.disabled, "Row quick Publish action must be disabled when Below MOQ");
    assert.ok(menuPublishDisabled?.text?.includes("Publish (Below MOQ)"));
    await page.keyboard.press("Escape");

    if (ARTIFACT_DIR) {
      await page.screenshot({ path: path.join(ARTIFACT_DIR, "admin_products_7_kpis_desktop.png"), fullPage: false });
    }

    // Check laptop 1280px, tablet 768px, mobile 375px for zero horizontal page overflow
    for (const vp of [
      { name: "laptop-1280", width: 1280, height: 800 },
      { name: "tablet-768", width: 768, height: 1024 },
      { name: "mobile-375", width: 375, height: 812 },
    ]) {
      await page.setViewport({ width: vp.width, height: vp.height });
      await new Promise((r) => setTimeout(r, 150));
      const ov = await page.evaluate(() => ({
        sw: document.documentElement.scrollWidth,
        iw: window.innerWidth,
      }));
      assert.ok(ov.sw <= ov.iw, `${vp.name} overflowed: scrollWidth=${ov.sw} > innerWidth=${ov.iw}`);
    }
    await page.setViewport({ width: 1440, height: 900 });

    console.log("2. Testing clickable SHIPPING FEE PENDING KPI tile, filter chip, and Clear...");
    await page.click("#card-metric-shipping-fee-pending");
    await page.waitForFunction(
      () =>
        window.location.search.includes("shipping_fee_status=pending") &&
        document.body.innerText.includes("Showing 1–10 of 108 products")
    );
    const chipVisible = await page.evaluate(() => document.body.innerText.includes("Shipping Fee: Pending"));
    assert.equal(chipVisible, true, "Active filter chip 'Shipping Fee: Pending' must display");

    if (ARTIFACT_DIR) {
      await page.screenshot({ path: path.join(ARTIFACT_DIR, "admin_products_shipping_fee_pending_filtered.png"), fullPage: false });
    }

    // Re-click clears filter back to 169
    await page.click("#card-metric-shipping-fee-pending");
    await page.waitForFunction(
      () =>
        !window.location.search.includes("shipping_fee_status=pending") &&
        document.body.innerText.includes("Showing 1–10 of 169 products")
    );

    console.log("3. Navigating to /efg27/products/43/edit (AYC44)...");
    await page.goto(`${BASE_URL}/efg27/products/43/edit`, { waitUntil: "networkidle2" });
    await page.waitForSelector("#banner-below-moq-readiness");

    const editBefore = await page.evaluate(() => {
      const btn = document.querySelector("#publish-product-btn") as HTMLButtonElement | null;
      return {
        headerBadge: document.querySelector("#badge-header-below-moq")?.textContent?.trim(),
        bannerText: document.querySelector("#banner-below-moq-readiness")?.textContent?.replace(/\s+/g, " ").trim(),
        btnDisabled: btn?.disabled ?? false,
        btnText: btn?.textContent?.trim(),
      };
    });
    assert.equal(editBefore.headerBadge, "BELOW MOQ");
    assert.ok(editBefore.bannerText?.includes("available stock (100 pcs) is below the minimum order quantity (200 pcs)"));
    assert.equal(editBefore.btnDisabled, true, "Publish button must be disabled when AYC44 is below MOQ");
    assert.ok(editBefore.btnText?.includes("Below MOQ"));

    if (ARTIFACT_DIR) {
      await page.screenshot({ path: path.join(ARTIFACT_DIR, "admin_product_edit_below_moq.png"), fullPage: false });
    }

    // Verify reactive recalculation when MOQ is adjusted to 100 (matches 100 available stock)
    await page.focus("#pricing-standard-moq-input");
    await page.click("#pricing-standard-moq-input", { clickCount: 3 });
    await page.type("#pricing-standard-moq-input", "100");
    await page.waitForFunction(() => !document.querySelector("#banner-below-moq-readiness"));

    const editAfterMoqFix = await page.evaluate(() => {
      const btn = document.querySelector("#publish-product-btn") as HTMLButtonElement | null;
      return {
        btnDisabled: btn?.disabled ?? true,
        btnText: btn?.textContent?.trim(),
      };
    });
    assert.equal(editAfterMoqFix.btnDisabled, false, "Publish button must unlock once MOQ <= available stock");
    assert.equal(editAfterMoqFix.btnText, "Publish Product");

    console.log("✓ ALL HEADLESS CHROME E2E CHECKS PASSED!");
  } finally {
    if (browser) await browser.close();
    serverProc.kill("SIGTERM");
  }
}

run().catch((err) => {
  console.error("E2E FAILURE:", err);
  process.exit(1);
});
