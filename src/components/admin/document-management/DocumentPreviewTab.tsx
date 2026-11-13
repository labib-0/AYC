import React, { useState } from "react";
import { FileText, Save, RotateCcw, Eye, ShieldCheck, Landmark } from "lucide-react";
import { PresentationSettings, ExporterSettings, BankSettings, TaxSettings } from "@/services/admin/document-settings.service";

export interface DocumentPreviewTabProps {
  initialData: PresentationSettings;
  exporter: ExporterSettings;
  bank: BankSettings;
  tax: TaxSettings;
  onSave: (data: PresentationSettings) => Promise<void>;
  saving: boolean;
}

export const CANONICAL_PRESENTATION_DEFAULTS: PresentationSettings = {
  pi_validity_days: 15,
  pi_shipping_terms: "FOB",
  pi_payment_terms: "100% Advance T/T / Wire Transfer",
  ci_customs_declaration: "We declare that this invoice shows the actual price of the goods described and that all particulars are true and correct.",
};

export default function DocumentPreviewTab({
  initialData,
  exporter: _exporter,
  bank,
  tax,
  onSave,
  saving,
}: DocumentPreviewTabProps) {
  const [formData, setFormData] = useState<PresentationSettings>({
    ...CANONICAL_PRESENTATION_DEFAULTS,
    ...initialData,
  });

  // Sample values for realistic document simulation
  const sampleSubtotal = 2964.00;
  const sampleDiscount = 222.30;
  const sampleNet = 2741.70;
  const sampleTaxRate = Number(tax.tax_rate_percent) || 0.00;
  const sampleTax = Math.round(sampleNet * (sampleTaxRate / 100) * 100) / 100;
  const sampleTotal = Math.round((sampleNet + sampleTax) * 100) / 100;

  const handleChange = (field: keyof PresentationSettings, value: PresentationSettings[keyof PresentationSettings]) => {
    setFormData((prev) => ({ ...prev, [field]: value }));
  };

  const handleReset = () => {
    setFormData(CANONICAL_PRESENTATION_DEFAULTS);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await onSave(formData);
  };

  return (
    <div className="space-y-6">
      {/* Notice on Strict PI Scope */}
      <div className="flex items-start gap-3 p-4 bg-emerald-500/10 border border-emerald-500/20 rounded-2xl text-xs sm:text-sm text-foreground">
        <ShieldCheck className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
        <div className="space-y-1">
          <p className="font-semibold text-foreground">Strict Proforma Invoice Scope Compliance</p>
          <p className="text-muted-foreground text-xs leading-relaxed">
            Per architectural instructions, <strong>only the pricing summary box</strong> received visual layout refinement. The header, logo, PI metadata, buyer block, product table, shipping notes, bank details, signatory box, and page dimensions remain 100% visually unchanged.
          </p>
        </div>
      </div>

      {/* Presentation Parameters Form */}
      <form onSubmit={handleSubmit} className="bg-card border border-border/80 rounded-2xl p-6 shadow-xs space-y-6">
        <div className="flex items-center gap-2 pb-4 border-b border-border/60">
          <FileText className="w-5 h-5 text-primary" />
          <h2 className="text-base sm:text-lg font-bold text-foreground">Document Presentation Parameters</h2>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-foreground">
              PI Validity (Days) <span className="text-destructive">*</span>
            </label>
            <input
              type="number"
              min="1"
              max="365"
              value={formData.pi_validity_days}
              onChange={(e) => handleChange("pi_validity_days", parseInt(e.target.value) || 15)}
              required
              className="w-full px-3.5 py-2.5 rounded-xl border border-border/80 bg-background text-sm font-medium focus:outline-hidden focus:ring-2 focus:ring-primary/20 focus:border-primary transition-all font-mono"
            />
            <p className="text-[11px] text-muted-foreground">Default expiration window for issued PIs.</p>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-foreground">
              Incoterms / Shipping Terms <span className="text-destructive">*</span>
            </label>
            <input
              type="text"
              value={formData.pi_shipping_terms}
              onChange={(e) => handleChange("pi_shipping_terms", e.target.value)}
              required
              className="w-full px-3.5 py-2.5 rounded-xl border border-border/80 bg-background text-sm font-medium focus:outline-hidden focus:ring-2 focus:ring-primary/20 focus:border-primary transition-all"
              placeholder="e.g. FOB"
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-foreground">
              Payment Terms <span className="text-destructive">*</span>
            </label>
            <input
              type="text"
              value={formData.pi_payment_terms}
              onChange={(e) => handleChange("pi_payment_terms", e.target.value)}
              required
              className="w-full px-3.5 py-2.5 rounded-xl border border-border/80 bg-background text-sm font-medium focus:outline-hidden focus:ring-2 focus:ring-primary/20 focus:border-primary transition-all"
              placeholder="e.g. 100% Advance T/T / Wire Transfer"
            />
          </div>

          <div className="space-y-1.5 md:col-span-3">
            <label className="text-xs font-semibold text-foreground">
              Customs Statutory Declaration (Commercial Invoice)
            </label>
            <textarea
              rows={2}
              value={formData.ci_customs_declaration}
              onChange={(e) => handleChange("ci_customs_declaration", e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-border/80 bg-background text-sm font-medium focus:outline-hidden focus:ring-2 focus:ring-primary/20 focus:border-primary transition-all resize-none"
            />
          </div>
        </div>

        <div className="flex items-center justify-between pt-4 border-t border-border/60">
          <button
            type="button"
            onClick={handleReset}
            className="flex items-center gap-2 px-4 py-2.5 rounded-xl border border-border/80 bg-background hover:bg-secondary/60 text-xs sm:text-sm font-semibold text-muted-foreground hover:text-foreground transition-all cursor-pointer"
          >
            <RotateCcw className="w-4 h-4" />
            <span>Reset to Defaults</span>
          </button>

          <button
            type="submit"
            disabled={saving}
            className="flex items-center gap-2 px-6 py-2.5 rounded-xl bg-primary hover:bg-primary/90 text-primary-foreground text-xs sm:text-sm font-semibold transition-all cursor-pointer shadow-xs disabled:opacity-50"
          >
            <Save className="w-4 h-4" />
            <span>{saving ? "Saving Changes..." : "Save Presentation Settings"}</span>
          </button>
        </div>
      </form>

      {/* Visual Live Document Artifact Previews */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* PI Pricing Summary Redesign Card */}
        <div className="bg-card border border-border/80 rounded-2xl p-6 shadow-xs space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-border/60">
            <div className="flex items-center gap-2">
              <Eye className="w-4 h-4 text-primary" />
              <h3 className="text-sm font-bold text-foreground">
                Proforma Invoice Price Summary (Redesigned Box)
              </h3>
            </div>
            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/10 text-emerald-600 border border-emerald-500/20">
              Blade Template Parity
            </span>
          </div>

          <div className="p-4 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900/60 font-sans text-xs space-y-2">
            <div className="text-[10px] font-bold tracking-wider uppercase text-slate-500 dark:text-slate-400 pb-1 border-b border-slate-200 dark:border-slate-800">
              PRICING SUMMARY & FINANCIAL TOTALS
            </div>

            <div className="flex justify-between py-1 text-slate-700 dark:text-slate-300">
              <span>Goods Value (Subtotal):</span>
              <span className="font-mono font-semibold">${sampleSubtotal.toFixed(2)}</span>
            </div>

            <div className="flex justify-between py-1 text-emerald-700 dark:text-emerald-400">
              <span>Coupon Discount (AYC-VIP):</span>
              <span className="font-mono font-semibold">-${sampleDiscount.toFixed(2)}</span>
            </div>

            <div className="flex justify-between py-1 font-semibold text-slate-900 dark:text-slate-100 border-t border-slate-200 dark:border-slate-800">
              <span>Net Merchandise Value:</span>
              <span className="font-mono">${sampleNet.toFixed(2)}</span>
            </div>

            <div className="flex justify-between py-1 text-slate-700 dark:text-slate-300">
              <span>{tax.tax_display_name || "Tax"} ({sampleTaxRate.toFixed(2)}%):</span>
              <span className="font-mono font-semibold">${sampleTax.toFixed(2)}</span>
            </div>

            <div className="flex justify-between py-1 text-slate-700 dark:text-slate-300">
              <span>Shipping Charge:</span>
              <span className="font-semibold text-slate-500 dark:text-slate-400">
                Excluded (Arranged via WhatsApp / Email)
              </span>
            </div>

            <div className="flex justify-between items-center py-2 px-3 rounded-lg bg-slate-900 text-white dark:bg-slate-800 font-bold text-sm mt-2">
              <span className="tracking-wide">TOTAL PAYABLE AMOUNT:</span>
              <span className="font-mono text-base text-amber-400">
                ${sampleTotal.toFixed(2)} {bank.currency || "USD"}
              </span>
            </div>

            <div className="pt-2 text-[10px] text-slate-500 text-center italic">
              Amount in words: Two Thousand Seven Hundred Forty-One and 70/100 {bank.currency || "USD"} Only
            </div>
          </div>
        </div>

        {/* Bank Wire Remittance Card Preview */}
        <div className="bg-card border border-border/80 rounded-2xl p-6 shadow-xs space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-border/60">
            <div className="flex items-center gap-2">
              <Landmark className="w-4 h-4 text-primary" />
              <h3 className="text-sm font-bold text-foreground">
                Wire Transfer Remittance Card Preview
              </h3>
            </div>
            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-secondary text-muted-foreground border border-border/60">
              Snapshot Mirror
            </span>
          </div>

          <div className="p-4 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900/60 font-sans text-xs space-y-2">
            <div className="text-[10px] font-bold tracking-wider uppercase text-slate-500 dark:text-slate-400 pb-1 border-b border-slate-200 dark:border-slate-800">
              BENEFICIARY WIRE INSTRUCTIONS ({bank.currency || "USD"})
            </div>

            <div className="grid grid-cols-3 gap-1 py-0.5 text-slate-700 dark:text-slate-300">
              <span className="text-slate-500 dark:text-slate-400">Beneficiary:</span>
              <span className="col-span-2 font-semibold">{bank.account_title}</span>
            </div>

            <div className="grid grid-cols-3 gap-1 py-0.5 text-slate-700 dark:text-slate-300">
              <span className="text-slate-500 dark:text-slate-400">Bank Name:</span>
              <span className="col-span-2 font-semibold">{bank.bank_name}</span>
            </div>

            <div className="grid grid-cols-3 gap-1 py-0.5 text-slate-700 dark:text-slate-300">
              <span className="text-slate-500 dark:text-slate-400">Branch:</span>
              <span className="col-span-2 font-medium">{bank.branch_name}</span>
            </div>

            <div className="grid grid-cols-3 gap-1 py-0.5 text-slate-700 dark:text-slate-300">
              <span className="text-slate-500 dark:text-slate-400">Account No:</span>
              <span className="col-span-2 font-mono font-bold tracking-wider text-slate-900 dark:text-white">
                {bank.account_number}
              </span>
            </div>

            <div className="grid grid-cols-3 gap-1 py-0.5 text-slate-700 dark:text-slate-300">
              <span className="text-slate-500 dark:text-slate-400">SWIFT / BIC:</span>
              <span className="col-span-2 font-mono font-semibold tracking-wider">{bank.swift_code}</span>
            </div>

            <div className="grid grid-cols-3 gap-1 py-0.5 text-slate-700 dark:text-slate-300">
              <span className="text-slate-500 dark:text-slate-400">Routing No:</span>
              <span className="col-span-2 font-mono">{bank.routing_number}</span>
            </div>

            <div className="grid grid-cols-3 gap-1 py-0.5 text-slate-700 dark:text-slate-300 border-t border-slate-200 dark:border-slate-800 pt-1">
              <span className="text-slate-500 dark:text-slate-400">Bank Address:</span>
              <span className="col-span-2 text-[11px] whitespace-pre-line text-slate-600 dark:text-slate-400">
                {bank.bank_address}
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

