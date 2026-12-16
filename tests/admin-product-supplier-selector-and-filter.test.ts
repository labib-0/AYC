import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  DEFAULT_PRODUCT_SUPPLIER,
  ONLY_EXTERNAL_SUPPLIERS_FILTER,
  extractProductSupplierName,
  formatSupplierChipLabel,
  formatSupplierFilterLabel,
  isDefaultSupplierAlias,
  isOnlyExternalSuppliersFilter,
  matchesSupplierQuery,
  mergeSupplierOptions,
  normalizeSupplierName,
  parseSupplierFilterParam,
  serializeSupplierFilterParam,
} from "@/lib/product-supplier";
import { productService } from "@/services/product.service";
import { mockStore } from "@/lib/mock-data/mock-store";

describe("Admin Product Supplier Default & Multi-Select Filter", () => {
  describe("1. Supplier helper normalization, deduplication, and multi-select encoding", () => {
    it("defaults blank, AYC, and Ayaan Clothing alias variants to AYC", () => {
      assert.strictEqual(DEFAULT_PRODUCT_SUPPLIER, "AYC");
      assert.strictEqual(isDefaultSupplierAlias("Ayaan Clothing"), true);
      assert.strictEqual(isDefaultSupplierAlias("  ayaan   clothing  "), true);
      assert.strictEqual(isDefaultSupplierAlias("Sohan"), false);
      assert.strictEqual(normalizeSupplierName(undefined), "AYC");
      assert.strictEqual(normalizeSupplierName(null), "AYC");
      assert.strictEqual(normalizeSupplierName(""), "AYC");
      assert.strictEqual(normalizeSupplierName("   "), "AYC");
      assert.strictEqual(normalizeSupplierName("ayc"), "AYC");
      assert.strictEqual(normalizeSupplierName("Ayc"), "AYC");
      assert.strictEqual(normalizeSupplierName("Ayaan Clothing"), "AYC");
      assert.strictEqual(normalizeSupplierName("  ayaan   clothing  "), "AYC");
      assert.strictEqual(normalizeSupplierName("  Sohan Knitwear  "), "Sohan Knitwear");
      assert.strictEqual(matchesSupplierQuery("AYC", "ayaan"), true);
      assert.strictEqual(matchesSupplierQuery("AYC", "ayc"), true);
      assert.strictEqual(matchesSupplierQuery("Nuru", "ayaan"), false);
    });

    it("extracts supplier names cleanly from snake_case, camelCase, and relational objects", () => {
      assert.strictEqual(extractProductSupplierName({}), "AYC");
      assert.strictEqual(extractProductSupplierName({ supplier_name: "Nuru" }), "Nuru");
      assert.strictEqual(extractProductSupplierName({ supplierName: "ayc" }), "AYC");
      assert.strictEqual(
        extractProductSupplierName({ supplier: { id: 1, code: "S1", name: "Lutfur" } }),
        "Lutfur"
      );
      assert.strictEqual(extractProductSupplierName({ supplier: "Shawn" }), "Shawn");
    });

    it("merges and deduplicates supplier options (collapsing Ayaan Clothing into AYC pinned first)", () => {
      const merged = mergeSupplierOptions(
        ["sohan", "ayc", null, "", "Ayaan Clothing", "  ayaan   clothing ", "Nuru"],
        ["Sohan", "AYV", "firoza"]
      );
      assert.strictEqual(merged[0], "AYC");
      assert.deepStrictEqual(merged, ["AYC", "AYV", "firoza", "Nuru", "Sohan"]);
    });

    it("parses, serializes, and formats single, multiple, and comma-containing supplier selections", () => {
      assert.deepStrictEqual(parseSupplierFilterParam(undefined), []);
      assert.deepStrictEqual(parseSupplierFilterParam("all"), []);
      assert.deepStrictEqual(parseSupplierFilterParam("Ayaan Clothing,ayc,Sohan"), ["AYC", "Sohan"]);
      assert.deepStrictEqual(parseSupplierFilterParam("__only_suppliers__"), [ONLY_EXTERNAL_SUPPLIERS_FILTER]);
      assert.deepStrictEqual(parseSupplierFilterParam("only_suppliers"), [ONLY_EXTERNAL_SUPPLIERS_FILTER]);
      assert.strictEqual(isOnlyExternalSuppliersFilter([ONLY_EXTERNAL_SUPPLIERS_FILTER]), true);
      assert.strictEqual(isOnlyExternalSuppliersFilter(["Sohan"]), false);
      assert.strictEqual(serializeSupplierFilterParam([]), undefined);
      assert.strictEqual(serializeSupplierFilterParam([ONLY_EXTERNAL_SUPPLIERS_FILTER]), ONLY_EXTERNAL_SUPPLIERS_FILTER);
      assert.strictEqual(serializeSupplierFilterParam(["ayc", "Nuru"]), "AYC,Nuru");

      const withComma = ["Alpha, Ltd", "AYC"];
      const encoded = serializeSupplierFilterParam(withComma);
      assert.strictEqual(encoded, JSON.stringify(["Alpha, Ltd", "AYC"]));
      assert.deepStrictEqual(parseSupplierFilterParam(encoded), ["Alpha, Ltd", "AYC"]);

      assert.strictEqual(formatSupplierFilterLabel([]), "All Suppliers");
      assert.strictEqual(formatSupplierFilterLabel([ONLY_EXTERNAL_SUPPLIERS_FILTER]), "Only Suppliers");
      assert.strictEqual(formatSupplierChipLabel(ONLY_EXTERNAL_SUPPLIERS_FILTER), "Only Suppliers (Excl. AYC)");
      assert.strictEqual(formatSupplierFilterLabel(["AYC"]), "AYC");
      assert.strictEqual(formatSupplierFilterLabel(["AYC", "Sohan"]), "Suppliers (2)");

      // Mode sentinel must never pollute individual option checkboxes
      assert.deepStrictEqual(mergeSupplierOptions(["Sohan", ONLY_EXTERNAL_SUPPLIERS_FILTER, "Nuru"]), ["AYC", "Nuru", "Sohan"]);
    });
  });

  describe("2. UI & Page Contract Verification", () => {
    it("ProductForm defaults supplierName to AYC and passes supplierOptions to ProductBasicInfoSection", () => {
      const formSrc = fs.readFileSync(
        path.join(process.cwd(), "src/components/admin/products/form/ProductForm.tsx"),
        "utf-8"
      );
      assert.match(formSrc, /extractProductSupplierName\(initialData\)/);
      assert.match(formSrc, /getProductSuppliers\(\)/);
      assert.match(formSrc, /supplierOptions=\{supplierOptions\}/);
    });

    it("ProductBasicInfoSection provides combobox with Default AYC badge and custom supplier option", () => {
      const basicInfoSrc = fs.readFileSync(
        path.join(process.cwd(), "src/components/admin/products/form/ProductBasicInfoSection.tsx"),
        "utf-8"
      );
      assert.match(basicInfoSrc, /id="product-supplier-input"/);
      assert.match(basicInfoSrc, /role="combobox"/);
      assert.match(basicInfoSrc, /id="product-supplier-listbox"/);
      assert.match(basicInfoSrc, /Use custom supplier:/);
      assert.match(basicInfoSrc, /Default/);
    });

    it("ProductSearchFilters renders 3 top preset options plus multi-select checkboxes and chips", () => {
      const filtersSrc = fs.readFileSync(
        path.join(process.cwd(), "src/components/admin/products/ProductSearchFilters.tsx"),
        "utf-8"
      );
      assert.match(filtersSrc, /suppliers\?: string\[\];/);
      assert.match(filtersSrc, /id="admin-supplier-filter-button"/);
      assert.match(filtersSrc, /aria-multiselectable="true"/);
      assert.match(filtersSrc, /All Suppliers/);
      assert.match(filtersSrc, /Only Suppliers/);
      assert.match(filtersSrc, /AYC Only/);
      assert.match(filtersSrc, /formatSupplierChipLabel\(sup\)/);
    });

    it("Admin Products page syncs supplier URL query params, API queries, and suppliersList metadata", () => {
      const pageSrc = fs.readFileSync(
        path.join(process.cwd(), "src/app/efg27/products/page.tsx"),
        "utf-8"
      );
      assert.match(pageSrc, /parseSupplierFilterParam/);
      assert.match(pageSrc, /serializeSupplierFilterParam/);
      assert.match(pageSrc, /params\.set\("supplier", encodedSuppliers\)/);
      assert.match(pageSrc, /suppliersList/);
      assert.match(pageSrc, /suppliers=\{suppliersList\}/);
    });
  });

  describe("3. Offline service multi-select supplier filtering & storefront isolation", () => {
    it("filters mockStore products by single or multiple suppliers only for admin queries", () => {
      const origGetProducts = mockStore.getProducts;
      try {
        (mockStore as any).getProducts = () => [
          { id: "1", name: "Prod AYC", slug: "p-ayc", status: "published", supplier_name: "AYC", wholesalePrice: 10, stock: 50, moq: 1, audience: "MEN" },
          { id: "2", name: "Prod Blank Default", slug: "p-blank", status: "published", wholesalePrice: 10, stock: 50, moq: 1, audience: "MEN" },
          { id: "3", name: "Prod Sohan", slug: "p-sohan", status: "published", supplier_name: "sohan", wholesalePrice: 10, stock: 50, moq: 1, audience: "MEN" },
          { id: "4", name: "Prod Nuru", slug: "p-nuru", status: "published", supplier_name: "Nuru", wholesalePrice: 10, stock: 50, moq: 1, audience: "MEN" },
        ];

        const aycOnly = (productService as any).filterLocalProducts(mockStore.getProducts(), {
          isAdmin: true,
          supplier: "AYC",
        });
        assert.deepStrictEqual(aycOnly.map((p: any) => p.id), ["1", "2"]);

        const multi = (productService as any).filterLocalProducts(mockStore.getProducts(), {
          isAdmin: true,
          supplier: "AYC,Sohan",
        });
        assert.deepStrictEqual(multi.map((p: any) => p.id), ["1", "2", "3"]);

        const onlyExternal = (productService as any).filterLocalProducts(mockStore.getProducts(), {
          isAdmin: true,
          supplier: ONLY_EXTERNAL_SUPPLIERS_FILTER,
        });
        assert.deepStrictEqual(onlyExternal.map((p: any) => p.id), ["3", "4"]);

        // Public mode ignores internal supplier filter
        const publicRes = (productService as any).filterLocalProducts(mockStore.getProducts(), {
          isAdmin: false,
          supplier: "Nuru",
        });
        assert.deepStrictEqual(publicRes.map((p: any) => p.id), ["1", "2", "3", "4"]);

        const publicExternalRes = (productService as any).filterLocalProducts(mockStore.getProducts(), {
          isAdmin: false,
          supplier: ONLY_EXTERNAL_SUPPLIERS_FILTER,
        });
        assert.deepStrictEqual(publicExternalRes.map((p: any) => p.id), ["1", "2", "3", "4"]);
      } finally {
        (mockStore as any).getProducts = origGetProducts;
      }
    });
  });
});
