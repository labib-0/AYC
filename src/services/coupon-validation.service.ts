/**
 * Canonical Checkout Coupon Validation Service
 * Ayaan Clothing Storefront & Checkout Architecture
 *
 * Handles validation of promo codes during checkout.
 * - Full-Stack / Production Mode: calls real PostgreSQL-backed Laravel endpoint POST /coupons/validate
 * - Frontend-Only Mode: preserves local mock validation for isolated offline demo/testing
 * - Guarantees ZERO silent fallback to mock data when in production mode
 */

import { apiClient, ApiError } from "@/services/api-client";
import { isFrontendOnly } from "@/lib/frontend-mode";
import { validateCoupon } from "@/lib/coupon";

export interface AppliedCheckoutCoupon {
  code: string;
  discount_type: "percentage" | "flat";
  discount_value: number;
  discount_amount: number;
  formatted_discount?: string;
  discount_label?: string;
  description?: string;
  max_discount?: number | null;
  min_spend?: number;
  validated_subtotal: number;
}

export interface CheckoutCouponValidationSuccess {
  isValid: true;
  coupon: AppliedCheckoutCoupon;
  message?: string;
}

export interface CheckoutCouponValidationFailure {
  isValid: false;
  error: string;
  code?: string;
  status?: number;
}

export type CheckoutCouponValidationResult =
  | CheckoutCouponValidationSuccess
  | CheckoutCouponValidationFailure;

export interface BackendCouponValidateData {
  isValid: boolean;
  code: string;
  discountType?: "percentage" | "flat" | string;
  discount_type?: "percentage" | "flat" | string;
  discountValue?: number;
  discount_value?: number;
  discountAmount?: number;
  discount_amount?: number;
  formattedDiscount?: string;
  discountLabel?: string;
  description?: string;
  min_spend?: number;
  max_discount?: number | null;
}

export class CheckoutCouponValidationService {
  /**
   * Validates a coupon code against the current merchandise subtotal.
   *
   * @param rawCode - The user-entered coupon string
   * @param subtotal - The current merchandise subtotal (positive number)
   * @returns CheckoutCouponValidationResult
   */
  async validate(rawCode: string, subtotal: number): Promise<CheckoutCouponValidationResult> {
    const code = (rawCode || "").trim().toUpperCase();

    if (!code) {
      return {
        isValid: false,
        error: "Please enter a promo code.",
        code: "",
      };
    }

    if (subtotal <= 0) {
      return {
        isValid: false,
        error: "Cart subtotal must be greater than zero to apply a coupon.",
        code,
      };
    }

    // ── 1. Frontend-Only Mode (Local isolated dev / tests) ─────────────────────
    if (isFrontendOnly()) {
      const mockResult = validateCoupon(code, subtotal);
      if (mockResult.isValid) {
        const discType: "percentage" | "flat" =
          mockResult.discountType === "percentage" ? "percentage" : "flat";
        return {
          isValid: true,
          coupon: {
            code: mockResult.code,
            discount_type: discType,
            discount_value: mockResult.discountValue,
            discount_amount: mockResult.discountAmount,
            formatted_discount: mockResult.formattedDiscount,
            discount_label: mockResult.discountLabel,
            description: mockResult.description,
            min_spend: mockResult.coupon.min_spend,
            max_discount: mockResult.coupon.max_discount,
            validated_subtotal: subtotal,
          },
          message: "Promo code applied successfully",
        };
      }
      return {
        isValid: false,
        error: mockResult.error,
        code,
      };
    }

    // ── 2. Production / Full-Stack Mode (Real PostgreSQL via Laravel API) ───────
    try {
      const res = await apiClient.post<{
        success: boolean;
        message?: string;
        data?: BackendCouponValidateData;
      }>("/coupons/validate", {
        code,
        subtotal,
      });

      const data = res?.data || (res as unknown as BackendCouponValidateData);

      if (data && data.isValid) {
        const discountType: "percentage" | "flat" =
          data.discount_type === "percentage" || data.discountType === "percentage"
            ? "percentage"
            : "flat";

        const discountValue = Number(data.discount_value ?? data.discountValue ?? 0);
        const discountAmount = Number(data.discount_amount ?? data.discountAmount ?? 0);
        const minSpend = data.min_spend !== undefined ? Number(data.min_spend) : undefined;
        const maxDiscount =
          data.max_discount !== undefined && data.max_discount !== null
            ? Number(data.max_discount)
            : null;

        return {
          isValid: true,
          coupon: {
            code: data.code || code,
            discount_type: discountType,
            discount_value: discountValue,
            discount_amount: discountAmount,
            formatted_discount: data.formattedDiscount,
            discount_label: data.discountLabel,
            description: data.description,
            min_spend: minSpend,
            max_discount: maxDiscount,
            validated_subtotal: subtotal,
          },
          message: res?.message || "Promo code applied successfully",
        };
      }

      return {
        isValid: false,
        error: res?.message || "Invalid promo code.",
        code,
      };
    } catch (err: unknown) {
      if (err instanceof ApiError) {
        // HTTP 429 Rate Limiting
        if (err.isRateLimited) {
          return {
            isValid: false,
            error: "Too many attempts. Please wait a moment and try again.",
            code,
            status: 429,
          };
        }

        // HTTP 422 Validation Rejection (Backend authoritative reasons)
        if (err.isValidationError) {
          return {
            isValid: false,
            error: err.message || "Invalid promo code.",
            code,
            status: 422,
          };
        }

        // HTTP 500 Server Error
        if (err.isServerError) {
          return {
            isValid: false,
            error: "Unable to validate promo code right now. Please try again later.",
            code,
            status: err.status,
          };
        }

        // Network / Connectivity failure
        if (err.isNetworkError) {
          return {
            isValid: false,
            error: "Network error or server unreachable. Please check your connection and retry.",
            code,
            status: 0,
          };
        }

        return {
          isValid: false,
          error: err.message || "Unable to validate promo code. Please try again.",
          code,
          status: err.status,
        };
      }

      return {
        isValid: false,
        error: (err as Error)?.message || "Unable to validate promo code. Please check your connection and try again.",
        code,
      };
    }
  }
}

export const couponValidationService = new CheckoutCouponValidationService();
