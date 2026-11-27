"use client";

import { useState, useMemo, useEffect } from "react";
import { Plus, Trash2, Globe2, Truck, Ship, CheckCircle2, Info, X } from "lucide-react";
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
}

const COUNTRY_LOOKUP = new Map(
  ISO_COUNTRIES.map((c) => [c.code.toUpperCase(), c.name])
);

function isValidDecimalDraftInput(raw: string): boolean {
  const trimmed = raw.trim();
  if (trimmed === "") return true;
  if (!/^\d*\.?\d{0,8}$/.test(trimmed)) return false;
  const num = Number(trimmed);
  return Number.isFinite(num) && num >= 0 && num <= 100000;
}

function mergeCountryRateField(
  rates: ProductShippingCountryRate[],
  code: string,
  patch: Partial<ProductShippingCountryRate>
): ProductShippingCountryRate[] {
  const upperCode = code.toUpperCase();
  const countryName = COUNTRY_LOOKUP.get(upperCode) || upperCode;
  const existingIdx = rates.findIndex(
    (r) => String(r.country_code || "").trim().toUpperCase() === upperCode
  );
  if (existingIdx >= 0) {
    const next = [...rates];
    next[existingIdx] = {
      ...next[existingIdx],
      ...patch,
      country_code: upperCode,
      country_name: next[existingIdx].country_name || countryName,
      fob_price_usd: null,
      currency: next[existingIdx].currency || "USD",
      is_active: true,
    };
    return next;
  }
  return [
    ...rates,
    {
      country_code: upperCode,
      country_name: countryName,
      door_to_door_price_usd: null,
      sea_cargo_price_usd: null,
      fob_price_usd: null,
      currency: "USD",
      is_active: true,
      ...patch,
    },
  ];
}

function clearCountryRateField(
  rates: ProductShippingCountryRate[],
  code: string,
  channel: "door_to_door" | "sea_cargo"
): ProductShippingCountryRate[] {
  const upperCode = code.toUpperCase();
  const next: ProductShippingCountryRate[] = [];
  for (const row of rates) {
    if (String(row.country_code || "").trim().toUpperCase() !== upperCode) {
      next.push(row);
      continue;
    }
    const updated: ProductShippingCountryRate =
      channel === "door_to_door"
        ? { ...row, door_to_door_price_usd: null, doorToDoorPriceUsd: null, fob_price_usd: null }
        : { ...row, sea_cargo_price_usd: null, seaCargoPriceUsd: null, fob_price_usd: null };
    const hasDoor =
      parseExplicitShippingRate(updated.door_to_door_price_usd ?? updated.doorToDoorPriceUsd) !== null;
    const hasSea =
      parsePositiveShippingRate(updated.sea_cargo_price_usd ?? updated.seaCargoPriceUsd) !== null;
    if (hasDoor || hasSea) {
      next.push(updated);
    }
  }
  return next;
}

