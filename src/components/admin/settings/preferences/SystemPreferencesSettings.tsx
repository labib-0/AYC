"use client";

import React, { useState, useEffect } from "react";
import { DollarSign, Package, ShieldCheck, Save, AlertCircle, Plane, Scale, Calculator, Lock } from "lucide-react";
import { mockStore } from "@/lib/mock-data/mock-store";
import { shippingService, type ShippingRatePreviewResponse } from "@/services/shipping.service";
import { GoogleTagsManager } from "@/components/admin/homepage/GoogleTagsManager";
import { useAdminAuth } from "@/lib/AdminAuthContext";
import { ADMIN_PERMISSIONS } from "@/lib/permissions";
import { useSiteSettings } from "@/lib/SiteSettingsContext";

export interface SystemPreferencesSettingsProps {
  onNotify: (message: string) => void;
}

export default function SystemPreferencesSettings({ onNotify }: SystemPreferencesSettingsProps) {
  const { canAny, isSuperAdmin } = useAdminAuth();
  const { refreshSettings } = useSiteSettings();
  const canEditShippingRate = isSuperAdmin || canAny([ADMIN_PERMISSIONS.SHIPPING_RATE_MANAGE, ADMIN_PERMISSIONS.SETTINGS_EDIT]);

  const [defaultIncoterm, setDefaultIncoterm] = useState("FOB Dhaka");
  const [defaultCartonSpec, setDefaultCartonSpec] = useState("Standard 5-ply export master carton (60x40x30 cm)");
  const [defaultQualityStandard, setDefaultQualityStandard] = useState("AQL 2.5 Major");
  const [defaultPaginationSize, setDefaultPaginationSize] = useState(20);
  const [aramexEnabled, setAramexEnabled] = useState(false);
  const [togglingAramex, setTogglingAramex] = useState(false);

  // Weight-Based Shipping Rate (USD/kg) state — persisted exclusively to backend DB
  const [ratePerKgUsd, setRatePerKgUsd] = useState<string>("12.00");
  const [weightShippingEnabled, setWeightShippingEnabled] = useState<boolean>(true);
  const [defaultCartonLengthCm, setDefaultCartonLengthCm] = useState<string>("60");
  const [defaultCartonWidthCm, setDefaultCartonWidthCm] = useState<string>("40");
  const [defaultCartonHeightCm, setDefaultCartonHeightCm] = useState<string>("30");
  const [savingPackagingDefaults, setSavingPackagingDefaults] = useState<boolean>(false);
  const [loadingShippingSettings, setLoadingShippingSettings] = useState<boolean>(true);
  const [savingShippingRate, setSavingShippingRate] = useState<boolean>(false);
  const [sandboxWeightKg, setSandboxWeightKg] = useState<string>("45");
  const [sandboxQuantity, setSandboxQuantity] = useState<string>("232");
  const [sandboxGoodsValue, setSandboxGoodsValue] = useState<string>("324.80");
  const [sandboxPreview, setSandboxPreview] = useState<ShippingRatePreviewResponse | null>(null);
  const [sandboxLoading, setSandboxLoading] = useState<boolean>(false);

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const data = mockStore.getSystemPreferences();
    setDefaultIncoterm(data.defaultIncoterm || "FOB Dhaka");
    setDefaultCartonSpec(data.defaultCartonSpec || "Standard 5-ply export master carton (60x40x30 cm)");
    setDefaultQualityStandard(data.defaultQualityStandard || "AQL 2.5 Major");
    setDefaultPaginationSize(data.defaultPaginationSize || 20);

    let mounted = true;
    setLoadingShippingSettings(true);
    shippingService
      .getAdminSettings()
      .catch(() => shippingService.getSettings())
      .then((s) => {
        if (!mounted) return;
        setAramexEnabled(Boolean(s.aramex_enabled));
        setRatePerKgUsd(Number(s.shipping_rate_per_kg_usd ?? 12.0).toFixed(2));
        setWeightShippingEnabled(s.weight_shipping_enabled !== false);
        setDefaultCartonLengthCm(String(Number(s.default_carton_length_cm ?? s.packaging_defaults?.default_carton_length_cm ?? 60)));
        setDefaultCartonWidthCm(String(Number(s.default_carton_width_cm ?? s.packaging_defaults?.default_carton_width_cm ?? 40)));
        setDefaultCartonHeightCm(String(Number(s.default_carton_height_cm ?? s.packaging_defaults?.default_carton_height_cm ?? 30)));
      })
      .catch((err: any) => {
        if (mounted) {
          setError(err?.message || "Failed to load shipping configuration from backend.");
        }
      })
      .finally(() => {
        if (mounted) setLoadingShippingSettings(false);
      });

    return () => {
      mounted = false;
    };
  }, []);

  const handleSaveWeightShippingSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canEditShippingRate) return;
    setError(null);

    const numericRate = Number(ratePerKgUsd);
    if (!Number.isFinite(numericRate) || numericRate < 0 || numericRate > 10000) {
      setError("Shipping rate per kg must be a valid USD amount between $0.00 and $10,000.00.");
      return;
    }

    setSavingShippingRate(true);
    try {
      const res = await shippingService.updateAdminSettings({
        shipping_rate_per_kg_usd: Math.round(numericRate * 100) / 100,
        weight_shipping_enabled: weightShippingEnabled,
      });
      setRatePerKgUsd(Number(res.shipping_rate_per_kg_usd ?? numericRate).toFixed(2));
      setWeightShippingEnabled(res.weight_shipping_enabled !== false);
      await refreshSettings().catch(() => {});
      onNotify(
        `Weight-based shipping rate updated to $${Number(res.shipping_rate_per_kg_usd ?? numericRate).toFixed(2)}/kg (${
          res.weight_shipping_enabled !== false ? "Enabled" : "Disabled"
        }).`
      );
    } catch (err: any) {
      setError(err?.message || "Failed to update weight-based shipping settings.");
    } finally {
      setSavingShippingRate(false);
    }
  };

  const handleSavePackagingDefaults = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canEditShippingRate) return;
    setError(null);

    const len = Number(defaultCartonLengthCm);
    const wid = Number(defaultCartonWidthCm);
    const hgt = Number(defaultCartonHeightCm);

    if (!Number.isFinite(len) || len <= 0 || len > 10000) {
      setError("Default carton length must be a positive number in cm (> 0).");
      return;
    }
    if (!Number.isFinite(wid) || wid <= 0 || wid > 10000) {
      setError("Default carton width must be a positive number in cm (> 0).");
      return;
    }
    if (!Number.isFinite(hgt) || hgt <= 0 || hgt > 10000) {
      setError("Default carton height must be a positive number in cm (> 0).");
      return;
    }

    setSavingPackagingDefaults(true);
    try {
      const res = await shippingService.updateAdminSettings({
        default_carton_length_cm: Math.round(len * 100) / 100,
        default_carton_width_cm: Math.round(wid * 100) / 100,
        default_carton_height_cm: Math.round(hgt * 100) / 100,
        default_carton_dimension_unit: "cm",
      });
      const updatedL = Number(res.default_carton_length_cm ?? res.packaging_defaults?.default_carton_length_cm ?? len);
      const updatedW = Number(res.default_carton_width_cm ?? res.packaging_defaults?.default_carton_width_cm ?? wid);
      const updatedH = Number(res.default_carton_height_cm ?? res.packaging_defaults?.default_carton_height_cm ?? hgt);
      setDefaultCartonLengthCm(String(updatedL));
      setDefaultCartonWidthCm(String(updatedW));
      setDefaultCartonHeightCm(String(updatedH));
      await refreshSettings().catch(() => {});
      onNotify(
        `Packaging default carton dimensions updated to ${updatedL} × ${updatedW} × ${updatedH} cm for newly created products.`
      );
    } catch (err: any) {
      setError(err?.message || "Failed to update packaging carton defaults.");
    } finally {
      setSavingPackagingDefaults(false);
    }
  };

  const handlePreviewSandbox = async () => {
    setError(null);
    const weight = Math.max(0, Number(sandboxWeightKg) || 0);
    const rate = Math.max(0, Number(ratePerKgUsd) || 0);
    const qty = Math.max(0, Math.round(Number(sandboxQuantity) || 0));
    const goods = Math.max(0, Number(sandboxGoodsValue) || 0);

    setSandboxLoading(true);
    try {
      const preview = await shippingService.previewShippingRate({
        weight_kg: weight,
        rate_per_kg_usd: rate,
        quantity: qty,
        goods_value: goods,
      });
      setSandboxPreview(preview);
    } catch (err: any) {
      // Fallback inline math strictly for display when sandbox preview is throttled/offline
      const shippingCost = Math.round(weight * rate * 100) / 100;
      const totalPayable = Math.round((goods + shippingCost) * 100) / 100;
      setSandboxPreview({
        weight_kg: weight,
        rate_per_kg_usd: rate,
        shipping_cost: shippingCost,
        quantity: qty,
        shipping_per_piece: qty > 0 ? Math.round((shippingCost / qty) * 100) / 100 : null,
        goods_value: goods,
        total_payable: totalPayable,
        effective_unit_price_with_shipping: qty > 0 ? Math.round((totalPayable / qty) * 100) / 100 : null,
        currency: "USD",
      });
      if (err?.status === 403) {
        setError(err?.message || "Preview requires shipping rate management permission.");
      }
    } finally {
      setSandboxLoading(false);
    }
  };

  const handleToggleAramex = async () => {
    if (!canEditShippingRate) return;
    setTogglingAramex(true);
    setError(null);
    try {
      const nextState = !aramexEnabled;
      const res = await shippingService.updateAdminSettings({ aramex_enabled: nextState });
      setAramexEnabled(Boolean(res.aramex_enabled));
      await refreshSettings().catch(() => {});
      onNotify(`Aramex shipping ${res.aramex_enabled ? "enabled" : "disabled"} successfully.`);
    } catch (err: any) {
      setError(err?.message || "Failed to update Aramex shipping setting.");
    } finally {
      setTogglingAramex(false);
    }
  };

  const handleSavePreferences = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSaving(true);
    try {
      mockStore.saveSystemPreferences({
        defaultIncoterm,
        defaultCartonSpec: defaultCartonSpec.trim(),
        defaultQualityStandard,
        defaultPaginationSize: Number(defaultPaginationSize) || 20,
      });

      onNotify("System preferences saved successfully.");
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Failed to save preferences.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      {error && (
        <div className="p-3.5 rounded-xl bg-destructive/10 border border-destructive/20 text-destructive text-xs flex items-center gap-2.5">
          <AlertCircle size={15} className="shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Weight-Based Shipping Rate (Door-to-Door USD/kg) Administration Card */}
      <form
        onSubmit={handleSaveWeightShippingSettings}
        className="p-6 bg-card border border-border/80 rounded-2xl shadow-xs space-y-5"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 border-b border-border/60 pb-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
              <Scale size={16} />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm font-bold text-foreground">
                Weight-Based Shipping Rate (Door-to-Door USD/kg)
              </h3>
              <p className="text-xs text-muted-foreground">
                Configure the authoritative global per-kilogram air freight rate applied to Door-to-Door wholesale orders.
              </p>
            </div>
          </div>
          <span
            className={`inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-0.5 rounded-full border self-start sm:self-auto shrink-0 ${
              weightShippingEnabled
                ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20"
                : "bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/20"
            }`}
          >
            <span>
              {loadingShippingSettings
                ? "Loading..."
                : weightShippingEnabled
                ? `Active · $${Number(ratePerKgUsd || 0).toFixed(2)}/kg`
                : "Door-to-Door Disabled"}
            </span>
          </span>
        </div>

        {!canEditShippingRate && (
          <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/20 text-amber-700 dark:text-amber-400 text-xs flex items-center gap-2">
            <Lock size={14} className="shrink-0" />
            <span>
              View-only mode. Modifying shipping rates requires <code className="font-mono font-semibold">shipping.rate.manage</code> or{" "}
              <code className="font-mono font-semibold">settings.edit</code> permission.
            </span>
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <label
              htmlFor="shipping-rate-per-kg-usd"
              className="text-xs font-semibold text-foreground block"
            >
              Global Per-Kilogram Shipping Rate (USD / kg)
            </label>
            <div className="relative flex items-center">
              <span className="absolute left-3.5 text-xs font-bold text-muted-foreground">$</span>
              <input
                id="shipping-rate-per-kg-usd"
                type="number"
                step="0.01"
                min="0"
                max="10000"
                value={ratePerKgUsd}
                disabled={!canEditShippingRate || loadingShippingSettings || savingShippingRate}
                onChange={(e) => setRatePerKgUsd(e.target.value)}
                className="w-full pl-7 pr-16 py-2.5 bg-secondary/40 border border-border rounded-xl text-sm font-mono font-bold text-foreground focus:outline-none focus:ring-2 focus:ring-primary/40 disabled:opacity-60"
              />
              <span className="absolute right-3.5 text-[11px] font-bold uppercase text-muted-foreground">
                USD / kg
              </span>
            </div>
            <p className="text-[11px] text-muted-foreground leading-relaxed">
              Changes apply exclusively to future estimates and new checkouts. Existing placed orders keep their recorded rate and totals.
            </p>
          </div>

          <div className="p-4 rounded-xl bg-secondary/30 border border-border/70 flex flex-col justify-between gap-3">
            <div className="space-y-1">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-foreground">
                  Enable Door-to-Door Weight Shipping
                </span>
                <button
                  type="button"
                  disabled={!canEditShippingRate || loadingShippingSettings || savingShippingRate}
                  onClick={() => setWeightShippingEnabled((prev) => !prev)}
                  className={`px-3 py-1 rounded-lg text-[11px] font-bold transition-all cursor-pointer disabled:opacity-50 ${
                    weightShippingEnabled
                      ? "bg-emerald-600 text-white"
                      : "bg-secondary text-muted-foreground border border-border"
                  }`}
                >
                  {weightShippingEnabled ? "Enabled [ ON ]" : "Disabled [ OFF ]"}
                </button>
              </div>
              <p className="text-[11px] text-muted-foreground leading-relaxed">
                When enabled, product pages and checkout default to Door-to-Door (Aramex / UPS) weight-based shipping whenever product weights are configured. Discuss Directly remains available for export desk coordination.
              </p>
            </div>
          </div>
        </div>

        {/* Interactive Rate Simulator Sandbox */}
        <div className="p-4 rounded-xl bg-secondary/20 border border-border/70 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Calculator size={14} className="text-primary" />
              <span className="text-xs font-bold uppercase tracking-wider text-foreground">
                Rate Simulation Sandbox
              </span>
            </div>
            <button
              type="button"
              onClick={handlePreviewSandbox}
              disabled={sandboxLoading}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-secondary hover:bg-secondary/80 border border-border text-xs font-semibold text-foreground cursor-pointer transition-colors"
            >
              {sandboxLoading ? "Calculating..." : "Calculate Preview"}
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="text-[11px] font-semibold text-muted-foreground block mb-1">
                Total Shipment Weight (kg)
              </label>
              <input
                type="number"
                step="0.01"
                min="0"
                value={sandboxWeightKg}
                onChange={(e) => setSandboxWeightKg(e.target.value)}
                className="w-full px-3 py-1.5 bg-card border border-border rounded-lg text-xs font-mono text-foreground"
              />
            </div>
            <div>
              <label className="text-[11px] font-semibold text-muted-foreground block mb-1">
                Total Quantity (pcs)
              </label>
              <input
                type="number"
                step="1"
                min="1"
                value={sandboxQuantity}
                onChange={(e) => setSandboxQuantity(e.target.value)}
                className="w-full px-3 py-1.5 bg-card border border-border rounded-lg text-xs font-mono text-foreground"
              />
            </div>
            <div>
              <label className="text-[11px] font-semibold text-muted-foreground block mb-1">
                Goods Subtotal (USD)
              </label>
              <input
                type="number"
                step="0.01"
                min="0"
                value={sandboxGoodsValue}
                onChange={(e) => setSandboxGoodsValue(e.target.value)}
                className="w-full px-3 py-1.5 bg-card border border-border rounded-lg text-xs font-mono text-foreground"
              />
            </div>
          </div>

          {(() => {
            const w = Math.max(0, Number(sandboxWeightKg) || 0);
            const r = Math.max(0, Number(ratePerKgUsd) || 0);
            const q = Math.max(0, Math.round(Number(sandboxQuantity) || 0));
            const g = Math.max(0, Number(sandboxGoodsValue) || 0);
            const liveShip = sandboxPreview ? sandboxPreview.shipping_cost : Math.round(w * r * 100) / 100;
            const liveTotal = sandboxPreview ? sandboxPreview.total_payable : Math.round((g + liveShip) * 100) / 100;
            const livePerPc = q > 0 ? Math.round((liveShip / q) * 100) / 100 : 0;
            const liveEffUnit = q > 0 ? Math.round((liveTotal / q) * 100) / 100 : 0;
            return (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1 text-xs">
                <div className="p-2.5 rounded-lg bg-card border border-border/60">
                  <span className="text-[10px] uppercase text-muted-foreground block">Est. Shipping Fee</span>
                  <span className="font-mono font-bold text-foreground">${liveShip.toFixed(2)}</span>
                </div>
                <div className="p-2.5 rounded-lg bg-card border border-border/60">
                  <span className="text-[10px] uppercase text-muted-foreground block">Shipping / Piece</span>
                  <span className="font-mono font-bold text-foreground">${livePerPc.toFixed(2)}/pc</span>
                </div>
                <div className="p-2.5 rounded-lg bg-card border border-border/60">
                  <span className="text-[10px] uppercase text-muted-foreground block">Landed / Piece</span>
                  <span className="font-mono font-bold text-foreground">${liveEffUnit.toFixed(2)}/pc</span>
                </div>
                <div className="p-2.5 rounded-lg bg-primary/10 border border-primary/20">
                  <span className="text-[10px] uppercase text-primary block font-semibold">Total Payable</span>
                  <span className="font-mono font-bold text-primary">${liveTotal.toFixed(2)}</span>
                </div>
              </div>
            );
          })()}
        </div>

        <div className="pt-2 border-t border-border/60 flex items-center justify-end">
          <button
            type="submit"
            disabled={!canEditShippingRate || loadingShippingSettings || savingShippingRate}
            className="inline-flex items-center gap-2 px-5 py-2 rounded-xl bg-primary text-primary-foreground text-xs font-bold uppercase tracking-wider hover:opacity-90 disabled:opacity-50 transition-all cursor-pointer shadow-sm"
          >
            <Save size={14} />
            <span>{savingShippingRate ? "Saving Rate..." : "Save Shipping Rate"}</span>
          </button>
        </div>
      </form>

      {/* Dedicated Packaging Defaults (Default Carton Dimensions) Card */}
      <form
        id="packaging-defaults-settings-card"
        onSubmit={handleSavePackagingDefaults}
        className="p-6 bg-card border border-border/80 rounded-2xl shadow-xs space-y-5"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 border-b border-border/60 pb-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
              <Package size={16} />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm font-bold text-foreground">
                Packaging Defaults (Master Carton Dimensions)
              </h3>
              <p className="text-xs text-muted-foreground">
                Prepopulates carton dimensions on newly created product packaging profiles. Changing defaults never overwrites customized existing products.
              </p>
            </div>
          </div>
          <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-0.5 rounded-full border bg-secondary text-foreground border-border/80 self-start sm:self-auto shrink-0 font-mono">
            {defaultCartonLengthCm || "60"} × {defaultCartonWidthCm || "40"} × {defaultCartonHeightCm || "30"} cm
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="space-y-1.5">
            <label htmlFor="default-carton-length-cm" className="text-xs font-semibold text-foreground block">
              Default Carton Length (cm)
            </label>
            <input
              id="default-carton-length-cm"
              type="number"
              step="0.01"
              min="0.01"
              max="10000"
              value={defaultCartonLengthCm}
              disabled={!canEditShippingRate || loadingShippingSettings || savingPackagingDefaults}
              onChange={(e) => setDefaultCartonLengthCm(e.target.value)}
              className="w-full px-3.5 py-2 bg-secondary/40 border border-border rounded-xl text-sm font-mono font-bold text-foreground focus:outline-none focus:ring-2 focus:ring-primary/40 disabled:opacity-60"
            />
          </div>
          <div className="space-y-1.5">
            <label htmlFor="default-carton-width-cm" className="text-xs font-semibold text-foreground block">
              Default Carton Width (cm)
            </label>
            <input
              id="default-carton-width-cm"
              type="number"
              step="0.01"
              min="0.01"
              max="10000"
              value={defaultCartonWidthCm}
              disabled={!canEditShippingRate || loadingShippingSettings || savingPackagingDefaults}
              onChange={(e) => setDefaultCartonWidthCm(e.target.value)}
              className="w-full px-3.5 py-2 bg-secondary/40 border border-border rounded-xl text-sm font-mono font-bold text-foreground focus:outline-none focus:ring-2 focus:ring-primary/40 disabled:opacity-60"
            />
          </div>
          <div className="space-y-1.5">
            <label htmlFor="default-carton-height-cm" className="text-xs font-semibold text-foreground block">
              Default Carton Height (cm)
            </label>
            <input
              id="default-carton-height-cm"
              type="number"
              step="0.01"
              min="0.01"
              max="10000"
              value={defaultCartonHeightCm}
              disabled={!canEditShippingRate || loadingShippingSettings || savingPackagingDefaults}
              onChange={(e) => setDefaultCartonHeightCm(e.target.value)}
              className="w-full px-3.5 py-2 bg-secondary/40 border border-border rounded-xl text-sm font-mono font-bold text-foreground focus:outline-none focus:ring-2 focus:ring-primary/40 disabled:opacity-60"
            />
          </div>
        </div>

        <div className="pt-2 border-t border-border/60 flex items-center justify-end">
          <button
            type="submit"
            disabled={!canEditShippingRate || loadingShippingSettings || savingPackagingDefaults}
            className="inline-flex items-center gap-2 px-5 py-2 rounded-xl bg-primary text-primary-foreground text-xs font-bold uppercase tracking-wider hover:opacity-90 disabled:opacity-50 transition-all cursor-pointer shadow-sm"
          >
            <Save size={14} />
            <span>{savingPackagingDefaults ? "Saving Defaults..." : "Save Packaging Defaults"}</span>
          </button>
        </div>
      </form>

      {/* Shipping Method Administration Card */}
      <div className="p-6 bg-card border border-border/80 rounded-2xl shadow-xs space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 border-b border-border/60 pb-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
              <Plane size={16} />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm font-bold text-foreground">Carrier &amp; Shipping Services</h3>
              <p className="text-xs text-muted-foreground">
                Control active logistics options presented to international B2B buyers at checkout.
              </p>
            </div>
          </div>
          <span className={`inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-0.5 rounded-full border self-start sm:self-auto shrink-0 ${
            aramexEnabled 
              ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20" 
              : "bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/20"
          }`}>
            <span>{aramexEnabled ? "Aramex Active" : "Aramex Disabled"}</span>
          </span>
        </div>

        <div className="p-4 rounded-xl bg-secondary/30 border border-border/70 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1 min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm font-bold text-foreground">Aramex Priority Air Express</span>
              <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full uppercase tracking-wider ${
                aramexEnabled ? "bg-emerald-500/10 text-emerald-600" : "bg-muted text-muted-foreground"
              }`}>
                {aramexEnabled ? "Available at Checkout" : "Greyed Out / Unavailable"}
              </span>
            </div>
            <p className="text-xs text-muted-foreground leading-relaxed">
              Customers always see Door to Door (Aramex / UPS @ ${Number(ratePerKgUsd || 12).toFixed(2)}/kg) and Discuss Directly at checkout. Carrier selection is managed internally by export operations.
            </p>
          </div>
          <div className="shrink-0 flex items-center gap-3 w-full sm:w-auto">
            <button
              type="button"
              onClick={handleToggleAramex}
              disabled={!canEditShippingRate || togglingAramex}
              className={`w-full sm:w-auto justify-center px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-2 disabled:opacity-50 ${
                aramexEnabled
                  ? "bg-emerald-600 hover:bg-emerald-700 text-white shadow-xs"
                  : "bg-secondary text-foreground hover:bg-secondary/80 border border-border/80"
              }`}
            >
              <span>{aramexEnabled ? "Enabled [ ON ]" : "Disabled [ OFF ]"}</span>
            </button>
          </div>
        </div>
      </div>

      {/* Currency Standard Card */}
      <div className="p-6 bg-card border border-border/80 rounded-2xl shadow-xs space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-border/60 pb-3.5">
          <div className="flex items-start sm:items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0 mt-0.5 sm:mt-0">
              <DollarSign size={16} />
            </div>
            <div className="min-w-0 space-y-0.5">
              <h3 className="text-sm font-bold text-foreground">Operational Currency</h3>
              <p className="text-xs text-muted-foreground leading-relaxed">
                Base foreign exchange valuation standard used across wholesale pricing and invoices.
              </p>
            </div>
          </div>
          <div className="flex items-center self-start sm:self-auto shrink-0 pt-1 sm:pt-0">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-bold px-2.5 py-1 rounded-full bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20 max-w-full">
              <ShieldCheck size={13} className="shrink-0" />
              <span className="truncate">USD Export Standard</span>
            </span>
          </div>
        </div>

        <div className="p-4 rounded-xl bg-secondary/30 border border-border/70 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1 min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-lg font-black text-foreground font-mono">USD ($)</span>
              <span className="text-xs text-muted-foreground font-semibold">United States Dollar</span>
            </div>
            <p className="text-xs text-muted-foreground leading-relaxed">
              All international commercial transactions, proforma invoices, wholesale catalog wholesale prices, and shipping valuations operate exclusively in USD. Multi-currency exchange rate conversions are handled at the buyer&apos;s settlement bank.
            </p>
          </div>
          <div className="self-start sm:self-center sm:text-right shrink-0">
            <span className="text-[11px] font-bold px-3 py-1 rounded-full bg-secondary text-foreground border border-border/80 uppercase tracking-wider inline-block">
              Fixed USD Base
            </span>
          </div>
        </div>
      </div>

      {/* Export & Logistics Defaults Form */}
      <form onSubmit={handleSavePreferences} className="p-6 bg-card border border-border/80 rounded-2xl shadow-xs space-y-5">
        <div className="border-b border-border/60 pb-3">
          <div className="flex items-center gap-2">
            <Package size={15} className="text-primary" />
            <h3 className="text-sm font-bold text-foreground">Export Document &amp; Commercial Defaults</h3>
          </div>
          <p className="text-xs text-muted-foreground mt-0.5">
            Default trade terms pre-populated when issuing new commercial documents, offers, and quotes.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-foreground">
              Default International Incoterm
            </label>
            <select
              value={defaultIncoterm}
              onChange={(e) => setDefaultIncoterm(e.target.value)}
              className="w-full px-3.5 py-2 bg-secondary/40 border border-border rounded-xl text-xs sm:text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/40 focus:border-primary transition-all"
            >
              <option value="FOB Dhaka">FOB Dhaka (Port of Loading Hazrat Shahjalal DAC)</option>
              <option value="DAP">DAP (Delivered at Place)</option>
              <option value="CIF">CIF (Cost, Insurance and Freight)</option>
              <option value="EXW">EXW (Ex Works Dhaka Factory)</option>
            </select>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-foreground">
              Quality Inspection Standard
            </label>
            <select
              value={defaultQualityStandard}
              onChange={(e) => setDefaultQualityStandard(e.target.value)}
              className="w-full px-3.5 py-2 bg-secondary/40 border border-border rounded-xl text-xs sm:text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/40 focus:border-primary transition-all"
            >
              <option value="AQL 2.5 Major">AQL 2.5 Major / 4.0 Minor (Export Standard)</option>
              <option value="AQL 1.5 Strict">AQL 1.5 Strict (Luxury Brand Standard)</option>
              <option value="100% Full Inspection">100% Full Piece Inspection</option>
            </select>
          </div>

          <div className="space-y-1.5 sm:col-span-2">
            <label className="text-xs font-semibold text-foreground">
              Default Export Master Carton Specification
            </label>
            <input
              type="text"
              value={defaultCartonSpec}
              onChange={(e) => setDefaultCartonSpec(e.target.value)}
              placeholder="Standard 5-ply export master carton (60x40x30 cm)"
              className="w-full px-3.5 py-2 bg-secondary/40 border border-border rounded-xl text-xs sm:text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/40 focus:border-primary transition-all"
            />
            <span className="text-[11px] text-muted-foreground block">
              Default packaging description populated into Packing Lists and Commercial Invoices.
            </span>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-foreground">
              Default Admin Pagination Size
            </label>
            <select
              value={defaultPaginationSize}
              onChange={(e) => setDefaultPaginationSize(Number(e.target.value))}
              className="w-full px-3.5 py-2 bg-secondary/40 border border-border rounded-xl text-xs sm:text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/40 focus:border-primary transition-all"
            >
              <option value={10}>10 items per page</option>
              <option value={20}>20 items per page (Recommended)</option>
              <option value={50}>50 items per page</option>
            </select>
          </div>
        </div>

        <div className="pt-3 border-t border-border/60 flex flex-col sm:flex-row sm:items-center justify-end gap-3">
          <button
            type="submit"
            disabled={saving}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-2 rounded-xl bg-primary text-primary-foreground text-xs font-bold uppercase tracking-wider hover:opacity-90 disabled:opacity-50 transition-all cursor-pointer shadow-sm"
          >
            {saving ? (
              <div className="w-3.5 h-3.5 border-2 border-primary-foreground border-t-transparent rounded-full animate-spin" />
            ) : (
              <Save size={14} />
            )}
            <span>{saving ? "Saving..." : "Save Preferences"}</span>
          </button>
        </div>
      </form>

      {/* Google Tags & Tracking Snippets */}
      <div className="pt-2">
        <GoogleTagsManager showToast={(msg) => onNotify(msg)} />
      </div>
    </div>
  );
}
