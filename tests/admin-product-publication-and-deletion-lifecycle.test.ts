import assert from "node:assert/strict";
import { test, type TestContext } from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import {
  formatProductLifecycleTimestamp,
  getDhakaCalendarDate,
  getProductDeletionCutoff,
  getScheduledDeletionDate,
  isProductDeletionExpired,
  isProductTrashExpired,
  validateManualProductId,
  validateProductDeletionDate,
} from "../src/lib/product-lifecycle";
import { useProductDeletionExpiry, watchProductDeletionExpiry } from "../src/lib/use-product-deletion-expiry";
import { checkProductIdentifiersForSave, getFeaturedProducts } from "../src/lib/services/products";
import { productDraftService } from "../src/lib/services/product-draft.service";
import { ProductService, productService, normalizeToB2BProduct, toStorefrontProduct } from "../src/services/product.service";
import { HomepageService } from "../src/services/homepage.service";
import { apiClient, ApiError } from "../src/services/api-client";
import { mockStore, STORAGE_KEYS } from "../src/lib/mock-data/mock-store";
import ProductDeletionScheduleSection from "../src/components/admin/products/form/ProductDeletionScheduleSection";

const cutoff = Date.parse("2026-12-06T18:00:00.000Z");
const scheduledProduct = {
  id: "41",
  name: "Scheduled product",
  slug: "scheduled-product",
  sku: "SCHEDULED-41",
  product_id: "AYC-1140/24A",
  status: "published",
  scheduled_deletion_date: "2026-12-06",
  scheduled_deletion_at: "2026-12-06T18:00:00.000Z",
};

function replaceGlobal(context: TestContext, key: string, value: unknown) {
  const original = Object.getOwnPropertyDescriptor(globalThis, key);
  Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
  context.after(() => {
    if (original) Object.defineProperty(globalThis, key, original);
    else Reflect.deleteProperty(globalThis, key);
  });
}

function useRealApiMode(context: TestContext) {
  const previous = process.env.NEXT_PUBLIC_FRONTEND_ONLY;
  process.env.NEXT_PUBLIC_FRONTEND_ONLY = "false";
  context.after(() => {
    if (previous === undefined) delete process.env.NEXT_PUBLIC_FRONTEND_ONLY;
    else process.env.NEXT_PUBLIC_FRONTEND_ONLY = previous;
  });
}

test("manual IDs retain format validation without claiming draft uniqueness", () => {
  assert.equal(validateManualProductId(" AYC-1140/24A "), null);
  assert.equal(validateManualProductId("AYC-1140/24A"), null);
  assert.equal(validateManualProductId("A".repeat(255)), null);
  assert.match(validateManualProductId("A".repeat(256)) ?? "", /255/);
  assert.match(validateManualProductId("AYC 1140") ?? "", /letters, numbers/);
  assert.match(validateManualProductId("") ?? "", /required/);
  assert.equal(validateManualProductId("", false), null);
});

test("saving a draft never checks its manual ID against published or draft products", async (context) => {
  const requests: Parameters<typeof productService.checkIdentifierUniqueness>[0][] = [];
  context.mock.method(productService, "checkIdentifierUniqueness", async (params: typeof requests[number]) => {
    requests.push(params);
    return { slug: { requested: "draft", is_available: true, suggested: "draft", adjusted: false } };
  });
  assert.deepEqual(await checkProductIdentifiersForSave("draft", { productId: "AYC-1140/24A" }), {});
  assert.equal(requests.length, 0);
  await checkProductIdentifiersForSave("draft", { productId: "AYC-1140/24A", slug: "draft", excludeId: "41" });
  assert.deepEqual(requests, [{ slug: "draft", excludeId: "41" }]);
});

test("publish and published saves check the manual ID and preserve collision details", async (context) => {
  const requests: Parameters<typeof productService.checkIdentifierUniqueness>[0][] = [];
  const conflict = {
    requested: "AYC-1140/24A", normalized: "AYC-1140/24A", is_available: false,
    conflict_scope: "published" as const,
    message: "This Product ID is already assigned to another published product.",
  };
  context.mock.method(productService, "checkIdentifierUniqueness", async (params: typeof requests[number]) => {
    requests.push(params);
    return { product_id: conflict };
  });
  const result = await checkProductIdentifiersForSave("published", { productId: " AYC-1140/24A ", excludeId: "41" });
  assert.deepEqual(requests, [{ productId: "AYC-1140/24A", excludeId: "41" }]);
  assert.deepEqual(result.product_id, conflict);
  // After a failed publish, the same manual ID can still be saved as a draft.
  assert.deepEqual(await checkProductIdentifiersForSave("draft", { productId: "AYC-1140/24A" }), {});
  assert.equal(requests.length, 1);
});

