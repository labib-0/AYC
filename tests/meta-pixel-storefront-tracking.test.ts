/**
 * Tests for Meta Pixel (Facebook Pixel) Storefront Tracking & Standard Ecommerce Events
 * Run with: npx tsx tests/meta-pixel-storefront-tracking.test.ts
 */

import assert from "node:assert";
import test from "node:test";
import {
  META_PIXEL_ID,
  isMetaPixelAllowed,
  trackMetaPageView,
  trackMetaViewContent,
  trackMetaAddToCart,
  trackMetaInitiateCheckout,
  trackMetaPurchase,
  META_PIXEL_STORAGE_KEYS,
} from "../src/lib/analytics/meta-pixel";

// Mock minimal browser environment
function setupMockBrowser(options: {
  hostname?: string;
  port?: string;
  pathname?: string;
  pixelEnabled?: string;
  allowTestOverride?: boolean;
}) {
  const dispatchedEvents: Array<{ action: string; eventName: string; params?: any }> = [];

  const mockStorage: Record<string, string> = {};
  const sessionStorageMock = {
    getItem: (key: string) => mockStorage[key] || null,
    setItem: (key: string, value: string) => {
      mockStorage[key] = value;
    },
    removeItem: (key: string) => {
      delete mockStorage[key];
    },
    clear: () => {
      for (const k in mockStorage) delete mockStorage[k];
    },
  };

  const mockFbq = (action: string, eventName: string, params?: any) => {
    dispatchedEvents.push({ action, eventName, params });
  };

  (global as any).window = {
    location: {
      hostname: options.hostname || "ayaanclothing.com",
      port: options.port || "",
      pathname: options.pathname || "/",
    },
    sessionStorage: sessionStorageMock,
    fbq: mockFbq,
    __AYC_ALLOW_TEST_META_PIXEL__: options.allowTestOverride ?? false,
  };

  (global as any).sessionStorage = sessionStorageMock;

  if (options.pixelEnabled !== undefined) {
    process.env.NEXT_PUBLIC_META_PIXEL_ENABLED = options.pixelEnabled;
  }

  return { dispatchedEvents, sessionStorageMock };
}

function teardownMockBrowser() {
  delete (global as any).window;
  delete (global as any).sessionStorage;
}

test("Meta Pixel Configuration & Constant Invariants", () => {
  assert.strictEqual(
    META_PIXEL_ID,
    "754750877548700",
    "Authoritative Pixel ID must match administrator requirement: 754750877548700"
  );
});

test("Host & Domain Gating: Strictly allows approved production hostnames only", () => {
  // Approved production host: ayaanclothing.com
  setupMockBrowser({ hostname: "ayaanclothing.com", pixelEnabled: "true" });
  assert.strictEqual(isMetaPixelAllowed(), true, "Must be allowed on ayaanclothing.com");

  // Approved production host: www.ayaanclothing.com
  setupMockBrowser({ hostname: "www.ayaanclothing.com", pixelEnabled: "true" });
  assert.strictEqual(isMetaPixelAllowed(), true, "Must be allowed on www.ayaanclothing.com");

  // Blocked: localhost
  setupMockBrowser({ hostname: "localhost", pixelEnabled: "true" });
  assert.strictEqual(isMetaPixelAllowed(), false, "Must be blocked on localhost");

  // Blocked: 127.0.0.1
  setupMockBrowser({ hostname: "127.0.0.1", pixelEnabled: "true" });
  assert.strictEqual(isMetaPixelAllowed(), false, "Must be blocked on 127.0.0.1");

  // Blocked: preview / staging
  setupMockBrowser({ hostname: "preview.ayaanclothing.com", pixelEnabled: "true" });
  assert.strictEqual(isMetaPixelAllowed(), false, "Must be blocked on preview domain");

  // Blocked: NEXT_PUBLIC_META_PIXEL_ENABLED is not 'true'
  setupMockBrowser({ hostname: "ayaanclothing.com", pixelEnabled: "false" });
  assert.strictEqual(isMetaPixelAllowed(), false, "Must be blocked when NEXT_PUBLIC_META_PIXEL_ENABLED is false");

  teardownMockBrowser();
});

