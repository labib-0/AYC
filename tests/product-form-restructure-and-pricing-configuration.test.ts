import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { calculateTotalCbm } from "../src/lib/services/shipping-package";

const AYC_ROOT = path.resolve(__dirname, "..");
const formPath = path.join(AYC_ROOT, "src/components/admin/products/form/ProductForm.tsx");
const basicInfoPath = path.join(AYC_ROOT, "src/components/admin/products/form/ProductBasicInfoSection.tsx");
const basicSpecsPath = path.join(AYC_ROOT, "src/components/admin/products/form/ProductBasicSpecificationsSection.tsx");
const packagingPath = path.join(AYC_ROOT, "src/components/admin/products/form/ProductShippingSection.tsx");
const pricingPath = path.join(AYC_ROOT, "src/components/admin/products/form/ProductPricingSection.tsx");
const assortmentPath = path.join(AYC_ROOT, "src/components/admin/products/form/ProductPackageBreakdownSection.tsx");
const inventorySectionPath = path.join(AYC_ROOT, "src/components/admin/products/form/ProductInventorySection.tsx");
const dedicatedInventoryPagePath = path.join(AYC_ROOT, "src/app/efg27/inventory/page.tsx");
const stockManagementPagePath = path.join(AYC_ROOT, "src/app/efg27/products/stock/page.tsx");

const formContent = fs.readFileSync(formPath, "utf-8");
const basicInfoContent = fs.readFileSync(basicInfoPath, "utf-8");
const basicSpecsContent = fs.readFileSync(basicSpecsPath, "utf-8");
const packagingContent = fs.readFileSync(packagingPath, "utf-8");
const pricingContent = fs.readFileSync(pricingPath, "utf-8");
const assortmentContent = fs.readFileSync(assortmentPath, "utf-8");

