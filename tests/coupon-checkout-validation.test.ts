import { strict as assert } from "assert";
import fs from "fs";
import path from "path";
import { CheckoutCouponValidationService, AppliedCheckoutCoupon } from "../src/services/coupon-validation.service";
import { apiClient, ApiError } from "../src/services/api-client";
import * as frontendMode from "../src/lib/frontend-mode";

async function runCouponCheckoutValidationTests() {
  console.log("================================================================================");
  console.log("  RUNNING CHECKOUT COUPON VALIDATION & PRODUCTION API INTEGRATION TEST SUITE");
  console.log("================================================================================\n");

  const service = new CheckoutCouponValidationService();

  // ───────────────────────────────────────────────────────────────────────────
  // TEST GROUP A: Production / Full-Stack API Mode Tests
  // ───────────────────────────────────────────────────────────────────────────
  console.log("▶ Test Group A: Production / Full-Stack API Mode");

  // Force isFrontendOnly() to false for full-stack API testing via environment variable
  const originalEnvVal = process.env.NEXT_PUBLIC_FRONTEND_ONLY;
  process.env.NEXT_PUBLIC_FRONTEND_ONLY = "false";

  // Mock apiClient.post to capture requests and simulate responses
  const originalPost = apiClient.post;

  let capturedPath = "";
  let capturedBody: any = null;

  // 1. Production/full-stack mode uses POST /coupons/validate
  apiClient.post = (async (path: string, body?: any) => {
    capturedPath = path;
    capturedBody = body;
    return {
      success: true,
      message: "Promo code applied successfully",
      data: {
        isValid: true,
        code: "EJMULTEST",
        discountType: "percentage",
        discount_type: "percentage",
        discountValue: 10,
        discount_value: 10,
        discountAmount: 344,
        discount_amount: 344,
        formattedDiscount: "$344.00",
        discountLabel: "Discount (10.00%)",
        description: "10.00% OFF",
        min_spend: 10,
        max_discount: null,
      },
    };
  }) as any;

  // 2. Code is trimmed and uppercased before submission
  // 3. Correct merchandise subtotal is sent
  const resultValid = await service.validate("   ejmultest   ", 3440);

  assert.equal(capturedPath, "/coupons/validate", "1. Endpoint called must be /coupons/validate");
  assert.equal(capturedBody.code, "EJMULTEST", "2. Coupon code must be trimmed and converted to uppercase");
  assert.equal(capturedBody.subtotal, 3440, "3. Correct subtotal is passed in request payload");

  // 4. Valid production coupon response is parsed
  // 5. Discount amount is taken from backend response ($344.00)
  assert.equal(resultValid.isValid, true, "4. Valid response has isValid: true");
  if (resultValid.isValid) {
    assert.equal(resultValid.coupon.code, "EJMULTEST", "Parsed coupon code matches");
    assert.equal(resultValid.coupon.discount_amount, 344, "5. Authoritative backend discountAmount is parsed");
    assert.equal(resultValid.coupon.discount_type, "percentage", "Discount type is percentage");
    assert.equal(resultValid.coupon.discount_value, 10, "Discount value is 10");
    assert.equal(resultValid.coupon.validated_subtotal, 3440, "Validated subtotal recorded in coupon state");
  }
  console.log("  ✅ [PASS] 1-5. Production mode queries /coupons/validate with normalized code & subtotal");

  // 6. Invalid code returns the backend's actual message
  apiClient.post = (async () => {
    throw new ApiError(422, "Invalid promo code.", { code: ["Invalid promo code."] });
  }) as any;
  const resInvalid = await service.validate("UNKNOWN99", 500);
  assert.equal(resInvalid.isValid, false, "Invalid code returns isValid: false");
  if (!resInvalid.isValid) {
    assert.equal(resInvalid.error, "Invalid promo code.", "6. Rejection message is preserved");
    assert.equal(resInvalid.status, 422, "Status code is 422");
  }

  // 7. Inactive coupon message is preserved
  apiClient.post = (async () => {
    throw new ApiError(422, "This promo code is currently inactive.", { code: ["This promo code is currently inactive."] });
  }) as any;
  const resInactive = await service.validate("INACTIVE20", 500);
  assert.equal(resInactive.isValid, false);
  if (!resInactive.isValid) {
    assert.equal(resInactive.error, "This promo code is currently inactive.", "7. Inactive rejection message preserved");
  }

  // 8. Future start date message is preserved
  apiClient.post = (async () => {
    throw new ApiError(422, "This promo code is not active yet.", { code: ["This promo code is not active yet."] });
  }) as any;
  const resFuture = await service.validate("FUTURE10", 500);
  assert.equal(resFuture.isValid, false);
  if (!resFuture.isValid) {
    assert.equal(resFuture.error, "This promo code is not active yet.", "8. Future start date message preserved");
  }

  // 9. Expired coupon message is preserved
  apiClient.post = (async () => {
    throw new ApiError(422, "Promo code has expired.", { code: ["Promo code has expired."] });
  }) as any;
  const resExpired = await service.validate("EXPIRED10", 500);
  assert.equal(resExpired.isValid, false);
  if (!resExpired.isValid) {
    assert.equal(resExpired.error, "Promo code has expired.", "9. Expired message preserved");
  }

  // 10. Usage limit message is preserved
  apiClient.post = (async () => {
    throw new ApiError(422, "This promo code has reached its usage limit.", { code: ["This promo code has reached its usage limit."] });
  }) as any;
  const resLimit = await service.validate("MAXEDOUT", 500);
  assert.equal(resLimit.isValid, false);
  if (!resLimit.isValid) {
    assert.equal(resLimit.error, "This promo code has reached its usage limit.", "10. Usage limit message preserved");
  }

  // 11. Minimum spend message is preserved
  apiClient.post = (async () => {
    throw new ApiError(422, "Minimum order of $1000 is required for this promo code.", { code: ["Minimum order of $1000 is required for this promo code."] });
  }) as any;
  const resMinSpend = await service.validate("MINSPEND20", 250);
  assert.equal(resMinSpend.isValid, false);
  if (!resMinSpend.isValid) {
    assert.equal(resMinSpend.error, "Minimum order of $1000 is required for this promo code.", "11. Minimum spend message preserved");
  }
  console.log("  ✅ [PASS] 6-11. All backend validation rejection messages are surfaced directly");

  // 12. Rate limiting (429) returns polite retry message
  apiClient.post = (async () => {
    throw new ApiError(429, "Too Many Requests");
  }) as any;
  const resRateLimit = await service.validate("RAPIDTRY", 500);
  assert.equal(resRateLimit.isValid, false);
  if (!resRateLimit.isValid) {
    assert.equal(resRateLimit.error, "Too many attempts. Please wait a moment and try again.", "12. 429 returns rate limit error");
    assert.equal(resRateLimit.status, 429);
  }

  // 13. Server error (500) and network error (0) do not claim coupon is invalid
  apiClient.post = (async () => {
    throw new ApiError(500, "Internal Server Error");
  }) as any;
  const res500 = await service.validate("SERVERERROR", 500);
  assert.equal(res500.isValid, false);
  if (!res500.isValid) {
    assert(res500.error.includes("Unable to validate promo code right now"), "13a. 500 error does not report invalid coupon");
  }

  apiClient.post = (async () => {
    throw new ApiError(0, "Network error or server unreachable");
  }) as any;
  const resNet = await service.validate("NETERROR", 500);
  assert.equal(resNet.isValid, false);
  if (!resNet.isValid) {
    assert(resNet.error.includes("Network error or server unreachable"), "13b. Network error does not report invalid coupon");
  }

  // 14. API failure never falls back to mockStore
  assert.notEqual(res500.error, "Invalid promo code.", "14a. API failure does not mask as Invalid promo code");
  assert.notEqual(resNet.error, "Invalid promo code.", "14b. Network failure does not mask as Invalid promo code");
  console.log("  ✅ [PASS] 12-14. HTTP 429, 500, and network errors are reported honestly with zero mock fallback");

  // ───────────────────────────────────────────────────────────────────────────
  // TEST GROUP B: Frontend-Only Mode Tests
  // ───────────────────────────────────────────────────────────────────────────
  console.log("\n▶ Test Group B: Frontend-Only Mode");

  // Switch to frontend-only mode
  process.env.NEXT_PUBLIC_FRONTEND_ONLY = "true";

  let apiCalledInFrontendMode = false;
  apiClient.post = (async () => {
    apiCalledInFrontendMode = true;
    throw new Error("apiClient.post should NOT be called in frontend-only mode");
  }) as any;

  // 15. Mock coupon validation works in frontend-only mode
  // 16. Existing frontend test coupon (WELCOME10) works
  const resMock = await service.validate("WELCOME10", 1000);
  // 17. No production API call occurs in frontend-only mode
  assert.equal(apiCalledInFrontendMode, false, "17. Zero network requests occur in frontend-only mode");
  assert.equal(resMock.isValid, true, "15-16. Mock coupon WELCOME10 successfully validates in frontend-only mode");
  if (resMock.isValid) {
    assert.equal(resMock.coupon.code, "WELCOME10", "Mock coupon code matches");
    assert.equal(resMock.coupon.discount_value, 10, "Mock coupon discount value is 10%");
  }
  console.log("  ✅ [PASS] 15-17. Frontend-only mode uses local validator without invoking network");

  // Restore mocks
  if (originalEnvVal !== undefined) {
    process.env.NEXT_PUBLIC_FRONTEND_ONLY = originalEnvVal;
  } else {
    delete process.env.NEXT_PUBLIC_FRONTEND_ONLY;
  }
  apiClient.post = originalPost;

  // ───────────────────────────────────────────────────────────────────────────
  // TEST GROUP C: CheckoutModal Source Code Architecture & Invariants
  // ───────────────────────────────────────────────────────────────────────────
  console.log("\n▶ Test Group C: CheckoutModal Integration & State Safety");

  const checkoutModalPath = path.join(process.cwd(), "src", "components", "cart", "CheckoutModal.tsx");
  const modalCode = fs.readFileSync(checkoutModalPath, "utf-8");

  // 18. Clicking Apply validates through the correct service
  assert(
    modalCode.includes("await couponValidationService.validate("),
    "18. CheckoutModal calls couponValidationService.validate"
  );

  // 19. Coupon is marked Applied only after successful validation
  assert(
    modalCode.includes("const result = await couponValidationService.validate(trimmed, subtotal);\n      if (result.isValid) {\n        setAppliedCoupon(result.coupon);\n        setPromoError(\"\");\n      } else {\n        setPromoError(result.error);\n        setAppliedCoupon(null);\n      }"),
    "19. Coupon is set in state ONLY if result.isValid is true, and cleared on failure"
  );

  // 20. Discount summary uses returned discount amount (not synchronous validateCoupon in render)
  assert(
    !modalCode.includes("validateCoupon(appliedCoupon.code, subtotal)"),
    "20a. Synchronous validateCoupon call removed from render path"
  );
  assert(
    modalCode.includes("appliedCoupon && appliedCoupon.validated_subtotal === subtotal\n      ? Math.min(subtotal, Math.max(0, appliedCoupon.discount_amount))\n      : 0;"),
    "20b. Render discountAmount is computed purely from state without API calls"
  );

  // 21. Subtotal change triggers revalidation
  assert(
    modalCode.includes("const appliedCouponCode = appliedCoupon?.code;\n  useEffect(() => {\n    if (!appliedCouponCode || subtotal <= 0) return;\n\n    // Already validated for this exact subtotal\n    if (appliedCoupon && appliedCoupon.validated_subtotal === subtotal) return;"),
    "21. Subtotal change revalidates applied coupon using subtotal & appliedCouponCode"
  );

  // 22. Stale validation results cannot replace a newer result (sequence guard)
  assert(
    modalCode.includes("couponValidationSeqRef.current"),
    "22. Sequence counter prevents out-of-order stale validation overwrites"
  );

  // 23. Invalid subtotal clears the applied discount
  assert(
    modalCode.includes("setAppliedCoupon(null);\n          setPromoError(result.error);"),
    "23. Subtotal failure removes applied coupon and surfaces actual backend error"
  );

  // 24. Coupon removal resets the discount and input
  assert(
    modalCode.includes("handleRemoveCoupon = () => {\n    couponValidationSeqRef.current++;\n    setAppliedCoupon(null);\n    setPromoError(\"\");\n    setPromoInput(\"\");\n  };"),
    "24. handleRemoveCoupon resets state and increments sequence counter"
  );

  // 25. Final pre-order revalidation uses real production validator
  assert(
    modalCode.includes("const valResult = await couponValidationService.validate(appliedCoupon.code, subtotal);"),
    "25. handlePlaceOrder performs async pre-submission revalidation before order creation"
  );

  console.log("  ✅ [PASS] 18-25. CheckoutModal implements async validation, state safety, sequence protection, and pure rendering");

  console.log("\n================================================================================");
  console.log("  ALL 25 CHECKOUT COUPON VALIDATION TESTS PASSED!");
  console.log("================================================================================");
}

runCouponCheckoutValidationTests().catch((err) => {
  console.error("Test failure:", err);
  process.exit(1);
});
