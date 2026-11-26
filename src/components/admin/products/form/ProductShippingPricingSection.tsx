"use client";

import { useState, useMemo } from "react";
import { Plus, Trash2, Globe2, Truck, Ship, AlertCircle, CheckCircle2 } from "lucide-react";
import { ProductShippingCountryRate } from "@/types";
import { ISO_COUNTRIES } from "@/lib/data/countries";
import { parseExplicitShippingRate } from "@/lib/shipping-calculator";
import { handleNumberInputWheel } from "@/components/common/GlobalNumberInputWheelGuard";
import SearchableCountryCombobox from "@/components/common/SearchableCountryCombobox";

interface ProductShippingPricingSectionProps {
  doorToDoorDefaultUsd: number | null;
  fobDefaultUsd: number | null;
  countryRates: ProductShippingCountryRate[];
  onDoorToDoorDefaultChange: (value: number | null) => void;
  onFobDefaultChange: (value: number | null) => void;
  onCountryRatesChange: (rates: ProductShippingCountryRate[]) => void;
  errors?: Record<string, string>;
}

const COUNTRY_LOOKUP = new Map(
  ISO_COUNTRIES.map((c) => [c.code.toUpperCase(), c.name])
);

function parseRateInput(raw: string): number | null {
  const trimmed = raw.trim();
  if (trimmed === "") return null;
  const parsed = parseFloat(trimmed);
  if (!Number.isFinite(parsed) || parsed < 0) return null;
  return Math.round((parsed + Number.EPSILON) * 100) / 100;
}