export default function ProductShippingPricingSection({
  doorToDoorDefaultUsd,
  seaCargoDefaultUsd = null,
  countryRates,
  onDoorToDoorDefaultChange,
  onSeaCargoDefaultChange = () => {},
  onCountryRatesChange,
  errors = {},
}: ProductShippingPricingSectionProps) {
  // ── Door-to-Door Courier state ─────────────────────────────────────────────
  const [d2dDraft, setD2dDraft] = useState<string>(() =>
    formatRateInputValue(doorToDoorDefaultUsd)
  );
  const [rowDrafts, setRowDrafts] = useState<Record<string, string>>({});
  const [newCountryCode, setNewCountryCode] = useState<string>("");
  const [newDoorPrice, setNewDoorPrice] = useState<string>("");
  const [rowError, setRowError] = useState<string | null>(null);
  const [rowSavedNotice, setRowSavedNotice] = useState<string | null>(null);

  // ── Sea Cargo state ────────────────────────────────────────────────────────
  const [seaDraft, setSeaDraft] = useState<string>(() =>
    formatRateInputValue(seaCargoDefaultUsd)
  );
  const [seaDefaultInputError, setSeaDefaultInputError] = useState<string | null>(null);
  const [seaRowDrafts, setSeaRowDrafts] = useState<Record<string, string>>({});
  const [seaRowErrors, setSeaRowErrors] = useState<Record<string, string>>({});
  const [newSeaCountryCode, setNewSeaCountryCode] = useState<string>("");
  const [newSeaPrice, setNewSeaPrice] = useState<string>("");
  const [seaAddError, setSeaAddError] = useState<string | null>(null);
  const [seaSavedNotice, setSeaSavedNotice] = useState<string | null>(null);

  useEffect(() => {
    const formattedProp = formatRateInputValue(doorToDoorDefaultUsd);
    setD2dDraft((prev) => {
      if (prev.trim() === "" && doorToDoorDefaultUsd === null) return prev;
      const prevParsed = parseExplicitShippingRate(prev);
      if (prevParsed === doorToDoorDefaultUsd) return prev;
      return formattedProp;
    });
  }, [doorToDoorDefaultUsd]);

  useEffect(() => {
    const formattedProp = formatRateInputValue(seaCargoDefaultUsd);
    setSeaDraft((prev) => {
      if (prev.trim() === "" && seaCargoDefaultUsd === null) return prev;
      const prevParsed = parsePositiveShippingRate(prev);
      if (prevParsed === seaCargoDefaultUsd) return prev;
      return formattedProp;
    });
  }, [seaCargoDefaultUsd]);

  const doorCountryRows = useMemo(
    () =>
      countryRates.filter(
        (r) =>
          parseExplicitShippingRate(r.door_to_door_price_usd ?? r.doorToDoorPriceUsd) !== null ||
          rowDrafts[String(r.country_code || "").trim().toUpperCase()] !== undefined
      ),
    [countryRates, rowDrafts]
  );

  const seaCountryRows = useMemo(
    () =>
      countryRates.filter(
        (r) =>
          parsePositiveShippingRate(r.sea_cargo_price_usd ?? r.seaCargoPriceUsd) !== null ||
          seaRowDrafts[String(r.country_code || "").trim().toUpperCase()] !== undefined
      ),
    [countryRates, seaRowDrafts]
  );

  useEffect(() => {
    setRowDrafts((prev) => {
      const next: Record<string, string> = {};
      for (const row of countryRates) {
        const code = String(row.country_code || "").trim().toUpperCase();
        if (!code) continue;
        const propDoor = parseExplicitShippingRate(row.door_to_door_price_usd ?? row.doorToDoorPriceUsd);
        const existing = prev[code];
        if (propDoor === null && existing === undefined) continue;
        next[code] =
          existing !== undefined &&
          (existing.trim() === ""
            ? propDoor === null
            : parseExplicitShippingRate(existing) === propDoor)
            ? existing
            : formatRateInputValue(propDoor);
      }
      return next;
    });

    setSeaRowDrafts((prev) => {
      const next: Record<string, string> = {};
      for (const row of countryRates) {
        const code = String(row.country_code || "").trim().toUpperCase();
        if (!code) continue;
        const propSea = parsePositiveShippingRate(row.sea_cargo_price_usd ?? row.seaCargoPriceUsd);
        const existing = prev[code];
        if (propSea === null && existing === undefined) continue;
        next[code] =
          existing !== undefined &&
          (existing.trim() === ""
            ? propSea === null
            : parsePositiveShippingRate(existing) === propSea)
            ? existing
            : formatRateInputValue(propSea);
      }
      return next;
    });
  }, [countryRates]);

  const hasValidDoor = parseExplicitShippingRate(doorToDoorDefaultUsd) !== null;
  const hasValidCountryOverride = useMemo(
    () =>
      countryRates.some(
        (r) =>
          r?.is_active !== false &&
          parseExplicitShippingRate(r.door_to_door_price_usd ?? r.doorToDoorPriceUsd) !== null
      ),
    [countryRates]
  );
  const isDoorToDoorConfigured = hasValidDoor || hasValidCountryOverride;

  const hasValidSeaDefault = parsePositiveShippingRate(seaCargoDefaultUsd) !== null;
  const hasValidSeaCountryOverride = useMemo(
    () =>
      countryRates.some(
        (r) =>
          r?.is_active !== false &&
          parsePositiveShippingRate(r.sea_cargo_price_usd ?? r.seaCargoPriceUsd) !== null
      ),
    [countryRates]
  );
  const isSeaCargoConfigured = hasValidSeaDefault || hasValidSeaCountryOverride;

  const usedDoorCountryCodes = useMemo(
    () =>
      new Set(
        countryRates
          .filter((r) => parseExplicitShippingRate(r.door_to_door_price_usd ?? r.doorToDoorPriceUsd) !== null)
          .map((r) => String(r.country_code || "").trim().toUpperCase())
      ),
    [countryRates]
  );

  const usedSeaCountryCodes = useMemo(
    () =>
      new Set(
        countryRates
          .filter((r) => parsePositiveShippingRate(r.sea_cargo_price_usd ?? r.seaCargoPriceUsd) !== null)
          .map((r) => String(r.country_code || "").trim().toUpperCase())
      ),
    [countryRates]
  );

  const availableDoorCountries = useMemo(
    () => ISO_COUNTRIES.filter((c) => !usedDoorCountryCodes.has(c.code.toUpperCase())),
    [usedDoorCountryCodes]
  );

  const availableSeaCountries = useMemo(
    () => ISO_COUNTRIES.filter((c) => !usedSeaCountryCodes.has(c.code.toUpperCase())),
    [usedSeaCountryCodes]
  );

  // ── Door-to-Door Handlers ──────────────────────────────────────────────────
  const handleDefaultDoorInputChange = (raw: string) => {
    setRowSavedNotice(null);
    if (raw.trim() === "") {
      setD2dDraft("");
      onDoorToDoorDefaultChange(null);
      return;
    }
    if (!isValidDecimalDraftInput(raw)) {
      setD2dDraft(raw);
      return;
    }
    setD2dDraft(raw);
    onDoorToDoorDefaultChange(parseExplicitShippingRate(raw));
  };

  const handleAddCountryRate = () => {
    setRowError(null);
    setRowSavedNotice(null);
    const code = newCountryCode.trim().toUpperCase();
    if (!code) {
      setRowError("Select a destination country before adding a Door-to-Door rate override.");
      return;
    }
    if (usedDoorCountryCodes.has(code)) {
      setRowError(`Door-to-Door override for ${COUNTRY_LOOKUP.get(code) || code} (${code}) already exists.`);
      return;
    }

    const parsedDoor = newDoorPrice.trim() !== "" ? parseExplicitShippingRate(newDoorPrice) : null;
    if (parsedDoor === null) {
      setRowError("Enter a valid non-negative Door-to-Door USD/piece override price.");
      return;
    }

    const countryDisplayName = COUNTRY_LOOKUP.get(code) || code;
    const nextRates = mergeCountryRateField(countryRates, code, {
      door_to_door_price_usd: parsedDoor,
      doorToDoorPriceUsd: parsedDoor,
    });

    setRowDrafts((prev) => ({
      ...prev,
      [code]: newDoorPrice.trim(),
    }));
    onCountryRatesChange(nextRates);
    setNewCountryCode("");
    setNewDoorPrice("");
    setRowSavedNotice(`Added Door-to-Door override for ${countryDisplayName} (${code}). Save product to persist.`);
  };

  const handleUpdateCountryRow = (countryCode: string, rawValue: string) => {
    setRowError(null);
    setRowSavedNotice(null);
    const upperCode = countryCode.toUpperCase();

    setRowDrafts((prev) => ({
      ...prev,
      [upperCode]: rawValue,
    }));

    if (rawValue.trim() === "") {
      onCountryRatesChange(clearCountryRateField(countryRates, upperCode, "door_to_door"));
      return;
    }

    const parsed = parseExplicitShippingRate(rawValue);
    if (parsed === null) {
      return;
    }

    onCountryRatesChange(
      mergeCountryRateField(countryRates, upperCode, {
        door_to_door_price_usd: parsed,
        doorToDoorPriceUsd: parsed,
      })
    );
  };

  const handleRemoveCountryRow = (countryCode: string) => {
    setRowError(null);
    setRowSavedNotice(null);
    const upperCode = countryCode.toUpperCase();
    setRowDrafts((prev) => {
      const copy = { ...prev };
      delete copy[upperCode];
      return copy;
    });
    onCountryRatesChange(clearCountryRateField(countryRates, upperCode, "door_to_door"));
  };

  // ── Sea Cargo Handlers ─────────────────────────────────────────────────────
  const handleDefaultSeaInputChange = (raw: string) => {
    setSeaSavedNotice(null);
    if (raw.trim() === "") {
      setSeaDraft("");
      setSeaDefaultInputError(null);
      onSeaCargoDefaultChange(null);
      return;
    }
    if (!isValidDecimalDraftInput(raw)) {
      setSeaDraft(raw);
      setSeaDefaultInputError("Enter a valid positive Sea Cargo USD/piece amount.");
      return;
    }
    setSeaDraft(raw);
    const parsedPositive = parsePositiveShippingRate(raw);
    if (parsedPositive === null) {
      setSeaDefaultInputError("Default Sea Cargo rate must be greater than $0.00. Clear this field to leave it unconfigured.");
      onSeaCargoDefaultChange(null);
      return;
    }
    setSeaDefaultInputError(null);
    onSeaCargoDefaultChange(parsedPositive);
  };

  const handleAddSeaCountryRate = () => {
    setSeaAddError(null);
    setSeaSavedNotice(null);
    const code = newSeaCountryCode.trim().toUpperCase();
    if (!code) {
      setSeaAddError("Select a destination country before adding a Sea Cargo rate override.");
      return;
    }
    if (usedSeaCountryCodes.has(code)) {
      setSeaAddError(`Sea Cargo override for ${COUNTRY_LOOKUP.get(code) || code} (${code}) already exists.`);
      return;
    }

    const parsedSea = newSeaPrice.trim() !== "" ? parsePositiveShippingRate(newSeaPrice) : null;
    if (parsedSea === null) {
      setSeaAddError("Enter a positive Sea Cargo USD/piece override price greater than $0.00.");
      return;
    }

    const countryDisplayName = COUNTRY_LOOKUP.get(code) || code;
    const nextRates = mergeCountryRateField(countryRates, code, {
      sea_cargo_price_usd: parsedSea,
      seaCargoPriceUsd: parsedSea,
    });

    setSeaRowDrafts((prev) => ({
      ...prev,
      [code]: newSeaPrice.trim(),
    }));
    setSeaRowErrors((prev) => {
      const copy = { ...prev };
      delete copy[code];
      return copy;
    });
    onCountryRatesChange(nextRates);
    setNewSeaCountryCode("");
    setNewSeaPrice("");
    setSeaSavedNotice(`Added Sea Cargo override for ${countryDisplayName} (${code}). Save product to persist.`);
  };

  const handleUpdateSeaCountryRow = (countryCode: string, rawValue: string) => {
    setSeaAddError(null);
    setSeaSavedNotice(null);
    const upperCode = countryCode.toUpperCase();

    setSeaRowDrafts((prev) => ({
      ...prev,
      [upperCode]: rawValue,
    }));

    if (rawValue.trim() === "") {
      setSeaRowErrors((prev) => {
        const copy = { ...prev };
        delete copy[upperCode];
        return copy;
      });
      onCountryRatesChange(clearCountryRateField(countryRates, upperCode, "sea_cargo"));
      return;
    }

    const parsedPositive = parsePositiveShippingRate(rawValue);
    if (parsedPositive === null) {
      setSeaRowErrors((prev) => ({
        ...prev,
        [upperCode]: "Sea Cargo country override must be greater than $0.00.",
      }));
      return;
    }

    setSeaRowErrors((prev) => {
      const copy = { ...prev };
      delete copy[upperCode];
      return copy;
    });
    onCountryRatesChange(
      mergeCountryRateField(countryRates, upperCode, {
        sea_cargo_price_usd: parsedPositive,
        seaCargoPriceUsd: parsedPositive,
      })
    );
  };

  const handleRemoveSeaCountryRow = (countryCode: string) => {
    setSeaAddError(null);
    setSeaSavedNotice(null);
    const upperCode = countryCode.toUpperCase();
    setSeaRowDrafts((prev) => {
      const copy = { ...prev };
      delete copy[upperCode];
      return copy;
    });
    setSeaRowErrors((prev) => {
      const copy = { ...prev };
      delete copy[upperCode];
      return copy;
    });
    onCountryRatesChange(clearCountryRateField(countryRates, upperCode, "sea_cargo"));
  };

  return (
    <div className="space-y-5">
      {/* ── SECTION A: DOOR-TO-DOOR COURIER (ARAMEX / UPS) ─────────────────── */}
      <div className="bg-card border border-border/80 rounded-2xl p-5 sm:p-6 space-y-5 shadow-xs">
        <div className="border-b border-border/60 pb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-foreground tracking-tight uppercase">
              DOOR-TO-DOOR SHIPPING PRICING (USD / PIECE)
            </h2>
            <p className="text-[11px] text-muted-foreground mt-0.5">
              Optional per-piece rates for Aramex / UPS Door-to-Door Courier delivery (supports small decimals e.g.{" "}
              <code className="font-mono">0.00032</code>). FOB is always available to buyers without shipping rate configuration.
            </p>
          </div>

          <span
            data-testid="shipping-pricing-readiness-badge"
            className={`inline-flex items-center gap-1.5 text-[10px] font-bold px-2.5 py-1 rounded-full uppercase tracking-wider border ${
              isDoorToDoorConfigured
                ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/25"
                : "bg-secondary/80 text-muted-foreground border-border"
            }`}
          >
            {isDoorToDoorConfigured ? (
              <>
                <CheckCircle2 size={12} />
                <span>Door-to-Door Configured</span>
              </>
            ) : (
              <>
                <Info size={12} />
                <span>Optional (FOB Always Available)</span>
              </>
            )}
          </span>
        </div>

        {!isDoorToDoorConfigured && (
          <div
            data-testid="admin-d2d-optional-info"
            className="rounded-xl border border-border/70 bg-secondary/40 px-3.5 py-2.5 flex items-start gap-2.5 text-xs text-muted-foreground"
          >
            <Info size={15} className="shrink-0 mt-0.5 text-primary" />
            <span>
              Door-to-Door Courier delivery will be unavailable until a rate is configured. FOB remains available.
            </span>
          </div>
        )}

        {/* Default Door-to-Door Shipping Price */}
        <div className="p-4 rounded-xl bg-secondary/30 border border-border/70 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <label
              htmlFor="product-shipping-d2d-default"
              className="text-xs font-bold uppercase tracking-wider text-foreground flex items-center gap-1.5"
            >
              <Truck size={14} className="text-primary" />
              <span>Default Door-to-Door Price (Optional)</span>
            </label>
            <span className="text-[10px] font-mono font-bold uppercase text-muted-foreground">
              Aramex / UPS
            </span>
          </div>
          <div className="flex items-center gap-2 max-w-md">
            <div className="relative flex-1">
              <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-xs font-bold text-muted-foreground">
                $
              </span>
              <input
                id="product-shipping-d2d-default"
                type="number"
                min="0"
                max="100000"
                step="0.00000001"
                inputMode="decimal"
                value={d2dDraft}
                onWheel={handleNumberInputWheel}
                onChange={(e) => handleDefaultDoorInputChange(e.target.value)}
                placeholder="Optional USD / piece (e.g. 0.00032)"
                className={`w-full h-10 pl-7 pr-16 rounded-xl border bg-card text-xs font-mono font-semibold text-foreground tabular-nums focus:outline-none focus:ring-2 focus:ring-ring/40 ${
                  errors.shipping_door_to_door_default_usd ? "border-red-500" : "border-border"
                }`}
              />
              <span className="absolute right-3.5 top-1/2 -translate-y-1/2 text-[10px] font-bold uppercase text-muted-foreground">
                USD / PC
              </span>
            </div>
            {d2dDraft !== "" && (
              <button
                type="button"
                onClick={() => handleDefaultDoorInputChange("")}
                className="h-10 px-3 rounded-xl border border-border bg-card text-xs font-semibold text-muted-foreground hover:text-foreground cursor-pointer"
                title="Clear Door-to-Door default rate"
              >
                Clear
              </button>
            )}
          </div>
          <p className="text-[11px] text-muted-foreground leading-snug">
            Applied per piece for Door-to-Door Courier orders unless a destination country override exists. Leave blank if unavailable.
          </p>
          {errors.shipping_door_to_door_default_usd && (
            <p className="text-xs font-semibold text-red-600 dark:text-red-400">
              {errors.shipping_door_to_door_default_usd}
            </p>
          )}
        </div>

        {/* Country-Specific Door-to-Door Overrides */}
        <div className="p-4 rounded-xl bg-secondary/20 border border-border/70 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Globe2 size={15} className="text-primary" />
              <div>
                <h3 className="text-xs font-bold uppercase tracking-wider text-foreground">
                  Country-Specific Door-to-Door Overrides (Optional)
                </h3>
                <p className="text-[11px] text-muted-foreground">
                  Set country-specific Door-to-Door Courier rates per piece. Unlisted countries fall back to the Default Door-to-Door Price (if configured).
                </p>
              </div>
            </div>
            <span className="text-[11px] font-mono text-muted-foreground">
              {usedDoorCountryCodes.size} {usedDoorCountryCodes.size === 1 ? "country" : "countries"} configured
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5 items-end p-3 rounded-xl bg-card border border-border/60">
            <div className="md:col-span-6">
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
                  setRowError(null);
                  setRowSavedNotice(null);
                  setNewCountryCode(code);
                }}
                countries={availableDoorCountries}
                placeholder="Select country..."
                searchPlaceholder="Search country or country code..."
                variant="admin"
                testIdPrefix="admin-shipping-country"
              />
            </div>

            <div className="md:col-span-4">
              <label
                htmlFor="new-shipping-country-d2d"
                className="block text-[10px] font-bold uppercase tracking-wider text-muted-foreground mb-1"
              >
                Door-to-Door ($/pc)
              </label>
              <input
                id="new-shipping-country-d2d"
                type="number"
                min="0"
                max="100000"
                step="0.00000001"
                inputMode="decimal"
                value={newDoorPrice}
                onWheel={handleNumberInputWheel}
                onChange={(e) => {
                  setRowError(null);
                  setRowSavedNotice(null);
                  setNewDoorPrice(e.target.value);
                }}
                placeholder={hasValidDoor ? `Default: ${formatPrice(doorToDoorDefaultUsd)}` : "USD / piece"}
                className="w-full h-9 px-3 rounded-lg border border-border bg-background text-xs font-mono text-foreground tabular-nums focus:outline-none focus:ring-2 focus:ring-ring/40"
              />
            </div>

            <div className="md:col-span-2">
              <button
                type="button"
                id="add-shipping-country-rate-btn"
                onClick={handleAddCountryRate}
                className="w-full h-9 px-3 rounded-lg bg-foreground text-background hover:opacity-90 text-xs font-bold inline-flex items-center justify-center gap-1 cursor-pointer transition-opacity whitespace-nowrap"
                title="Add country Door-to-Door shipping rate"
              >
                <Plus size={14} />
                <span>Add</span>
              </button>
            </div>
          </div>

          {(rowError || errors.shipping_country_rates) && (
            <p className="text-xs font-semibold text-red-600 dark:text-red-400">
              {rowError || errors.shipping_country_rates}
            </p>
          )}

          {rowSavedNotice && !rowError && (
            <p
              data-testid="shipping-country-added-notice"
              className="text-xs font-semibold text-emerald-700 dark:text-emerald-300"
            >
              {rowSavedNotice}
            </p>
          )}

          {doorCountryRows.length > 0 && (
            <div className="overflow-x-auto border border-border/70 rounded-xl bg-card">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-border/70 bg-secondary/40 text-[10px] uppercase tracking-wider text-muted-foreground">
                    <th className="py-2.5 px-3 font-bold">Country</th>
                    <th className="py-2.5 px-3 font-bold">Door-to-Door (USD/pc)</th>
                    <th className="py-2.5 px-3 font-bold text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/60">
                  {doorCountryRows.map((row) => {
                    const code = String(row.country_code || "").toUpperCase();
                    const countryName = row.country_name || COUNTRY_LOOKUP.get(code) || code;
                    const draft = rowDrafts[code];
                    const doorVal =
                      draft !== undefined
                        ? draft
                        : formatRateInputValue(row.door_to_door_price_usd ?? row.doorToDoorPriceUsd);

                    return (
                      <tr key={code} data-country-row={code} className="hover:bg-secondary/20">
                        <td className="py-2.5 px-3 font-medium text-foreground">
                          <span>{countryName}</span>
                          <span className="ml-1.5 text-[10px] font-mono text-muted-foreground">
                            ({code})
                          </span>
                        </td>
                        <td className="py-2 px-3">
                          <div className="flex items-center gap-2">
                            <input
                              type="number"
                              min="0"
                              max="100000"
                              step="0.00000001"
                              inputMode="decimal"
                              value={doorVal}
                              onWheel={handleNumberInputWheel}
                              onChange={(e) => handleUpdateCountryRow(code, e.target.value)}
                              placeholder={
                                hasValidDoor
                                  ? `Default: ${formatPrice(doorToDoorDefaultUsd)}`
                                  : "Required or remove row"
                              }
                              aria-label={`${countryName} Door-to-Door price per piece`}
                              className="w-40 h-8 px-2.5 rounded-lg border border-border bg-background text-xs font-mono tabular-nums text-foreground focus:outline-none focus:ring-2 focus:ring-ring/40"
                            />
                            {doorVal === "" && hasValidDoor && (
                              <span className="text-[10px] text-muted-foreground whitespace-nowrap">
                                Uses default
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="py-2 px-3 text-right">
                          <button
                            type="button"
                            onClick={() => handleRemoveCountryRow(code)}
                            className="p-1.5 rounded-lg text-muted-foreground hover:text-red-600 hover:bg-red-500/10 transition-colors cursor-pointer"
                            title={`Remove ${countryName} Door-to-Door override`}
                          >
                            <Trash2 size={14} />
                          </button>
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

      {/* ── SECTION B: DOOR-TO-DOOR BY SEA CARGO (INDEPENDENT PER-PIECE RATES) */}
      <div
        data-testid="admin-sea-cargo-pricing-section"
        className="bg-card border border-border/80 rounded-2xl p-5 sm:p-6 space-y-5 shadow-xs"
      >
        <div className="border-b border-border/60 pb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-foreground tracking-tight uppercase">
              SEA CARGO SHIPPING PRICING (USD / PIECE)
            </h2>
            <p className="text-[11px] text-muted-foreground mt-0.5">
              Independent per-piece rates for Door-to-Door by Sea Cargo. Country overrides take precedence over the Default Sea Cargo Price; zero values are rejected and never make unconfigured Sea Cargo appear available.
            </p>
          </div>

          <span
            data-testid="sea-cargo-readiness-badge"
            className={`inline-flex items-center gap-1.5 text-[10px] font-bold px-2.5 py-1 rounded-full uppercase tracking-wider border ${
              isSeaCargoConfigured
                ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/25"
                : "bg-secondary/80 text-muted-foreground border-border"
            }`}
          >
            {isSeaCargoConfigured ? (
              <>
                <CheckCircle2 size={12} />
                <span>Sea Cargo Configured</span>
              </>
            ) : (
              <>
                <Info size={12} />
                <span>Sea Cargo Not Configured</span>
              </>
            )}
          </span>
        </div>

        {!isSeaCargoConfigured && (
          <div
            data-testid="admin-sea-cargo-optional-info"
            className="rounded-xl border border-border/70 bg-secondary/40 px-3.5 py-2.5 flex items-start gap-2.5 text-xs text-muted-foreground"
          >
            <Info size={15} className="shrink-0 mt-0.5 text-primary" />
            <span>
              Sea Cargo shipping stays disabled on the product page until a positive Default Sea Cargo Rate or a Country-Specific Sea Cargo Override is saved.
            </span>
          </div>
        )}

        {/* Default Sea Cargo Shipping Price */}
        <div className="p-4 rounded-xl bg-secondary/30 border border-border/70 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <label
              htmlFor="product-shipping-sea-cargo-default"
              className="text-xs font-bold uppercase tracking-wider text-foreground flex items-center gap-1.5"
            >
              <Ship size={14} className="text-primary" />
              <span>Default Sea Cargo Price (Optional)</span>
            </label>
            <span className="text-[10px] font-mono font-bold uppercase text-muted-foreground">
              Door-to-Door by Sea Cargo
            </span>
          </div>
          <div className="flex items-center gap-2 max-w-md">
            <div className="relative flex-1">
              <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-xs font-bold text-muted-foreground">
                $
              </span>
              <input
                id="product-shipping-sea-cargo-default"
                type="number"
                min="0.00000001"
                max="100000"
                step="0.00000001"
                inputMode="decimal"
                value={seaDraft}
                onWheel={handleNumberInputWheel}
                onChange={(e) => handleDefaultSeaInputChange(e.target.value)}
                placeholder="Optional positive USD / pc (e.g. 0.80)"
                className={`w-full h-10 pl-7 pr-16 rounded-xl border bg-card text-xs font-mono font-semibold text-foreground tabular-nums focus:outline-none focus:ring-2 focus:ring-ring/40 ${
                  seaDefaultInputError || errors.shipping_sea_cargo_default_usd
                    ? "border-red-500"
                    : "border-border"
                }`}
              />
              <span className="absolute right-3.5 top-1/2 -translate-y-1/2 text-[10px] font-bold uppercase text-muted-foreground">
                USD / PC
              </span>
            </div>
            {seaDraft !== "" && (
              <button
                type="button"
                id="clear-sea-cargo-default-btn"
                onClick={() => handleDefaultSeaInputChange("")}
                className="h-10 px-3 rounded-xl border border-border bg-card text-xs font-semibold text-muted-foreground hover:text-foreground inline-flex items-center gap-1 cursor-pointer"
                title="Clear Default Sea Cargo Rate"
              >
                <X size={13} />
                <span>Clear</span>
              </button>
            )}
          </div>
          <p className="text-[11px] text-muted-foreground leading-snug">
            Applied per piece for Sea Cargo orders when no destination country override exists. Must be strictly greater than $0.00 when set.
          </p>
          {(seaDefaultInputError || errors.shipping_sea_cargo_default_usd) && (
            <p
              data-testid="sea-cargo-default-error"
              className="text-xs font-semibold text-red-600 dark:text-red-400"
            >
              {seaDefaultInputError || errors.shipping_sea_cargo_default_usd}
            </p>
          )}
        </div>

        {/* Country-Specific Sea Cargo Overrides */}
        <div className="p-4 rounded-xl bg-secondary/20 border border-border/70 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Globe2 size={15} className="text-primary" />
              <div>
                <h3 className="text-xs font-bold uppercase tracking-wider text-foreground">
                  Country-Specific Sea Cargo Overrides (Optional)
                </h3>
                <p className="text-[11px] text-muted-foreground">
                  Set per-country Sea Cargo USD/piece overrides (independent of Courier rates). Unlisted countries use the Default Sea Cargo Price if set.
                </p>
              </div>
            </div>
            <span className="text-[11px] font-mono text-muted-foreground">
              {usedSeaCountryCodes.size} {usedSeaCountryCodes.size === 1 ? "country" : "countries"} configured
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5 items-end p-3 rounded-xl bg-card border border-border/60">
            <div className="md:col-span-6">
              <label
                id="new-sea-cargo-country-label"
                htmlFor="new-sea-cargo-country-code"
                className="block text-[10px] font-bold uppercase tracking-wider text-muted-foreground mb-1"
              >
                Country
              </label>
              <SearchableCountryCombobox
                id="new-sea-cargo-country-code"
                labelledBy="new-sea-cargo-country-label"
                value={newSeaCountryCode}
                onChange={(code) => {
                  setSeaAddError(null);
                  setSeaSavedNotice(null);
                  setNewSeaCountryCode(code);
                }}
                countries={availableSeaCountries}
                placeholder="Select country..."
                searchPlaceholder="Search country or country code..."
                variant="admin"
                testIdPrefix="admin-sea-cargo-country"
              />
            </div>

            <div className="md:col-span-4">
              <label
                htmlFor="new-sea-cargo-country-rate"
                className="block text-[10px] font-bold uppercase tracking-wider text-muted-foreground mb-1"
              >
                Sea Cargo ($/pc)
              </label>
              <input
                id="new-sea-cargo-country-rate"
                type="number"
                min="0.00000001"
                max="100000"
                step="0.00000001"
                inputMode="decimal"
                value={newSeaPrice}
                onWheel={handleNumberInputWheel}
                onChange={(e) => {
                  setSeaAddError(null);
                  setSeaSavedNotice(null);
                  setNewSeaPrice(e.target.value);
                }}
                placeholder={hasValidSeaDefault ? `Default: ${formatPrice(seaCargoDefaultUsd)}` : "USD / piece (> 0)"}
                className="w-full h-9 px-3 rounded-lg border border-border bg-background text-xs font-mono text-foreground tabular-nums focus:outline-none focus:ring-2 focus:ring-ring/40"
              />
            </div>

            <div className="md:col-span-2">
              <button
                type="button"
                id="add-sea-cargo-country-rate-btn"
                onClick={handleAddSeaCountryRate}
                className="w-full h-9 px-3 rounded-lg bg-foreground text-background hover:opacity-90 text-xs font-bold inline-flex items-center justify-center gap-1 cursor-pointer transition-opacity whitespace-nowrap"
                title="Add country Sea Cargo shipping rate"
              >
                <Plus size={14} />
                <span>Add</span>
              </button>
            </div>
          </div>

          {(seaAddError || errors.shipping_sea_cargo_country_rates) && (
            <p
              data-testid="sea-cargo-country-error"
              className="text-xs font-semibold text-red-600 dark:text-red-400"
            >
              {seaAddError || errors.shipping_sea_cargo_country_rates}
            </p>
          )}

          {seaSavedNotice && !seaAddError && (
            <p
              data-testid="sea-cargo-country-added-notice"
              className="text-xs font-semibold text-emerald-700 dark:text-emerald-300"
            >
              {seaSavedNotice}
            </p>
          )}

          {seaCountryRows.length > 0 && (
            <div className="overflow-x-auto border border-border/70 rounded-xl bg-card">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-border/70 bg-secondary/40 text-[10px] uppercase tracking-wider text-muted-foreground">
                    <th className="py-2.5 px-3 font-bold">Country</th>
                    <th className="py-2.5 px-3 font-bold">Sea Cargo (USD/pc)</th>
                    <th className="py-2.5 px-3 font-bold text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/60">
                  {seaCountryRows.map((row) => {
                    const code = String(row.country_code || "").toUpperCase();
                    const countryName = row.country_name || COUNTRY_LOOKUP.get(code) || code;
                    const draft = seaRowDrafts[code];
                    const seaVal =
                      draft !== undefined
                        ? draft
                        : formatRateInputValue(row.sea_cargo_price_usd ?? row.seaCargoPriceUsd);
                    const rowValidationErr = seaRowErrors[code];

                    return (
                      <tr key={code} data-sea-country-row={code} className="hover:bg-secondary/20">
                        <td className="py-2.5 px-3 font-medium text-foreground">
                          <span>{countryName}</span>
                          <span className="ml-1.5 text-[10px] font-mono text-muted-foreground">
                            ({code})
                          </span>
                        </td>
                        <td className="py-2 px-3">
                          <div className="space-y-1">
                            <div className="flex items-center gap-2">
                              <input
                                type="number"
                                min="0.00000001"
                                max="100000"
                                step="0.00000001"
                                inputMode="decimal"
                                value={seaVal}
                                onWheel={handleNumberInputWheel}
                                onChange={(e) => handleUpdateSeaCountryRow(code, e.target.value)}
                                placeholder={
                                  hasValidSeaDefault
                                    ? `Default: ${formatPrice(seaCargoDefaultUsd)}`
                                    : "Required (> 0) or remove"
                                }
                                aria-label={`${countryName} Sea Cargo price per piece`}
                                className={`w-40 h-8 px-2.5 rounded-lg border bg-background text-xs font-mono tabular-nums text-foreground focus:outline-none focus:ring-2 focus:ring-ring/40 ${
                                  rowValidationErr ? "border-red-500" : "border-border"
                                }`}
                              />
                              {seaVal === "" && hasValidSeaDefault && (
                                <span className="text-[10px] text-muted-foreground whitespace-nowrap">
                                  Uses default
                                </span>
                              )}
                            </div>
                            {rowValidationErr && (
                              <p className="text-[11px] font-semibold text-red-600 dark:text-red-400">
                                {rowValidationErr}
                              </p>
                            )}
                          </div>
                        </td>
                        <td className="py-2 px-3 text-right">
                          <button
                            type="button"
                            onClick={() => handleRemoveSeaCountryRow(code)}
                            className="p-1.5 rounded-lg text-muted-foreground hover:text-red-600 hover:bg-red-500/10 transition-colors cursor-pointer"
                            title={`Remove ${countryName} Sea Cargo override`}
                          >
                            <Trash2 size={14} />
                          </button>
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
    </div>
  );
}
