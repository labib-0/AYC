"use client";

import { useState, useMemo, useEffect, useCallback, useRef } from "react";
import {
  Plus,
  Trash2,
  Globe2,
  Truck,
  Ship,
  Pencil,
  Check,
  X,
  AlertCircle,
  Loader2,
  Anchor,
} from "lucide-react";
import { ProductShippingCountryRate } from "@/types";
import { ISO_COUNTRIES } from "@/lib/data/countries";
import { formatPrice, formatRateInputValue } from "@/lib/formatters";
import {
  parseExplicitShippingRate,
  parsePositiveShippingRate,
} from "@/lib/shipping-calculator";
import { handleNumberInputWheel } from "@/components/common/GlobalNumberInputWheelGuard";
import SearchableCountryCombobox from "@/components/common/SearchableCountryCombobox";

interface ProductShippingPricingSectionProps {
  doorToDoorDefaultUsd: number | null;
  seaCargoDefaultUsd?: number | null;
  countryRates: ProductShippingCountryRate[];
  onDoorToDoorDefaultChange: (value: number | null) => void;
  onSeaCargoDefaultChange?: (value: number | null) => void;
  onCountryRatesChange: (rates: ProductShippingCountryRate[]) => void;
  errors?: Record<string, string>;
  saveStatus?: "idle" | "saving" | "saved" | "unsaved" | "error";
  isSubmitting?: boolean;
  saveError?: string | null;
  onShippingValidationChange?: (validationErrors: Record<string, string>) => void;
}

const COUNTRY_LOOKUP = new Map(
  ISO_COUNTRIES.map((c) => [c.code.toUpperCase(), c.name])
);

const MAX_SHIPPING_RATE_USD = 100000;

function isValidDecimalDraftInput(raw: string): boolean {
  const trimmed = raw.trim();
  if (trimmed === "") return true;
  if (!/^\d*\.?\d{0,8}$/.test(trimmed)) return false;
  const num = Number(trimmed);
  return Number.isFinite(num) && num >= 0 && num <= MAX_SHIPPING_RATE_USD;
}

/**
 * Normalize and deduplicate incoming country shipping override rows by ISO-2 code
 * while keeping Courier (>= 0) and Sea Cargo (> 0) rates strictly independent.
 */
export function normalizeAndDeduplicateCountryRates(
  rates: ProductShippingCountryRate[]
): ProductShippingCountryRate[] {
  const byCode = new Map<string, ProductShippingCountryRate>();

  for (const row of rates) {
    const code = String(row?.country_code || "").trim().toUpperCase();
    if (!code) continue;

    const door = parseExplicitShippingRate(
      row.door_to_door_price_usd ?? row.doorToDoorPriceUsd
    );
    const sea = parsePositiveShippingRate(
      row.sea_cargo_price_usd ?? row.seaCargoPriceUsd
    );
    if (door === null && sea === null) continue;

    const existing = byCode.get(code);
    const resolvedName =
      row.country_name || existing?.country_name || COUNTRY_LOOKUP.get(code) || code;

    byCode.set(code, {
      ...(existing || row),
      country_code: code,
      country_name: resolvedName,
      door_to_door_price_usd: door !== null ? door : existing?.door_to_door_price_usd ?? null,
      doorToDoorPriceUsd: door !== null ? door : existing?.doorToDoorPriceUsd ?? null,
      sea_cargo_price_usd: sea !== null ? sea : existing?.sea_cargo_price_usd ?? null,
      seaCargoPriceUsd: sea !== null ? sea : existing?.seaCargoPriceUsd ?? null,
      fob_price_usd: null,
      currency: row.currency || existing?.currency || "USD",
      is_active: row.is_active !== false,
    });
  }

  return Array.from(byCode.values());
}

/**
 * Validate a shipping rate string for either Courier (>= 0) or Sea Cargo (> 0).
 * Empty string cleanly resolves to `{ value: null, error: null }`.
 */
export function parseChannelDraft(
  raw: string,
  channel: "door_to_door" | "sea_cargo",
  labelPrefix: string
): { value: number | null; error: string | null } {
  const trimmed = raw.trim();
  if (trimmed === "") {
    return { value: null, error: null };
  }

  if (!isValidDecimalDraftInput(trimmed)) {
    return {
      value: null,
      error: `${labelPrefix} must be a valid USD amount (up to 8 decimal places, max ${MAX_SHIPPING_RATE_USD.toLocaleString()}).`,
    };
  }

  if (channel === "sea_cargo") {
    const pos = parsePositiveShippingRate(trimmed);
    if (pos === null) {
      return {
        value: null,
        error: `${labelPrefix} must be greater than $0.00. Clear this field to leave it unconfigured.`,
      };
    }
    return { value: pos, error: null };
  }

  const explicit = parseExplicitShippingRate(trimmed);
  if (explicit === null) {
    return {
      value: null,
      error: `${labelPrefix} must be a non-negative USD amount.`,
    };
  }
  return { value: explicit, error: null };
}

export function upsertUnifiedCountryRow(
  rates: ProductShippingCountryRate[],
  code: string,
  doorPrice: number | null,
  seaPrice: number | null
): ProductShippingCountryRate[] {
  const upperCode = code.toUpperCase();
  const normalized = normalizeAndDeduplicateCountryRates(rates);
  const filtered = normalized.filter((r) => r.country_code !== upperCode);

  if (doorPrice === null && seaPrice === null) {
    return filtered;
  }

  const existing = normalized.find((r) => r.country_code === upperCode);
  const countryName =
    existing?.country_name || COUNTRY_LOOKUP.get(upperCode) || upperCode;

  const updatedRow: ProductShippingCountryRate = {
    ...(existing || {}),
    country_code: upperCode,
    country_name: countryName,
    door_to_door_price_usd: doorPrice,
    doorToDoorPriceUsd: doorPrice,
    sea_cargo_price_usd: seaPrice,
    seaCargoPriceUsd: seaPrice,
    fob_price_usd: null,
    currency: existing?.currency || "USD",
    is_active: true,
  };

  if (!existing) {
    return [...filtered, updatedRow];
  }

  return normalized.map((r) => (r.country_code === upperCode ? updatedRow : r));
}

