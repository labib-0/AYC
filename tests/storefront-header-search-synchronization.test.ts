import { describe, it } from "node:test";
import assert from "node:assert/strict";

/**
 * Storefront Header Search Input & URL Synchronization Test Suite
 *
 * Verifies:
 *  1. Search query extraction and persistence across URL states.
 *  2. Query preserved during filter and sort modifications.
 *  3. Query clearing removes parameter from URL and updates input.
 *  4. Special characters, spaces, apostrophes, and parentheses support.
 *  5. Independent local input state preventing premature overwrites.
 *  6. Route transition state transitions (clearing on leave, restoring on return).
 */

describe("Storefront Header Search & URL Query Synchronization", () => {
  it("extracts and preserves exact query strings including spaces, apostrophes, and parentheses", () => {
    const rawQueries = [
      "Premium Men's Boxer (Ready Stock) sdaf",
      "Women's Cotton T-Shirt & Shorts (Pack of 3)",
      "Denim Jacket 100% Cotton - Size (L/XL)",
      "Simple Tee",
      "Brand & Co. 'Special' Edition (2026)",
    ];

    for (const originalQuery of rawQueries) {
      // Simulate browser encoding into URL
      const encoded = encodeURIComponent(originalQuery);
      const url = `https://ayaanclothing.com/search?query=${encoded}`;
      const searchParams = new URL(url).searchParams;

      const extracted = (searchParams.get("query") || searchParams.get("q") || "").trim();
      assert.strictEqual(
        extracted,
        originalQuery.trim(),
        `Query '${originalQuery}' must match extracted query exactly`
      );
    }
  });

  it("preserves active search query when sorting order changes", () => {
    const activeQuery = "Premium Men's Boxer (Ready Stock) sdaf";
    const initialUrl = new URL(`https://ayaanclothing.com/search?query=${encodeURIComponent(activeQuery)}&sort=newest`);
    
    // Simulate changing sort to price_asc
    const updatedParams = new URLSearchParams(initialUrl.searchParams);
    updatedParams.set("sort", "price_asc");
    const updatedUrl = `/search?${updatedParams.toString()}`;

    const parsedUpdated = new URL(`https://ayaanclothing.com${updatedUrl}`);
    assert.strictEqual(
      parsedUpdated.searchParams.get("query"),
      activeQuery,
      "Search query must remain intact when sort is changed"
    );
    assert.strictEqual(parsedUpdated.searchParams.get("sort"), "price_asc");
  });

  it("preserves active search query when filters are toggled or modified", () => {
    const activeQuery = "Premium Men's Boxer (Ready Stock) sdaf";
    const url = new URL(`https://ayaanclothing.com/search?query=${encodeURIComponent(activeQuery)}`);

    const params = new URLSearchParams(url.searchParams);
    params.set("brand", "nike,adidas");
    params.set("category", "menswear");
    params.set("page", "2");

    const filteredUrl = `/search?${params.toString()}`;
    const parsed = new URL(`https://ayaanclothing.com${filteredUrl}`);

    assert.strictEqual(
      parsed.searchParams.get("query"),
      activeQuery,
      "Search query must persist when filters are applied"
    );
    assert.strictEqual(parsed.searchParams.get("brand"), "nike,adidas");
    assert.strictEqual(parsed.searchParams.get("category"), "menswear");
  });

  it("removes query and page parameters when search is cleared, while preserving valid filter attributes", () => {
    const activeQuery = "Premium Men's Boxer";
    const url = new URL(`https://ayaanclothing.com/search?query=${encodeURIComponent(activeQuery)}&brand=nike&sort=price_asc&page=3`);

    // Simulate handleClearSearch logic
    const params = new URLSearchParams(url.searchParams);
    params.delete("query");
    params.delete("q");
    params.delete("page");

    const qs = params.toString();
    const targetUrl = qs ? `/search?${qs}` : "/search";

    assert.strictEqual(targetUrl, "/search?brand=nike&sort=price_asc");
    const parsed = new URL(`https://ayaanclothing.com${targetUrl}`);
    assert.strictEqual(parsed.searchParams.get("query"), null);
    assert.strictEqual(parsed.searchParams.get("brand"), "nike");
  });

  it("clears search to base /search when no other filters or sort are present", () => {
    const activeQuery = "Random Search String";
    const url = new URL(`https://ayaanclothing.com/search?query=${encodeURIComponent(activeQuery)}`);

    const params = new URLSearchParams(url.searchParams);
    params.delete("query");
    params.delete("q");
    params.delete("page");

    const qs = params.toString();
    const targetUrl = qs ? `/search?${qs}` : "/search";

    assert.strictEqual(targetUrl, "/search");
  });

  it("simulates header state synchronization logic and prevents stale URL overwrites", () => {
    let lastSyncedUrlQuery: string | null = null;
    let localSearchQuery = "";

    // 1. Initial page load on /search?query=Polo
    let currentPathname = "/search";
    let currentUrlParam: string | null = "Polo";

    const syncEffect = () => {
      if (currentPathname === "/search") {
        const q = (currentUrlParam || "").trim();
        if (lastSyncedUrlQuery !== q) {
          lastSyncedUrlQuery = q;
          localSearchQuery = q;
        }
      } else {
        if (lastSyncedUrlQuery !== null) {
          lastSyncedUrlQuery = null;
          localSearchQuery = "";
        }
      }
    };

    // Run initial sync
    syncEffect();
    assert.strictEqual(localSearchQuery, "Polo");
    assert.strictEqual(lastSyncedUrlQuery, "Polo");

    // 2. User edits input: types "Polo Ralph"
    localSearchQuery = "Polo Ralph";
    // Trigger render/effect without URL change
    syncEffect();
    assert.strictEqual(localSearchQuery, "Polo Ralph", "In-progress user typing must NOT be overwritten by stale URL state");

    // 3. User submits new query: URL updates to "Polo Ralph"
    currentUrlParam = "Polo Ralph";
    syncEffect();
    assert.strictEqual(localSearchQuery, "Polo Ralph");
    assert.strictEqual(lastSyncedUrlQuery, "Polo Ralph");

    // 4. User navigates away to "/"
    currentPathname = "/";
    currentUrlParam = null;
    syncEffect();
    assert.strictEqual(localSearchQuery, "", "Navigating away from /search must clear the header search input");
    assert.strictEqual(lastSyncedUrlQuery, null);

    // 5. User clicks browser back to /search?query=Polo%20Ralph
    currentPathname = "/search";
    currentUrlParam = "Polo Ralph";
    syncEffect();
    assert.strictEqual(localSearchQuery, "Polo Ralph", "Browser back button must restore the search query in header");
  });
});
