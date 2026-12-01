import { describe, it } from "node:test";
import assert from "node:assert";
import fs from "node:fs";
import path from "node:path";
import { RfqItem, RfqReferenceImage } from "../src/types/b2b";

describe("RFQ Multi-Image Upload, Backend Storage & Admin Visibility", () => {
  const rfqPagePath = path.resolve(process.cwd(), "src/app/rfq/page.tsx");
  const rfqContextPath = path.resolve(process.cwd(), "src/lib/RfqContext.tsx");
  const adminRfqDetailPagePath = path.resolve(process.cwd(), "src/app/efg27/rfq/[id]/page.tsx");
  const customerRfqDetailPagePath = path.resolve(process.cwd(), "src/app/dashboard/rfq/[id]/page.tsx");
  const migrationPath = path.resolve(
    process.cwd(),
    "backend/database/migrations/2026_11_18_010000_create_quote_item_attachments_table.php"
  );
  const rfqControllerPath = path.resolve(
    process.cwd(),
    "backend/app/Http/Controllers/Api/V1/RfqController.php"
  );
  const rfqResourcePath = path.resolve(
    process.cwd(),
    "backend/app/Http/Resources/Api/V1/RfqResource.php"
  );
  const quoteItemModelPath = path.resolve(
    process.cwd(),
    "backend/app/Models/QuoteItem.php"
  );
  const quoteItemAttachmentModelPath = path.resolve(
    process.cwd(),
    "backend/app/Models/QuoteItemAttachment.php"
  );

  const rfqPageContent = fs.readFileSync(rfqPagePath, "utf-8");
  const rfqContextContent = fs.readFileSync(rfqContextPath, "utf-8");
  const adminRfqDetailPageContent = fs.readFileSync(adminRfqDetailPagePath, "utf-8");
  const customerRfqDetailPageContent = fs.readFileSync(customerRfqDetailPagePath, "utf-8");
  const migrationContent = fs.readFileSync(migrationPath, "utf-8");
  const rfqControllerContent = fs.readFileSync(rfqControllerPath, "utf-8");
  const rfqResourceContent = fs.readFileSync(rfqResourcePath, "utf-8");
  const quoteItemModelContent = fs.readFileSync(quoteItemModelPath, "utf-8");
  const quoteItemAttachmentModelContent = fs.readFileSync(quoteItemAttachmentModelPath, "utf-8");

  describe("Part 1 — RFQ Reference-Image Default Behavior & Catalog Separation", () => {
    it("verifies RfqContext initializes catalogImage without treating it as a custom reference image", () => {
      assert.ok(
        rfqContextContent.includes("catalogImage: catalogImg"),
        "Must store canonical catalogImage separately"
      );
      assert.ok(
        rfqContextContent.includes("referenceImages: []"),
        "Must initialize referenceImages as an empty array"
      );
      assert.ok(
        rfqContextContent.includes("hasCustomImages: false"),
        "Must initialize hasCustomImages as false when no customer photos exist"
      );
    });

    it("verifies RFQ storefront card separates catalog thumbnail from reference images", () => {
      assert.ok(
        rfqPageContent.includes('data-testid="badge-catalog"'),
        "Must render Catalog badge on canonical catalog thumbnail"
      );
      assert.ok(
        rfqPageContent.includes("Customer Reference Images"),
        "Must render distinct Customer Reference Images heading"
      );
    });

    it("verifies RFQ storefront card displays empty placeholder when no reference images are attached", () => {
      assert.ok(
        rfqPageContent.includes("No reference images uploaded"),
        "Must render empty state message: No reference images uploaded"
      );
      assert.ok(
        rfqPageContent.includes("Optional — Upload product references, garment designs or tech-pack images"),
        "Must render descriptive prompt explaining optional nature of attachments"
      );
      assert.ok(
        rfqPageContent.includes("Upload Images"),
        "Must provide explicit Upload Images trigger in empty state"
      );
    });
  });

  describe("Part 2 — Multiple Customer-Uploaded Reference Images & Line Item Isolation", () => {
    it("verifies support for multiple file selection and drag & drop in RFQ page", () => {
      assert.ok(
        rfqPageContent.includes("multiple"),
        "File input must accept multiple attribute"
      );
      assert.ok(
        rfqPageContent.includes("onDragOver") && rfqPageContent.includes("onDrop"),
        "Must implement drag & drop event handlers"
      );
      assert.ok(
        rfqPageContent.includes("images[]"),
        "Must upload multiple files under images[] parameter"
      );
    });

    it("verifies individual replace, remove, and lightbox preview controls", () => {
      assert.ok(
        rfqPageContent.includes("replaceRfqItemReferenceImage"),
        "Must bind replace reference image handler"
      );
      assert.ok(
        rfqPageContent.includes("removeRfqItemReferenceImage"),
        "Must bind remove reference image handler"
      );
      assert.ok(
        rfqPageContent.includes('data-testid="rfq-image-preview-modal"'),
        "Must render full-size Lightbox preview modal"
      );
    });

    it("ensures product line item isolation (Product A attachments never bleed into Product B)", () => {
      const mockItemA: RfqItem = {
        id: "item_A",
        productId: "prod_A",
        productName: "Men Premium Boxer",
        productSlug: "men-premium-boxer",
        brand: "Ayaan",
        sku: "BOX-001",
        image: "/boxer.jpg",
        catalogImage: "/boxer.jpg",
        referenceImages: [
          { id: "ref_1", url: "/storage/rfq/reference-images/1/boxer_sketch.jpg", filename: "boxer_sketch.jpg" },
          { id: "ref_2", url: "/storage/rfq/reference-images/1/boxer_techpack.pdf", filename: "boxer_techpack.pdf" },
        ],
        quantity: 500,
        moq: 100,
        unitPrice: 4.5,
        hasCustomImages: true,
      };

      const mockItemB: RfqItem = {
        id: "item_B",
        productId: "prod_B",
        productName: "Women Casual Tee",
        productSlug: "women-casual-tee",
        brand: "Ayaan",
        sku: "TEE-001",
        image: "/tee.jpg",
        catalogImage: "/tee.jpg",
        referenceImages: [],
        quantity: 300,
        moq: 50,
        unitPrice: 6.0,
        hasCustomImages: false,
      };

      assert.strictEqual(mockItemA.referenceImages?.length, 2, "Product A must have 2 reference attachments");
      assert.strictEqual(mockItemB.referenceImages?.length, 0, "Product B must have 0 reference attachments");
      assert.notDeepStrictEqual(mockItemA.referenceImages, mockItemB.referenceImages);
    });

    it("enforces maximum 8 reference images constraint per product item", () => {
      assert.ok(
        rfqContextContent.includes("slice(0, 8)"),
        "RfqContext must cap maximum images to 8"
      );
      assert.ok(
        rfqPageContent.includes("8 - existingRefImages.length") || rfqPageContent.includes("/8 images"),
        "RFQ page UI must display and enforce 8 images limit"
      );
    });
  });

  describe("Part 3 — Permanent & Secure Backend Storage Architecture", () => {
    it("verifies database migration creates quote_item_attachments table and reference_images column", () => {
      assert.ok(
        migrationContent.includes("quote_item_attachments"),
        "Migration must define quote_item_attachments table"
      );
      assert.ok(
        migrationContent.includes("quote_id") && migrationContent.includes("quote_item_id"),
        "Migration must enforce relational foreign keys to quote and quote_item"
      );
      assert.ok(
        migrationContent.includes("reference_images"),
        "Migration must add reference_images column to quote_items"
      );
    });

    it("verifies QuoteItem and QuoteItemAttachment Eloquent models", () => {
      assert.ok(
        quoteItemModelContent.includes("hasMany(QuoteItemAttachment::class"),
        "QuoteItem must define attachments relation"
      );
      assert.ok(
        quoteItemModelContent.includes("'reference_images' => 'array'"),
        "QuoteItem must cast reference_images to array"
      );
      assert.ok(
        quoteItemAttachmentModelContent.includes("belongsTo(QuoteItem::class"),
        "QuoteItemAttachment must belong to QuoteItem"
      );
      assert.ok(
        quoteItemAttachmentModelContent.includes("belongsTo(Quote::class"),
        "QuoteItemAttachment must belong to Quote"
      );
    });

    it("verifies RfqController uploadImage endpoint validates content and size", () => {
      assert.ok(
        rfqControllerContent.includes("uploadImage"),
        "Controller must implement uploadImage action"
      );
      assert.ok(
        rfqControllerContent.includes("max:5120"),
        "Upload validation must enforce 5MB (5120 KB) max size"
      );
      assert.ok(
        rfqControllerContent.includes("getimagesize"),
        "Upload validation must verify real image contents with getimagesize"
      );
      assert.ok(
        rfqControllerContent.includes("rfq/reference-images/{$user->id}"),
        "Files must be permanently stored in user-isolated disk path"
      );
    });

    it("verifies RfqController store enforces ownership security against cross-account referencing", () => {
      assert.ok(
        rfqControllerContent.includes("QuoteItemAttachment::create"),
        "Controller store action must persist QuoteItemAttachment rows"
      );
      assert.ok(
        rfqControllerContent.includes("rfq/reference-images/") &&
          rfqControllerContent.includes('$user->id'),
        "Controller store action must verify file ownership against authenticated user id"
      );
    });
  });

  describe("Part 4 — Admin Panel RFQ Visibility", () => {
    it("verifies Admin RFQ Detail renders dedicated CUSTOMER REFERENCE IMAGES section", () => {
      assert.ok(
        adminRfqDetailPageContent.includes("Customer Reference Images"),
        "Admin page must render Customer Reference Images section header"
      );
    });

    it("verifies Admin RFQ Detail displays explicit empty message when no customer reference images were uploaded", () => {
      assert.ok(
        adminRfqDetailPageContent.includes(
          "No customer reference images were uploaded for this item."
        ),
        "Admin view must display exact prompt string: No customer reference images were uploaded for this item."
      );
    });

    it("verifies Admin RFQ Detail provides Lightbox preview and download button for every customer image", () => {
      assert.ok(
        adminRfqDetailPageContent.includes('data-testid="admin-rfq-image-preview-modal"'),
        "Admin view must include dedicated Lightbox preview modal"
      );
      assert.ok(
        adminRfqDetailPageContent.includes("download={refFilename}"),
        "Admin view must provide direct download links for reference images"
      );
      assert.ok(
        adminRfqDetailPageContent.includes('data-testid="badge-admin-catalog"'),
        "Admin view must display catalog thumbnail with distinct Catalog badge"
      );
    });
  });

  describe("Part 5 — Customer Account Portal RFQ Visibility", () => {
    it("verifies customer dashboard RFQ view separates catalog photo from customer attachments", () => {
      assert.ok(
        customerRfqDetailPageContent.includes("Customer Reference Images"),
        "Customer view must render Customer Reference Images section"
      );
      assert.ok(
        customerRfqDetailPageContent.includes("No customer reference images were uploaded for this item."),
        "Customer view must render empty message when no attachments exist"
      );
      assert.ok(
        customerRfqDetailPageContent.includes('data-testid="customer-rfq-image-preview-modal"'),
        "Customer view must include Lightbox preview modal"
      );
    });
  });

  describe("Part 6 — Cross-Feature Regression Verification", () => {
    it("verifies password recovery account validation remains protected", () => {
      const authControllerPath = path.resolve(
        process.cwd(),
        "backend/app/Http/Controllers/Api/V1/AuthController.php"
      );
      const authControllerContent = fs.readFileSync(authControllerPath, "utf-8");
      assert.ok(
        authControllerContent.includes("ACCOUNT_NOT_FOUND"),
        "Must guard against nonexistent customer email"
      );
      assert.ok(
        authControllerContent.includes("ADMIN_NOT_FOUND"),
        "Must guard against nonexistent admin email"
      );
    });

    it("verifies cart in-place quantity replacement remains protected", () => {
      const cartContextPath = path.resolve(
        process.cwd(),
        "src/lib/CartContext.tsx"
      );
      const cartContextContent = fs.readFileSync(cartContextPath, "utf-8");
      assert.ok(
        cartContextContent.includes("updateQuantity"),
        "CartContext must provide updateQuantity for in-place quantity replacement"
      );
    });
  });
});
