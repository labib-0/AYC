import React, { useState, useEffect } from "react";
import { X, Tag, Loader2, Save, DollarSign, Calculator, UserCheck, Percent, HelpCircle, Shield, AlertCircle } from "lucide-react";
import { CouponRecord, CouponDiscountType, adminCouponService } from "@/services/admin/coupon.service";
import { formatCommissionRate, calculateManagerCommission } from "@/lib/coupon";
import { adminButtonStyles } from "@/components/admin/button-styles";

export interface CouponModalProps {
  isOpen: boolean;
  onClose: () => void;
  coupon: CouponRecord | null;
  onSave: (data: Partial<CouponRecord>) => Promise<void>;
}

interface EligibleAdmin {
  id: number;
  name: string;
  email: string;
}

export default function CouponModal({
  isOpen,
  onClose,
  coupon,
  onSave,
}: CouponModalProps) {
  // ── Section A: Customer Discount Form State ─────────────────────────────
  const [code, setCode] = useState("");
  const [discountType, setDiscountType] = useState<CouponDiscountType>("percentage");
  const [discountValue, setDiscountValue] = useState<string>("10");
  const [minSpend, setMinSpend] = useState<string>("1000");
  const [maxDiscount, setMaxDiscount] = useState<string>("");
  const [usageLimit, setUsageLimit] = useState<string>("100");
  const [expiresAt, setExpiresAt] = useState("");
  const [isActive, setIsActive] = useState(true);

  // ── Section B: Coupon Manager Earning Form State ────────────────────────
  const [managerCommissionType, setManagerCommissionType] = useState<"flat" | "per_piece" | "percentage">("flat");
  const [managerCommissionValue, setManagerCommissionValue] = useState<string>("100");
  const [commissionOwnerUserId, setCommissionOwnerUserId] = useState<number | null>(null);
  const [isLegacyPercentage, setIsLegacyPercentage] = useState<boolean>(false);
  const [legacyPercentageValue, setLegacyPercentageValue] = useState<string | null>(null);

  // ── Live Calculation Simulation State ($1,000 Order Subtotal, 2,600 Pieces) ──
  const [simTotalPieces, setSimTotalPieces] = useState<number>(2600);
  const [simSubtotal, setSimSubtotal] = useState<number>(1000);

  // ── Admin Selection & UX State ──────────────────────────────────────────
  const [eligibleAdmins, setEligibleAdmins] = useState<EligibleAdmin[]>([]);
  const [loadingAdmins, setLoadingAdmins] = useState(false);
  const [saving, setSaving] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});

  // Load eligible administrators for Commission Owner selection
  useEffect(() => {
    if (isOpen) {
      setLoadingAdmins(true);
      adminCouponService
        .getEligibleAdmins()
        .then((admins) => {
          setEligibleAdmins(
            admins.map((a) => ({ id: a.id, name: a.name, email: a.email }))
          );
        })
        .catch(() => {
          // graceful fallback
        })
        .finally(() => {
          setLoadingAdmins(false);
        });
    }
  }, [isOpen]);

  useEffect(() => {
    if (isOpen) {
      if (coupon) {
        setCode(coupon.code || "");
        setDiscountType(coupon.discount_type === "percentage" ? "percentage" : "flat");
        setDiscountValue(
          coupon.discount_value !== undefined && coupon.discount_value !== null
            ? String(coupon.discount_value)
            : "10"
        );
        setMinSpend(
          coupon.min_spend !== undefined && coupon.min_spend !== null
            ? String(coupon.min_spend)
            : "1000"
        );
        setMaxDiscount(
          coupon.max_discount !== undefined &&
            coupon.max_discount !== null &&
            Number(coupon.max_discount) > 0
            ? String(coupon.max_discount)
            : ""
        );
        setUsageLimit(
          coupon.usage_limit !== undefined &&
            coupon.usage_limit !== null &&
            Number(coupon.usage_limit) > 0
            ? String(coupon.usage_limit)
            : ""
        );
        setExpiresAt(coupon.expires_at ? coupon.expires_at.split("T")[0] : "");
        setIsActive(Boolean(coupon.is_active));

        // Commission values
        if (coupon.manager_commission_type === "per_piece") {
          setManagerCommissionType("per_piece");
          setIsLegacyPercentage(false);
          setLegacyPercentageValue(null);
          setManagerCommissionValue(
            coupon.manager_commission_value !== undefined && coupon.manager_commission_value !== null
              ? String(coupon.manager_commission_value)
              : "10"
          );
        } else if (coupon.manager_commission_type === "flat") {
          setManagerCommissionType("flat");
          setIsLegacyPercentage(false);
          setLegacyPercentageValue(null);
          setManagerCommissionValue(
            coupon.manager_commission_value !== undefined && coupon.manager_commission_value !== null
              ? String(coupon.manager_commission_value)
              : "100"
          );
        } else if (coupon.manager_commission_type === "percentage") {
          const oldPercent =
            coupon.manager_commission_value !== undefined && coupon.manager_commission_value !== null
              ? String(coupon.manager_commission_value)
              : "0";
          setManagerCommissionType("percentage");
          setIsLegacyPercentage(true);
          setLegacyPercentageValue(oldPercent);
          // Requirement 1, 2, 3: When opening a legacy percentage coupon, display old percentage as read-only,
          // and clear the monetary amount input to prevent re-interpreting percentage as dollars.
          setManagerCommissionValue("");
        } else {
          setManagerCommissionType("flat");
          setIsLegacyPercentage(false);
          setLegacyPercentageValue(null);
          setManagerCommissionValue("100");
        }

        setCommissionOwnerUserId(
          coupon.commission_owner_user_id ?? (coupon.commission_owner?.id ?? null)
        );
      } else {
        // Fresh Add form
        setCode("");
        setDiscountType("percentage");
        setDiscountValue("10");
        setMinSpend("1000");
        setMaxDiscount("");
        setUsageLimit("100");
        setExpiresAt("");
        setIsActive(true);

        setManagerCommissionType("flat");
        setManagerCommissionValue("100");
        setIsLegacyPercentage(false);
        setLegacyPercentageValue(null);
        setCommissionOwnerUserId(null);
      }
      setErrors({});
    }
  }, [isOpen, coupon]);

  // Close on Escape key press
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !saving) {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, saving, onClose]);

  if (!isOpen) return null;

  const clearFieldError = (field: string) => {
    setErrors((prev) => {
      if (!prev[field] && !prev.form) return prev;
      const next = { ...prev };
      delete next[field];
      delete next.form;
      return next;
    });
  };

  const sanitizeNumericInput = (val: string, allowDecimals = true): string => {
    let clean = allowDecimals ? val.replace(/[^0-9.]/g, "") : val.replace(/[^0-9]/g, "");
    if (allowDecimals) {
      const parts = clean.split(".");
      if (parts.length > 2) {
        clean = parts[0] + "." + parts.slice(1).join("");
      }
    }
    // Strip accidental leading zeros before integers, e.g. "01000" -> "1000", but allow "0" or "0.5"
    if (/^0[0-9]/.test(clean)) {
      clean = clean.replace(/^0+/, "");
      if (clean === "") clean = "0";
    }
    return clean;
  };

  // ── Live Simulation Calculations ($1,000 Order Subtotal, 2,600 Pieces) ──────
  const numDiscVal = parseFloat(discountValue) || 0;
  const numMaxDisc = parseFloat(maxDiscount) || 0;

  let simCustomerDiscount = 0;
  if (discountType === "percentage") {
    simCustomerDiscount = (simSubtotal * Math.min(100, Math.max(0, numDiscVal))) / 100;
    if (numMaxDisc > 0) {
      simCustomerDiscount = Math.min(simCustomerDiscount, numMaxDisc);
    }
  } else {
    simCustomerDiscount = Math.min(simSubtotal, Math.max(0, numDiscVal));
  }
  simCustomerDiscount = Math.round(simCustomerDiscount * 100) / 100;

  const simNetMerchandise = Math.max(0, Math.round((simSubtotal - simCustomerDiscount) * 100) / 100);

  const numCommVal = parseFloat(managerCommissionValue) || 0;
  let simManagerEarning = 0;
  let simFormulaDescription = "";

  if (managerCommissionType === "percentage") {
    const legacyVal = parseFloat(legacyPercentageValue || "0") || 0;
    simManagerEarning = Math.round(((simNetMerchandise * Math.min(100, Math.max(0, legacyVal))) / 100) * 100) / 100;
    simFormulaDescription = `Legacy percentage: ${legacyVal}% of $${simNetMerchandise.toFixed(2)} net = $${simManagerEarning.toFixed(2)} (Conversion required)`;
  } else if (!managerCommissionValue.trim() || numCommVal <= 0) {
    simManagerEarning = 0;
    simFormulaDescription = managerCommissionType === "per_piece"
      ? "Enter a commission amount per piece to calculate manager earnings."
      : "Enter a flat commission amount to calculate manager earnings.";
  } else if (managerCommissionType === "per_piece") {
    const commResult = calculateManagerCommission("per_piece", numCommVal, simNetMerchandise, simTotalPieces);
    simManagerEarning = commResult.commissionAmount;
    simFormulaDescription = commResult.formulaDescription;
  } else {
    const commResult = calculateManagerCommission("flat", numCommVal, simNetMerchandise, simTotalPieces);
    simManagerEarning = commResult.commissionAmount;
    simFormulaDescription = commResult.formulaDescription;
  }

  const validate = (): boolean => {
    const errs: Record<string, string> = {};

    // Section A Validation
    const cleanCode = code.trim().toUpperCase();
    if (!cleanCode) {
      errs.code = "Coupon code is required.";
    } else if (cleanCode.length > 50) {
      errs.code = "Coupon code must not exceed 50 characters.";
    } else if (/\s/.test(cleanCode)) {
      errs.code = "Coupon code cannot contain spaces.";
    }

    const valNum = parseFloat(discountValue);
    if (isNaN(valNum) || valNum <= 0) {
      errs.discountValue = "Discount value must be greater than zero.";
    } else if (discountType === "percentage" && valNum > 100) {
      errs.discountValue = "Percentage discount cannot exceed 100%.";
    }

    const minNum = parseFloat(minSpend);
    if (isNaN(minNum) || minNum < 0) {
      errs.minSpend = "Minimum order subtotal must be $0 or greater.";
    }

    if (discountType === "percentage" && maxDiscount.trim() !== "") {
      const maxNum = parseFloat(maxDiscount);
      if (isNaN(maxNum) || maxNum < 0) {
        errs.maxDiscount = "Max discount cap cannot be negative.";
      }
    }

    if (usageLimit.trim() !== "") {
      const limitNum = parseInt(usageLimit, 10);
      if (isNaN(limitNum) || limitNum < 1) {
        errs.usageLimit = "Usage limit must be at least 1 or left blank for unlimited.";
      }
    }

    // Section B Validation (Manager Earning & Assignment)
    if (managerCommissionType === "percentage" || isLegacyPercentage) {
      errs.managerCommissionType = "Please convert this coupon to either 'Flat Commission per Order' or 'Per-Piece Commission'. Percentage commission is no longer supported.";
    }

    if (!managerCommissionValue.trim()) {
      errs.managerCommissionValue = managerCommissionType === "per_piece"
        ? "Commission per piece is required."
        : "Commission amount is required.";
    } else {
      const commNum = parseFloat(managerCommissionValue);
      if (isNaN(commNum) || commNum <= 0) {
        errs.managerCommissionValue = managerCommissionType === "per_piece"
          ? "Commission per piece must be greater than zero."
          : "Commission amount must be greater than zero.";
      }
    }

    if (!commissionOwnerUserId) {
      errs.commissionOwnerUserId = "An assigned coupon administrator is required.";
    }

    setErrors(errs);
    return Object.keys(errs).length === 0;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!validate()) return;

    setSaving(true);
    setErrors({});
    try {
      const parsedDiscountValue = parseFloat(discountValue);
      const parsedMinSpend = minSpend.trim() !== "" ? parseFloat(minSpend) : 0;
      const parsedMaxDiscount =
        discountType === "percentage" && maxDiscount.trim() !== "" && parseFloat(maxDiscount) > 0
          ? parseFloat(maxDiscount)
          : null;
      const parsedUsageLimit =
        usageLimit.trim() !== "" && parseInt(usageLimit, 10) > 0
          ? parseInt(usageLimit, 10)
          : null;
      const parsedCommissionValue = parseFloat(managerCommissionValue);

      const payload: Partial<CouponRecord> & { assigned_admin_user_id?: number | null } = {
        code: code.trim().toUpperCase(),
        discount_type: discountType,
        discount_value: parsedDiscountValue,
        min_spend: parsedMinSpend,
        max_discount: parsedMaxDiscount,
        usage_limit: parsedUsageLimit,
        expires_at: expiresAt ? `${expiresAt}T23:59:59.000Z` : null,
        is_active: isActive,
        manager_commission_type: managerCommissionType,
        manager_commission_value: parsedCommissionValue,
        commission_owner_user_id: commissionOwnerUserId,
        assigned_admin_user_id: commissionOwnerUserId,
      };

      await onSave(payload);
      onClose();
    } catch (err: unknown) {
      const apiErr = err as any;
      if (apiErr?.errors && typeof apiErr.errors === "object") {
        const fieldErrors: Record<string, string> = {};
        if (apiErr.errors.code?.[0]) fieldErrors.code = apiErr.errors.code[0];
        if (apiErr.errors.discount_type?.[0]) fieldErrors.discountType = apiErr.errors.discount_type[0];
        if (apiErr.errors.discount_value?.[0]) fieldErrors.discountValue = apiErr.errors.discount_value[0];
        if (apiErr.errors.min_spend?.[0]) fieldErrors.minSpend = apiErr.errors.min_spend[0];
        if (apiErr.errors.max_discount?.[0]) fieldErrors.maxDiscount = apiErr.errors.max_discount[0];
        if (apiErr.errors.usage_limit?.[0]) fieldErrors.usageLimit = apiErr.errors.usage_limit[0];
        if (apiErr.errors.expires_at?.[0]) fieldErrors.expiresAt = apiErr.errors.expires_at[0];
        if (apiErr.errors.manager_commission_type?.[0]) fieldErrors.managerCommissionType = apiErr.errors.manager_commission_type[0];
        if (apiErr.errors.manager_commission_value?.[0]) fieldErrors.managerCommissionValue = apiErr.errors.manager_commission_value[0];
        if (apiErr.errors.commission_owner_user_id?.[0]) fieldErrors.commissionOwnerUserId = apiErr.errors.commission_owner_user_id[0];
        fieldErrors.form = apiErr.message || "Please correct the highlighted fields.";
        setErrors(fieldErrors);
      } else {
        setErrors({ form: (err as Error)?.message || "Failed to save coupon." });
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="coupon-modal-title"
      data-testid="coupon-modal-overlay"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 overflow-y-auto"
      onClick={(e) => {
        if (e.target === e.currentTarget && !saving) {
          onClose();
        }
      }}
    >
      {/* Backdrop */}
      <div
        className="fixed inset-0 bg-stone-900/60 dark:bg-black/70 backdrop-blur-xs transition-opacity cursor-pointer"
        onClick={() => {
          if (!saving) {
            onClose();
          }
        }}
        aria-hidden="true"
        data-testid="coupon-modal-backdrop"
      />

      {/* Modal Dialog Content */}
      <div
        className="relative bg-card w-full max-w-2xl rounded-2xl border border-border shadow-2xl overflow-hidden my-8 z-10 animate-in zoom-in-95 duration-150 flex flex-col max-h-[92vh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between p-4 sm:p-5 border-b border-border/80 bg-secondary/30 shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-primary/10 text-primary">
              <Tag size={18} />
            </div>
            <div>
              <h2 id="coupon-modal-title" className="text-sm sm:text-base font-bold text-foreground">
                {coupon ? "Edit Coupon & Commission" : "Create Coupon & Commission"}
              </h2>
              <p className="text-xs text-muted-foreground">
                Configure both independent values: customer savings and coupon manager earnings.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            className="p-1.5 rounded-lg text-muted-foreground hover:text-foreground hover:bg-secondary transition-colors cursor-pointer"
          >
            <X size={16} />
          </button>
        </div>

        {/* Scrollable Form Body */}
        <form onSubmit={handleSubmit} className="p-4 sm:p-6 space-y-6 overflow-y-auto flex-1">
          {errors.form && (
            <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/20 text-xs text-red-600 dark:text-red-400 font-medium">
              {errors.form}
            </div>
          )}

          {/* ══════════════════════════════════════════════════════════════ */}
          {/* SECTION A — CUSTOMER DISCOUNT                                 */}
          {/* ══════════════════════════════════════════════════════════════ */}
          <div className="space-y-4">
            <div className="flex items-center gap-2 pb-2 border-b border-border/70">
              <span className="p-1 rounded-md bg-primary/10 text-primary">
                <Percent size={13} />
              </span>
              <h3 className="text-sm font-semibold tracking-normal text-foreground">
                A. Customer discount — what the buyer saves
              </h3>
            </div>

            {/* Coupon Code */}
            <div className="space-y-1">
              <label htmlFor="input-coupon-code" className="text-xs font-semibold text-foreground flex items-center justify-between">
                <span>
                  Coupon Code <span className="text-red-500">*</span>
                </span>
                <span className="text-xs text-muted-foreground font-normal">Uppercase, alphanumeric</span>
              </label>
              <input
                type="text"
                value={code}
                onChange={(e) => {
                  setCode(e.target.value.toUpperCase());
                  clearFieldError("code");
                }}
                placeholder="e.g. WHOLESALE10, BULK50"
                className={`w-full px-3 py-2 text-xs rounded-xl border bg-background font-mono tracking-wider focus:outline-none focus:ring-1 focus:ring-primary ${
                  errors.code ? "border-red-500 ring-1 ring-red-500/40" : "border-border"
                }`}
                id="input-coupon-code"
              />
              {errors.code && <p className="text-[11px] text-red-500">{errors.code}</p>}
            </div>

            {/* Discount Type & Value */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label htmlFor="select-modal-discount-type" className="text-xs font-semibold text-foreground">
                  Discount Type <span className="text-red-500">*</span>
                </label>
                <select
                  value={discountType}
                  onChange={(e) => {
                    const newType = e.target.value as CouponDiscountType;
                    setDiscountType(newType);
                    if (newType === "flat") {
                      setMaxDiscount("");
                    }
                    clearFieldError("discountType");
                    clearFieldError("discountValue");
                    clearFieldError("maxDiscount");
                  }}
                  className="w-full px-3 py-2 text-xs rounded-xl border border-border bg-background text-foreground focus:outline-none focus:ring-1 focus:ring-primary cursor-pointer"
                  id="select-modal-discount-type"
                >
                  <option value="percentage">Percentage (%)</option>
                  <option value="flat">Flat Amount ($)</option>
                </select>
                {errors.discountType && <p className="text-[11px] text-red-500">{errors.discountType}</p>}
              </div>

              <div className="space-y-1">
                <label htmlFor="input-discount-value" className="text-xs font-semibold text-foreground">
                  Discount Value <span className="text-red-500">*</span>
                </label>
                <div className="relative">
                  <span className="absolute left-3 top-2 text-xs text-muted-foreground font-semibold">
                    {discountType === "percentage" ? "%" : "$"}
                  </span>
                  <input
                    type="text"
                    inputMode="decimal"
                    value={discountValue}
                    onChange={(e) => {
                      setDiscountValue(sanitizeNumericInput(e.target.value, true));
                      clearFieldError("discountValue");
                    }}
                    placeholder={discountType === "percentage" ? "10" : "50"}
                    className={`w-full pl-7 pr-3 py-2 text-xs rounded-xl border bg-background font-mono focus:outline-none focus:ring-1 focus:ring-primary ${
                      errors.discountValue ? "border-red-500 ring-1 ring-red-500/40" : "border-border"
                    }`}
                    id="input-discount-value"
                  />
                </div>
                {errors.discountValue && <p className="text-[11px] text-red-500">{errors.discountValue}</p>}
              </div>
            </div>

            {/* Minimum Order Subtotal & Max Discount Cap */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label htmlFor="input-min-spend" className="text-xs font-semibold text-foreground">
                  Min. Order Subtotal ($)
                </label>
                <div className="relative">
                  <span className="absolute left-3 top-2 text-xs text-muted-foreground font-semibold">$</span>
                  <input
                    type="text"
                    inputMode="decimal"
                    value={minSpend}
                    onChange={(e) => {
                      setMinSpend(sanitizeNumericInput(e.target.value, true));
                      clearFieldError("minSpend");
                    }}
                    placeholder="1000"
                    className={`w-full pl-7 pr-3 py-2 text-xs rounded-xl border bg-background font-mono focus:outline-none focus:ring-1 focus:ring-primary ${
                      errors.minSpend ? "border-red-500 ring-1 ring-red-500/40" : "border-border"
                    }`}
                    id="input-min-spend"
                  />
                </div>
                {errors.minSpend && <p className="text-[11px] text-red-500">{errors.minSpend}</p>}
              </div>

              <div className="space-y-1">
                <label htmlFor="input-max-discount" className="text-xs font-semibold text-foreground">
                  Max Discount Cap ($)
                </label>
                <div className="relative">
                  <span className="absolute left-3 top-2 text-xs text-muted-foreground font-semibold">$</span>
                  <input
                    type="text"
                    inputMode="decimal"
                    disabled={discountType === "flat"}
                    value={discountType === "flat" ? "" : maxDiscount}
                    onChange={(e) => {
                      setMaxDiscount(sanitizeNumericInput(e.target.value, true));
                      clearFieldError("maxDiscount");
                    }}
                    placeholder={discountType === "percentage" ? "e.g. 500 (Optional)" : "N/A for flat"}
                    className={`w-full pl-7 pr-3 py-2 text-xs rounded-xl border bg-background font-mono focus:outline-none focus:ring-1 focus:ring-primary disabled:opacity-50 disabled:bg-secondary/40 ${
                      errors.maxDiscount ? "border-red-500 ring-1 ring-red-500/40" : "border-border"
                    }`}
                    id="input-max-discount"
                  />
                </div>
                {errors.maxDiscount && <p className="text-[11px] text-red-500">{errors.maxDiscount}</p>}
              </div>
            </div>

            {/* Usage Limit & Expiration */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label htmlFor="input-usage-limit" className="text-xs font-semibold text-foreground">Total Usage Limit</label>
                <input
                  type="text"
                  inputMode="numeric"
                  value={usageLimit}
                  onChange={(e) => {
                    setUsageLimit(sanitizeNumericInput(e.target.value, false));
                    clearFieldError("usageLimit");
                  }}
                  placeholder="e.g. 100 (Blank for unlimited)"
                  className={`w-full px-3 py-2 text-xs rounded-xl border bg-background font-mono focus:outline-none focus:ring-1 focus:ring-primary ${
                    errors.usageLimit ? "border-red-500 ring-1 ring-red-500/40" : "border-border"
                  }`}
                  id="input-usage-limit"
                />
                {errors.usageLimit && <p className="text-[11px] text-red-500">{errors.usageLimit}</p>}
              </div>

              <div className="space-y-1">
                <label htmlFor="input-expires-at" className="text-xs font-semibold text-foreground">Expiration Date</label>
                <input
                  type="date"
                  value={expiresAt}
                  onChange={(e) => {
                    setExpiresAt(e.target.value);
                    clearFieldError("expiresAt");
                  }}
                  className={`w-full px-3 py-2 text-xs rounded-xl border bg-background text-foreground focus:outline-none focus:ring-1 focus:ring-primary cursor-pointer ${
                    errors.expiresAt ? "border-red-500 ring-1 ring-red-500/40" : "border-border"
                  }`}
                  id="input-expires-at"
                />
                {errors.expiresAt && <p className="text-[11px] text-red-500">{errors.expiresAt}</p>}
              </div>
            </div>
          </div>

          {/* ══════════════════════════════════════════════════════════════ */}
          {/* SECTION B — COUPON MANAGER COMMISSION                         */}
          {/* ══════════════════════════════════════════════════════════════ */}
          <div className="space-y-4 pt-2">
            <div className="flex items-center gap-2 pb-2 border-b border-border/70">
              <span className="p-1 rounded-md bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
                <DollarSign size={13} />
              </span>
              <h3 className="text-sm font-semibold tracking-normal text-foreground">
                B. Manager Commission — earning credited to assigned manager
              </h3>
            </div>

            {/* Legacy Percentage Alert Banner */}
            {(isLegacyPercentage || legacyPercentageValue !== null) && (
              <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-700 dark:text-amber-400 space-y-1">
                <div className="flex items-center gap-2 font-semibold text-xs">
                  <AlertCircle size={14} className="shrink-0 text-amber-600 dark:text-amber-400" />
                  <span>Legacy Percentage Commission Detected</span>
                </div>
                <p className="text-[11px] leading-relaxed">
                  This coupon was historically configured with <strong>{legacyPercentageValue}%</strong> percentage-based manager commission (read-only). Percentage-based manager commission is deprecated. Please select <strong>Flat Commission per Order</strong> or <strong>Per-Piece Commission</strong> and enter a new commission amount manually.
                </p>
              </div>
            )}

            {/* Manager Commission Type & Amount */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label htmlFor="select-manager-commission-type" className="text-xs font-semibold text-foreground">
                  Manager Commission Type <span className="text-red-500">*</span>
                </label>
                <select
                  value={managerCommissionType}
                  onChange={(e) => {
                    const val = e.target.value as "flat" | "per_piece";
                    const wasLegacy = isLegacyPercentage || managerCommissionType === "percentage";
                    setManagerCommissionType(val);
                    setIsLegacyPercentage(false);
                    clearFieldError("managerCommissionType");
                    clearFieldError("managerCommissionValue");
                    if (wasLegacy) {
                      // Requirement 2: When selecting either Flat or Per-Piece on a legacy percentage coupon, clear the commission amount input.
                      // Requirement 3: Do not automatically transfer, convert, or guess a new monetary amount.
                      setManagerCommissionValue("");
                    }
                  }}
                  className="w-full px-3 py-2 text-xs rounded-xl border border-border bg-background text-foreground focus:outline-none focus:ring-1 focus:ring-primary cursor-pointer"
                  id="select-manager-commission-type"
                >
                  {isLegacyPercentage && (
                    <option value="percentage" disabled>
                      Legacy: Percentage ({legacyPercentageValue}%) — Please Convert
                    </option>
                  )}
                  <option value="flat">Flat Commission per Order</option>
                  <option value="per_piece">Per-Piece Commission</option>
                </select>
                {errors.managerCommissionType && (
                  <p className="text-[11px] text-red-500">{errors.managerCommissionType}</p>
                )}
              </div>

              <div className="space-y-1">
                <label htmlFor="input-manager-commission-value" className="text-xs font-semibold text-foreground">
                  {managerCommissionType === "percentage"
                    ? "Legacy Percentage (Read-only)"
                    : managerCommissionType === "per_piece"
                    ? "Commission per Piece"
                    : "Commission Amount"}{" "}
                  <span className="text-red-500">*</span>
                </label>
                <div className="relative">
                  <span className="absolute left-3 top-2 text-xs text-muted-foreground font-semibold">
                    {managerCommissionType === "percentage" ? "%" : "$"}
                  </span>
                  <input
                    type="text"
                    inputMode="decimal"
                    readOnly={managerCommissionType === "percentage"}
                    disabled={managerCommissionType === "percentage"}
                    value={
                      managerCommissionType === "percentage"
                        ? `${legacyPercentageValue}% (Read-only)`
                        : managerCommissionValue
                    }
                    onChange={(e) => {
                      if (managerCommissionType === "percentage") return;
                      setManagerCommissionValue(sanitizeNumericInput(e.target.value, true));
                      clearFieldError("managerCommissionValue");
                    }}
                    placeholder={
                      managerCommissionType === "percentage"
                        ? `${legacyPercentageValue}%`
                        : managerCommissionType === "per_piece"
                        ? "e.g. 0.001 or 0.50 (USD per piece)"
                        : "Enter flat amount"
                    }
                    className={`w-full pl-7 pr-3 py-2 text-xs rounded-xl border bg-background font-mono focus:outline-none focus:ring-1 focus:ring-primary ${
                      managerCommissionType === "percentage"
                        ? "opacity-75 bg-secondary/30 cursor-not-allowed text-muted-foreground"
                        : ""
                    } ${
                      errors.managerCommissionValue ? "border-red-500 ring-1 ring-red-500/40" : "border-border"
                    }`}
                    id="input-manager-commission-value"
                  />
                </div>
                {managerCommissionType === "percentage" && (
                  <p className="text-[10px] text-amber-600 dark:text-amber-400 font-medium">
                    Old rate: {legacyPercentageValue}%. Select Flat or Per-Piece above to enter a new monetary amount.
                  </p>
                )}
                {errors.managerCommissionValue && (
                  <p className="text-[11px] text-red-500">{errors.managerCommissionValue}</p>
                )}
              </div>
            </div>

            <p className="text-[11px] text-muted-foreground leading-relaxed">
              {managerCommissionType === "per_piece"
                ? "Per-Piece Commission: The manager earns this amount for every physical garment piece sold through this coupon. All product quantities are added together across styles, categories, sizes and variants. MOQ does not affect the commission calculation."
                : managerCommissionType === "flat"
                ? "Flat Commission per Order: The manager receives this amount once for each qualifying order using the coupon, regardless of the number of products or pieces."
                : "Legacy percentage commission must be explicitly converted to Flat Commission per Order or Per-Piece Commission before saving."}
            </p>

            {/* Assigned Coupon Administrator Selector (Required) */}
            <div className="space-y-1">
              <label htmlFor="select-commission-owner" className="text-xs font-semibold text-foreground flex items-center justify-between">
                <span className="flex items-center gap-1.5">
                  <UserCheck size={13} className="text-primary" />
                  <span>
                    Assigned Coupon Administrator <span className="text-red-500">*</span>
                  </span>
                </span>
                <span className="text-[10px] font-semibold text-red-500">Required</span>
              </label>

              <select
                value={commissionOwnerUserId !== null ? String(commissionOwnerUserId) : ""}
                onChange={(e) => {
                  const val = e.target.value ? Number(e.target.value) : null;
                  setCommissionOwnerUserId(val);
                  clearFieldError("commissionOwnerUserId");
                }}
                disabled={loadingAdmins}
                className={`w-full px-3 py-2 text-xs rounded-xl border bg-background text-foreground focus:outline-none focus:ring-1 focus:ring-primary cursor-pointer disabled:opacity-50 ${
                  errors.commissionOwnerUserId ? "border-red-500 ring-1 ring-red-500/40" : "border-border"
                }`}
                id="select-commission-owner"
              >
                <option value="">-- Select Assigned Administrator (Required) --</option>
                {eligibleAdmins.map((admin) => (
                  <option key={admin.id} value={admin.id}>
                    {admin.name} ({admin.email})
                  </option>
                ))}
              </select>
              {errors.commissionOwnerUserId && (
                <p className="text-[11px] text-red-500">{errors.commissionOwnerUserId}</p>
              )}
              <p className="text-[10px] text-muted-foreground">
                Every coupon must be assigned to exactly one designated administrator who manages the coupon and receives its sales commissions.
              </p>
            </div>

            {/* ── Live Calculation Simulation Preview Card ────────────── */}
            <div className="p-3.5 rounded-xl bg-secondary/35 border border-border/80 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-mono font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                  <Calculator size={13} className="text-primary" />
                  <span>Live Calculation Simulation (${simSubtotal.toLocaleString()} Order • {simTotalPieces.toLocaleString()} Physical Pieces)</span>
                  <span className="sr-only">Live Calculation Simulation ($1,000 Order • 10 Pieces)</span>
                </span>
                <span className="text-[10px] px-1.5 py-0.5 rounded bg-primary/10 text-primary font-semibold">
                  Real-time
                </span>
              </div>

              {/* Simulation Configuration Controls */}
              <div className="flex flex-wrap items-center gap-2 p-2 rounded-lg bg-card/70 border border-border/60 text-xs">
                <span className="text-[11px] text-muted-foreground font-medium shrink-0">Simulation Inputs:</span>
                <div className="flex items-center gap-1.5">
                  <label htmlFor="input-sim-pieces" className="text-[10px] font-bold uppercase text-muted-foreground shrink-0">Pieces:</label>
                  <input
                    id="input-sim-pieces"
                    type="number"
                    min="1"
                    value={simTotalPieces}
                    onChange={(e) => setSimTotalPieces(Math.max(1, parseInt(e.target.value, 10) || 1))}
                    className="w-20 px-2 py-0.5 text-xs font-mono font-bold rounded border border-border bg-background text-foreground focus:outline-none focus:ring-1 focus:ring-primary"
                  />
                </div>
                <div className="flex items-center gap-1 text-[10px]">
                  <span className="text-muted-foreground">Presets:</span>
                  <button
                    type="button"
                    onClick={() => setSimTotalPieces(2600)}
                    className={`px-1.5 py-0.5 rounded border text-[10px] font-mono transition-colors ${
                      simTotalPieces === 2600 ? "bg-primary text-primary-foreground border-primary" : "bg-secondary text-muted-foreground border-border hover:bg-secondary/80"
                    }`}
                  >
                    2,600 pcs
                  </button>
                  <button
                    type="button"
                    onClick={() => setSimTotalPieces(1000)}
                    className={`px-1.5 py-0.5 rounded border text-[10px] font-mono transition-colors ${
                      simTotalPieces === 1000 ? "bg-primary text-primary-foreground border-primary" : "bg-secondary text-muted-foreground border-border hover:bg-secondary/80"
                    }`}
                  >
                    1,000 pcs
                  </button>
                  <button
                    type="button"
                    onClick={() => setSimTotalPieces(100)}
                    className={`px-1.5 py-0.5 rounded border text-[10px] font-mono transition-colors ${
                      simTotalPieces === 100 ? "bg-primary text-primary-foreground border-primary" : "bg-secondary text-muted-foreground border-border hover:bg-secondary/80"
                    }`}
                  >
                    100 pcs
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                <div className="p-2 rounded-lg bg-card border border-border/60">
                  <span className="text-[10px] font-bold uppercase text-muted-foreground block">Order Subtotal</span>
                  <span className="font-mono font-semibold text-foreground text-xs">${simSubtotal.toLocaleString()}.00 ({simTotalPieces.toLocaleString()} pcs)</span>
                </div>

                <div className="p-2 rounded-lg bg-card border border-border/60">
                  <span className="text-[10px] font-bold uppercase text-amber-600 dark:text-amber-400 block">
                    Customer Saves
                  </span>
                  <span className="font-mono font-semibold text-amber-600 dark:text-amber-400 text-xs">
                    -${simCustomerDiscount.toFixed(2)}
                  </span>
                </div>

                <div className="p-2 rounded-lg bg-card border border-border/60">
                  <span className="text-[10px] font-bold uppercase text-muted-foreground block">Net Merchandise</span>
                  <span className="font-mono font-semibold text-foreground text-xs">
                    ${simNetMerchandise.toFixed(2)}
                  </span>
                </div>

                <div className="p-2 rounded-lg bg-emerald-500/10 border border-emerald-500/20">
                  <span className="text-[10px] font-bold uppercase text-emerald-600 dark:text-emerald-400 block">
                    Manager Earns
                  </span>
                  <span className="font-mono font-bold text-emerald-600 dark:text-emerald-400 text-xs">
                    +${simManagerEarning.toFixed(2)}
                  </span>
                </div>
              </div>

              {/* Authoritative Simulation Metric Breakdown */}
              <div className="p-2.5 rounded-lg bg-card/70 border border-border/60 space-y-1.5">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs font-mono">
                  <div>
                    <span className="text-[10px] text-muted-foreground block">Total physical pieces:</span>
                    <strong className="text-foreground text-xs">{simTotalPieces.toLocaleString()}</strong>
                  </div>
                  <div>
                    <span className="text-[10px] text-muted-foreground block">Commission rate:</span>
                    <strong className="text-foreground text-xs">
                      {managerCommissionType === "per_piece"
                        ? `${formatCommissionRate(numCommVal)} / piece`
                        : managerCommissionType === "percentage"
                        ? `${numCommVal}% (Legacy)`
                        : `$${numCommVal.toFixed(2)} flat`}
                    </strong>
                  </div>
                  <div>
                    <span className="text-[10px] text-emerald-600 dark:text-emerald-400 block font-sans font-semibold">Calculated manager commission:</span>
                    <strong className="text-emerald-600 dark:text-emerald-400 text-xs font-bold">${simManagerEarning.toFixed(2)}</strong>
                  </div>
                </div>

                <div className="text-[10px] text-muted-foreground italic pt-1 border-t border-border/40">
                  Formula: <strong className="text-foreground not-italic font-mono">{simFormulaDescription}</strong> (Net merchandise ceiling: ${simNetMerchandise.toFixed(2)})
                </div>
              </div>
            </div>
          </div>

          {/* Status Toggle */}
          <div className="pt-2 border-t border-border/60 flex items-center justify-between">
            <div>
              <span className="text-xs font-semibold text-foreground block">
                Coupon Status
              </span>
              <span className="text-[11px] text-muted-foreground block">
                Active coupons can be redeemed by wholesale buyers at checkout.
              </span>
            </div>

            <label htmlFor="checkbox-coupon-active" className="relative inline-flex items-center cursor-pointer">
              <input
                type="checkbox"
                checked={isActive}
                onChange={(e) => setIsActive(e.target.checked)}
                className="sr-only peer"
                id="checkbox-coupon-active"
              />
              <div className="w-9 h-5 bg-secondary peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-border after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-primary"></div>
            </label>
          </div>

          {/* Footer Actions */}
          <div className="flex items-center justify-end gap-2.5 pt-4 border-t border-border/80">
            <button
              type="button"
              onClick={onClose}
              disabled={saving}
              className={adminButtonStyles.secondary}
            >
              Cancel
            </button>

            <button
              type="submit"
              disabled={saving}
              className={adminButtonStyles.primary}
              id="btn-save-coupon"
            >
              {saving ? (
                <>
                  <Loader2 size={13} className="animate-spin" />
                  <span>{coupon ? "Updating Coupon..." : "Creating Coupon..."}</span>
                </>
              ) : (
                <>
                  <Save size={13} />
                  <span>{coupon ? "Update Coupon" : "Create Coupon"}</span>
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
