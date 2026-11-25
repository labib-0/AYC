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

  it("2. DOOR TO DOOR and FOB appear ahead of ARAMEX and DISCUSS DIRECTLY", () => {
    const d2dIdx = checkoutModalContent.indexOf('id="shipping-option-door-to-door"');
    const fobIdx = checkoutModalContent.indexOf('id="shipping-option-fob"');
    const aramexIdx = checkoutModalContent.indexOf('id="shipping-option-aramex"');
    const manualIdx = checkoutModalContent.indexOf('id="shipping-option-manual"');
    assert.ok(d2dIdx > -1, "DOOR TO DOOR card id must exist in CheckoutModal");
    assert.ok(fobIdx > d2dIdx, "FOB card must follow DOOR TO DOOR");
    assert.ok(aramexIdx > fobIdx, "ARAMEX card id must exist after FOB");
    assert.ok(manualIdx > aramexIdx, "DISCUSS DIRECTLY card must follow ARAMEX card");
  });

  it("3. DISCUSS DIRECTLY remains selectable alongside DOOR TO DOOR and FOB", () => {
    assert.match(
      checkoutModalContent,
      /DISCUSS DIRECTLY/,
      "Card title must display DISCUSS DIRECTLY"
    );
    assert.match(
      checkoutModalContent,
      /DOOR TO DOOR/,
      "Card title must display DOOR TO DOOR"
    );
    assert.match(
      checkoutModalContent,
      /FOB \(FREE ON BOARD\)/,
      "Card title must display FOB (FREE ON BOARD)"
    );
  });

  it("4. ARAMEX is disabled when aramexEnabled is false: has disabled attribute and Currently Unavailable badge", () => {
    assert.match(
      checkoutModalContent,
      /id="shipping-option-aramex"[\s\S]*?disabled=\{!aramexEnabled\}/,
      "ARAMEX card must have disabled={!aramexEnabled}"
    );
    assert.match(
      checkoutModalContent,
      /Currently Unavailable/,
      "ARAMEX card must display 'Currently Unavailable' badge when disabled"
    );
    assert.match(
      checkoutModalContent,
      /cursor-not-allowed select-none/,
      "ARAMEX card must be visually disabled with cursor-not-allowed and select-none"
    );
  });

  it("5. DOOR TO DOOR is initialized as the default shipping mode and DISCUSS DIRECTLY keeps selected styling", () => {
    assert.match(
      checkoutModalContent,
      /const\s+\[shippingMode,\s*setShippingMode\]\s*=\s*useState<ShippingMode>\("door_to_door"\);/,
      "Default shippingMode state must initialize to 'door_to_door'"
    );
    assert.match(
      checkoutModalContent,
      /shippingMode\s*===\s*"manual"\s*\?\s*"border-2\s+border-foreground\s+bg-secondary\/30"/,
      "DISCUSS DIRECTLY card must have clear selected styling when shippingMode is manual"
    );
  });

  it("6. Clicking unavailable ARAMEX does not change selection", () => {
    assert.match(
      checkoutModalContent,
      /onClick=\{\(\)\s*=>\s*aramexEnabled\s*&&\s*setShippingMode\("aramex"\)\}/,
      "Clicking ARAMEX button must guard against state change when aramexEnabled is false"
    );
    assert.match(
      checkoutModalContent,
      /if\s*\(\s*shippingMode\s*===\s*"aramex"\s*&&\s*!aramexEnabled\s*\)\s*\{[\s\S]*?notifyCheckoutError\(/,
      "Order submission must reject Aramex when aramexEnabled is false"
    );
  });

  it("7. Delivery mode titles and zero-charge FOB / Discuss Directly rules are preserved", () => {
    assert.match(
      checkoutModalContent,
      /shippingMethodTitle\s*=\s*"Discuss Directly — Freight Arranged by Export Team";/,
      "shippingMethodTitle for manual mode must reflect Discuss Directly"
    );
    assert.match(
      checkoutModalContent,
      /carrierTitle\s*=\s*"AYAAN CLOTHING Export Desk";/,
      "carrierTitle for manual mode must reflect AYAAN CLOTHING Export Desk"
    );
    assert.match(
      checkoutModalContent,
      /const\s+selectedCharge\s*=\s*[\s\S]*?shippingMode\s*===\s*"door_to_door"[\s\S]*?doorToDoorShippingCost[\s\S]*?:\s*0;/,
      "FOB and Discuss Directly must submit zero shipping charge"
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

  it("9. Freight remains unconfirmed: displays 'Freight to be confirmed' and does not invent charges", () => {
    assert.match(
      checkoutModalContent,
      /Freight to be confirmed/,
      "DISCUSS DIRECTLY card must display 'Freight to be confirmed'"
    );
    assert.match(
      checkoutModalContent,
      /Freight to be confirmed separately by AYAAN CLOTHING export team\./,
      "Notes must state freight to be confirmed separately by export team"
    );
    assert.match(
      checkoutModalContent,
      /INQUIRE/,
      "DISCUSS DIRECTLY card must have INQUIRE badge"
    );
  });

  it("10. Mobile layout stacks vertically in the correct order (ARAMEX first, DISCUSS DIRECTLY second)", () => {
    // `grid-cols-1` is applied before `sm:grid-cols-2`, meaning single-column mobile stacking is standard
    assert.match(
      checkoutModalContent,
      /grid\s+grid-cols-1\s+sm:grid-cols-2/,
      "Grid must use grid-cols-1 on mobile viewports for vertical stacking"
    );
    const aramexIdx = checkoutModalContent.indexOf('id="shipping-option-aramex"');
    const manualIdx = checkoutModalContent.indexOf('id="shipping-option-manual"');
    assert.ok(aramexIdx < manualIdx, "On mobile vertical stack, ARAMEX appears first (top), DISCUSS DIRECTLY appears second (bottom)");
  });

  it("11. No horizontal overflow: min-w-0, w-full, and shrink-0 constraints on cards and badges", () => {
    assert.match(
      checkoutModalContent,
      /gap-3\s+min-w-0/,
      "Container must have min-w-0 to prevent flex/grid blowout"
    );
    assert.match(
      checkoutModalContent,
      /id="shipping-option-aramex"[\s\S]*?w-full\s+min-w-0\s+h-full/,
      "ARAMEX card button must have w-full, min-w-0, and h-full"
    );
    assert.match(
      checkoutModalContent,
      /id="shipping-option-manual"[\s\S]*?w-full\s+min-w-0\s+h-full/,
      "DISCUSS DIRECTLY card button must have w-full, min-w-0, and h-full"
    );
    assert.match(
      checkoutModalContent,
      /Currently Unavailable[\s\S]*?shrink-0/,
      "Currently Unavailable badge must have shrink-0"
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