test("Administrative Route Exclusion: Never allows admin or internal portals", () => {
  // Blocked: /efg27
  setupMockBrowser({ hostname: "ayaanclothing.com", pathname: "/efg27", pixelEnabled: "true" });
  assert.strictEqual(isMetaPixelAllowed("/efg27"), false, "Must be blocked on /efg27");

  // Blocked: /efg27/dashboard
  setupMockBrowser({ hostname: "ayaanclothing.com", pathname: "/efg27/dashboard", pixelEnabled: "true" });
  assert.strictEqual(isMetaPixelAllowed("/efg27/dashboard"), false, "Must be blocked on /efg27/dashboard");

  // Blocked: /efg27/products
  setupMockBrowser({ hostname: "ayaanclothing.com", pathname: "/efg27/products", pixelEnabled: "true" });
  assert.strictEqual(isMetaPixelAllowed("/efg27/products"), false, "Must be blocked on /efg27/products");

  // Blocked: /efg27/orders
  setupMockBrowser({ hostname: "ayaanclothing.com", pathname: "/efg27/orders", pixelEnabled: "true" });
  assert.strictEqual(isMetaPixelAllowed("/efg27/orders"), false, "Must be blocked on /efg27/orders");

  // Blocked: retired /ayc
  setupMockBrowser({ hostname: "ayaanclothing.com", pathname: "/ayc", pixelEnabled: "true" });
  assert.strictEqual(isMetaPixelAllowed("/ayc"), false, "Must also stay blocked on retired /ayc");

  // Blocked: Port 3001 (Admin proxy)
  setupMockBrowser({ hostname: "ayaanclothing.com", port: "3001", pathname: "/", pixelEnabled: "true" });
  assert.strictEqual(isMetaPixelAllowed("/"), false, "Must be blocked on port 3001");

  // Blocked: admin subdomain
  setupMockBrowser({ hostname: "admin.ayaanclothing.com", pathname: "/", pixelEnabled: "true" });
  assert.strictEqual(isMetaPixelAllowed("/"), false, "Must be blocked on admin subdomain");

  teardownMockBrowser();
});

test("PageView Event Dispatching: Dispatches standard PageView", () => {
  const { dispatchedEvents } = setupMockBrowser({
    hostname: "ayaanclothing.com",
    pathname: "/products",
    pixelEnabled: "true",
  });

  const res = trackMetaPageView();
  assert.strictEqual(res, true, "trackMetaPageView should return true on approved storefront");
  assert.strictEqual(dispatchedEvents.length, 1);
  assert.strictEqual(dispatchedEvents[0].action, "track");
  assert.strictEqual(dispatchedEvents[0].eventName, "PageView");

  teardownMockBrowser();
});

test("ViewContent Event Dispatching: Dispatches product metadata safely", () => {
  const { dispatchedEvents } = setupMockBrowser({
    hostname: "ayaanclothing.com",
    pathname: "/products/mens-twill-cargo-pant",
    pixelEnabled: "true",
  });

  const res = trackMetaViewContent({
    id: "prod_101",
    name: "Men's Twill Cargo Pant",
    price: 18.5,
    currency: "USD",
    category: "Pants",
  });

  assert.strictEqual(res, true);
  assert.strictEqual(dispatchedEvents.length, 1);
  const ev = dispatchedEvents[0];
  assert.strictEqual(ev.eventName, "ViewContent");
  assert.strictEqual(ev.params.content_name, "Men's Twill Cargo Pant");
  assert.deepStrictEqual(ev.params.content_ids, ["prod_101"]);
  assert.strictEqual(ev.params.content_type, "product");
  assert.strictEqual(ev.params.value, 18.5);
  assert.strictEqual(ev.params.currency, "USD");
  assert.strictEqual(ev.params.content_category, "Pants");

  teardownMockBrowser();
});

test("AddToCart Event Dispatching: Dispatches accurate price, quantity, and line total", () => {
  const { dispatchedEvents } = setupMockBrowser({
    hostname: "ayaanclothing.com",
    pathname: "/products/cotton-t-shirt",
    pixelEnabled: "true",
  });

  const res = trackMetaAddToCart({
    id: 42,
    name: "Heavyweight Cotton T-Shirt",
    price: 6.25,
    quantity: 50,
    currency: "USD",
  });

  assert.strictEqual(res, true);
  assert.strictEqual(dispatchedEvents.length, 1);
  const ev = dispatchedEvents[0];
  assert.strictEqual(ev.eventName, "AddToCart");
  assert.strictEqual(ev.params.content_name, "Heavyweight Cotton T-Shirt");
  assert.deepStrictEqual(ev.params.content_ids, ["42"]);
  assert.strictEqual(ev.params.value, 312.5); // 6.25 * 50
  assert.strictEqual(ev.params.currency, "USD");

  teardownMockBrowser();
});

test("InitiateCheckout Event Dispatching: Dispatches cart summary", () => {
  const { dispatchedEvents } = setupMockBrowser({
    hostname: "ayaanclothing.com",
    pathname: "/cart",
    pixelEnabled: "true",
  });

  const res = trackMetaInitiateCheckout({
    num_items: 120,
    value: 750.0,
    currency: "USD",
  });

  assert.strictEqual(res, true);
  assert.strictEqual(dispatchedEvents.length, 1);
  const ev = dispatchedEvents[0];
  assert.strictEqual(ev.eventName, "InitiateCheckout");
  assert.strictEqual(ev.params.num_items, 120);
  assert.strictEqual(ev.params.value, 750.0);
  assert.strictEqual(ev.params.currency, "USD");

  teardownMockBrowser();
});