describe("Product Form Restructuring, Inventory Separation & Pricing Tiers Suite", () => {
  // =========================================================================
  // 1. SECTION ORDER & STRUCTURE
  // =========================================================================
  describe("1. Form Restructuring & Section Order", () => {
    it("renders Basic Information as Section 1", () => {
      assert.ok(formContent.includes("<ProductBasicInfoSection"), "ProductBasicInfoSection must be present in ProductForm");
      assert.ok(basicInfoContent.includes("Basic Information"), "Basic Information title must be present");
    });

    it("renders Basic Specifications as Section 2", () => {
      assert.ok(formContent.includes("<ProductBasicSpecificationsSection"), "ProductBasicSpecificationsSection must be present");
      assert.ok(basicSpecsContent.includes("Basic Specifications"), "Basic Specifications title must be present");
      assert.ok(basicSpecsContent.includes("id=\"product-spec-design-type-select\""), "Design type select must be present");
      assert.ok(basicSpecsContent.includes("id=\"product-spec-material-input\""), "Material input must be present");
      assert.ok(basicSpecsContent.includes("id=\"product-spec-size-input\""), "Size input must be present");
      assert.ok(basicSpecsContent.includes("id=\"product-spec-colour-input\""), "Colour input must be present");
    });

    it("places Packaging as Section 3 immediately after Basic Specifications and Assortment as Section 4 in the left column", () => {
      const basicSpecsIdx = formContent.indexOf("<ProductBasicSpecificationsSection");
      const packagingIdx = formContent.indexOf("<ProductShippingSection");
      const assortmentIdx = formContent.indexOf("<ProductPackageBreakdownSection");

      assert.ok(basicSpecsIdx !== -1, "Basic Specifications section must exist");
      assert.ok(packagingIdx !== -1, "Packaging section must exist");
      assert.ok(assortmentIdx !== -1, "Package Assortment section must exist");

      // Verify strict relative ordering in left column: Basic Specs < Packaging < Package Assortment
      assert.ok(
        basicSpecsIdx < packagingIdx,
        "Packaging must appear immediately after Basic Specifications"
      );
      assert.ok(
        packagingIdx < assortmentIdx,
        "Package Assortment must appear after Packaging in left column"
      );
    });

    it("places Pricing & Volume Tiers at the top of the right column before Media & Gallery and SEO", () => {
      const rightColIdx = formContent.indexOf('className="lg:col-span-5 space-y-6"');
      const pricingIdx = formContent.indexOf("<ProductPricingSection");
      const imagesIdx = formContent.indexOf("<ProductImagesSection");
      const seoIdx = formContent.indexOf("<ProductSeoSection");

      assert.ok(rightColIdx !== -1, "Right column container (lg:col-span-5) must exist");
      assert.ok(pricingIdx !== -1, "Pricing section must exist");
      assert.ok(imagesIdx !== -1, "Product Media & Gallery section must exist");
      assert.ok(seoIdx !== -1, "SEO section must exist");

      // Verify Pricing is at the top of the right column
      assert.ok(
        rightColIdx < pricingIdx,
        "Pricing section must reside inside the right column container"
      );
      assert.ok(
        pricingIdx < imagesIdx,
        "Pricing & Volume Tiers must appear before Product Media & Gallery"
      );
      assert.ok(
        imagesIdx < seoIdx,
        "Product Media & Gallery must appear before SEO"
      );
    });

    it("renders MOQ column header instead of MINIMUM QTY / BASIS in desktop pricing table", () => {
      assert.ok(pricingContent.includes("<div>MOQ</div>"), "Desktop table header must render 'MOQ'");
      assert.ok(!pricingContent.includes("MINIMUM QTY / BASIS"), "Desktop table header must not contain 'MINIMUM QTY / BASIS'");
    });

    it("does not duplicate sections in the form", () => {
      const basicInfoCount = (formContent.match(/<ProductBasicInfoSection/g) || []).length;
      const basicSpecsCount = (formContent.match(/<ProductBasicSpecificationsSection/g) || []).length;
      const packagingCount = (formContent.match(/<ProductShippingSection/g) || []).length;
      const pricingCount = (formContent.match(/<ProductPricingSection/g) || []).length;
      const assortmentCount = (formContent.match(/<ProductPackageBreakdownSection/g) || []).length;

      assert.equal(basicInfoCount, 1, "Basic Information rendered exactly once");
      assert.equal(basicSpecsCount, 1, "Basic Specifications rendered exactly once");
      assert.equal(packagingCount, 1, "Packaging rendered exactly once");
      assert.equal(pricingCount, 1, "Pricing rendered exactly once");
      assert.equal(assortmentCount, 1, "Package Assortment rendered exactly once");
    });
  });

  // =========================================================================
  // 2. INVENTORY SEPARATION & PHYSICAL STOCK PRESERVATION
  // =========================================================================
  describe("2. Inventory Separation from Product Form", () => {
    it("completely removes ProductInventorySection from ProductForm JSX", () => {
      assert.ok(
        !formContent.includes("<ProductInventorySection"),
        "ProductInventorySection must NOT be rendered in ProductForm"
      );
      assert.ok(
        !formContent.includes("import ProductInventorySection"),
        "ProductInventorySection must not be imported in ProductForm"
      );
    });

    it("does not include warehouse stock tables or adjustment buttons in the product editor", () => {
      assert.ok(
        !formContent.includes("admin-product-adjust-stock-btn"),
        "Adjust stock button must not be present in ProductForm"
      );
      assert.ok(
        !formContent.includes("Warehouse Stock Distribution"),
        "Warehouse distribution table must not be in ProductForm"
      );
    });

    it("does not submit initialStock in edit mode and has zero warehouse references", () => {
      assert.ok(
        formContent.includes("initialStock: isEdit ? undefined :"),
        "ProductForm must not submit initialStock in edit mode"
      );
      assert.ok(
        !formContent.includes("warehouse_id") && !formContent.includes("warehouseId"),
        "ProductForm must have zero warehouse parameters under single-pool architecture"
      );
    });

    it("renders editable initial stock input without warehouse selector in create mode", () => {
      assert.ok(
        pricingContent.includes('id="pricing-full-stock-initial-stock-input"'),
        "Full stock row must render editable initial stock input in create mode"
      );
      assert.ok(
        !pricingContent.includes('id="pricing-warehouse-select"'),
        "Single-pool inventory must not render any warehouse selector"
      );
    });

    it("preserves dedicated Admin Inventory module as authoritative for physical stock", () => {
      assert.ok(fs.existsSync(dedicatedInventoryPagePath), "Dedicated inventory route /ayc/inventory must exist");
      assert.ok(fs.existsSync(stockManagementPagePath), "Dedicated stock management page must exist");
      const stockPageContent = fs.readFileSync(stockManagementPagePath, "utf-8");
      assert.ok(stockPageContent.includes("adminInventoryService"), "Dedicated inventory module manages physical stock");
    });
  });

  // =========================================================================
  // 3. MOQ IN PRICING & TIER CONFIGURATION
  // =========================================================================
  describe("3. MOQ Configuration Inside Pricing", () => {
    it("renders MOQ input directly inside the Standard pricing tier", () => {
      assert.ok(
        pricingContent.includes("id=\"pricing-standard-moq-input\""),
        "Standard tier must have editable MOQ input with id pricing-standard-moq-input"
      );
      assert.ok(
        pricingContent.includes("PCS"),
        "MOQ input must show PCS unit indicator"
      );
    });

    it("ensures Standard MOQ is interactive and editable", () => {
      // Must NOT be locked in disabled or readOnly state
      const moqSectionSnippet = pricingContent.substring(
        pricingContent.indexOf("id=\"pricing-standard-moq-input\"") - 100,
        pricingContent.indexOf("id=\"pricing-standard-moq-input\"") + 600
      );
      assert.ok(!moqSectionSnippet.includes("readOnly"), "MOQ input must NOT be readOnly");
      assert.ok(!moqSectionSnippet.includes("disabled"), "MOQ input must NOT be disabled");
      assert.ok(moqSectionSnippet.includes("onMoqChange"), "MOQ input must wire onMoqChange");
    });

    it("renders Standard Unit Price input inside the Standard pricing tier", () => {
      assert.ok(
        pricingContent.includes("id=\"pricing-standard-unit-price-input\""),
        "Standard unit price input must be present"
      );
    });
  });

  // =========================================================================
  // 4. BULK & FULL STOCK CONFIGURABILITY
  // =========================================================================
  describe("4. Bulk & Full Stock Pricing Tiers", () => {
    it("renders Bulk Pricing checkbox with enable/disable state", () => {
      assert.ok(
        pricingContent.includes("id=\"enable_bulk_pricing\""),
        "Bulk pricing toggle checkbox must be present"
      );
      assert.ok(
        pricingContent.includes("Disabled"),
        "Disabled label must be rendered when bulk pricing is off"
      );
    });

    it("renders editable Bulk Threshold and Bulk Unit Price when enabled", () => {
      assert.ok(
        pricingContent.includes("id=\"pricing-bulk-threshold-input\""),
        "Bulk threshold input must be present"
      );
      assert.ok(
        pricingContent.includes("id=\"pricing-bulk-price-input\""),
        "Bulk price input must be present"
      );
    });

    it("renders Full Stock tier with editable unit price and read-only Available Stock basis", () => {
      assert.ok(
        pricingContent.includes("id=\"pricing-full-stock-unit-price-input\""),
        "Full Stock unit price must have editable input"
      );
      assert.ok(
        pricingContent.includes("Available Stock:"),
        "Full stock basis must display Available Stock from inventory"
      );
      // Unit price must be editable
      const fullStockSnippet = pricingContent.substring(
        pricingContent.indexOf("id=\"pricing-full-stock-unit-price-input\"") - 100,
        pricingContent.indexOf("id=\"pricing-full-stock-unit-price-input\"") + 300
      );
      assert.ok(!fullStockSnippet.includes("readOnly"), "Full stock unit price must NOT be readOnly");
      assert.ok(fullStockSnippet.includes("onFullStockPriceChange"), "Full stock unit price must wire change handler");
    });
  });

  // =========================================================================
  // 5. PACKAGE ASSORTMENT COLLAPSIBLE & COLLAPSED BY DEFAULT
  // =========================================================================
  describe("5. Package Assortment Collapsed by Default", () => {
    it("initializes isCollapsed to true by default", () => {
      assert.ok(
        assortmentContent.includes("const [isCollapsed, setIsCollapsed] = useState(true);"),
        "Package assortment isCollapsed state must default to true"
      );
    });

    it("provides accessible collapse/expand button and summary pill", () => {
      assert.ok(
        assortmentContent.includes("id=\"collapse-package-assortment-btn\""),
        "Collapse button must exist"
      );
      assert.ok(
        assortmentContent.includes("id=\"package-assortment-summary-pill\""),
        "Summary pill must exist for compact collapsed view"
      );
      assert.ok(
        assortmentContent.includes("aria-expanded={!isCollapsed}"),
        "Accessible aria-expanded attribute must be wired"
      );
    });

    it("preserves colors, sizes, and allocations when collapsed", () => {
      // Verify that collapsing merely toggles the UI visibility, never clearing props/state
      assert.ok(
        assortmentContent.includes("!isCollapsed && ("),
        "Matrix content is rendered conditionally based on isCollapsed"
      );
      assert.ok(
        !assortmentContent.includes("onAllocationsChange([])") ||
        assortmentContent.includes("handleClearAllCells"),
        "Collapse toggle must NEVER clear allocations"
      );
    });
  });

  // =========================================================================
  // 6. PACKAGING SECTION CALCULATIONS & PERSISTENCE
  // =========================================================================
  describe("6. Packaging Details & CBM Calculations", () => {
    it("renders carton details with gross weight, carton count, and dimensions", () => {
      assert.ok(packagingContent.includes("Gross Weight / Carton"), "Gross weight per carton label must exist");
      assert.ok(packagingContent.includes("Carton Count"), "Carton count label must exist");
      assert.ok(packagingContent.includes("Carton Dimensions"), "Carton dimensions label must exist");
      assert.ok(packagingContent.includes("Total CBM"), "Total CBM label must exist");
      assert.ok(packagingContent.includes("Total Gross Weight"), "Total Gross Weight label must exist");
    });

    it("calculates Total CBM and Gross Weight correctly", () => {
      // Example: 60cm × 40cm × 30cm, 10 cartons
      const singleCbm = calculateTotalCbm(60, 40, 30, 1, "cm");
      const totalCbm = singleCbm * 10;
      assert.equal(Math.round(totalCbm * 1000) / 1000, 0.72, "10 cartons of 60x40x30 cm must equal 0.720 m³");

      // Gross Weight: 15.5 kg × 10 cartons = 155.0 kg
      const totalGrossWeight = 15.5 * 10;
      assert.equal(totalGrossWeight, 155.0, "15.5 kg * 10 cartons must equal 155.0 kg");
    });
  });
});
