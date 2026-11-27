"use client";

import { useState, useMemo, useEffect } from "react";
import { Plus, Trash2, Globe2, Truck, CheckCircle2, Info } from "lucide-react";
import { ProductShippingCountryRate } from "@/types";
import { ISO_COUNTRIES } from "@/lib/data/countries";
import { formatPrice, formatRateInputValue } from "@/lib/formatters";
import { parseExplicitShippingRate } from "@/lib/shipping-calculator";
import { handleNumberInputWheel } from "@/components/common/GlobalNumberInputWheelGuard";
import SearchableCountryCombobox from "@/components/common/SearchableCountryCombobox";

interface ProductShippingPricingSectionProps {
  doorToDoorDefaultUsd: number | null;
  countryRates: ProductShippingCountryRate[];
  onDoorToDoorDefaultChange: (value: number | null) => void;
  onCountryRatesChange: (rates: ProductShippingCountryRate[]) => void;
  errors?: Record<string, string>;
}

const COUNTRY_LOOKUP = new Map(
  ISO_COUNTRIES.map((c) => [c.code.toUpperCase(), c.name])
);

function parseRateInput(raw: unknown): number | null {
  return parseExplicitShippingRate(raw);
}

function isValidDecimalDraftInput(raw: string): boolean {
  const trimmed = raw.trim();
  if (trimmed === "") return true;
  if (!/^\d*\.?\d{0,8}$/.test(trimmed)) return false;
  const num = Number(trimmed);
  return Number.isFinite(num) && num >= 0 && num <= 100000;
}

export default function ProductShippingPricingSection({
  doorToDoorDefaultUsd,
  countryRates,
  onDoorToDoorDefaultChange,
  onCountryRatesChange,
  errors = {},
}: ProductShippingPricingSectionProps) {
  const [d2dDraft, setD2dDraft] = useState<string>(() =>
    formatRateInputValue(doorToDoorDefaultUsd)
  );
  const [rowDrafts, setRowDrafts] = useState<Record<string, string>>({});
  const [newCountryCode, setNewCountryCode] = useState<string>("");
  const [newDoorPrice, setNewDoorPrice] = useState<string>("");
  const [rowError, setRowError] = useState<string | null>(null);
  const [rowSavedNotice, setRowSavedNotice] = useState<string | null>(null);

  useEffect(() => {
    const formattedProp = formatRateInputValue(doorToDoorDefaultUsd);
    setD2dDraft((prev) => {
      if (prev.trim() === "" && doorToDoorDefaultUsd === null) return prev;
      const prevParsed = parseRateInput(prev);
      if (prevParsed === doorToDoorDefaultUsd) return prev;
      return formattedProp;
    });
  }, [doorToDoorDefaultUsd]);

  useEffect(() => {
    setRowDrafts((prev) => {
      const next: Record<string, string> = {};
      for (const row of countryRates) {
        const code = String(row.country_code || "").trim().toUpperCase();
        if (!code) continue;
        const propDoor = row.door_to_door_price_usd ?? row.doorToDoorPriceUsd ?? null;
        const existing = prev[code];
        const nextDoor =
          existing !== undefined &&
          (existing.trim() === ""
            ? propDoor === null
            : parseRateInput(existing) === parseRateInput(propDoor))
            ? existing
            : formatRateInputValue(propDoor);
        next[code] = nextDoor;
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

  const usedCountryCodes = useMemo(
    () => new Set(countryRates.map((r) => String(r.country_code || "").trim().toUpperCase())),
    [countryRates]
  );

  const availableCountries = useMemo(
    () => ISO_COUNTRIES.filter((c) => !usedCountryCodes.has(c.code.toUpperCase())),
    [usedCountryCodes]
  );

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
    onDoorToDoorDefaultChange(parseRateInput(raw));
  };

  const handleAddCountryRate = () => {
    setRowError(null);
    setRowSavedNotice(null);
    const code = newCountryCode.trim().toUpperCase();
    if (!code) {
      setRowError("Select a destination country before adding a Door-to-Door rate override.");
      return;
    }
    if (usedCountryCodes.has(code)) {
      setRowError(`Door-to-Door override for ${COUNTRY_LOOKUP.get(code) || code} (${code}) already exists.`);
      return;
    }

    const parsedDoor = newDoorPrice.trim() !== "" ? parseRateInput(newDoorPrice) : null;
    if (parsedDoor === null) {
      setRowError("Enter a valid non-negative Door-to-Door USD/piece override price.");
      return;
    }

    const countryDisplayName = COUNTRY_LOOKUP.get(code) || code;
    const nextRates: ProductShippingCountryRate[] = [
      ...countryRates,
      {
        country_code: code,
        country_name: countryDisplayName,
        door_to_door_price_usd: parsedDoor,
        fob_price_usd: null,
        currency: "USD",
        is_active: true,
      },
    ];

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
      const nextRates = countryRates.map((row) =>
        row.country_code.toUpperCase() === upperCode
          ? { ...row, door_to_door_price_usd: null, fob_price_usd: null }
          : row
      );
      onCountryRatesChange(nextRates);
      return;
    }

    const parsed = parseRateInput(rawValue);
    if (parsed === null) {
      return;
    }

    const nextRates = countryRates.map((row) =>
      row.country_code.toUpperCase() === upperCode
        ? { ...row, door_to_door_price_usd: parsed, fob_price_usd: null }
        : row
    );
    onCountryRatesChange(nextRates);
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
    onCountryRatesChange(
      countryRates.filter(
        (r) => r.country_code.toUpperCase() !== upperCode
      )
    );
  };

  return (
    <div className="bg-card border border-border/80 rounded-2xl p-5 sm:p-6 space-y-5 shadow-xs">
      {/* Section Header */}
      <div className="border-b border-border/60 pb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-bold text-foreground tracking-tight uppercase">
            DOOR-TO-DOOR SHIPPING PRICING (USD / PIECE)
          </h2>
          <p className="text-[11px] text-muted-foreground mt-0.5">
            Optional per-piece rates for Aramex / UPS Door-to-Door delivery (supports small decimals e.g.{" "}
            <code className="font-mono">0.00032</code>). FOB — Discuss Directly is always available to buyers without shipping rate configuration.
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
            Door-to-Door delivery will be unavailable until a rate is configured. FOB remains available.
          </span>
        </div>
      )}

      {/* Default Door-to-Door Shipping Price (Optional) */}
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
        <div className="relative max-w-md">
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
        <p className="text-[11px] text-muted-foreground leading-snug">
          Applied per piece for Door-to-Door orders unless a destination country override exists. Leave blank if Door-to-Door is unavailable (never coerced to $0).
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
                Set country-specific Door-to-Door rates per piece. Unlisted countries fall back to the Default Door-to-Door Price (if configured).
              </p>
            </div>
          </div>
          <span className="text-[11px] font-mono text-muted-foreground">
            {countryRates.length} {countryRates.length === 1 ? "country" : "countries"} configured
          </span>
        </div>

        {/* Add New Country Row */}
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
              countries={availableCountries}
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

        {/* Existing Country Overrides Table */}
        {countryRates.length > 0 && (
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
                {countryRates.map((row) => {
                  const code = String(row.country_code || "").toUpperCase();
                  const countryName = row.country_name || COUNTRY_LOOKUP.get(code) || code;
                  const draft = rowDrafts[code];
                  const doorVal = draft !== undefined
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
                            onChange={(e) =>
                              handleUpdateCountryRow(code, e.target.value)
                            }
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
                          title={`Remove ${countryName} override`}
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
  );
}