test("an authoritative publication collision still rejects the write after a preflight race", async (context) => {
  useRealApiMode(context);
  const conflict = new ApiError(422, "Published Product ID conflict.", { product_id: ["Already published."] });
  context.mock.method(apiClient, "put", async () => { throw conflict; });
  await assert.rejects(
    productService.updateProduct("41", { productId: "AYC-1140/24A", status: "published" }),
    (error) => error === conflict,
  );
});

test("local draft editing mirrors published-only ID reservation, including status-only publish", (context) => {
  const published = normalizeToB2BProduct({ ...scheduledProduct, scheduled_deletion_at: null });
  const draft = normalizeToB2BProduct({ ...scheduledProduct, id: "42", status: "draft", scheduled_deletion_at: null });
  const products = [published, draft];
  context.mock.method(mockStore, "getProducts", () => products);
  context.after(() => mockStore.invalidateCache(STORAGE_KEYS.PRODUCTS));
  assert.equal(mockStore.saveProduct({ id: "42", status: "draft", productId: published.productId }).status, "draft");
  assert.throws(() => mockStore.saveProduct({ id: "42", status: "published" }), /another published product/);
  assert.equal(mockStore.checkUniqueness({ productId: published.productId, excludeId: "42" }).product_id?.conflict_scope, "published");
  products[0] = { ...published, status: "draft" };
  assert.equal(mockStore.checkUniqueness({ productId: published.productId, excludeId: "42" }).product_id?.is_available, true);
  assert.equal(mockStore.saveProduct({ id: "42", status: "published" }).status, "published");
});

test("Dhaka calendar day rolls over at 18:00 UTC regardless of the device timezone", () => {
  const originalTimezone = process.env.TZ;
  try {
    for (const timezone of ["UTC", "America/Los_Angeles", "Pacific/Auckland"]) {
      process.env.TZ = timezone;
      assert.equal(getDhakaCalendarDate(new Date(cutoff - 1)), "2026-12-06");
      assert.equal(getDhakaCalendarDate(new Date(cutoff)), "2026-12-07");
    }
  } finally {
    if (originalTimezone === undefined) delete process.env.TZ;
    else process.env.TZ = originalTimezone;
  }
});

test("new schedules permit today through its final instant and reject yesterday after Dhaka midnight", () => {
  assert.equal(validateProductDeletionDate(true, "2026-12-06", undefined, new Date(cutoff - 1)), null);
  assert.match(validateProductDeletionDate(true, "2026-12-06", undefined, new Date(cutoff)) ?? "", /today or a future date/);
  assert.equal(validateProductDeletionDate(true, "2026-12-07", undefined, new Date(cutoff)), null);
});

test("enabled timers require a real date, including leap-year and date-only validation", () => {
  const now = new Date("2026-12-06T00:00:00Z");
  assert.match(validateProductDeletionDate(true, "", undefined, now) ?? "", /Choose a deletion date/);
  for (const invalid of ["2027-02-29", "2028-02-30", "2028-13-01", "2028-2-01", "2028-01-01T00:00:00Z"]) {
    assert.match(validateProductDeletionDate(true, invalid, undefined, now) ?? "", /valid deletion date/);
  }
  assert.equal(validateProductDeletionDate(true, "2028-02-29", undefined, now), null);
});

test("disabled timers and unchanged expired schedules do not block unrelated edits", () => {
  assert.equal(validateProductDeletionDate(false, "", "2026-12-06", new Date(cutoff)), null);
  assert.equal(validateProductDeletionDate(true, "2026-12-06", "2026-12-06", new Date(cutoff)), null);
  assert.match(validateProductDeletionDate(true, "2026-12-05", "2026-12-06", new Date(cutoff)) ?? "", /today or a future date/);
});

test("schedule serialization preserves explicit cancellation and never writes the derived cutoff", () => {
  const enabled = ProductService.toBackendPayload({
    scheduledDeletionDate: "2026-12-06",
    scheduledDeletionAt: "2026-12-06T18:00:00Z",
    scheduled_deletion_at: "2099-01-01T00:00:00Z",
  });
  assert.equal(enabled.scheduled_deletion_date, "2026-12-06");
  for (const key of ["scheduledDeletionDate", "scheduledDeletionAt", "scheduled_deletion_at"]) assert.ok(!(key in enabled));
  const disabled = ProductService.toBackendPayload({ scheduledDeletionDate: "2026-12-06", scheduled_deletion_date: null });
  assert.equal(disabled.scheduled_deletion_date, null);
  assert.ok(!("scheduled_deletion_date" in ProductService.toBackendPayload({ status: "draft" })));
});

