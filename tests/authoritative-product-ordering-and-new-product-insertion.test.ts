import { describe, it } from "node:test";
import assert from "node:assert/strict";

/**
 * AYC CRITICAL HOTFIX: Authoritative Product Ordering & Automatic New Product Insertion
 *
 * Requirements:
 * - Rule A: Pinned products always come first, matching their admin pinned sequence.
 * - Rule B: All published storefront-visible products follow pinned in admin serial order.
 * - Rule C: New Product Position = Number of Active Pinned Products + 1.
 *           Newly published products automatically occupy the first unpinned position,
 *           shifting existing unpinned products down and preserving their relative order.
 * - Rule D: Unified ordering policy between Admin catalog and Storefront Featured Products.
 */

interface ProductCatalogItem {
  id: number;
  name: string;
  sku: string;
  is_pinned: boolean;
  pinned_order: number;
  sort_order: number;
  status: "published" | "draft" | "archived";
  is_hidden_from_storefront: boolean;
  wholesale_price: number;
  created_at: string;
}

function simulateAuthoritativeSort(products: ProductCatalogItem[]): ProductCatalogItem[] {
  return [...products].sort((a, b) => {
    // 1. Pinned products first
    const aPinned = a.is_pinned ? 0 : 1;
    const bPinned = b.is_pinned ? 0 : 1;
    if (aPinned !== bPinned) return aPinned - bPinned;

    // 2. Within pinned: pinned_order ASC
    if (a.is_pinned && b.is_pinned) {
      const aOrder = a.pinned_order || a.sort_order || 0;
      const bOrder = b.pinned_order || b.sort_order || 0;
      if (aOrder !== bOrder) return aOrder - bOrder;
      return a.id - b.id;
    }

    // 3. Within unpinned: sort_order ASC, id ASC
    if (a.sort_order !== b.sort_order) return a.sort_order - b.sort_order;
    return a.id - b.id;
  });
}

function insertNewlyPublishedProduct(
  catalog: ProductCatalogItem[],
  newProduct: Omit<ProductCatalogItem, "sort_order">
): { catalog: ProductCatalogItem[]; insertedPosition: number } {
  const pinnedCount = catalog.filter((p) => p.is_pinned).length;
  const targetPosition = pinnedCount + 1;

  // Shift existing unpinned products with sort_order >= targetPosition
  const updatedCatalog = catalog.map((p) => {
    if (!p.is_pinned && p.sort_order >= targetPosition) {
      return { ...p, sort_order: p.sort_order + 1 };
    }
    return p;
  });

  const inserted: ProductCatalogItem = {
    ...newProduct,
    sort_order: targetPosition,
    is_pinned: false,
    pinned_order: 0,
  };

  updatedCatalog.push(inserted);

  return {
    catalog: simulateAuthoritativeSort(updatedCatalog),
    insertedPosition: targetPosition,
  };
}

