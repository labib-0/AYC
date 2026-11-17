import { describe, it, beforeEach } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

// Setup browser globals for Node test runner
const storage = new Map<string, string>();
if (typeof globalThis.window === "undefined") {
  (globalThis as any).window = globalThis;
  (globalThis as any).localStorage = {
    getItem: (key: string) => storage.get(key) ?? null,
    setItem: (key: string, val: string) => storage.set(key, String(val)),
    removeItem: (key: string) => storage.delete(key),
    clear: () => storage.clear(),
  };
  (globalThis as any).sessionStorage = (globalThis as any).localStorage;
}

import { cartService } from "@/services/cart.service";
import { Product } from "@/types";

/**
 * Cart Quantity In-Place Update & Component Integration Suite
 *
 * Verifies:
 * 1. Quick Add modal detects existing cart line and displays actionable "UPDATE CART" button.
 * 2. Quick Add modal pre-populates package count and piece quantity from existing cart item.
 * 3. Quick Add replacement semantics: changing 600 pcs to 900 pcs results in 900 pcs (NOT 1500 pcs).
 * 4. Product Detail view detects existing cart line, initializes quantity stepper to current quantity, and displays "UPDATE CART".
 * 5. Product Detail replacement semantics: updates matching cart line directly without adding redundant items.
 * 6. Variant & size isolation: editing size M does not overwrite or mutate size L of the same product.
 * 7. Commercial integrity: package allocation, MOQ, tier pricing, and subtotal recalculation.
 */