test("admin normalization roundtrips the date and public normalization preserves only the cutoff", () => {
  const admin = normalizeToB2BProduct(scheduledProduct);
  assert.equal(admin.scheduledDeletionDate, "2026-12-06");
  assert.equal(admin.scheduled_deletion_date, "2026-12-06");
  assert.equal(admin.scheduledDeletionAt, scheduledProduct.scheduled_deletion_at);
  assert.equal(ProductService.toBackendPayload(admin).scheduled_deletion_date, "2026-12-06");
  const publicProduct = toStorefrontProduct(scheduledProduct);
  assert.equal(publicProduct.scheduledDeletionAt, scheduledProduct.scheduled_deletion_at);
  assert.equal(publicProduct.scheduled_deletion_at, scheduledProduct.scheduled_deletion_at);
  assert.ok(!("scheduled_deletion_date" in publicProduct));
  assert.equal(getScheduledDeletionDate(normalizeToB2BProduct({ ...scheduledProduct, scheduled_deletion_date: null })), null);
});

test("draft recovery distinguishes an enabled empty date from a disabled timer", (context) => {
  const values = new Map<string, string>();
  replaceGlobal(context, "window", new EventTarget());
  replaceGlobal(context, "localStorage", {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
    removeItem: (key: string) => values.delete(key),
  });
  for (const date of ["", "2026-12-06", null]) {
    productDraftService.saveDraft("41", { scheduled_deletion_date: date }, "edit");
    assert.equal(getScheduledDeletionDate(productDraftService.getDraft("41")?.data), date);
  }
});

test("timer cancellation overrides stale camelCase dates and cutoff in both normalizers", () => {
  const cleared = {
    ...scheduledProduct,
    scheduledDeletionDate: scheduledProduct.scheduled_deletion_date,
    scheduled_deletion_date: null,
    scheduledDeletionAt: scheduledProduct.scheduled_deletion_at,
    scheduled_deletion_at: null,
  };
  const admin = normalizeToB2BProduct(cleared);
  assert.equal(getScheduledDeletionDate(admin), null);
  assert.equal(ProductService.toBackendPayload(admin).scheduled_deletion_date, null);
  for (const normalized of [admin, toStorefrontProduct(cleared)]) {
    assert.equal(normalized.scheduledDeletionAt, null);
    assert.equal(normalized.scheduled_deletion_at, null);
    assert.equal(isProductDeletionExpired(normalized, cutoff), false);
  }
});

test("date control renders a date-only field, timezone, retention and accessible errors", (context) => {
  context.mock.timers.enable({ apis: ["Date"], now: cutoff - 1 });
  const html = renderToStaticMarkup(React.createElement(ProductDeletionScheduleSection, {
    enabled: true, date: "2026-12-06", canEdit: true, error: "Choose a deletion date.",
    onEnabledChange: () => {}, onDateChange: () => {},
  }));
  assert.match(html, /role="switch" aria-checked="true"/);
  assert.match(html, /type="date"/);
  assert.match(html, /min="2026-12-06"/);
  assert.match(html, /value="2026-12-06"/);
  assert.match(html, /Asia\/Dhaka/);
  assert.match(html, /60 days/);
  assert.match(html, /role="alert"/);
  assert.doesNotMatch(html, /datetime-local/);
});

test("disabled timer has no date field and cannot be changed without delete permission", () => {
  const html = renderToStaticMarkup(React.createElement(ProductDeletionScheduleSection, {
    enabled: false, date: "2026-12-06", canEdit: false,
    onEnabledChange: () => {}, onDateChange: () => {},
  }));
  assert.match(html, /id="product-deletion-toggle"[^>]*disabled=""/);
  assert.match(html, /aria-checked="false"/);
  assert.doesNotMatch(html, /type="date"/);
  assert.match(html, /permission to delete products/);
});

test("public expiry is exclusive of the selected day and inclusive of next Dhaka midnight", () => {
  assert.equal(getProductDeletionCutoff(scheduledProduct), cutoff);
  assert.equal(isProductDeletionExpired(scheduledProduct, cutoff - 1), false);
  assert.equal(isProductDeletionExpired(scheduledProduct, cutoff), true);
  assert.equal(isProductDeletionExpired({ scheduledDeletionAt: scheduledProduct.scheduled_deletion_at }, cutoff), true);
  assert.equal(isProductDeletionExpired({ scheduled_deletion_at: null }, cutoff), false);
});

test("cached product render is already hidden if opened after its cutoff", (context) => {
  context.mock.timers.enable({ apis: ["Date"], now: cutoff });
  function CachedProduct() {
    return React.createElement("span", null, useProductDeletionExpiry(scheduledProduct) ? "unavailable" : "available");
  }
  assert.equal(renderToStaticMarkup(React.createElement(CachedProduct)), "<span>unavailable</span>");
});