export default function ProductShippingPricingSection({
  doorToDoorDefaultUsd,
  fobDefaultUsd,
  countryRates,
  onDoorToDoorDefaultChange,
  onFobDefaultChange,
  onCountryRatesChange,
  errors = {},
}: ProductShippingPricingSectionProps) {
  const [newCountryCode, setNewCountryCode] = useState<string>("");
  const [newDoorPrice, setNewDoorPrice] = useState<string>("");
  const [newFobPrice, setNewFobPrice] = useState<string>("");
  const [rowError, setRowError] = useState<string | null>(null);

  const hasValidDoor = parseExplicitShippingRate(doorToDoorDefaultUsd) !== null;
  const hasValidFob = parseExplicitShippingRate(fobDefaultUsd) !== null;
  const isDefaultComplete = hasValidDoor && hasValidFob;

  const usedCountryCodes = useMemo(
    () => new Set(countryRates.map((r) => String(r.country_code || "").trim().toUpperCase())),
    [countryRates]
  );

  const availableCountries = useMemo(
    () => ISO_COUNTRIES.filter((c) => !usedCountryCodes.has(c.code.toUpperCase())),
    [usedCountryCodes]
  );

  const handleAddCountryRate = () => {
    setRowError(null);
    const code = newCountryCode.trim().toUpperCase();
    if (!code) {
      setRowError("Select a destination country before adding a country-specific rate.");
      return;
    }
    if (usedCountryCodes.has(code)) {
      setRowError(`Country override for ${COUNTRY_LOOKUP.get(code) || code} (${code}) already exists.`);
      return;
    }

    const parsedDoor = newDoorPrice.trim() !== "" ? parseRateInput(newDoorPrice) : null;
    const parsedFob = newFobPrice.trim() !== "" ? parseRateInput(newFobPrice) : null;

    if (newDoorPrice.trim() !== "" && parsedDoor === null) {
      setRowError("Door-to-Door override price must be a non-negative USD number.");
      return;
    }
    if (newFobPrice.trim() !== "" && parsedFob === null) {
      setRowError("FOB override price must be a non-negative USD number.");
      return;
    }
    if (parsedDoor === null && parsedFob === null) {
      setRowError("Enter at least one Door-to-Door or FOB per-piece rate for this country.");
      return;
    }

    const nextRates: ProductShippingCountryRate[] = [
      ...countryRates,
      {
        country_code: code,
        country_name: COUNTRY_LOOKUP.get(code) || code,
        door_to_door_price_usd: parsedDoor,
        fob_price_usd: parsedFob,
        currency: "USD",
        is_active: true,
      },
    ];

    onCountryRatesChange(nextRates);
    setNewCountryCode("");
    setNewDoorPrice("");
    setNewFobPrice("");
  };

  const handleUpdateCountryRow = (
    countryCode: string,
    field: "door_to_door_price_usd" | "fob_price_usd",
    rawValue: string
  ) => {
    setRowError(null);
    const parsed = rawValue.trim() === "" ? null : parseRateInput(rawValue);
    if (rawValue.trim() !== "" && parsed === null) {
      return;
    }

    const nextRates = countryRates.map((row) =>
      row.country_code.toUpperCase() === countryCode.toUpperCase()
        ? { ...row, [field]: parsed }
        : row
    );
    onCountryRatesChange(nextRates);
  };

  const handleRemoveCountryRow = (countryCode: string) => {
    setRowError(null);
    onCountryRatesChange(
      countryRates.filter(
        (r) => r.country_code.toUpperCase() !== countryCode.toUpperCase()
      )
    );
  };

  return (
    <div className="bg-card border border-border/80 rounded-2xl p-5 sm:p-6 space-y-5 shadow-xs">
      {/* Section Header */}
      <div className="border-b border-border/60 pb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-bold text-foreground tracking-tight uppercase">
            SHIPPING PRICING (USD / PIECE)
          </h2>
          <p className="text-[11px] text-muted-foreground mt-0.5">
            Required product-level per-piece rates for Door-to-Door and FOB orders. Never prefilled automatically.
          </p>
        </div>

        <span
          className={`inline-flex items-center gap-1.5 text-[10px] font-bold px-2.5 py-1 rounded-full uppercase tracking-wider border ${
            isDefaultComplete
              ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/25"
              : "bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/25"
          }`}
        >
          {isDefaultComplete ? (
            <>
              <CheckCircle2 size={12} />
              <span>Shipping Pricing Ready</span>
            </>
          ) : (
            <>
              <AlertCircle size={12} />
              <span>Both Defaults Required to Publish</span>
            </>
          )}
        </span>
      </div>

      {/* Mandatory Product Default Shipping Prices */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        {/* Default Door-to-Door */}
        <div className="p-4 rounded-xl bg-secondary/30 border border-border/70 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <label
              htmlFor="product-shipping-d2d-default"
              className="text-xs font-bold uppercase tracking-wider text-foreground flex items-center gap-1.5"
            >
              <Truck size={14} className="text-primary" />
              <span>Default Door-to-Door Price *</span>
            </label>
            <span className="text-[10px] font-mono font-bold uppercase text-muted-foreground">
              Aramex / UPS
            </span>
          </div>
          <div className="relative">
            <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-xs font-bold text-muted-foreground">
              $
            </span>
            <input
              id="product-shipping-d2d-default"
              type="number"
              min="0"
              max="100000"
              step="0.01"
              value={
                doorToDoorDefaultUsd !== null && doorToDoorDefaultUsd !== undefined
                  ? doorToDoorDefaultUsd
                  : ""
              }
              onWheel={handleNumberInputWheel}
              onChange={(e) => onDoorToDoorDefaultChange(parseRateInput(e.target.value))}
              placeholder="Enter USD / piece"
              className={`w-full h-10 pl-7 pr-16 rounded-xl border bg-card text-xs font-mono font-semibold text-foreground tabular-nums focus:outline-none focus:ring-2 focus:ring-ring/40 ${
                errors.shipping_door_to_door_default_usd ? "border-red-500" : "border-border"
              }`}
            />
            <span className="absolute right-3.5 top-1/2 -translate-y-1/2 text-[10px] font-bold uppercase text-muted-foreground">
              USD / PC
            </span>
          </div>
          <p className="text-[11px] text-muted-foreground leading-snug">
            Applied per piece for global Door-to-Door orders unless a country override exists. Leave blank only in Draft.
          </p>
          {errors.shipping_door_to_door_default_usd && (
            <p className="text-xs font-semibold text-red-600 dark:text-red-400">
              {errors.shipping_door_to_door_default_usd}
            </p>
          )}
        </div>

        {/* Default FOB */}
        <div className="p-4 rounded-xl bg-secondary/30 border border-border/70 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <label
              htmlFor="product-shipping-fob-default"
              className="text-xs font-bold uppercase tracking-wider text-foreground flex items-center gap-1.5"
            >
              <Ship size={14} className="text-primary" />
              <span>Default FOB Price *</span>
            </label>
            <span className="text-[10px] font-mono font-bold uppercase text-muted-foreground">
              Buyer Forwarder
            </span>
          </div>
          <div className="relative">
            <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-xs font-bold text-muted-foreground">
              $
            </span>
            <input
              id="product-shipping-fob-default"
              type="number"
              min="0"
              max="100000"
              step="0.01"
              value={
                fobDefaultUsd !== null && fobDefaultUsd !== undefined
                  ? fobDefaultUsd
                  : ""
              }
              onWheel={handleNumberInputWheel}
              onChange={(e) => onFobDefaultChange(parseRateInput(e.target.value))}
              placeholder="Enter USD / piece"
              className={`w-full h-10 pl-7 pr-16 rounded-xl border bg-card text-xs font-mono font-semibold text-foreground tabular-nums focus:outline-none focus:ring-2 focus:ring-ring/40 ${
                errors.shipping_fob_default_usd ? "border-red-500" : "border-border"
              }`}
            />
            <span className="absolute right-3.5 top-1/2 -translate-y-1/2 text-[10px] font-bold uppercase text-muted-foreground">
              USD / PC
            </span>
          </div>
          <p className="text-[11px] text-muted-foreground leading-snug">
            Applied per piece for FOB orders (enter <code className="font-mono">0.00</code> explicitly if zero charge; blank blocks publish).
          </p>
          {errors.shipping_fob_default_usd && (
            <p className="text-xs font-semibold text-red-600 dark:text-red-400">
              {errors.shipping_fob_default_usd}
            </p>
          )}
        </div>
      </div>

      {/* Country-Specific Overrides */}
      <div className="p-4 rounded-xl bg-secondary/20 border border-border/70 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Globe2 size={15} className="text-primary" />
            <div>
              <h3 className="text-xs font-bold uppercase tracking-wider text-foreground">
                Country-Specific Rate Overrides (Optional)
              </h3>
              <p className="text-[11px] text-muted-foreground">
                Independent overrides per country and method. Leave either method blank to fall back to that method&apos;s product default.
              </p>
            </div>
          </div>
          <span className="text-[11px] font-mono text-muted-foreground">
            {countryRates.length} {countryRates.length === 1 ? "country" : "countries"} configured
          </span>
        </div>

        {/* Add New Country Row */}
        <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5 items-end p-3 rounded-xl bg-card border border-border/60">
          <div className="md:col-span-5">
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
                setNewCountryCode(code);
              }}
              countries={availableCountries}
              placeholder="Select country..."
              searchPlaceholder="Search country or country code..."
              variant="admin"
              testIdPrefix="admin-shipping-country"
            />
          </div>

          <div className="md:col-span-3">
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
              step="0.01"
              value={newDoorPrice}
              onWheel={handleNumberInputWheel}
              onChange={(e) => {
                setRowError(null);
                setNewDoorPrice(e.target.value);
              }}
              placeholder={hasValidDoor ? `Default: $${Number(doorToDoorDefaultUsd).toFixed(2)}` : "Optional"}
              className="w-full h-9 px-3 rounded-lg border border-border bg-background text-xs font-mono text-foreground tabular-nums focus:outline-none focus:ring-2 focus:ring-ring/40"
            />
          </div>

          <div className="md:col-span-3">
            <label
              htmlFor="new-shipping-country-fob"
              className="block text-[10px] font-bold uppercase tracking-wider text-muted-foreground mb-1"
            >
              FOB ($/pc)
            </label>
            <input
              id="new-shipping-country-fob"
              type="number"
              min="0"
              step="0.01"
              value={newFobPrice}
              onWheel={handleNumberInputWheel}
              onChange={(e) => {
                setRowError(null);
                setNewFobPrice(e.target.value);
              }}
              placeholder={hasValidFob ? `Default: $${Number(fobDefaultUsd).toFixed(2)}` : "Optional"}
              className="w-full h-9 px-3 rounded-lg border border-border bg-background text-xs font-mono text-foreground tabular-nums focus:outline-none focus:ring-2 focus:ring-ring/40"
            />
          </div>

          <div className="md:col-span-1">
            <button
              type="button"
              id="add-shipping-country-rate-btn"
              onClick={handleAddCountryRate}
              className="w-full h-9 px-3 rounded-lg bg-foreground text-background hover:opacity-90 text-xs font-bold inline-flex items-center justify-center gap-1 cursor-pointer transition-opacity"
              title="Add country shipping rate"
            >
              <Plus size={14} />
              <span className="md:hidden">Add Country Rate</span>
            </button>
          </div>
        </div>

        {(rowError || errors.shipping_country_rates) && (
          <p className="text-xs font-semibold text-red-600 dark:text-red-400">
            {rowError || errors.shipping_country_rates}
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
                  <th className="py-2.5 px-3 font-bold">FOB (USD/pc)</th>
                  <th className="py-2.5 px-3 font-bold text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/60">
                {countryRates.map((row) => {
                  const code = String(row.country_code || "").toUpperCase();
                  const countryName = row.country_name || COUNTRY_LOOKUP.get(code) || code;
                  const doorVal =
                    row.door_to_door_price_usd !== null && row.door_to_door_price_usd !== undefined
                      ? String(row.door_to_door_price_usd)
                      : "";
                  const fobVal =
                    row.fob_price_usd !== null && row.fob_price_usd !== undefined
                      ? String(row.fob_price_usd)
                      : "";

                  return (
                    <tr key={code} className="hover:bg-secondary/20">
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
                            step="0.01"
                            value={doorVal}
                            onWheel={handleNumberInputWheel}
                            onChange={(e) =>
                              handleUpdateCountryRow(code, "door_to_door_price_usd", e.target.value)
                            }
                            placeholder={
                              hasValidDoor
                                ? `Default: $${Number(doorToDoorDefaultUsd).toFixed(2)}`
                                : "Use default"
                            }
                            aria-label={`${countryName} Door-to-Door price per piece`}
                            className="w-32 h-8 px-2.5 rounded-lg border border-border bg-background text-xs font-mono tabular-nums text-foreground focus:outline-none focus:ring-2 focus:ring-ring/40"
                          />
                          {doorVal === "" && hasValidDoor && (
                            <span className="text-[10px] text-muted-foreground whitespace-nowrap">
                              Uses default
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="py-2 px-3">
                        <div className="flex items-center gap-2">
                          <input
                            type="number"
                            min="0"
                            step="0.01"
                            value={fobVal}
                            onWheel={handleNumberInputWheel}
                            onChange={(e) =>
                              handleUpdateCountryRow(code, "fob_price_usd", e.target.value)
                            }
                            placeholder={
                              hasValidFob
                                ? `Default: $${Number(fobDefaultUsd).toFixed(2)}`
                                : "Use default"
                            }
                            aria-label={`${countryName} FOB price per piece`}
                            className="w-32 h-8 px-2.5 rounded-lg border border-border bg-background text-xs font-mono tabular-nums text-foreground focus:outline-none focus:ring-2 focus:ring-ring/40"
                          />
                          {fobVal === "" && hasValidFob && (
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
