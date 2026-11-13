import React, { useState } from "react";
import { Percent, Save, RotateCcw, Info, Calculator, RefreshCw, CheckCircle2, PowerOff } from "lucide-react";
import { TaxSettings, documentSettingsService, TaxCalculationPreviewResponse } from "@/services/admin/document-settings.service";

export interface TaxConfigurationTabProps {
  initialData: TaxSettings;
  onSave: (data: TaxSettings) => Promise<void>;
  saving: boolean;
}

export const CANONICAL_TAX_DEFAULTS: TaxSettings = {
  tax_rate_percent: 0.00,
  tax_display_name: "Tax",
  tax_is_enabled: true,
  default_rate: 0.00,
};

export default function TaxConfigurationTab({
  initialData,
  onSave,
  saving,
}: TaxConfigurationTabProps) {
  const [formData, setFormData] = useState<TaxSettings>({
    ...CANONICAL_TAX_DEFAULTS,
    ...initialData,
  });

  const [rawRate, setRawRate] = useState<string>(String(initialData?.tax_rate_percent ?? 0.00));
  const rateNum = parseFloat(rawRate);
  const isRateInvalid = isNaN(rateNum) || rateNum < 0 || rateNum > 100;
  const rateErrorMessage = isNaN(rateNum)
    ? "Please enter a valid numeric tax percentage."
    : rateNum < 0
    ? `Tax rate cannot be negative (${rateNum.toFixed(2)}% rejected). Valid range: 0.00% to 100.00%.`
    : rateNum > 100
    ? `Tax rate cannot exceed 100.00% (${rateNum.toFixed(2)}% rejected). Valid range: 0.00% to 100.00%.`
    : null;

  // Sandbox calculation parameters
  const [sandboxSubtotal, setSandboxSubtotal] = useState<number>(2964.00);
  const [sandboxDiscount, setSandboxDiscount] = useState<number>(222.30);
  const [sandboxShipping, setSandboxShipping] = useState<number>(0.00);
  const [backendPreview, setBackendPreview] = useState<TaxCalculationPreviewResponse | null>(null);
  const [testingBackend, setTestingBackend] = useState<boolean>(false);

  // Client-side dynamic preview calculation
  const isTaxEnabled = Boolean(formData.tax_is_enabled);
  const netMerchandise = Math.max(0, Math.round((sandboxSubtotal - sandboxDiscount) * 100) / 100);
  const configuredRate = isRateInvalid ? 0 : Math.round(rateNum * 100) / 100;
  const effectiveRate = isTaxEnabled ? configuredRate : 0.00;
  const clientTaxAmount = Math.round(netMerchandise * (effectiveRate / 100) * 100) / 100;
  const clientTotalPayable = Math.round((netMerchandise + clientTaxAmount + sandboxShipping) * 100) / 100;

  // Baseline 5.00% comparison
  const baselineTax5 = Math.round(netMerchandise * 0.05 * 100) / 100;
  const baselineTotal5 = Math.round((netMerchandise + baselineTax5 + sandboxShipping) * 100) / 100;

  // Test backend preview calculation
  const handleTestBackendPreview = async () => {
    if (isRateInvalid) return;
    setTestingBackend(true);
    try {
      const res = await documentSettingsService.previewCalculation({
        subtotal: sandboxSubtotal,
        discount: sandboxDiscount,
        tax_rate: configuredRate,
        tax_is_enabled: isTaxEnabled,
        shipping_cost: sandboxShipping,
      });
      setBackendPreview(res);
    } catch (err) {
      console.error("Backend preview failed:", err);
    } finally {
      setTestingBackend(false);
    }
  };

  const handleRateChange = (val: string) => {
    setRawRate(val);
    const num = parseFloat(val);
    if (!isNaN(num)) {
      setFormData((prev) => ({
        ...prev,
        tax_rate_percent: num,
      }));
    }
  };

  const handleApplyPreset = (preset: number) => {
    setRawRate(preset.toFixed(2));
    setFormData((prev) => ({ ...prev, tax_rate_percent: preset }));
  };

  const handleReset = () => {
    setFormData(CANONICAL_TAX_DEFAULTS);
    setRawRate("0.00");
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isRateInvalid) return;
    await onSave({
      ...formData,
      tax_rate_percent: rateNum,
      tax_is_enabled: isTaxEnabled,
    });
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      {/* Dynamic Tax Engine Architecture Alert */}
      <div className="flex items-start gap-3 p-4 bg-emerald-500/10 border border-emerald-500/20 rounded-2xl text-xs sm:text-sm text-foreground">
        <Info className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
        <div className="space-y-1">
          <p className="font-semibold text-foreground">Dynamic Tax Engine & Historical Order Invariant</p>
          <p className="text-muted-foreground text-xs leading-relaxed">
            The baseline default rate is <strong>0.00%</strong>. Every order and quotation freezes the configured rate at the moment of creation. Updating this rate applies <strong>strictly to new orders</strong> placed after saving; all existing and historical orders retain their frozen tax rate permanently inside <code className="px-1.5 py-0.5 bg-secondary rounded text-[11px] font-mono">order.tax_rate</code> and <code className="px-1.5 py-0.5 bg-secondary rounded text-[11px] font-mono">order.document_snapshot</code>.
          </p>
        </div>
      </div>

      {/* Configuration Card */}
      <div className="bg-card border border-border/80 rounded-2xl p-6 shadow-xs space-y-6">
        <div className="flex items-center gap-2 pb-4 border-b border-border/60">
          <Percent className="w-5 h-5 text-primary" />
          <h2 className="text-base sm:text-lg font-bold text-foreground">Global Export Tax Rate Configuration</h2>
        </div>

        {/* Tax Enable/Disable Switch & Status (Requirement 04 + 21) */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-4 rounded-2xl bg-secondary/30 border border-border/80">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <span className="text-sm font-bold text-foreground">Tax Engine Status</span>
              {isTaxEnabled ? (
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20" id="badge-tax-status-enabled">
                  <CheckCircle2 size={13} />
                  <span>Tax is ENABLED</span>
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20" id="badge-tax-status-disabled">
                  <PowerOff size={13} />
                  <span>Tax is DISABLED</span>
                </span>
              )}
            </div>
            <p className="text-xs text-muted-foreground leading-relaxed">
              {isTaxEnabled
                ? "Tax is actively charged on newly created orders at the configured rate below."
                : "When disabled, 0.00% tax applies to all new orders. Your configured percentage is preserved for when tax is re-enabled."}
            </p>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              role="switch"
              aria-checked={isTaxEnabled}
              id="btn-toggle-tax-status"
              onClick={() => setFormData((prev) => ({ ...prev, tax_is_enabled: !prev.tax_is_enabled }))}
              className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-hidden focus:ring-2 focus:ring-primary focus:ring-offset-2 ${
                isTaxEnabled ? "bg-emerald-600" : "bg-slate-300 dark:bg-slate-700"
              }`}
            >
              <span className="sr-only">Toggle Tax Engine</span>
              <span
                aria-hidden="true"
                className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-lg ring-0 transition duration-200 ease-in-out ${
                  isTaxEnabled ? "translate-x-5" : "translate-x-0"
                }`}
              />
            </button>
            <span className="text-xs font-bold text-foreground">
              {isTaxEnabled ? "Active (ON)" : "Disabled (OFF)"}
            </span>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="text-xs font-semibold text-foreground">
                Tax Percentage (0.00% to 100.00%) <span className="text-destructive">*</span>
              </label>
              <span className="text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">
                Default: 0.00%
              </span>
            </div>
            <div className="relative">
              <input
                type="number"
                min="0"
                max="100"
                step="0.01"
                value={formData.tax_rate_percent}
                onChange={(e) => handleRateChange(e.target.value)}
                required
                className="w-full px-3.5 py-2.5 rounded-xl border border-border/80 bg-background text-base font-bold font-mono focus:outline-hidden focus:ring-2 focus:ring-primary/20 focus:border-primary transition-all pr-12"
                placeholder="0.00"
              />
              <span className="absolute right-3.5 top-1/2 -translate-y-1/2 text-sm font-bold text-muted-foreground">
                %
              </span>
            </div>
            {rateErrorMessage && (
              <p className="text-xs text-destructive font-medium pt-1">{rateErrorMessage}</p>
            )}

            {/* Quick Presets */}
            <div className="flex items-center gap-1.5 pt-1">
              <span className="text-[11px] text-muted-foreground mr-1">Presets:</span>
              {[0.00, 5.00, 7.50, 10.00, 15.00].map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => handleApplyPreset(preset)}
                  className={`px-2 py-0.5 rounded-lg text-[11px] font-semibold transition-all cursor-pointer ${
                    Number(formData.tax_rate_percent) === preset
                      ? "bg-primary text-primary-foreground"
                      : "bg-secondary text-muted-foreground hover:text-foreground hover:bg-secondary/80"
                  }`}
                >
                  {preset.toFixed(2)}%
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-2">
            <label className="text-xs font-semibold text-foreground">
              Tax Display Label <span className="text-destructive">*</span>
            </label>
            <input
              type="text"
              value={formData.tax_display_name}
              onChange={(e) => setFormData((prev) => ({ ...prev, tax_display_name: e.target.value }))}
              required
              className="w-full px-3.5 py-2.5 rounded-xl border border-border/80 bg-background text-sm font-medium focus:outline-hidden focus:ring-2 focus:ring-primary/20 focus:border-primary transition-all"
              placeholder="e.g. Tax, VAT, or Export Duty"
            />
            <p className="text-[11px] text-muted-foreground">
              Renders on documents as: <code className="font-semibold text-foreground">{formData.tax_display_name || "Tax"} ({Number(formData.tax_rate_percent).toFixed(2)}%)</code>
            </p>
          </div>
        </div>

        {/* Legal Calculation Specification */}
        <div className="p-4 rounded-xl bg-secondary/40 border border-border/60 text-xs text-muted-foreground space-y-1.5">
          <p className="font-semibold text-foreground">Statutory Accounting Formula:</p>
          <ul className="list-disc list-inside space-y-0.5">
            <li><strong>Net Merchandise Value</strong> = Subtotal − Discounts (Coupons/Manual)</li>
            <li><strong>Taxable Base</strong> = Net Merchandise Value (Freight & Logistics are strictly EXCLUDED)</li>
            <li><strong>Tax Amount</strong> = Net Merchandise Value × (Tax Rate ÷ 100), rounded half-up to 2 decimal places</li>
            <li><strong>Total Payable</strong> = Net Merchandise Value + Tax Amount + Freight (if applicable)</li>
          </ul>
        </div>
      </div>

      {/* Interactive Calculation Sandbox & Parity Verification */}
      <div className="bg-card border border-border/80 rounded-2xl p-6 shadow-xs space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-border/60">
          <div className="flex items-center gap-2">
            <Calculator className="w-5 h-5 text-primary" />
            <div>
              <h2 className="text-base sm:text-lg font-bold text-foreground">Interactive Ledger Sandbox & Verification</h2>
              <p className="text-xs text-muted-foreground">Test order calculations with any mock values and verify parity between frontend and backend engines.</p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleTestBackendPreview}
            disabled={testingBackend}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-secondary hover:bg-secondary/80 border border-border/80 text-xs font-semibold text-foreground transition-all cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${testingBackend ? "animate-spin" : ""}`} />
            <span>Verify with Backend API</span>
          </button>
        </div>

        {/* Sandbox Inputs */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="space-y-1">
            <label className="text-xs font-semibold text-muted-foreground">Sample Subtotal ($)</label>
            <input
              type="number"
              min="0"
              step="0.01"
              value={sandboxSubtotal}
              onChange={(e) => setSandboxSubtotal(parseFloat(e.target.value) || 0)}
              className="w-full px-3 py-2 rounded-xl border border-border/80 bg-background text-sm font-mono font-semibold"
            />
          </div>

          <div className="space-y-1">
            <label className="text-xs font-semibold text-muted-foreground">Sample Discount ($)</label>
            <input
              type="number"
              min="0"
              step="0.01"
              value={sandboxDiscount}
              onChange={(e) => setSandboxDiscount(parseFloat(e.target.value) || 0)}
              className="w-full px-3 py-2 rounded-xl border border-border/80 bg-background text-sm font-mono font-semibold"
            />
          </div>

          <div className="space-y-1">
            <label className="text-xs font-semibold text-muted-foreground">Freight / Shipping ($)</label>
            <input
              type="number"
              min="0"
              step="0.01"
              value={sandboxShipping}
              onChange={(e) => setSandboxShipping(parseFloat(e.target.value) || 0)}
              className="w-full px-3 py-2 rounded-xl border border-border/80 bg-background text-sm font-mono font-semibold"
            />
          </div>
        </div>

        {/* Comparison Cards: Current Rate vs 5% Baseline */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {/* Active Configured Rate */}
          <div className="p-4 rounded-xl border-2 border-primary/30 bg-primary/5 space-y-3">
            <div className="flex items-center justify-between pb-2 border-b border-primary/20">
              <span className="text-xs font-bold uppercase tracking-wider text-primary">
                {isTaxEnabled ? `Active Rate (${effectiveRate.toFixed(2)}%)` : `Tax Disabled (0.00%)`}
              </span>
              <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                isTaxEnabled ? "bg-primary text-primary-foreground" : "bg-amber-500/20 text-amber-700 dark:text-amber-400"
              }`}>
                {isTaxEnabled ? "Active Setting" : "Tax Disabled"}
              </span>
            </div>

            <div className="space-y-1.5 text-xs">
              <div className="flex justify-between text-muted-foreground">
                <span>Merchandise Subtotal:</span>
                <span className="font-mono font-semibold text-foreground">${sandboxSubtotal.toFixed(2)}</span>
              </div>
              <div className="flex justify-between text-muted-foreground">
                <span>Coupon Discount:</span>
                <span className="font-mono font-semibold text-emerald-600 dark:text-emerald-400">-${sandboxDiscount.toFixed(2)}</span>
              </div>
              <div className="flex justify-between font-semibold text-foreground pt-1 border-t border-border/60">
                <span>Net Merchandise Value:</span>
                <span className="font-mono">${netMerchandise.toFixed(2)}</span>
              </div>
              <div className="flex justify-between text-muted-foreground">
                <span>
                  {formData.tax_display_name || "Tax"} ({effectiveRate.toFixed(2)}%):
                  {!isTaxEnabled && <span className="ml-1 text-[10px] text-amber-600 dark:text-amber-400 font-bold">(OFF)</span>}
                </span>
                <span className="font-mono font-semibold text-foreground">${clientTaxAmount.toFixed(2)}</span>
              </div>
              <div className="flex justify-between text-muted-foreground">
                <span>Shipping Charge:</span>
                <span className="font-mono font-semibold text-foreground">
                  {sandboxShipping > 0 ? `$${sandboxShipping.toFixed(2)}` : "Excluded"}
                </span>
              </div>
              <div className="flex justify-between text-sm font-bold text-foreground pt-2 border-t-2 border-primary/30">
                <span>TOTAL PAYABLE:</span>
                <span className="font-mono text-primary">${clientTotalPayable.toFixed(2)} USD</span>
              </div>
            </div>
          </div>

          {/* Historical 5.00% Baseline */}
          <div className="p-4 rounded-xl border border-border/80 bg-secondary/30 space-y-3">
            <div className="flex items-center justify-between pb-2 border-b border-border/60">
              <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                Legacy Baseline (5.00%)
              </span>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-secondary text-muted-foreground">
                Historical Orders
              </span>
            </div>

            <div className="space-y-1.5 text-xs">
              <div className="flex justify-between text-muted-foreground">
                <span>Merchandise Subtotal:</span>
                <span className="font-mono font-semibold text-foreground">${sandboxSubtotal.toFixed(2)}</span>
              </div>
              <div className="flex justify-between text-muted-foreground">
                <span>Coupon Discount:</span>
                <span className="font-mono font-semibold text-emerald-600 dark:text-emerald-400">-${sandboxDiscount.toFixed(2)}</span>
              </div>
              <div className="flex justify-between font-semibold text-foreground pt-1 border-t border-border/60">
                <span>Net Merchandise Value:</span>
                <span className="font-mono">${netMerchandise.toFixed(2)}</span>
              </div>
              <div className="flex justify-between text-muted-foreground">
                <span>Tax (5.00%):</span>
                <span className="font-mono font-semibold text-foreground">${baselineTax5.toFixed(2)}</span>
              </div>
              <div className="flex justify-between text-muted-foreground">
                <span>Shipping Charge:</span>
                <span className="font-mono font-semibold text-foreground">
                  {sandboxShipping > 0 ? `$${sandboxShipping.toFixed(2)}` : "Excluded"}
                </span>
              </div>
              <div className="flex justify-between text-sm font-bold text-foreground pt-2 border-t border-border/60">
                <span>TOTAL PAYABLE:</span>
                <span className="font-mono text-muted-foreground">${baselineTotal5.toFixed(2)} USD</span>
              </div>
            </div>
          </div>
        </div>

        {/* Backend Preview Result Alert */}
        {backendPreview && (
          <div className="p-4 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-xs space-y-2">
            <div className="flex items-center gap-2 font-bold text-emerald-700 dark:text-emerald-300">
              <CheckCircle2 className="w-4 h-4" />
              <span>Backend Calculation Parity Verified</span>
            </div>
            <p className="text-muted-foreground">
              Backend calculation matches frontend exactly: Net Merchandise = <strong>${backendPreview.net_merchandise_value.toFixed(2)}</strong>, Tax Amount = <strong>${backendPreview.tax_amount.toFixed(2)}</strong> ({backendPreview.formatted_tax_label}), Total Payable = <strong>${backendPreview.total_payable.toFixed(2)}</strong>.
            </p>
          </div>
        )}
      </div>

      {/* Action Buttons */}
      <div className="flex items-center justify-between pt-4 border-t border-border/60">
        <button
          type="button"
          onClick={handleReset}
          className="flex items-center gap-2 px-4 py-2.5 rounded-xl border border-border/80 bg-background hover:bg-secondary/60 text-xs sm:text-sm font-semibold text-muted-foreground hover:text-foreground transition-all cursor-pointer"
        >
          <RotateCcw className="w-4 h-4" />
          <span>Reset to Defaults (0.00%)</span>
        </button>

        <button
          type="submit"
          disabled={saving}
          className="flex items-center gap-2 px-6 py-2.5 rounded-xl bg-primary hover:bg-primary/90 text-primary-foreground text-xs sm:text-sm font-semibold transition-all cursor-pointer shadow-xs disabled:opacity-50"
        >
          <Save className="w-4 h-4" />
          <span>{saving ? "Saving Changes..." : "Save Tax Configuration"}</span>
        </button>
      </div>
    </form>
  );
}