test("an open product expires exactly at cutoff and its watcher cleans up", (context) => {
  context.mock.timers.enable({ apis: ["Date", "setTimeout"], now: cutoff - 1000 });
  const browser = new EventTarget();
  const documentEvents = new EventTarget();
  replaceGlobal(context, "window", browser);
  replaceGlobal(context, "document", documentEvents);
  const checks: number[] = [];
  const stop = watchProductDeletionExpiry(cutoff, (now) => checks.push(now));
  context.mock.timers.tick(999);
  assert.equal(checks.length, 1);
  context.mock.timers.tick(1);
  assert.equal(isProductDeletionExpired(scheduledProduct, checks.at(-1)), true);
  assert.equal(checks.length, 2);
  stop();
  browser.dispatchEvent(new Event("pageshow"));
  documentEvents.dispatchEvent(new Event("visibilitychange"));
  assert.equal(checks.length, 2);
});

test("long schedules do not overflow browser timers and tab restoration rechecks expiry", (context) => {
  const start = cutoff - 40 * 24 * 60 * 60 * 1000;
  context.mock.timers.enable({ apis: ["Date", "setTimeout"], now: start });
  const browser = new EventTarget();
  replaceGlobal(context, "window", browser);
  replaceGlobal(context, "document", new EventTarget());
  const checks: number[] = [];
  const stop = watchProductDeletionExpiry(cutoff, (now) => checks.push(now));
  context.mock.timers.tick(2_147_483_647);
  assert.equal(checks.length, 2);
  assert.equal(isProductDeletionExpired(scheduledProduct, checks.at(-1)), false);
  context.mock.timers.setTime(cutoff + 1000);
  browser.dispatchEvent(new Event("pageshow"));
  assert.equal(isProductDeletionExpired(scheduledProduct, checks.at(-1)), true);
  stop();
});

test("homepage memory cache cannot cross Dhaka midnight even inside its 60-second TTL", async (context) => {
  context.mock.timers.enable({ apis: ["Date"], now: cutoff - 20_000 });
  let requests = 0;
  context.mock.method(apiClient, "get", async (_path: string, options?: { cache?: string }) => {
    assert.equal(options?.cache, "no-store");
    requests += 1;
    return { featured_products: Date.now() < cutoff ? [{ product_id: 41, product: scheduledProduct }] : [] };
  });
  const homepage = new HomepageService();
  assert.equal((await homepage.getStorefrontHomepageData()).featured_products.length, 1);
  context.mock.timers.setTime(cutoff - 1);
  assert.equal((await homepage.getStorefrontHomepageData()).featured_products.length, 1);
  assert.equal(requests, 1);
  context.mock.timers.setTime(cutoff);
  assert.equal((await homepage.getStorefrontHomepageData()).featured_products.length, 0);
  assert.equal(requests, 2);
});

test("an API response completing after cutoff cannot revive an expired featured product", async (context) => {
  context.mock.timers.enable({ apis: ["Date"], now: cutoff });
  context.mock.method(apiClient, "get", async (_path: string, options?: { cache?: string }) => {
    assert.equal(options?.cache, "no-store");
    return { data: [scheduledProduct, { ...scheduledProduct, id: "42", scheduled_deletion_at: null }], meta: { total: 2, has_more: false } };
  });
  const result = await getFeaturedProducts({ limit: 24 });
  assert.deepEqual(result.products.map((product) => product.id), ["42"]);
});

test("a server 404 never resurrects a deleted product from a local mock snapshot", async (context) => {
  useRealApiMode(context);
  context.mock.method(apiClient, "get", async (_path: string, options?: { cache?: string }) => {
    assert.equal(options?.cache, "no-store");
    throw new ApiError(404, "Product not found.");
  });
  const fallback = context.mock.method(mockStore, "getProductByIdOrSlug", () => normalizeToB2BProduct(scheduledProduct));
  assert.equal(await productService.getProductBySlugOrId("scheduled-product"), null);
  assert.equal(fallback.mock.callCount(), 0);
});

test("trash expiry prevents restoration exactly at its cutoff and displays Dhaka dates", () => {
  assert.equal(isProductTrashExpired("2026-12-06T18:00:00Z", new Date(cutoff - 1)), false);
  assert.equal(isProductTrashExpired("2026-12-06T18:00:00Z", new Date(cutoff)), true);
  assert.equal(isProductTrashExpired(null, new Date(cutoff)), false);
  assert.equal(formatProductLifecycleTimestamp("2026-12-06T18:00:00Z"), "7 Dec 2026, 00:00");
  assert.equal(formatProductLifecycleTimestamp("not-a-date"), "—");
});