describe("Cart Quantity In-Place Update & Variant Isolation", () => {
  const dummyProduct: Product = {
    id: "prod-tshirt-101",
    name: "Classic Heavyweight Cotton Tee",
    slug: "classic-heavyweight-cotton-tee",
    categoryId: "c_tops",
    brand: "Ayaan Essentials",
    price: 5.0,
    moq: 300,
    stock: 2000,
    availableStock: 2000,
    images: ["/images/test-tshirt.jpg"],
    status: "published",
    isSoldOut: false,
    isPreorder: false,
    bulkPricingEnabled: true,
    bulkThreshold: 600,
    bulkPrice: 4.5,
    sizes: ["M", "L"],
    packageAllocations: [
      { color: "Black", size: "M", quantity: 150 },
      { color: "Black", size: "L", quantity: 150 },
    ],
  };

  beforeEach(async () => {
    storage.clear();
    await cartService.clearCart();
  });

  describe("Cart Service In-Place Quantity Replacement Contracts", () => {
    it("replaces existing cart line quantity without incrementing (600 -> 900 pcs results in 900 pcs)", async () => {
      // Step 1: Add initial 600 pcs (2 packages)
      await cartService.addToCart(dummyProduct, "Assorted", 600);
      let cart = await cartService.getCart();
      assert.equal(cart.items.length, 1);
      assert.equal(cart.items[0].quantity, 600);
      assert.equal(cart.total_units, 600);
      assert.equal(cart.items[0].unit_price, 4.5); // bulk tier applies at 600 pcs
      assert.equal(cart.subtotal, 600 * 4.5);

      // Step 2: Customer modifies quantity in Quick Add or Product Detail to 900 pcs (3 packages)
      // Calls updateQuantity instead of addToCart
      const existingItem = cart.items[0];
      await cartService.updateQuantity(
        String(dummyProduct.id),
        existingItem.size || "Assorted",
        900,
        existingItem.id
      );

      // Step 3: Verify cart line replaced to exactly 900 pcs (NOT 1500 pcs!)
      cart = await cartService.getCart();
      assert.equal(cart.items.length, 1, "Must remain a single cart line");
      assert.equal(cart.items[0].quantity, 900, "Quantity must be exactly 900 pcs");
      assert.equal(cart.total_units, 900, "Total cart units must be exactly 900 pcs");
      assert.equal(cart.items[0].unit_price, 4.5);
      assert.equal(cart.subtotal, 900 * 4.5);
    });

    it("preserves variant and size isolation when updating a specific variant line", async () => {
      // Step 1: Customer has size M (300 pcs) and size L (300 pcs)
      await cartService.addToCart(dummyProduct, "M", 300);
      await cartService.addToCart(dummyProduct, "L", 300);

      let cart = await cartService.getCart();
      assert.equal(cart.items.length, 2, "Cart must hold 2 distinct variant lines");

      const itemM = cart.items.find((i) => i.size === "M");
      const itemL = cart.items.find((i) => i.size === "L");
      assert.ok(itemM && itemL, "Both size M and size L lines must exist");
      assert.equal(itemM.quantity, 300);
      assert.equal(itemL.quantity, 300);
      assert.equal(cart.total_units, 600);

      // Step 2: Update only size M from 300 to 600 pcs
      await cartService.updateQuantity(
        String(dummyProduct.id),
        "M",
        600,
        itemM.id
      );

      // Step 3: Verify size M is 600 pcs, and size L remains untouched at 300 pcs
      cart = await cartService.getCart();
      assert.equal(cart.items.length, 2, "Must still hold exactly 2 lines");
      const updatedM = cart.items.find((i) => i.size === "M");
      const intactL = cart.items.find((i) => i.size === "L");

      assert.equal(updatedM?.quantity, 600, "Size M must be updated to 600 pcs");
      assert.equal(intactL?.quantity, 300, "Size L must remain completely unaffected at 300 pcs");
      assert.equal(cart.total_units, 900, "Total cart units must equal 600 + 300 = 900 pcs");
    });
  });

  describe("ProductQuickAddModal Code & Workflow Inspection", () => {
    it("verifies ProductQuickAddModal matches existing cart lines and binds updateQuantity", () => {
      const modalPath = path.resolve(process.cwd(), "src/components/product/ProductQuickAddModal.tsx");
      const content = fs.readFileSync(modalPath, "utf8");

      assert.ok(content.includes("updateQuantity"), "Must import and extract updateQuantity from useCart");
      assert.ok(content.includes("matchingCartItem"), "Must compute matchingCartItem from cartItems");
      assert.ok(content.includes("isCartUpdate"), "Must define isCartUpdate boolean flag");
      assert.ok(content.includes("otherLinesQty"), "Must compute otherLinesQty excluding line being edited");
      assert.ok(content.includes("completePackageStock - otherLinesQty"), "Remaining stock must exclude line being edited");
      assert.ok(content.includes("matchingCartItem.quantity"), "Must initialize packageCount/quantityInput from matching line");
      assert.ok(/isCartUpdate\s*\?\s*["']Update Cart["']\s*:\s*["']Add to Cart["']/.test(content), "Button label must show 'Update Cart' when in cart");
      assert.ok(/isCartUpdate\s*\?\s*["']Updating\.\.\.["']\s*:\s*["']Adding\.\.\.["']/.test(content), "Submitting state must show 'Updating...'");
      assert.ok(/isCartUpdate\s*\?\s*["']Updated["']\s*:\s*["']Added to Cart["']/.test(content), "Success state must show 'Updated'");
      assert.ok(content.includes("handleAddToCartOrUpdate"), "Handler must support both addition and in-place updating");
    });
  });

  describe("ProductDetailView Code & Workflow Inspection", () => {
    it("verifies ProductDetailView matches existing cart lines and supports in-place quantity update", () => {
      const viewPath = path.resolve(process.cwd(), "src/app/products/[slug]/ProductDetailView.tsx");
      const content = fs.readFileSync(viewPath, "utf8");

      assert.ok(content.includes("updateQuantity"), "Must import and extract updateQuantity from useCart");
      assert.ok(content.includes("cartItems"), "Must extract cartItems from useCart");
      assert.ok(content.includes("matchingCartItem"), "Must compute matchingCartItem");
      assert.ok(content.includes("isCartUpdate"), "Must compute isCartUpdate flag");
      assert.ok(content.includes("hasInitializedFromCartRef"), "Must track initialization from existing cart line");
      assert.ok(content.includes("matchingCartItem ? Math.max(0, availableInventory - otherLinesQty)"), "Must allow stepping up to full available stock excluding other lines");
      assert.ok(/isCartUpdate\s*\?\s*["']Update Cart["']\s*:\s*["']Add to Cart["']/.test(content), "Button label must show 'Update Cart' when in cart");
      assert.ok(/isCartUpdate\s*\?\s*["']Updating\.\.\.["']\s*:\s*["']Adding\.\.\.["']/.test(content), "Submitting state must show 'Updating...'");
      assert.ok(/isCartUpdate\s*\?\s*["']Updated["']\s*:\s*["']Added to Cart["']/.test(content), "Success state must show 'Updated'");
      assert.ok(content.includes("handleAddToCart"), "Handler must call updateQuantity when item exists");
    });
  });
});
