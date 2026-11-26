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
      /Delivered to your destination through Aramex or UPS\. Shipping charges are calculated based on the configured shipment weight\./,
      "DOOR TO DOOR subtitle must explain combined Aramex or UPS weight-based delivery"
    );
    assert.ok(
      !checkoutModalContent.includes("DISCUSS DIRECTLY"),
      "DISCUSS DIRECTLY must be relabelled to FOB"
    );
    assert.ok(
      !checkoutModalContent.includes('id="shipping-option-aramex"'),
      "Separate ARAMEX card id must NOT be present in customer-facing CheckoutModal"
    );
  });

  it("4. Backend WeightBasedShippingService exposes two customer-facing options (door_to_door & fob)", () => {
    assert.match(
      shippingServiceContent,
      /door_to_door/,
      "Shipping service quote summary must expose door_to_door"
    );
    assert.match(
      shippingServiceContent,
      /fob\?:\s*WeightBasedModeOption/,
      "Shipping service quote summary must expose fob"
    );
  });

  it("5. Checkout initializes shipping mode from preferred/draft state and highlights FOB when selected", () => {
    assert.match(
      checkoutModalContent,
      /getCheckoutDraft\(\)\?\.shippingMode\s*\?\?\s*getPreferredShippingMode\(\)/,
      "CheckoutModal must inherit preferred shippingMode from PDP/Cart draft"
    );
    assert.match(
      checkoutModalContent,
      /shippingMode\s*===\s*"fob"\s*\?\s*"border-2\s+border-foreground\s+bg-secondary\/30"/,
      "FOB card must have clear selected styling when shippingMode is fob"
    );
  });

  it("6. Door-to-Door unavailability blocks submission with FOB guidance", () => {
    assert.match(
      checkoutModalContent,
      /if\s*\(\s*shippingMode\s*===\s*"door_to_door"\s*&&\s*!doorToDoorAvailable\s*\)\s*\{[\s\S]*?notifyCheckoutError\(/,
      "Order submission must reject Door-to-Door when weights are missing"
    );
  });

  it("7. Delivery mode titles and zero-charge FOB rules are preserved", () => {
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
      /const\s+selectedCharge\s*=\s*[\s\S]*?shippingMode\s*===\s*"door_to_door"[\s\S]*?doorToDoorShippingCost[\s\S]*?:\s*0;/,
      "FOB must submit zero automatic shipping charge"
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
      "Order details must display weight-based shipping weight when present"
    );
  });

  it("9. FOB freight remains separately arranged: displays 'Freight arranged separately' and does not invent charges", () => {
    assert.match(
      checkoutModalContent,
      /Freight arranged separately/,
      "FOB card must display 'Freight arranged separately'"
    );
    assert.match(
      checkoutModalContent,
      /Product price only; freight arranged separately under agreed FOB workflow\./,
      "Notes must state product price only and separately arranged freight under FOB"
    );
    assert.match(
      checkoutModalContent,
      /INQUIRE/,
      "FOB card must retain INQUIRE WhatsApp link"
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
      /Weight Required[\s\S]*?shrink-0/,
      "Weight Required badge must have shrink-0"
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
