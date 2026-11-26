import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const CHECKOUT_MODAL_PATH = path.resolve(process.cwd(), "src/components/cart/CheckoutModal.tsx");
const ORDER_DETAILS_PATH = path.resolve(process.cwd(), "src/app/dashboard/orders/[id]/page.tsx");
const SHIPPING_SERVICE_PATH = path.resolve(process.cwd(), "src/services/shipping.service.ts");

describe("Checkout Shipping Method Layout & Functionality", () => {
  const checkoutModalContent = fs.readFileSync(CHECKOUT_MODAL_PATH, "utf-8");
  const orderDetailsContent = fs.readFileSync(ORDER_DETAILS_PATH, "utf-8");
  const shippingServiceContent = fs.readFileSync(SHIPPING_SERVICE_PATH, "utf-8");

  it("1. Desktop two-column layout: Section 2 uses responsive grid with 2 columns on desktop", () => {
    assert.match(
      checkoutModalContent,
      /grid\s+grid-cols-1\s+sm:grid-cols-2\s+gap-3\s+min-w-0/,
      "Shipping selector container must use responsive grid with sm:grid-cols-2 and min-w-0 for desktop"
    );
  });

  it("2. DOOR TO DOOR and FOB are the only two customer-facing shipping options", () => {
    const d2dIdx = checkoutModalContent.indexOf('id="shipping-option-door-to-door"');
    const fobIdx = checkoutModalContent.indexOf('id="shipping-option-fob"');
    const aramexIdx = checkoutModalContent.indexOf('id="shipping-option-aramex"');
    const manualIdx = checkoutModalContent.indexOf('id="shipping-option-manual"');
    assert.ok(d2dIdx > -1, "DOOR TO DOOR card id must exist in CheckoutModal");
    assert.ok(fobIdx > d2dIdx, "FOB card must follow DOOR TO DOOR in CheckoutModal");
    assert.ok(aramexIdx === -1, "Separate ARAMEX card must NOT be present in customer-facing CheckoutModal");
    assert.ok(manualIdx === -1, "Legacy Discuss Directly card id must NOT remain alongside FOB");
  });

  it("3. DOOR TO DOOR and FOB are shown with clean copy; third option is absent", () => {
    assert.match(
      checkoutModalContent,
      />\s*FOB\s*</,
      "Card title must display FOB"
    );
    assert.match(
      checkoutModalContent,
      /DOOR TO DOOR/,
      "Card title must display DOOR TO DOOR"
    );
    assert.match(
      checkoutModalContent,
      /Delivered via Aramex or UPS using each product&apos;s USD-per-piece Door-to-Door rate/,
      "DOOR TO DOOR subtitle must explain combined Aramex or UPS per-piece product rate delivery"
    );
    assert.ok(
      !checkoutModalContent.includes("DISCUSS DIRECTLY"),
      "DISCUSS DIRECTLY must be removed completely from customer checkout"
    );
    assert.ok(
      !checkoutModalContent.includes('id="shipping-option-aramex"'),
      "Separate ARAMEX card id must NOT be present in customer-facing CheckoutModal"
    );
  });

  it("4. Shipping service exposes two customer-facing options (door_to_door & fob)", () => {
    assert.match(
      shippingServiceContent,
      /door_to_door/,
      "Shipping service quote summary must expose door_to_door"
    );
    assert.match(
      shippingServiceContent,
      /fob\?:\s*(WeightBasedModeOption|PerPieceModeQuote)/,
      "Shipping service quote summary must expose fob"
    );
  });

  it("5. Checkout initializes shipping mode cleanly and highlights FOB when selected", () => {
    assert.match(
      checkoutModalContent,
      /shippingMode\s*===\s*"fob"\s*\?\s*"border-2\s+border-foreground\s+bg-secondary\/30"/,
      "FOB card must have clear selected styling when shippingMode is fob"
    );
    assert.match(
      checkoutModalContent,
      /type\s+ShippingMode\s*=\s*CustomerShippingMode/,
      "CheckoutModal uses CustomerShippingMode (door_to_door | fob)"
    );
  });

  it("6. Missing country or unavailable shipping rate blocks submission cleanly", () => {
    assert.match(
      checkoutModalContent,
      /if\s*\(\s*!activePerPieceCalc\.available\s*\)\s*\{[\s\S]*?notifyCheckoutError\(/,
      "Order submission must reject checkout when product-specific per-piece rate is missing"
    );
    assert.match(
      checkoutModalContent,
      /if\s*\(\s*!activeDestinationCountryCode\s*\)\s*\{[\s\S]*?notifyCheckoutError\(/,
      "Order submission must require destination country selection"
    );
  });

  it("7. Delivery mode titles and per-piece shipping fee submission are preserved", () => {
    assert.match(
      checkoutModalContent,
      /shippingMethodTitle\s*=\s*"FOB \(FREE ON BOARD\)";/,
      "shippingMethodTitle for FOB mode must reflect FOB (FREE ON BOARD)"
    );
    assert.match(
      checkoutModalContent,
      /carrierTitle\s*=\s*"Buyer Designated Freight Forwarder \(FOB\)";/,
      "carrierTitle for FOB mode must reflect Buyer Designated Freight Forwarder (FOB)"
    );
    assert.match(
      checkoutModalContent,
      /const\s+selectedCharge\s*=\s*activeShippingCost;/,
      "Checkout must submit authoritative per-piece activeShippingCost for both Door-to-Door and FOB"
    );
  });

  it("8. Order details preserve the selected shipping method and weight metadata across customer views", () => {
    assert.match(
      orderDetailsContent,
      /order\.shipping_method\s*\|\|\s*"Air Freight Express"/,
      "Order details must render order.shipping_method"
    );
    assert.match(
      orderDetailsContent,
      /order\.carrier\s*\|\|\s*"DHL \/ Aramex International"/,
      "Order details must render order.carrier"
    );
    assert.match(
      orderDetailsContent,
      /order\.shipping_weight_kg/,
      "Order details must display historical weight metadata when present"
    );
  });

  it("9. FOB uses per-product FOB handling rates and never invents $0/free default copy", () => {
    assert.match(
      checkoutModalContent,
      /Buyer arranges freight forwarding; per-product FOB USD\/piece handling rates apply/,
      "FOB card must explain priced per-product FOB handling rate"
    );
    assert.match(
      checkoutModalContent,
      /FOB — Buyer arranges freight forwarding; per-piece FOB handling rate applied\./,
      "Order notes must reflect per-piece FOB handling rate"
    );
  });

  it("10. Mobile layout stacks vertically in the correct order (DOOR TO DOOR first, FOB second)", () => {
    // `grid-cols-1` is applied before `sm:grid-cols-2`, meaning single-column mobile stacking is standard
    assert.match(
      checkoutModalContent,
      /grid\s+grid-cols-1\s+sm:grid-cols-2/,
      "Grid must use grid-cols-1 on mobile viewports for vertical stacking"
    );
    const d2dIdx = checkoutModalContent.indexOf('id="shipping-option-door-to-door"');
    const fobIdx = checkoutModalContent.indexOf('id="shipping-option-fob"');
    assert.ok(d2dIdx < fobIdx, "On mobile vertical stack, DOOR TO DOOR appears first (top), FOB appears second (bottom)");
  });

  it("11. No horizontal overflow: min-w-0, w-full, and shrink-0 constraints on cards and badges", () => {
    assert.match(
      checkoutModalContent,
      /gap-3\s+min-w-0/,
      "Container must have min-w-0 to prevent flex/grid blowout"
    );
    assert.match(
      checkoutModalContent,
      /id="shipping-option-door-to-door"[\s\S]*?w-full\s+min-w-0\s+h-full/,
      "DOOR TO DOOR card button must have w-full, min-w-0, and h-full"
    );
    assert.match(
      checkoutModalContent,
      /id="shipping-option-fob"[\s\S]*?w-full\s+min-w-0\s+h-full/,
      "FOB card button must have w-full, min-w-0, and h-full"
    );
    assert.match(
      checkoutModalContent,
      /Rate missing[\s\S]*?shrink-0/,
      "Rate missing badge must have shrink-0"
    );
  });

  it("12. Modal scrolling and Confirm Order button remain accessible", () => {
    assert.match(
      checkoutModalContent,
      /flex-1\s+min-h-0\s+overflow-y-auto/,
      "Modal body must have overflow-y-auto and flex-1 for independent internal scrolling"
    );
    assert.match(
      checkoutModalContent,
      /Proforma Invoice generated after order confirmation\./,
      "Pinned footer must display Proforma Invoice notice"
    );
    assert.match(
      checkoutModalContent,
      /<button[\s\S]*?type="submit"[\s\S]*?Confirm Order/,
      "Confirm Order button must be present in pinned footer"
    );
  });
});
