import assert from "node:assert/strict";
import { test } from "node:test";
import { apiClient } from "../src/services/api-client";
import { getFeaturedProducts, getInitialBrandProducts } from "../src/lib/services/products";

test("brand and combined filters reach the authoritative API with stable pagination", async () => {
  const originalGet = apiClient.get;
  let captured: { url: string; options: unknown } | undefined;
  apiClient.get = (async (url: string, options: unknown) => {
    captured = { url, options };
    return { success: true, data: [
      { id: 42, name: "Second page first", slug: "second-page-first", moq: 10, stock: 100, standard_price: 5 },
      { id: 7, name: "Second page second", slug: "second-page-second", moq: 10, stock: 100, standard_price: 5 },
    ], meta: { total: 40, has_more: true } };
  }) as typeof apiClient.get;
  try {
    const result = await getFeaturedProducts({ tab: "all", offset: 21, limit: 2, brands: ["Zara", "Nike"], audiences: ["MEN"], designTypes: ["ORIGINAL"], categories: ["T-Shirts"] });
    assert.deepEqual(captured, { url: "/products/featured", options: { params: {
      offset: 21, limit: 2, mode: "default", tab: "all", brand: "Zara,Nike", audience: "MEN", design_type: "ORIGINAL", category: "T-Shirts",
    }, cache: "no-store" } });
    assert.deepEqual(result.products.map(p => String(p.id)), ["42", "7"]);
    assert.equal(result.total, 40);
    assert.equal(result.hasMore, true);
  } finally { apiClient.get = originalGet; }
});

test("a successful empty API result remains empty without fallback requests or demo stock", async () => {
  const originalGet = apiClient.get;
  let calls = 0;
  apiClient.get = (async () => {
    calls++;
    return { success: true, data: [], meta: { total: 0, has_more: false } };
  }) as typeof apiClient.get;
  try {
    assert.deepEqual(await getFeaturedProducts({ brands: ["Unknown brand"] }), { products: [], total: 0, hasMore: false });
    assert.equal(calls, 1);
    assert.deepEqual(getInitialBrandProducts(["Ayaan"]), []);
  } finally { apiClient.get = originalGet; }
});