function renderMethodCellStatus(
  explicitRate: number | null,
  hasDefault: boolean
) {
  if (explicitRate !== null) {
    return (
      <span className="font-mono font-semibold text-foreground tabular-nums">
        {formatPrice(explicitRate)} <span className="text-[11px] font-normal text-muted-foreground">/ pc</span>
      </span>
    );
  }
  if (hasDefault) {
    return (
      <span className="text-[11px] font-medium text-muted-foreground">
        Uses default
      </span>
    );
  }
  return (
    <span className="text-[11px] font-medium text-muted-foreground/80">
      Unavailable
    </span>
  );
}

/**
 * ProductShippingPricingSection
 *
 * Unified single-card admin editor for product-specific Door-to-Door Courier,
 * independent Sea Cargo per-piece rates, merged per-country overrides, and
 * shipping availability status summary.
 */
export default function ProductShippingPricingSection({
  doorToDoorDefaultUsd,
  seaCargoDefaultUsd = null,
  countryRates,
  onDoorToDoorDefaultChange,
  onSeaCargoDefaultChange = () => {},
  onCountryRatesChange,
  errors = {},
  saveStatus = "idle",
  isSubmitting = false,
  saveError = null,
  onShippingValidationChange,
}: ProductShippingPricingSectionProps) {
  // ── Default Rate Draft State ───────────────────────────────────────────────
  const [d2dDraft, setD2dDraft] = useState<string>(() =>
    formatRateInputValue(doorToDoorDefaultUsd)
  );
  const [d2dDefaultError, setD2dDefaultError] = useState<string | null>(null);

  const [seaDraft, setSeaDraft] = useState<string>(() =>
    formatRateInputValue(seaCargoDefaultUsd)
  );
  const [seaDefaultError, setSeaDefaultError] = useState<string | null>(null);

  // ── Combined Add-Country Form State ────────────────────────────────────────
  const [newCountryCode, setNewCountryCode] = useState<string>("");
  const [newDoorPrice, setNewDoorPrice] = useState<string>("");
  const [newSeaPrice, setNewSeaPrice] = useState<string>("");
  const [addCountryError, setAddCountryError] = useState<string | null>(null);
  const [countryActionNotice, setCountryActionNotice] = useState<string | null>(null);

  // ── Row Edit & Explicit Delete Confirmation State ──────────────────────────
  const [editingCountryCode, setEditingCountryCode] = useState<string | null>(null);
  const [editDoorDraft, setEditDoorDraft] = useState<string>("");
  const [editSeaDraft, setEditSeaDraft] = useState<string>("");
  const [editRowError, setEditRowError] = useState<string | null>(null);
  const [editSnapshot, setEditSnapshot] = useState<{
    door: number | null;
    sea: number | null;
  } | null>(null);
  const [confirmRemoveCode, setConfirmRemoveCode] = useState<string | null>(null);

  // Sync default drafts cleanly on external product load / reload
  useEffect(() => {
    const formatted = formatRateInputValue(doorToDoorDefaultUsd);
    setD2dDraft((prev) => {
      if (d2dDefaultError) return prev;
      if (prev.trim() === "" && doorToDoorDefaultUsd === null) return prev;
      if (parseExplicitShippingRate(prev) === doorToDoorDefaultUsd) return prev;
      return formatted;
    });
  }, [doorToDoorDefaultUsd, d2dDefaultError]);

  useEffect(() => {
    const formatted = formatRateInputValue(seaCargoDefaultUsd);
    setSeaDraft((prev) => {
      if (seaDefaultError) return prev;
      if (prev.trim() === "" && seaCargoDefaultUsd === null) return prev;
      if (parsePositiveShippingRate(prev) === seaCargoDefaultUsd) return prev;
      return formatted;
    });
  }, [seaCargoDefaultUsd, seaDefaultError]);

  const mergedCountryRows = useMemo(
    () => normalizeAndDeduplicateCountryRates(countryRates),
    [countryRates]
  );

  // Surface active shipping validation blockers to parent ProductForm only on change
  const lastValidationKeyRef = useRef<string>("{}");
  useEffect(() => {
    if (!onShippingValidationChange) return;
    const next: Record<string, string> = {};
    if (d2dDefaultError) next.shipping_door_to_door_default_usd = d2dDefaultError;
    if (seaDefaultError) next.shipping_sea_cargo_default_usd = seaDefaultError;
    if (editingCountryCode && editRowError) next.shipping_country_rates = editRowError;
    const key = JSON.stringify(next);
    if (key !== lastValidationKeyRef.current) {
      lastValidationKeyRef.current = key;
      onShippingValidationChange(next);
    }
  }, [d2dDefaultError, seaDefaultError, editingCountryCode, editRowError, onShippingValidationChange]);

  const hasValidDoorDefault = parseExplicitShippingRate(doorToDoorDefaultUsd) !== null;
  const hasValidDoorCountry = useMemo(
    () =>
      mergedCountryRows.some(
        (r) => r.is_active !== false && parseExplicitShippingRate(r.door_to_door_price_usd) !== null
      ),
    [mergedCountryRows]
  );
  const isCourierConfigured = hasValidDoorDefault || hasValidDoorCountry;

  const hasValidSeaDefault = parsePositiveShippingRate(seaCargoDefaultUsd) !== null;
  const hasValidSeaCountry = useMemo(
    () =>
      mergedCountryRows.some(
        (r) => r.is_active !== false && parsePositiveShippingRate(r.sea_cargo_price_usd) !== null
      ),
    [mergedCountryRows]
  );
  const isSeaCargoConfigured = hasValidSeaDefault || hasValidSeaCountry;

  const usedCountryCodes = useMemo(
    () => new Set(mergedCountryRows.map((r) => r.country_code.toUpperCase())),
    [mergedCountryRows]
  );

  const availableCountries = useMemo(
    () => ISO_COUNTRIES.filter((c) => !usedCountryCodes.has(c.code.toUpperCase())),
    [usedCountryCodes]
  );

  // ── Default Handlers ───────────────────────────────────────────────────────
  const handleDefaultDoorChange = (raw: string) => {
    setCountryActionNotice(null);
    setD2dDraft(raw);
    const { value, error } = parseChannelDraft(
      raw,
      "door_to_door",
      "Default Courier rate"
    );
    setD2dDefaultError(error);
    if (!error) {
      onDoorToDoorDefaultChange(value);
    }
  };

  const handleDefaultSeaChange = (raw: string) => {
    setCountryActionNotice(null);
    setSeaDraft(raw);
    const { value, error } = parseChannelDraft(
      raw,
      "sea_cargo",
      "Default Sea Cargo rate"
    );
    setSeaDefaultError(error);
    if (!error) {
      onSeaCargoDefaultChange(value);
    }
  };

  // ── Combined Add Country Handlers ──────────────────────────────────────────
  const handleAddCountryRates = () => {
    setAddCountryError(null);
    setCountryActionNotice(null);

    const code = newCountryCode.trim().toUpperCase();
    if (!code) {
      setAddCountryError("Select a destination country before adding shipping rates.");
      return;
    }

    const countryName = COUNTRY_LOOKUP.get(code) || code;
    if (usedCountryCodes.has(code)) {
      setAddCountryError(
        `${countryName} (${code}) is already configured. Use Edit on its row below to update or clear rates.`
      );
      return;
    }

    const doorRes = parseChannelDraft(newDoorPrice, "door_to_door", "Courier country rate");
    if (doorRes.error) {
      setAddCountryError(doorRes.error);
      return;
    }

    const seaRes = parseChannelDraft(newSeaPrice, "sea_cargo", "Sea Cargo country rate");
    if (seaRes.error) {
      setAddCountryError(seaRes.error);
      return;
    }

    if (doorRes.value === null && seaRes.value === null) {
      setAddCountryError(
        "Enter at least one USD/piece override rate (Courier or Sea Cargo) before adding a country."
      );
      return;
    }

    const nextRates = upsertUnifiedCountryRow(
      mergedCountryRows,
      code,
      doorRes.value,
      seaRes.value
    );
    onCountryRatesChange(nextRates);
    setNewCountryCode("");
    setNewDoorPrice("");
    setNewSeaPrice("");
    setCountryActionNotice(
      `Added ${countryName} (${code}) country rates. Save product to persist changes.`
    );
  };

  // ── Row Editing Handlers ───────────────────────────────────────────────────
  const startEditingRow = useCallback((row: ProductShippingCountryRate) => {
    const code = String(row.country_code || "").toUpperCase();
    const door = parseExplicitShippingRate(row.door_to_door_price_usd ?? row.doorToDoorPriceUsd);
    const sea = parsePositiveShippingRate(row.sea_cargo_price_usd ?? row.seaCargoPriceUsd);

    setConfirmRemoveCode(null);
    setCountryActionNotice(null);
    setAddCountryError(null);
    setEditingCountryCode(code);
    setEditSnapshot({ door, sea });
    setEditDoorDraft(formatRateInputValue(door));
    setEditSeaDraft(formatRateInputValue(sea));
    setEditRowError(null);
  }, []);

  const syncLiveRowEdit = (code: string, nextDoorRaw: string, nextSeaRaw: string) => {
    const doorRes = parseChannelDraft(nextDoorRaw, "door_to_door", "Courier country rate");
    if (doorRes.error) {
      setEditRowError(doorRes.error);
      return;
    }
    const seaRes = parseChannelDraft(nextSeaRaw, "sea_cargo", "Sea Cargo country rate");
    if (seaRes.error) {
      setEditRowError(seaRes.error);
      return;
    }
    if (doorRes.value === null && seaRes.value === null) {
      setEditRowError(
        "At least one override rate (Courier or Sea Cargo) is required. Use Remove to delete the country row."
      );
      return;
    }

    setEditRowError(null);
    onCountryRatesChange(
      upsertUnifiedCountryRow(mergedCountryRows, code, doorRes.value, seaRes.value)
    );
  };

  const handleEditDoorChange = (code: string, raw: string) => {
    setEditDoorDraft(raw);
    syncLiveRowEdit(code, raw, editSeaDraft);
  };

  const handleEditSeaChange = (code: string, raw: string) => {
    setEditSeaDraft(raw);
    syncLiveRowEdit(code, editDoorDraft, raw);
  };

  const handleClearSingleMethodInEdit = (
    code: string,
    channel: "door_to_door" | "sea_cargo"
  ) => {
    const countryName = COUNTRY_LOOKUP.get(code) || code;
    if (channel === "door_to_door") {
      const seaRes = parseChannelDraft(editSeaDraft, "sea_cargo", "Sea Cargo country rate");
      if (seaRes.error || seaRes.value === null) {
        setEditRowError(
          seaRes.error ||
            `Sea Cargo has no override set for ${countryName} (${code}). Use Remove if you want to delete this country row.`
        );
        return;
      }
      setEditDoorDraft("");
      setEditRowError(null);
      onCountryRatesChange(upsertUnifiedCountryRow(mergedCountryRows, code, null, seaRes.value));
      setCountryActionNotice(
        `Cleared Courier override for ${countryName} (${code}); Sea Cargo preserved. Save product to persist.`
      );
      return;
    }

    const doorRes = parseChannelDraft(editDoorDraft, "door_to_door", "Courier country rate");
    if (doorRes.error || doorRes.value === null) {
      setEditRowError(
        doorRes.error ||
          `Courier has no override set for ${countryName} (${code}). Use Remove if you want to delete this country row.`
      );
      return;
    }
    setEditSeaDraft("");
    setEditRowError(null);
    onCountryRatesChange(upsertUnifiedCountryRow(mergedCountryRows, code, doorRes.value, null));
    setCountryActionNotice(
      `Cleared Sea Cargo override for ${countryName} (${code}); Courier preserved. Save product to persist.`
    );
  };

  const handleDoneEditingRow = (code: string) => {
    const doorRes = parseChannelDraft(editDoorDraft, "door_to_door", "Courier country rate");
    const seaRes = parseChannelDraft(editSeaDraft, "sea_cargo", "Sea Cargo country rate");
    if (doorRes.error) {
      setEditRowError(doorRes.error);
      return;
    }
    if (seaRes.error) {
      setEditRowError(seaRes.error);
      return;
    }
    if (doorRes.value === null && seaRes.value === null) {
      setEditRowError(
        "At least one override rate (Courier or Sea Cargo) is required. Use Remove to delete the country row."
      );
      return;
    }

    onCountryRatesChange(
      upsertUnifiedCountryRow(mergedCountryRows, code, doorRes.value, seaRes.value)
    );
    const countryName = COUNTRY_LOOKUP.get(code) || code;
    setEditingCountryCode(null);
    setEditSnapshot(null);
    setEditRowError(null);
    setCountryActionNotice(
      `Updated rates for ${countryName} (${code}). Save product to persist changes.`
    );
  };

  const handleCancelEditingRow = (code: string) => {
    if (editSnapshot) {
      onCountryRatesChange(
        upsertUnifiedCountryRow(
          mergedCountryRows,
          code,
          editSnapshot.door,
          editSnapshot.sea
        )
      );
    }
    setEditingCountryCode(null);
    setEditSnapshot(null);
    setEditRowError(null);
  };

  const handleConfirmRemoveCountry = (code: string) => {
    const upperCode = code.toUpperCase();
    const countryName = COUNTRY_LOOKUP.get(upperCode) || upperCode;
    onCountryRatesChange(
      mergedCountryRows.filter((r) => r.country_code.toUpperCase() !== upperCode)
    );
    if (editingCountryCode === upperCode) {
      setEditingCountryCode(null);
      setEditSnapshot(null);
      setEditRowError(null);
    }
    setConfirmRemoveCode(null);
    setCountryActionNotice(
      `Removed country overrides for ${countryName} (${upperCode}). Save product to persist changes.`
    );
  };

  const effectiveDoorDefaultError = d2dDefaultError || errors.shipping_door_to_door_default_usd;
  const effectiveSeaDefaultError = seaDefaultError || errors.shipping_sea_cargo_default_usd;
  const effectiveCountryServerError =
    errors.shipping_country_rates || errors.shipping_sea_cargo_country_rates;

  return (
    <section
      data-testid="admin-shipping-pricing-section"
      aria-labelledby="shipping-pricing-heading"
      className="bg-card border border-border/80 rounded-2xl p-5 sm:p-6 space-y-5 shadow-xs"
    >
      {/* ── CARD HEADER & FOB NOTICE ────────────────────────────────────────── */}
      <div className="border-b border-border/60 pb-4 space-y-2.5">
        <div className="flex flex-wrap items-start justify-between gap-2.5">
          <div>
            <h2
              id="shipping-pricing-heading"
              className="text-sm font-bold text-foreground tracking-tight uppercase"
            >
              SHIPPING PRICING
            </h2>
            <p className="text-[11px] text-muted-foreground mt-0.5 leading-relaxed">
              Configure independent per-piece rates for Courier and Sea Cargo. Country-specific prices override each method&apos;s default price.
            </p>
          </div>

          <span
            data-testid="fob-always-available-badge"
            className="inline-flex items-center gap-1.5 text-[10px] font-bold px-2.5 py-1 rounded-full uppercase tracking-wider border bg-secondary/70 text-foreground/80 border-border shrink-0"
          >
            <Anchor size={11} className="text-muted-foreground" />
            <span>FOB ALWAYS AVAILABLE</span>
          </span>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted-foreground">
          <p>
            FOB shipping is arranged by the buyer. AYC does not charge international shipping for FOB.
          </p>

          {(isSubmitting || saveStatus !== "idle") && (
            <span
              data-testid="shipping-save-status"
              className={`inline-flex items-center gap-1.5 font-medium ${
                isSubmitting || saveStatus === "saving"
                  ? "text-muted-foreground"
                  : saveStatus === "saved"
                    ? "text-emerald-700 dark:text-emerald-300"
                    : saveStatus === "error"
                      ? "text-red-600 dark:text-red-400"
                      : "text-amber-700 dark:text-amber-300"
              }`}
            >
              {(isSubmitting || saveStatus === "saving") && (
                <>
                  <Loader2 size={12} className="animate-spin" />
                  <span>Saving...</span>
                </>
              )}
              {!isSubmitting && saveStatus === "saved" && (
                <>
                  <Check size={12} />
                  <span>Saved</span>
                </>
              )}
              {!isSubmitting && saveStatus === "unsaved" && (
                <span>Unsaved changes</span>
              )}
              {!isSubmitting && saveStatus === "error" && (
                <>
                  <AlertCircle size={12} />
                  <span>{saveError ? "Save error" : "Unsaved changes (save failed)"}</span>
                </>
              )}
            </span>
          )}
        </div>
      </div>

      {/* ── AREA 1: DEFAULT SHIPPING RATES (COURIER & SEA CARGO SIDE BY SIDE) ── */}
      <div className="space-y-2.5">
        <h3 className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
          DEFAULT SHIPPING RATES
        </h3>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          {/* Door-to-Door Courier Default */}
          <div className="p-4 rounded-xl bg-secondary/25 border border-border/70 flex flex-col justify-between gap-2.5">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2">
                <Truck size={15} className="text-primary shrink-0" />
                <div>
                  <div className="text-xs font-bold text-foreground">
                    Door-to-Door Courier
                  </div>
                  <div className="text-[11px] text-muted-foreground">
                    Aramex / UPS
                  </div>
                </div>
              </div>
              <span
                data-testid="courier-default-status"
                className={`text-[10px] font-semibold px-2 py-0.5 rounded-full border ${
                  hasValidDoorDefault
                    ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/25"
                    : "bg-card text-muted-foreground border-border"
                }`}
              >
                {hasValidDoorDefault ? "Configured" : "Not configured"}
              </span>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="product-shipping-d2d-default"
                  className="block text-[11px] font-semibold text-foreground/90"
                >
                  Default price per piece
                </label>
                {d2dDraft !== "" && (
                  <button
                    type="button"
                    id="clear-d2d-default-btn"
                    disabled={isSubmitting}
                    onClick={() => handleDefaultDoorChange("")}
                    className="px-2 py-0.5 rounded-md border border-border bg-card text-[11px] font-semibold text-muted-foreground hover:text-foreground inline-flex items-center gap-1 cursor-pointer"
                    title="Clear Door-to-Door default rate"
                  >
                    <X size={11} />
                    <span>Clear</span>
                  </button>
                )}
              </div>
              <div className="relative w-full">
                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-bold text-muted-foreground">
                  $
                </span>
                <input
                  id="product-shipping-d2d-default"
                  type="number"
                  min="0"
                  max={MAX_SHIPPING_RATE_USD}
                  step="0.00000001"
                  inputMode="decimal"
                  disabled={isSubmitting}
                  value={d2dDraft}
                  onWheel={handleNumberInputWheel}
                  onChange={(e) => handleDefaultDoorChange(e.target.value)}
                  placeholder="Optional USD / piece (e.g. 0.00032)"
                  className={`w-full h-10 pl-6.5 pr-16 rounded-xl border bg-card text-xs font-mono font-semibold text-foreground tabular-nums focus:outline-none focus:ring-2 focus:ring-ring/40 ${
                    effectiveDoorDefaultError ? "border-red-500" : "border-border"
                  }`}
                />
                <span className="absolute right-3 top-1/2 -translate-y-1/2 text-[10px] font-bold uppercase text-muted-foreground">
                  USD / PC
                </span>
              </div>
              <p className="text-[11px] text-muted-foreground leading-snug">
                Used when a destination country has no Courier-specific override.
              </p>
              {effectiveDoorDefaultError && (
                <p
                  data-testid="d2d-default-error"
                  className="text-xs font-semibold text-red-600 dark:text-red-400"
                >
                  {effectiveDoorDefaultError}
                </p>
              )}
            </div>
          </div>

          {/* Sea Cargo Default */}
          <div className="p-4 rounded-xl bg-secondary/25 border border-border/70 flex flex-col justify-between gap-2.5">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2">
                <Ship size={15} className="text-primary shrink-0" />
                <div>
                  <div className="text-xs font-bold text-foreground">
                    Sea Cargo
                  </div>
                  <div className="text-[11px] text-muted-foreground">
                    Door-to-Door by Sea Cargo
                  </div>
                </div>
              </div>
              <span
                data-testid="sea-cargo-default-status"
                className={`text-[10px] font-semibold px-2 py-0.5 rounded-full border ${
                  hasValidSeaDefault
                    ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/25"
                    : "bg-card text-muted-foreground border-border"
                }`}
              >
                {hasValidSeaDefault ? "Configured" : "Not configured"}
              </span>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="product-shipping-sea-cargo-default"
                  className="block text-[11px] font-semibold text-foreground/90"
                >
                  Default price per piece
                </label>
                {seaDraft !== "" && (
                  <button
                    type="button"
                    id="clear-sea-cargo-default-btn"
                    disabled={isSubmitting}
                    onClick={() => handleDefaultSeaChange("")}
                    className="px-2 py-0.5 rounded-md border border-border bg-card text-[11px] font-semibold text-muted-foreground hover:text-foreground inline-flex items-center gap-1 cursor-pointer"
                    title="Clear Default Sea Cargo Rate"
                  >
                    <X size={11} />
                    <span>Clear</span>
                  </button>
                )}
              </div>
              <div className="relative w-full">
                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-bold text-muted-foreground">
                  $
                </span>
                <input
                  id="product-shipping-sea-cargo-default"
                  type="number"
                  min="0.00000001"
                  max={MAX_SHIPPING_RATE_USD}
                  step="0.00000001"
                  inputMode="decimal"
                  disabled={isSubmitting}
                  value={seaDraft}
                  onWheel={handleNumberInputWheel}
                  onChange={(e) => handleDefaultSeaChange(e.target.value)}
                  placeholder="Optional positive USD / pc (e.g. 0.80)"
                  className={`w-full h-10 pl-6.5 pr-16 rounded-xl border bg-card text-xs font-mono font-semibold text-foreground tabular-nums focus:outline-none focus:ring-2 focus:ring-ring/40 ${
                    effectiveSeaDefaultError ? "border-red-500" : "border-border"
                  }`}
                />
                <span className="absolute right-3 top-1/2 -translate-y-1/2 text-[10px] font-bold uppercase text-muted-foreground">
                  USD / PC
                </span>
              </div>
              <p className="text-[11px] text-muted-foreground leading-snug">
                Used when a destination country has no Sea Cargo-specific override.
              </p>
              {effectiveSeaDefaultError && (
                <p
                  data-testid="sea-cargo-default-error"
                  className="text-xs font-semibold text-red-600 dark:text-red-400"
                >
                  {effectiveSeaDefaultError}
                </p>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* ── AREA 2: COUNTRY-SPECIFIC SHIPPING RATES (COMBINED ENTRY + MATRIX) ── */}
      <div className="border-t border-border/60 pt-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Globe2 size={15} className="text-primary shrink-0" />
            <div>
              <h3 className="text-[11px] font-bold uppercase tracking-wider text-foreground">
                COUNTRY-SPECIFIC SHIPPING RATES
              </h3>
              <p className="text-[11px] text-muted-foreground">
                Add one country and configure either or both shipping methods.
              </p>
            </div>
          </div>

          <span
            data-testid="configured-countries-count"
            className="text-[11px] font-mono text-muted-foreground"
          >
            {mergedCountryRows.length}{" "}
            {mergedCountryRows.length === 1 ? "country" : "countries"} configured
          </span>
        </div>

        {/* Combined Add-Country Box */}
        <div className="p-3.5 rounded-xl bg-secondary/20 border border-border/70 space-y-3">
          <div>
            <label
              id="new-shipping-country-label"
              htmlFor="new-shipping-country-code"
              className="block text-[10px] font-bold uppercase tracking-wider text-muted-foreground mb-1"
            >
              Country
            </label>
            <SearchableCountryCombobox
              id="new-shipping-country-code"
              labelledBy="new-shipping-country-label"
              value={newCountryCode}
              onChange={(code) => {
                setAddCountryError(null);
                setCountryActionNotice(null);
                setNewCountryCode(code);
              }}
              countries={availableCountries}
              disabled={isSubmitting}
              placeholder="Select country..."
              searchPlaceholder="Search country or country code..."
              variant="admin"
              testIdPrefix="admin-shipping-country"
            />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="new-shipping-country-d2d"
                className="block text-[10px] font-bold uppercase tracking-wider text-muted-foreground mb-1"
              >
                Courier rate (USD / piece)
              </label>
              <div className="relative">
                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-bold text-muted-foreground">
                  $
                </span>
                <input
                  id="new-shipping-country-d2d"
                  type="number"
                  min="0"
                  max={MAX_SHIPPING_RATE_USD}
                  step="0.00000001"
                  inputMode="decimal"
                  disabled={isSubmitting}
                  value={newDoorPrice}
                  onWheel={handleNumberInputWheel}
                  onChange={(e) => {
                    setAddCountryError(null);
                    setCountryActionNotice(null);
                    setNewDoorPrice(e.target.value);
                  }}
                  placeholder={
                    hasValidDoorDefault
                      ? `Default: ${formatPrice(doorToDoorDefaultUsd)}`
                      : "Optional USD / pc"
                  }
                  className="w-full h-9 pl-6.5 pr-16 rounded-lg border border-border bg-background text-xs font-mono text-foreground tabular-nums focus:outline-none focus:ring-2 focus:ring-ring/40"
                />
                <span className="absolute right-3 top-1/2 -translate-y-1/2 text-[10px] font-bold uppercase text-muted-foreground">
                  USD / PC
                </span>
              </div>
            </div>

            <div>
              <label
                htmlFor="new-shipping-country-sea"
                className="block text-[10px] font-bold uppercase tracking-wider text-muted-foreground mb-1"
              >
                Sea Cargo rate (USD / piece)
              </label>
              <div className="relative">
                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-bold text-muted-foreground">
                  $
                </span>
                <input
                  id="new-shipping-country-sea"
                  type="number"
                  min="0.00000001"
                  max={MAX_SHIPPING_RATE_USD}
                  step="0.00000001"
                  inputMode="decimal"
                  disabled={isSubmitting}
                  value={newSeaPrice}
                  onWheel={handleNumberInputWheel}
                  onChange={(e) => {
                    setAddCountryError(null);
                    setCountryActionNotice(null);
                    setNewSeaPrice(e.target.value);
                  }}
                  placeholder={
                    hasValidSeaDefault
                      ? `Default: ${formatPrice(seaCargoDefaultUsd)}`
                      : "Optional (> 0)"
                  }
                  className="w-full h-9 pl-6.5 pr-16 rounded-lg border border-border bg-background text-xs font-mono text-foreground tabular-nums focus:outline-none focus:ring-2 focus:ring-ring/40"
                />
                <span className="absolute right-3 top-1/2 -translate-y-1/2 text-[10px] font-bold uppercase text-muted-foreground">
                  USD / PC
                </span>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
            <span className="text-[11px] text-muted-foreground">
              Leave either field blank to use that method&apos;s default rate (or remain unavailable).
            </span>
            <button
              type="button"
              id="add-shipping-country-rate-btn"
              disabled={isSubmitting}
              onClick={handleAddCountryRates}
              className="w-full md:w-auto h-9 px-4 rounded-lg bg-foreground text-background hover:opacity-90 text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-opacity whitespace-nowrap disabled:opacity-50"
            >
              <Plus size={14} />
              <span>Add country rates</span>
            </button>
          </div>
        </div>

        {(addCountryError || effectiveCountryServerError) && (
          <p
            data-testid="shipping-country-error"
            className="text-xs font-semibold text-red-600 dark:text-red-400"
          >
            {addCountryError || effectiveCountryServerError}
          </p>
        )}

        {countryActionNotice && !addCountryError && !effectiveCountryServerError && (
          <p
            data-testid="shipping-country-added-notice"
            className="text-xs font-semibold text-emerald-700 dark:text-emerald-300"
          >
            {countryActionNotice}
          </p>
        )}

        {/* Configured Country Rates Matrix */}
        <div className="space-y-2">
          <div className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
            CONFIGURED COUNTRY RATES
          </div>

          {mergedCountryRows.length === 0 ? (
            <div
              data-testid="empty-country-rates-notice"
              className="rounded-xl border border-dashed border-border/80 bg-secondary/15 px-4 py-3 text-xs text-muted-foreground"
            >
              No country-specific shipping overrides configured yet. Select a country above to override Courier, Sea Cargo, or both.
            </div>
          ) : (
            <div className="border border-border/70 rounded-xl bg-card overflow-hidden">
              <table className="w-full text-left border-collapse text-xs">
                <thead className="hidden md:table-header-group">
                  <tr className="border-b border-border/70 bg-secondary/40 text-[10px] uppercase tracking-wider text-muted-foreground">
                    <th className="py-2.5 px-3 font-bold">Country</th>
                    <th className="py-2.5 px-3 font-bold">Courier (USD/pc)</th>
                    <th className="py-2.5 px-3 font-bold">Sea Cargo (USD/pc)</th>
                    <th className="py-2.5 px-3 font-bold text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/60 block md:table-row-group">
                  {mergedCountryRows.map((row) => {
                    const code = String(row.country_code || "").toUpperCase();
                    const countryName = row.country_name || COUNTRY_LOOKUP.get(code) || code;
                    const doorVal = parseExplicitShippingRate(
                      row.door_to_door_price_usd ?? row.doorToDoorPriceUsd
                    );
                    const seaVal = parsePositiveShippingRate(
                      row.sea_cargo_price_usd ?? row.seaCargoPriceUsd
                    );
                    const isEditing = editingCountryCode === code;
                    const isConfirmingRemove = confirmRemoveCode === code;

                    return (
                      <tr
                        key={code}
                        data-country-row={code}
                        className="block md:table-row p-3 md:p-0 space-y-2 md:space-y-0 hover:bg-secondary/15 transition-colors"
                      >
                        <td className="flex items-center justify-between md:table-cell md:py-2.5 md:px-3 font-medium text-foreground align-top">
                          <div>
                            <span className="font-semibold">{countryName}</span>
                            <span className="ml-1.5 text-[10px] font-mono text-muted-foreground">
                              ({code})
                            </span>
                          </div>
                        </td>

                        {/* Courier Column / Field */}
                        <td className="block md:table-cell md:py-2 md:px-3 align-top">
                          <div className="md:hidden text-[10px] font-bold uppercase tracking-wider text-muted-foreground mb-1">
                            Courier (USD/pc)
                          </div>
                          {isEditing ? (
                            <div className="flex items-center gap-1.5">
                              <div className="relative flex-1 min-w-0 md:max-w-[160px]">
                                <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[11px] font-bold text-muted-foreground">
                                  $
                                </span>
                                <input
                                  type="number"
                                  min="0"
                                  max={MAX_SHIPPING_RATE_USD}
                                  step="0.00000001"
                                  inputMode="decimal"
                                  disabled={isSubmitting}
                                  value={editDoorDraft}
                                  onWheel={handleNumberInputWheel}
                                  onChange={(e) => handleEditDoorChange(code, e.target.value)}
                                  placeholder={hasValidDoorDefault ? "Uses default" : "Unavailable"}
                                  aria-label={`${countryName} Courier price per piece`}
                                  data-testid={`edit-country-d2d-${code}`}
                                  className="w-full h-8 pl-5.5 pr-2 rounded-lg border border-border bg-background text-xs font-mono tabular-nums text-foreground focus:outline-none focus:ring-2 focus:ring-ring/40"
                                />
                              </div>
                              {editDoorDraft.trim() !== "" && (
                                <button
                                  type="button"
                                  disabled={isSubmitting}
                                  data-testid={`clear-country-d2d-${code}`}
                                  onClick={() => handleClearSingleMethodInEdit(code, "door_to_door")}
                                  className="h-8 px-2 rounded-lg border border-border bg-card text-[11px] font-semibold text-muted-foreground hover:text-red-600 hover:border-red-300 cursor-pointer shrink-0"
                                  title={`Clear ${countryName} Courier override`}
                                >
                                  Clear
                                </button>
                              )}
                            </div>
                          ) : (
                            renderMethodCellStatus(doorVal, hasValidDoorDefault)
                          )}
                        </td>

                        {/* Sea Cargo Column / Field */}
                        <td className="block md:table-cell md:py-2 md:px-3 align-top">
                          <div className="md:hidden text-[10px] font-bold uppercase tracking-wider text-muted-foreground mb-1">
                            Sea Cargo (USD/pc)
                          </div>
                          {isEditing ? (
                            <div className="space-y-1">
                              <div className="flex items-center gap-1.5">
                                <div className="relative flex-1 min-w-0 md:max-w-[160px]">
                                  <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[11px] font-bold text-muted-foreground">
                                    $
                                  </span>
                                  <input
                                    type="number"
                                    min="0.00000001"
                                    max={MAX_SHIPPING_RATE_USD}
                                    step="0.00000001"
                                    inputMode="decimal"
                                    disabled={isSubmitting}
                                    value={editSeaDraft}
                                    onWheel={handleNumberInputWheel}
                                    onChange={(e) => handleEditSeaChange(code, e.target.value)}
                                    placeholder={hasValidSeaDefault ? "Uses default" : "Unavailable"}
                                    aria-label={`${countryName} Sea Cargo price per piece`}
                                    data-testid={`edit-country-sea-${code}`}
                                    className="w-full h-8 pl-5.5 pr-2 rounded-lg border border-border bg-background text-xs font-mono tabular-nums text-foreground focus:outline-none focus:ring-2 focus:ring-ring/40"
                                  />
                                </div>
                                {editSeaDraft.trim() !== "" && (
                                  <button
                                    type="button"
                                    disabled={isSubmitting}
                                    data-testid={`clear-country-sea-${code}`}
                                    onClick={() => handleClearSingleMethodInEdit(code, "sea_cargo")}
                                    className="h-8 px-2 rounded-lg border border-border bg-card text-[11px] font-semibold text-muted-foreground hover:text-red-600 hover:border-red-300 cursor-pointer shrink-0"
                                    title={`Clear ${countryName} Sea Cargo override`}
                                  >
                                    Clear
                                  </button>
                                )}
                              </div>
                              {editRowError && (
                                <p
                                  data-testid={`edit-country-error-${code}`}
                                  className="text-[11px] font-semibold text-red-600 dark:text-red-400"
                                >
                                  {editRowError}
                                </p>
                              )}
                            </div>
                          ) : (
                            renderMethodCellStatus(seaVal, hasValidSeaDefault)
                          )}
                        </td>

                        {/* Actions Column */}
                        <td className="block md:table-cell md:py-2 md:px-3 md:text-right align-top">
                          {isConfirmingRemove ? (
                            <div className="flex flex-wrap items-center md:justify-end gap-1.5">
                              <span className="text-[11px] font-medium text-red-600 dark:text-red-400">
                                Remove {code}?
                              </span>
                              <button
                                type="button"
                                disabled={isSubmitting}
                                data-testid={`confirm-remove-country-${code}`}
                                onClick={() => handleConfirmRemoveCountry(code)}
                                className="h-7 px-2.5 rounded-lg bg-red-600 text-white text-[11px] font-bold hover:bg-red-700 cursor-pointer"
                              >
                                Confirm
                              </button>
                              <button
                                type="button"
                                disabled={isSubmitting}
                                data-testid={`cancel-remove-country-${code}`}
                                onClick={() => setConfirmRemoveCode(null)}
                                className="h-7 px-2.5 rounded-lg border border-border bg-card text-[11px] font-semibold text-foreground hover:bg-secondary cursor-pointer"
                              >
                                Cancel
                              </button>
                            </div>
                          ) : isEditing ? (
                            <div className="flex items-center md:justify-end gap-1.5 pt-1 md:pt-0">
                              <button
                                type="button"
                                disabled={isSubmitting}
                                data-testid={`save-edit-country-${code}`}
                                onClick={() => handleDoneEditingRow(code)}
                                className="h-8 px-2.5 rounded-lg bg-foreground text-background text-[11px] font-bold hover:opacity-90 inline-flex items-center gap-1 cursor-pointer"
                              >
                                <Check size={12} />
                                <span>Done</span>
                              </button>
                              <button
                                type="button"
                                disabled={isSubmitting}
                                data-testid={`cancel-edit-country-${code}`}
                                onClick={() => handleCancelEditingRow(code)}
                                className="h-8 px-2.5 rounded-lg border border-border bg-card text-[11px] font-semibold text-muted-foreground hover:text-foreground cursor-pointer"
                              >
                                Cancel
                              </button>
                            </div>
                          ) : (
                            <div className="flex items-center md:justify-end gap-1.5">
                              <button
                                type="button"
                                disabled={isSubmitting}
                                data-testid={`edit-country-rate-${code}`}
                                onClick={() => startEditingRow(row)}
                                className="h-7 px-2.5 rounded-lg border border-border bg-card text-[11px] font-semibold text-foreground hover:bg-secondary inline-flex items-center gap-1 cursor-pointer"
                                title={`Edit ${countryName} shipping rates`}
                              >
                                <Pencil size={11} />
                                <span>Edit</span>
                              </button>
                              <button
                                type="button"
                                disabled={isSubmitting}
                                data-testid={`remove-country-rate-${code}`}
                                onClick={() => {
                                  setEditingCountryCode(null);
                                  setEditRowError(null);
                                  setConfirmRemoveCode(code);
                                }}
                                className="h-7 px-2 rounded-lg text-muted-foreground hover:text-red-600 hover:bg-red-500/10 transition-colors inline-flex items-center gap-1 cursor-pointer"
                                title={`Remove all overrides for ${countryName}`}
                              >
                                <Trash2 size={13} />
                                <span className="text-[11px] font-medium">Remove</span>
                              </button>
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {/* ── AREA 3: SHIPPING AVAILABILITY SUMMARY ───────────────────────────── */}
      <div
        data-testid="shipping-availability-summary"
        className="border-t border-border/60 pt-4 space-y-2.5"
      >
        <h3 className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
          SHIPPING AVAILABILITY
        </h3>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          <div className="flex items-center justify-between gap-2 rounded-xl border border-border/70 bg-secondary/20 px-3 py-2">
            <span className="text-xs font-medium text-foreground">
              Door-to-Door Courier
            </span>
            <span
              data-testid="availability-status-courier"
              className={`text-[11px] font-semibold ${
                isCourierConfigured
                  ? "text-emerald-700 dark:text-emerald-300"
                  : "text-muted-foreground"
              }`}
            >
              {isCourierConfigured ? "Configured" : "Not configured"}
            </span>
          </div>

          <div className="flex items-center justify-between gap-2 rounded-xl border border-border/70 bg-secondary/20 px-3 py-2">
            <span className="text-xs font-medium text-foreground">
              Sea Cargo
            </span>
            <span
              data-testid="availability-status-sea-cargo"
              className={`text-[11px] font-semibold ${
                isSeaCargoConfigured
                  ? "text-emerald-700 dark:text-emerald-300"
                  : "text-muted-foreground"
              }`}
            >
              {isSeaCargoConfigured ? "Configured" : "Not configured"}
            </span>
          </div>

          <div className="flex items-center justify-between gap-2 rounded-xl border border-border/70 bg-secondary/20 px-3 py-2">
            <span className="text-xs font-medium text-foreground">FOB</span>
            <span
              data-testid="availability-status-fob"
              className="text-[11px] font-semibold text-foreground"
            >
              Always available
            </span>
          </div>
        </div>
      </div>
    </section>
  );
}