describe("Authoritative Product Ordering and New Product Insertion Test Suite", () => {
  const initialCatalog: ProductCatalogItem[] = [
    { id: 245, name: "Calvin Klein", sku: "AY-1377", is_pinned: true, pinned_order: 1, sort_order: 1, status: "published", is_hidden_from_storefront: false, wholesale_price: 1.92, created_at: "2026-10-31" },
    { id: 244, name: "PEPCO", sku: "AY-1376", is_pinned: true, pinned_order: 2, sort_order: 2, status: "published", is_hidden_from_storefront: false, wholesale_price: 0.62, created_at: "2026-10-30" },
    { id: 242, name: "H&M", sku: "AY-1375", is_pinned: true, pinned_order: 3, sort_order: 3, status: "published", is_hidden_from_storefront: false, wholesale_price: 3.80, created_at: "2026-10-29" },
    { id: 241, name: "Lee Cooper", sku: "AY-1374", is_pinned: false, pinned_order: 0, sort_order: 4, status: "published", is_hidden_from_storefront: false, wholesale_price: 2.02, created_at: "2026-10-29" },
    { id: 239, name: "PUMA", sku: "AY-1370", is_pinned: false, pinned_order: 0, sort_order: 5, status: "published", is_hidden_from_storefront: false, wholesale_price: 3.30, created_at: "2026-10-29" },
    { id: 238, name: "Levi's", sku: "AY-1372", is_pinned: false, pinned_order: 0, sort_order: 6, status: "published", is_hidden_from_storefront: false, wholesale_price: 3.00, created_at: "2026-10-29" },
    { id: 237, name: "GUESS", sku: "AY-1373", is_pinned: false, pinned_order: 0, sort_order: 7, status: "published", is_hidden_from_storefront: false, wholesale_price: 4.22, created_at: "2026-10-29" },
    { id: 235, name: "Members Mark", sku: "AY-1365", is_pinned: false, pinned_order: 0, sort_order: 8, status: "published", is_hidden_from_storefront: false, wholesale_price: 2.50, created_at: "2026-10-28" },
  ];

  it("1. Baseline sequence verifies Lee Cooper at #4 and PUMA at #5 following pinned products", () => {
    const sorted = simulateAuthoritativeSort(initialCatalog);
    assert.equal(sorted[0].name, "Calvin Klein");
    assert.equal(sorted[1].name, "PEPCO");
    assert.equal(sorted[2].name, "H&M");
    assert.equal(sorted[3].name, "Lee Cooper");
    assert.equal(sorted[4].name, "PUMA");
    assert.equal(sorted[5].name, "Levi's");
    assert.equal(sorted[6].name, "GUESS");
    assert.equal(sorted[7].name, "Members Mark");

    // Serial positions 1..8
    sorted.forEach((p, idx) => {
      assert.equal(p.sort_order, idx + 1);
    });
  });

  it("2. Rule C: Publishing a new product automatically occupies position 4 (pinnedCount 3 + 1)", () => {
    const newProd = {
      id: 250,
      name: "Tommy Hilfiger Polo",
      sku: "AY-1380",
      is_pinned: false,
      pinned_order: 0,
      status: "published" as const,
      is_hidden_from_storefront: false,
      wholesale_price: 5.50,
      created_at: "2026-11-04",
    };

    const { catalog: updated, insertedPosition } = insertNewlyPublishedProduct(initialCatalog, newProd);

    assert.equal(insertedPosition, 4);
    assert.equal(updated[3].id, 250);
    assert.equal(updated[3].name, "Tommy Hilfiger Polo");
    assert.equal(updated[3].sort_order, 4);

    // Existing products shifted down
    assert.equal(updated[4].name, "Lee Cooper");
    assert.equal(updated[4].sort_order, 5);

    assert.equal(updated[5].name, "PUMA");
    assert.equal(updated[5].sort_order, 6);

    assert.equal(updated[6].name, "Levi's");
    assert.equal(updated[6].sort_order, 7);

    assert.equal(updated[7].name, "GUESS");
    assert.equal(updated[7].sort_order, 8);

    assert.equal(updated[8].name, "Members Mark");
    assert.equal(updated[8].sort_order, 9);
  });

  it("3. Publishing multiple products successively pushes earlier unpinned items down in FIFO order", () => {
    let current = initialCatalog;

    // Publication 1
    const res1 = insertNewlyPublishedProduct(current, {
      id: 251,
      name: "Product Alpha",
      sku: "AY-1381",
      is_pinned: false,
      pinned_order: 0,
      status: "published",
      is_hidden_from_storefront: false,
      wholesale_price: 10,
      created_at: "2026-11-04T01:00:00Z",
    });
    current = res1.catalog;
    assert.equal(current[3].name, "Product Alpha");
    assert.equal(current[4].name, "Lee Cooper");

    // Publication 2
    const res2 = insertNewlyPublishedProduct(current, {
      id: 252,
      name: "Product Beta",
      sku: "AY-1382",
      is_pinned: false,
      pinned_order: 0,
      status: "published",
      is_hidden_from_storefront: false,
      wholesale_price: 12,
      created_at: "2026-11-04T02:00:00Z",
    });
    current = res2.catalog;

    // Beta becomes #4, Alpha becomes #5, Lee Cooper becomes #6
    assert.equal(current[0].name, "Calvin Klein");
    assert.equal(current[1].name, "PEPCO");
    assert.equal(current[2].name, "H&M");
    assert.equal(current[3].name, "Product Beta");
    assert.equal(current[4].name, "Product Alpha");
    assert.equal(current[5].name, "Lee Cooper");
    assert.equal(current[6].name, "PUMA");
    assert.equal(current[7].name, "Levi's");
  });

  it("4. Relative sequence of existing unpinned items is 100% preserved during insertions", () => {
    const unpinnedBefore = initialCatalog.filter((p) => !p.is_pinned).map((p) => p.id);

    const { catalog: updated } = insertNewlyPublishedProduct(initialCatalog, {
      id: 255,
      name: "New Item",
      sku: "AY-1385",
      is_pinned: false,
      pinned_order: 0,
      status: "published",
      is_hidden_from_storefront: false,
      wholesale_price: 20,
      created_at: "2026-11-04",
    });

    const unpinnedAfter = updated.filter((p) => !p.is_pinned && p.id !== 255).map((p) => p.id);
    assert.deepEqual(unpinnedBefore, unpinnedAfter, "Existing unpinned order must not change relatively");
  });

  it("5. Zero duplicate ranks: each position from 1 to N is strictly unique and sequential", () => {
    const { catalog: updated } = insertNewlyPublishedProduct(initialCatalog, {
      id: 260,
      name: "Test Product",
      sku: "AY-1390",
      is_pinned: false,
      pinned_order: 0,
      status: "published",
      is_hidden_from_storefront: false,
      wholesale_price: 15,
      created_at: "2026-11-04",
    });

    const ranks = updated.map((p) => p.sort_order);
    const expectedRanks = Array.from({ length: updated.length }, (_, i) => i + 1);
    assert.deepEqual(ranks, expectedRanks, "Ranks must be strictly 1..N without duplicates or gaps");
  });

  it("6. Editing an existing published unpinned product promotes it to pinnedCount + 1 while shifting only preceding unpinned items", () => {
    function promoteEditedPublishedProduct(
      catalog: ProductCatalogItem[],
      productId: number
    ): ProductCatalogItem[] {
      const target = catalog.find((p) => p.id === productId);
      if (!target || target.status !== "published" || target.is_pinned) {
        return catalog;
      }
      const pinnedCount = catalog.filter((p) => p.is_pinned && p.id !== productId).length;
      const targetPosition = pinnedCount + 1;
      const oldPos = target.sort_order;
      const updated = catalog.map((p) => {
        if (p.id === productId) {
          return { ...p, sort_order: targetPosition };
        }
        if (!p.is_pinned && oldPos > targetPosition && p.sort_order >= targetPosition && p.sort_order < oldPos) {
          return { ...p, sort_order: p.sort_order + 1 };
        }
        return p;
      });
      return simulateAuthoritativeSort(updated);
    }

    // GUESS is at sort_order 7; editing it promotes it to 4 (pinnedCount 3 + 1),
    // shifting Lee Cooper (4->5), PUMA (5->6), Levi's (6->7), and keeping Members Mark at 8.
    const afterEdit = promoteEditedPublishedProduct(initialCatalog, 237);
    assert.deepEqual(
      afterEdit.map((p) => ({ name: p.name, pos: p.sort_order })),
      [
        { name: "Calvin Klein", pos: 1 },
        { name: "PEPCO", pos: 2 },
        { name: "H&M", pos: 3 },
        { name: "GUESS", pos: 4 },
        { name: "Lee Cooper", pos: 5 },
        { name: "PUMA", pos: 6 },
        { name: "Levi's", pos: 7 },
        { name: "Members Mark", pos: 8 },
      ]
    );

    // Pinned item remains in its pinned slot when edited
    const afterPinnedEdit = promoteEditedPublishedProduct(afterEdit, 244);
    assert.equal(afterPinnedEdit[1].name, "PEPCO");
    assert.equal(afterPinnedEdit[1].sort_order, 2);

    // Creating a new published product afterwards inserts it at position 4 ahead of GUESS
    const { catalog: afterCreate } = insertNewlyPublishedProduct(afterEdit, {
      id: 270,
      name: "Latest Created Polo",
      sku: "AY-1400",
      is_pinned: false,
      pinned_order: 0,
      status: "published",
      is_hidden_from_storefront: false,
      wholesale_price: 18,
      created_at: "2026-12-12",
    });
    assert.equal(afterCreate[3].name, "Latest Created Polo");
    assert.equal(afterCreate[4].name, "GUESS");
  });
});

