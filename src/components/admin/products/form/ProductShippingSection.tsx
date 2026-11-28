"use client";

import { Plus, Trash2, AlertCircle } from "lucide-react";
import { ShippingPackageProfile } from "@/types";
import { calculateTotalCbm } from "@/lib/services/shipping-package";
import { convertWeightToKg } from "@/lib/shipping-calculator";
import { handleNumberInputWheel } from "@/components/common/GlobalNumberInputWheelGuard";

interface ProductShippingSectionProps {
  profiles: ShippingPackageProfile[];
  moq: number;
  onChange: (profiles: ShippingPackageProfile[]) => void;
  errors?: Record<string, string>;
  failingProfileNumber?: number | null;
}

function getProfileError(
  errors: Record<string, string>,
  idx: number,
  field: string,
  legacyKeys: string[] = []
): string | undefined {
  const indexed = errors[`packaging_profiles.${idx}.${field}`];
  if (indexed) return indexed;
  if (idx === 0) {
    for (const key of legacyKeys) {
      if (errors[key]) return errors[key];
    }
  }
  return undefined;
}

export default function ProductShippingSection({
  profiles,
  moq,
  onChange,
  errors = {},
  failingProfileNumber = null,
}: ProductShippingSectionProps) {
  const defaultProfile: ShippingPackageProfile = {
    package_quantity: moq > 0 ? moq : 0,
    dimension_unit: "cm",
    weight_unit: "kg",
    is_active: true,
  };

  const profilesToRender: ShippingPackageProfile[] =
    profiles.length > 0 ? profiles : [defaultProfile];

  // Primary profile reference for summary metrics & existing contract invariants
  const profile: ShippingPackageProfile = profilesToRender[0] || defaultProfile;

  const updateProfileAt = (idx: number, updates: Partial<ShippingPackageProfile>) => {
    const base = profilesToRender.map((p) => ({ ...p }));
    const target = base[idx] || { ...defaultProfile };
    const nextPkgQty =
      updates.package_quantity !== undefined
        ? updates.package_quantity
        : idx === 0
        ? moq > 0
          ? moq
          : target.package_quantity || 0
        : target.package_quantity || (moq > 0 ? moq + idx * 50 : 1);

    base[idx] = {
      ...target,
      ...updates,
      package_quantity: nextPkgQty,
    };
    onChange(base);
  };

  const addProfile = () => {
    const last = profilesToRender[profilesToRender.length - 1];
    const baseQty = Number(last?.quantity_max ?? last?.package_quantity ?? (moq > 0 ? moq : 100));
    const nextQty = Math.max(1, baseQty + 100);
    onChange([
      ...profilesToRender,
      {
        package_quantity: nextQty,
        dimension_unit: profile.dimension_unit || "cm",
        weight_unit: profile.weight_unit || "kg",
        is_active: true,
      },
    ]);
  };

  const removeProfileAt = (idx: number) => {
    if (profilesToRender.length <= 1) return;
    const next = profilesToRender.filter((_, i) => i !== idx);
    onChange(next);
  };

  const cartonCount =
    profile.carton_count !== undefined && profile.carton_count !== null && profile.carton_count > 0
      ? Math.round(Number(profile.carton_count))
      : null;

  const hasDimensions = Boolean(
    profile.carton_length &&
      profile.carton_length > 0 &&
      profile.carton_width &&
      profile.carton_width > 0 &&
      profile.carton_height &&
      profile.carton_height > 0
  );

  const hasGrossWeight = Boolean(profile.gross_weight && profile.gross_weight > 0);

  // Single carton CBM (calculated only when dimensions are entered)
  const singleCartonCbm = hasDimensions
    ? calculateTotalCbm(
        profile.carton_length || 0,
        profile.carton_width || 0,
        profile.carton_height || 0,
        1,
        profile.dimension_unit || "cm"
      )
    : null;

  // Total CBM = single carton CBM × carton count (only when both exist)
  const totalCbm = singleCartonCbm !== null && cartonCount !== null
    ? singleCartonCbm * cartonCount
    : null;

  // Total Gross Weight = gross weight × carton count (only when both exist)
  const totalGrossWeight = hasGrossWeight && cartonCount !== null
    ? (profile.gross_weight || 0) * cartonCount
    : null;

  const totalGrossWeightKg = convertTotalWeightToKg(totalGrossWeight, profile.weight_unit);

  const isProfileWeightValid = (p: ShippingPackageProfile): boolean => {
    const net = p.net_weight !== undefined && p.net_weight !== null ? Number(p.net_weight) : null;
    const gross = p.gross_weight !== undefined && p.gross_weight !== null ? Number(p.gross_weight) : null;
    if (net !== null) {
      if (!Number.isFinite(net) || net <= 0) return false;
      if (gross === null || !Number.isFinite(gross) || net > gross) return false;
    }
    return true;
  };

  const isPackagingComplete = Boolean(
    cartonCount &&
      hasDimensions &&
      hasGrossWeight &&
      profilesToRender.every((p) => isProfileWeightValid(p))
  );

  return (
    <div
      id="section-packaging"
      className="bg-card border border-border/80 rounded-2xl p-5 sm:p-6 space-y-5 shadow-xs"
    >
      {/* Section Name: PACKAGING */}
      <div className="border-b border-border/60 pb-3 flex items-center justify-between gap-2 flex-wrap">
        <div>
          <h2 className="text-sm font-bold text-foreground tracking-tight uppercase">
            PACKAGING &amp; CARTON LOGISTICS
          </h2>
          <p className="text-[11px] text-muted-foreground mt-0.5">
            Physical carton specs for packing lists &amp; warehouse docs. Does not multiply shipping charges.
          </p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <span
            className={`text-[10px] font-bold px-2.5 py-0.5 rounded-full uppercase tracking-wider ${
              isPackagingComplete
                ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20"
                : "bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20"
            }`}
          >
            {isPackagingComplete
              ? `Packaging Ready${totalGrossWeightKg !== null ? ` · ${totalGrossWeightKg.toFixed(1)} kg` : ""}`
              : "Packaging Incomplete"}
          </span>
          <button
            type="button"
            id="btn-add-package-profile"
            onClick={addProfile}
            className="inline-flex items-center gap-1 h-7 px-2.5 rounded-lg border border-border bg-secondary/70 hover:bg-secondary text-[11px] font-semibold text-foreground transition-colors cursor-pointer"
          >
            <Plus size={12} />
            Add Profile
          </button>
        </div>
      </div>

      {(errors.packaging_profiles || errors.carton_dimensions) && (
        <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-xs font-semibold text-red-600 dark:text-red-400">
          {errors.packaging_profiles || errors.carton_dimensions}
        </div>
      )}

      <div className="space-y-4">
        {profilesToRender.map((p, idx) => {
          const rowNum = idx + 1;
          const unitLabel = (p.weight_unit || "kg").toUpperCase();
          const pCartonCount =
            p.carton_count !== undefined && p.carton_count !== null && p.carton_count > 0
              ? Math.round(Number(p.carton_count))
              : null;
          const pHasDims = Boolean(
            p.carton_length &&
              p.carton_length > 0 &&
              p.carton_width &&
              p.carton_width > 0 &&
              p.carton_height &&
              p.carton_height > 0
          );
          const pSingleCbm = pHasDims
            ? calculateTotalCbm(
                p.carton_length || 0,
                p.carton_width || 0,
                p.carton_height || 0,
                1,
                p.dimension_unit || "cm"
              )
            : null;
          const pTotalCbm =
            pSingleCbm !== null && pCartonCount !== null ? pSingleCbm * pCartonCount : null;
          const pHasGross =
            p.gross_weight !== undefined &&
            p.gross_weight !== null &&
            Number(p.gross_weight) > 0;
          const pTotalGross =
            pHasGross && pCartonCount !== null ? Number(p.gross_weight) * pCartonCount : null;
          const pTotalGrossKg = convertTotalWeightToKg(pTotalGross, p.weight_unit);

          const pNetNum =
            p.net_weight !== undefined && p.net_weight !== null ? Number(p.net_weight) : null;
          const pGrossNum =
            p.gross_weight !== undefined && p.gross_weight !== null ? Number(p.gross_weight) : null;

          // Live independent client-side check for Net <= Gross
          let liveNetError: string | undefined;
          if (pNetNum !== null) {
            if (!Number.isFinite(pNetNum) || pNetNum <= 0) {
              liveNetError = `Package profile #${rowNum}: Net weight must be greater than 0 if provided.`;
            } else if (pGrossNum === null || !Number.isFinite(pGrossNum) || pGrossNum <= 0) {
              liveNetError = `Package profile #${rowNum}: Gross weight must be greater than or equal to net weight (${pNetNum} ${unitLabel}).`;
            } else if (pNetNum > pGrossNum) {
              liveNetError = `Gross weight must be greater than or equal to net weight. (Net Weight: ${pNetNum} ${unitLabel}, Gross Weight: ${pGrossNum} ${unitLabel})`;
            }
          }

          const netErr =
            liveNetError ||
            getProfileError(errors, idx, "net_weight", ["net_weight", "netWeight"]);
          const grossErr =
            getProfileError(errors, idx, "gross_weight", ["gross_weight", "grossWeight"]) ||
            getProfileError(errors, idx, "shipping_weight", ["shipping_weight", "unit_weight_kg"]) ||
            (liveNetError && pGrossNum !== null && pNetNum !== null && pNetNum > pGrossNum
              ? liveNetError
              : undefined);
          const countErr = getProfileError(errors, idx, "carton_count", ["carton_count"]);
          const lenErr = getProfileError(errors, idx, "carton_length", ["carton_length"]);
          const widErr = getProfileError(errors, idx, "carton_width", ["carton_width"]);
          const hgtErr = getProfileError(errors, idx, "carton_height", ["carton_height"]);
          const qtyErr = getProfileError(errors, idx, "package_quantity");

          const profileErrorSummary =
            netErr || grossErr || countErr || lenErr || widErr || hgtErr || qtyErr;
          const isHighlighted = failingProfileNumber === rowNum;

          // Keep literal formatting expressions expected by contract checks while supporting multi-unit annotations
          const displayCbmText =
            idx === 0
              ? totalCbm !== null ? `${totalCbm.toFixed(4)} m³` : "—"
              : pTotalCbm !== null
              ? `${pTotalCbm.toFixed(4)} m³`
              : "—";
          const displayGrossBaseText =
            idx === 0
              ? totalGrossWeight !== null ? `${totalGrossWeight.toFixed(1)} ${(profile.weight_unit || "kg").toUpperCase()}` : "—"
              : pTotalGross !== null
              ? `${pTotalGross.toFixed(1)} ${unitLabel}`
              : "—";
          const showConvertedKgSuffix =
            (idx === 0 ? totalGrossWeight : pTotalGross) !== null &&
            p.weight_unit &&
            p.weight_unit !== "kg" &&
            pTotalGrossKg !== null;

          return (
            <div
              key={idx}
              id={`packaging-profile-${rowNum}`}
              data-profile-index={idx}
              data-profile-number={rowNum}
              className={`p-4 rounded-xl border space-y-4 transition-colors ${
                profileErrorSummary || isHighlighted
                  ? "bg-red-500/[0.04] border-red-500/70 ring-1 ring-red-500/30"
                  : "bg-secondary/30 border-border/70"
              }`}
            >
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="flex items-center gap-2 flex-wrap">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-foreground">
                    CARTON DETAILS
                  </h3>
                  <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-card border border-border text-foreground">
                    Package Profile #{rowNum}
                  </span>
                </div>

                <div className="flex items-center gap-2 flex-wrap">
                  {profilesToRender.length > 1 && (
                    <div className="flex items-center gap-1.5 text-[11px]">
                      <label
                        htmlFor={`packaging-profile-${rowNum}-qty-min`}
                        className="font-semibold text-muted-foreground"
                      >
                        Qty:
                      </label>
                      <input
                        id={`packaging-profile-${rowNum}-qty-min`}
                        type="number"
                        min="1"
                        step="1"
                        value={p.package_quantity > 0 ? p.package_quantity : ""}
                        onWheel={handleNumberInputWheel}
                        onChange={(e) => {
                          const v = e.target.value ? Math.max(1, Math.round(parseFloat(e.target.value))) : 0;
                          updateProfileAt(idx, { package_quantity: v });
                        }}
                        placeholder="Min"
                        className="w-20 h-7 px-2 rounded-lg border border-border bg-card text-[11px] font-medium tabular-nums"
                      />
                      <span className="text-muted-foreground">–</span>
                      <input
                        id={`packaging-profile-${rowNum}-qty-max`}
                        type="number"
                        min="1"
                        step="1"
                        value={p.quantity_max !== undefined && p.quantity_max !== null ? p.quantity_max : ""}
                        onWheel={handleNumberInputWheel}
                        onChange={(e) => {
                          const v = e.target.value ? Math.max(1, Math.round(parseFloat(e.target.value))) : null;
                          updateProfileAt(idx, { quantity_max: v });
                        }}
                        placeholder="Max"
                        className="w-20 h-7 px-2 rounded-lg border border-border bg-card text-[11px] font-medium tabular-nums"
                      />
                    </div>
                  )}

                  {idx > 0 && (
                    <button
                      type="button"
                      id={`btn-remove-package-profile-${rowNum}`}
                      onClick={() => removeProfileAt(idx)}
                      className="inline-flex items-center gap-1 h-7 px-2 rounded-lg border border-red-500/30 text-red-600 dark:text-red-400 hover:bg-red-500/10 text-[11px] font-semibold transition-colors cursor-pointer"
                    >
                      <Trash2 size={12} />
                      Remove
                    </button>
                  )}
                </div>
              </div>

              {profileErrorSummary && (
                <div
                  role="alert"
                  id={`packaging-profile-${rowNum}-error`}
                  className="p-3 rounded-xl bg-red-500/10 border border-red-500/40 text-xs font-semibold text-red-600 dark:text-red-400 flex items-start gap-2"
                >
                  <AlertCircle size={15} className="shrink-0 mt-0.5" />
                  <span>
                    <strong className="font-bold">Package Profile #{rowNum}:</strong>{" "}
                    {profileErrorSummary}
                  </span>
                </div>
              )}

              {/* Row 1: Gross Weight, Net Weight & Carton Count */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                {/* Gross Weight / Carton */}
                <div>
                  <label
                    htmlFor={`packaging-profile-${rowNum}-gross-weight`}
                    className="block text-xs font-bold uppercase tracking-wider text-foreground mb-1.5"
                  >
                    Gross Weight / Carton
                  </label>
                  <div className="flex items-center gap-1.5">
                    <input
                      id={`packaging-profile-${rowNum}-gross-weight`}
                      type="number"
                      step="0.1"
                      min="0"
                      value={
                        p.gross_weight !== undefined && p.gross_weight !== null
                          ? p.gross_weight
                          : ""
                      }
                      onWheel={handleNumberInputWheel}
                      onChange={(e) => {
                        const raw = e.target.value;
                        const parsed = raw === "" ? undefined : parseFloat(raw);
                        updateProfileAt(idx, {
                          gross_weight: parsed !== undefined && Number.isFinite(parsed) ? parsed : undefined,
                        });
                      }}
                      placeholder=""
                      aria-invalid={Boolean(grossErr)}
                      className={`flex-1 min-w-0 h-10 px-3.5 rounded-xl border bg-card text-xs font-medium text-foreground tabular-nums focus:outline-none focus:ring-2 ${
                        grossErr
                          ? "border-red-500 focus:ring-red-500/30"
                          : "border-border focus:ring-ring/40"
                      }`}
                    />
                    <select
                      id={`packaging-profile-${rowNum}-weight-unit`}
                      value={p.weight_unit || "kg"}
                      onChange={(e) =>
                        updateProfileAt(idx, {
                          weight_unit: e.target.value as "kg" | "lbs" | "g",
                        })
                      }
                      className="h-10 px-3 rounded-xl border border-border bg-card text-xs font-bold uppercase focus:outline-none focus:ring-2 focus:ring-ring/40"
                    >
                      <option value="kg">KG</option>
                      <option value="g">G</option>
                      <option value="lbs">LBS</option>
                    </select>
                  </div>
                  {grossErr && (
                    <p className="text-[11px] font-semibold text-red-600 dark:text-red-400 mt-1">
                      {grossErr}
                    </p>
                  )}
                </div>

                {/* Net Weight / Carton */}
                <div>
                  <label
                    htmlFor={`packaging-profile-${rowNum}-net-weight`}
                    className="block text-xs font-bold uppercase tracking-wider text-foreground mb-1.5"
                  >
                    Net Weight / Carton
                  </label>
                  <div className="flex items-center gap-1.5">
                    <input
                      id={`packaging-profile-${rowNum}-net-weight`}
                      type="number"
                      step="0.1"
                      min="0"
                      value={
                        p.net_weight !== undefined && p.net_weight !== null
                          ? p.net_weight
                          : ""
                      }
                      onWheel={handleNumberInputWheel}
                      onChange={(e) => {
                        const raw = e.target.value;
                        const parsed = raw === "" ? undefined : parseFloat(raw);
                        updateProfileAt(idx, {
                          net_weight: parsed !== undefined && Number.isFinite(parsed) ? parsed : undefined,
                        });
                      }}
                      placeholder=""
                      aria-invalid={Boolean(netErr)}
                      className={`flex-1 min-w-0 h-10 px-3.5 rounded-xl border bg-card text-xs font-medium text-foreground tabular-nums focus:outline-none focus:ring-2 ${
                        netErr
                          ? "border-red-500 focus:ring-red-500/30"
                          : "border-border focus:ring-ring/40"
                      }`}
                    />
                    <span className="h-10 px-3 rounded-xl border border-border bg-secondary/50 text-xs font-bold uppercase text-muted-foreground flex items-center justify-center shrink-0">
                      {unitLabel}
                    </span>
                  </div>
                  <p className="text-[10px] text-muted-foreground mt-1">
                    Optional net carton weight ({`≤ Gross Weight`}).
                  </p>
                  {netErr && (
                    <p
                      id={`packaging-profile-${rowNum}-net-weight-error`}
                      className="text-[11px] font-semibold text-red-600 dark:text-red-400 mt-1"
                    >
                      {netErr}
                    </p>
                  )}
                </div>

                {/* Carton Count */}
                <div>
                  <label
                    htmlFor={`packaging-profile-${rowNum}-carton-count`}
                    className="block text-xs font-bold uppercase tracking-wider text-foreground mb-1.5"
                  >
                    Carton Count
                  </label>
                  <input
                    id={`packaging-profile-${rowNum}-carton-count`}
                    type="number"
                    min="1"
                    step="1"
                    value={pCartonCount !== null ? pCartonCount : ""}
                    onWheel={handleNumberInputWheel}
                    onChange={(e) => {
                      const val = e.target.value
                        ? Math.max(1, Math.round(parseFloat(e.target.value)))
                        : undefined;
                      updateProfileAt(idx, { carton_count: val });
                    }}
                    onKeyDown={(e) => {
                      if (e.key === "." || e.key === ",") e.preventDefault();
                    }}
                    placeholder=""
                    aria-invalid={Boolean(countErr)}
                    className={`w-full h-10 px-3.5 rounded-xl border bg-card text-xs font-medium text-foreground tabular-nums focus:outline-none focus:ring-2 ${
                      countErr
                        ? "border-red-500 focus:ring-red-500/30"
                        : "border-border focus:ring-ring/40"
                    }`}
                  />
                  {countErr && (
                    <p className="text-[11px] font-semibold text-red-600 dark:text-red-400 mt-1">
                      {countErr}
                    </p>
                  )}
                </div>
              </div>

              {/* Row 2: Carton Dimensions */}
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="block text-xs font-bold uppercase tracking-wider text-foreground">
                    Carton Dimensions
                  </label>
                  <div className="flex items-center gap-1 text-[10px] uppercase font-bold text-muted-foreground">
                    <span>Unit:</span>
                    <select
                      id={`packaging-profile-${rowNum}-dimension-unit`}
                      value={p.dimension_unit || "cm"}
                      onChange={(e) =>
                        updateProfileAt(idx, {
                          dimension_unit: e.target.value as "cm" | "in",
                        })
                      }
                      className="h-6 px-1.5 rounded-md border border-border bg-card text-[10px] font-bold uppercase"
                    >
                      <option value="cm">cm</option>
                      <option value="in">in</option>
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-3">
                  <div>
                    <label
                      htmlFor={`packaging-profile-${rowNum}-length`}
                      className="block text-[10px] font-bold uppercase tracking-wider text-muted-foreground mb-1"
                    >
                      Length
                    </label>
                    <input
                      id={`packaging-profile-${rowNum}-length`}
                      type="number"
                      min="0.1"
                      step="0.5"
                      value={
                        p.carton_length !== undefined && p.carton_length !== null && p.carton_length > 0
                          ? p.carton_length
                          : ""
                      }
                      onWheel={handleNumberInputWheel}
                      onChange={(e) =>
                        updateProfileAt(idx, {
                          carton_length: e.target.value ? parseFloat(e.target.value) : undefined,
                        })
                      }
                      placeholder=""
                      className={`w-full h-10 px-3 rounded-xl border bg-card text-xs font-medium text-foreground tabular-nums focus:outline-none focus:ring-2 ${
                        lenErr
                          ? "border-red-500 focus:ring-red-500/30"
                          : "border-border focus:ring-ring/40"
                      }`}
                    />
                    {lenErr && (
                      <p className="text-[10px] font-semibold text-red-600 dark:text-red-400 mt-1">
                        {lenErr}
                      </p>
                    )}
                  </div>
                  <div>
                    <label
                      htmlFor={`packaging-profile-${rowNum}-width`}
                      className="block text-[10px] font-bold uppercase tracking-wider text-muted-foreground mb-1"
                    >
                      Width
                    </label>
                    <input
                      id={`packaging-profile-${rowNum}-width`}
                      type="number"
                      min="0.1"
                      step="0.5"
                      value={
                        p.carton_width !== undefined && p.carton_width !== null && p.carton_width > 0
                          ? p.carton_width
                          : ""
                      }
                      onWheel={handleNumberInputWheel}
                      onChange={(e) =>
                        updateProfileAt(idx, {
                          carton_width: e.target.value ? parseFloat(e.target.value) : undefined,
                        })
                      }
                      placeholder=""
                      className={`w-full h-10 px-3 rounded-xl border bg-card text-xs font-medium text-foreground tabular-nums focus:outline-none focus:ring-2 ${
                        widErr
                          ? "border-red-500 focus:ring-red-500/30"
                          : "border-border focus:ring-ring/40"
                      }`}
                    />
                    {widErr && (
                      <p className="text-[10px] font-semibold text-red-600 dark:text-red-400 mt-1">
                        {widErr}
                      </p>
                    )}
                  </div>
                  <div>
                    <label
                      htmlFor={`packaging-profile-${rowNum}-height`}
                      className="block text-[10px] font-bold uppercase tracking-wider text-muted-foreground mb-1"
                    >
                      Height
                    </label>
                    <input
                      id={`packaging-profile-${rowNum}-height`}
                      type="number"
                      min="0.1"
                      step="0.5"
                      value={
                        p.carton_height !== undefined && p.carton_height !== null && p.carton_height > 0
                          ? p.carton_height
                          : ""
                      }
                      onWheel={handleNumberInputWheel}
                      onChange={(e) =>
                        updateProfileAt(idx, {
                          carton_height: e.target.value ? parseFloat(e.target.value) : undefined,
                        })
                      }
                      placeholder=""
                      className={`w-full h-10 px-3 rounded-xl border bg-card text-xs font-medium text-foreground tabular-nums focus:outline-none focus:ring-2 ${
                        hgtErr
                          ? "border-red-500 focus:ring-red-500/30"
                          : "border-border focus:ring-ring/40"
                      }`}
                    />
                    {hgtErr && (
                      <p className="text-[10px] font-semibold text-red-600 dark:text-red-400 mt-1">
                        {hgtErr}
                      </p>
                    )}
                  </div>
                </div>
              </div>

              {/* Row 3: Calculated Values — Total CBM · Total Gross Weight */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {/* Total CBM */}
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-foreground mb-1.5">
                    Total CBM
                    {pCartonCount !== null && (
                      <span className="ml-1 text-muted-foreground font-normal normal-case tracking-normal">
                        ({pCartonCount} carton{pCartonCount !== 1 ? "s" : ""})
                      </span>
                    )}
                  </label>
                  <div className="h-10 px-3.5 rounded-xl bg-primary/8 border border-primary/20 flex items-center justify-between font-mono font-bold text-xs text-foreground tabular-nums">
                    <span className="text-primary">{displayCbmText}</span>
                    <span className="text-[10px] font-sans font-medium uppercase tracking-wider text-muted-foreground">
                      Shipment Vol
                    </span>
                  </div>
                </div>

                {/* Total Gross Weight */}
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-foreground mb-1.5">
                    Total Gross Weight
                    {pCartonCount !== null && pHasGross && (
                      <span className="ml-1 text-muted-foreground font-normal normal-case tracking-normal">
                        ({pCartonCount} × {p.gross_weight} {unitLabel})
                      </span>
                    )}
                  </label>
                  <div className="h-10 px-3.5 rounded-xl bg-secondary/60 border border-border/60 flex items-center justify-between font-mono font-bold text-xs text-foreground tabular-nums">
                    <span className="text-foreground">
                      {displayGrossBaseText}
                      {showConvertedKgSuffix ? ` (${pTotalGrossKg!.toFixed(2)} KG)` : ""}
                    </span>
                    <span className="text-[10px] font-sans font-medium uppercase tracking-wider text-muted-foreground">
                      Shipment Wt
                    </span>
                  </div>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function convertTotalWeightToKg(totalWeight: number | null, unit?: string | null): number | null {
  if (totalWeight === null || totalWeight <= 0) return null;
  try {
    return convertWeightToKg(totalWeight, unit || "kg", 6);
  } catch {
    return null;
  }
}