test("Purchase Event Dispatching & Refresh Deduplication: Prevents double counting", () => {
  const { dispatchedEvents, sessionStorageMock } = setupMockBrowser({
    hostname: "ayaanclothing.com",
    pathname: "/cart?openCheckout=true",
    pixelEnabled: "true",
  });

  const orderPayload = {
    order_number: "AYN-20261122-9988",
    total_amount: 1450.0,
    currency: "USD",
    num_items: 200,
  };

  // First dispatch: must succeed
  const firstRes = trackMetaPurchase(orderPayload);
  assert.strictEqual(firstRes, true, "First purchase dispatch must succeed");
  assert.strictEqual(dispatchedEvents.length, 1);
  assert.strictEqual(dispatchedEvents[0].eventName, "Purchase");
  assert.strictEqual(dispatchedEvents[0].params.value, 1450.0);
  assert.strictEqual(dispatchedEvents[0].params.currency, "USD");
  assert.strictEqual(dispatchedEvents[0].params.num_items, 200);

  // Check that deduplication key is saved in sessionStorage
  const storageKey = `${META_PIXEL_STORAGE_KEYS.PURCHASE_DISPATCHED_PREFIX}AYN-20261122-9988`;
  assert.strictEqual(sessionStorageMock.getItem(storageKey), "1");

  // Second dispatch (simulating user refresh, modal re-render, or tab reopening):
  const secondRes = trackMetaPurchase(orderPayload);
  assert.strictEqual(secondRes, false, "Second purchase dispatch must be rejected by deduplication");
  assert.strictEqual(dispatchedEvents.length, 1, "Dispatched events count must remain exactly 1");

  teardownMockBrowser();
});

test("Zero PII Verification: No sensitive customer attributes in event payloads", () => {
  const { dispatchedEvents } = setupMockBrowser({
    hostname: "ayaanclothing.com",
    pixelEnabled: "true",
  });

  trackMetaPageView();
  trackMetaViewContent({
    id: "123",
    name: "Classic Denim Jacket",
    price: 25.0,
    currency: "USD",
  });
  trackMetaAddToCart({
    id: "123",
    name: "Classic Denim Jacket",
    price: 25.0,
    quantity: 10,
    currency: "USD",
  });
  trackMetaInitiateCheckout({
    num_items: 10,
    value: 250.0,
    currency: "USD",
  });
  trackMetaPurchase({
    order_number: "AYN-TEST-PII-001",
    total_amount: 250.0,
    currency: "USD",
    num_items: 10,
  });

  const sensitiveKeys = [
    "email",
    "phone",
    "password",
    "first_name",
    "last_name",
    "address",
    "street",
    "city",
    "zip",
    "credit_card",
    "token",
    "rfq",
  ];

  for (const ev of dispatchedEvents) {
    if (!ev.params) continue;
    for (const key of Object.keys(ev.params)) {
      if (key === "content_name") continue;
      for (const forbidden of sensitiveKeys) {
        assert.strictEqual(
          key.toLowerCase().includes(forbidden),
          false,
          `Forbidden sensitive key '${key}' found in event '${ev.eventName}' payload`
        );
      }
    }
  }

  teardownMockBrowser();
});

test("MetaPixelHead Script Markup & Base Code Verification", async () => {
  const { MetaPixelHead } = await import("../src/components/analytics/MetaPixel");

  // Disabled in environment -> null
  process.env.NEXT_PUBLIC_META_PIXEL_ENABLED = "false";
  const disabledOutput = MetaPixelHead();
  assert.strictEqual(disabledOutput, null, "Must return null when disabled");

  // Enabled in environment -> returns fragment with script and noscript
  process.env.NEXT_PUBLIC_META_PIXEL_ENABLED = "true";
  const enabledOutput = MetaPixelHead();
  assert.notStrictEqual(enabledOutput, null, "Must render markup when enabled");

  const children = enabledOutput?.props?.children;
  assert.ok(Array.isArray(children), "Must return script and noscript children");

  const scriptTag = children[0];
  const noscriptTag = children[1];

  assert.strictEqual(scriptTag.type, "script");
  assert.strictEqual(scriptTag.props.id, "meta-pixel-base");
  const scriptContent = scriptTag.props.dangerouslySetInnerHTML.__html;

  assert.ok(scriptContent.includes("https://connect.facebook.net/en_US/fbevents.js"), "Script must load official fbevents.js");
  assert.ok(scriptContent.includes("fbq('init', '754750877548700')"), "Script must initialize Pixel ID 754750877548700");
  assert.ok(scriptContent.includes("fbq('track', 'PageView')"), "Script must fire initial PageView");
  assert.ok(scriptContent.includes("window.location.hostname === 'ayaanclothing.com'"), "Script must guard hostname");
  assert.ok(scriptContent.includes("!window.location.pathname.startsWith('/efg27')"), "Script must guard active /efg27 admin paths");
  assert.ok(scriptContent.includes("!window.location.pathname.startsWith('/ayc')"), "Script must guard retired /ayc admin paths");

  assert.strictEqual(noscriptTag.type, "noscript");
  const imgTag = noscriptTag.props.children;
  assert.strictEqual(imgTag.type, "img");
  assert.strictEqual(
    imgTag.props.src,
    "https://www.facebook.com/tr?id=754750877548700&ev=PageView&noscript=1",
    "Noscript image src must match official Meta fallback URL"
  );
});
