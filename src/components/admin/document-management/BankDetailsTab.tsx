import React, { useState } from "react";
import { Landmark, Save, RotateCcw, Info } from "lucide-react";
import { BankSettings } from "@/services/admin/document-settings.service";

export interface BankDetailsTabProps {
  initialData: BankSettings;
  onSave: (data: BankSettings) => Promise<void>;
  saving: boolean;
}

export const CANONICAL_BANK_DEFAULTS: BankSettings = {
  bank_name: "Pubali Bank Limited",
  account_title: "M/S AYAAN  CLOTHING",
  account_number: "1788-901-044316",
  swift_code: "PUBABDDH210",
  branch_name: "Nawabpur Road Branch",
  routing_number: "175271894",
  bank_address: "Nawabpur Road Branch,\n125 Nawabpur Road,\nDhaka-1100,\nBangladesh",
  currency: "USD",
};

export default function BankDetailsTab({
  initialData,
  onSave,
  saving,
}: BankDetailsTabProps) {
  const [formData, setFormData] = useState<BankSettings>({
    ...CANONICAL_BANK_DEFAULTS,
    ...initialData,
  });

  const handleChange = (field: keyof BankSettings, value: string) => {
    setFormData((prev) => ({ ...prev, [field]: value }));
  };

  const handleReset = () => {
    setFormData(CANONICAL_BANK_DEFAULTS);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await onSave(formData);
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      {/* Notice Card */}
      <div className="flex items-start gap-3 p-4 bg-primary/5 border border-primary/20 rounded-2xl text-xs sm:text-sm text-foreground">
        <Info className="w-5 h-5 text-primary shrink-0 mt-0.5" />
        <div className="space-y-1">
          <p className="font-semibold text-foreground">Beneficiary Bank Wire Settlement Coordinates</p>
          <p className="text-muted-foreground text-xs leading-relaxed">
            These international banking instructions are presented to buyers on Proforma Invoices, the customer order dashboard, and post-checkout email confirmations. When an order is placed, these coordinates are frozen in the immutable order snapshot.
          </p>
        </div>
      </div>

      <div className="bg-card border border-border/80 rounded-2xl p-6 shadow-xs space-y-6">
        <div className="flex items-center gap-2 pb-4 border-b border-border/60">
          <Landmark className="w-5 h-5 text-primary" />
          <h2 className="text-base sm:text-lg font-bold text-foreground">Bank & Account Identification</h2>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-foreground">
              Bank Name <span className="text-destructive">*</span>
            </label>
            <input
              type="text"
              value={formData.bank_name}
              onChange={(e) => handleChange("bank_name", e.target.value)}
              required
              className="w-full px-3.5 py-2.5 rounded-xl border border-border/80 bg-background text-sm font-medium focus:outline-hidden focus:ring-2 focus:ring-primary/20 focus:border-primary transition-all"
              placeholder="e.g. Pubali Bank Limited"
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-foreground">
              Account Title / Beneficiary Name <span className="text-destructive">*</span>
            </label>
            <input
              type="text"
              value={formData.account_title}
              onChange={(e) => handleChange("account_title", e.target.value)}
              required
              className="w-full px-3.5 py-2.5 rounded-xl border border-border/80 bg-background text-sm font-medium focus:outline-hidden focus:ring-2 focus:ring-primary/20 focus:border-primary transition-all"
              placeholder="e.g. M/S AYAAN  CLOTHING"
            />
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label className="text-xs font-semibold text-foreground">
                Account Number <span className="text-destructive">*</span>
              </label>
              <span className="text-[11px] font-semibold text-primary">Exact String Preserved</span>
            </div>
            <input
              type="text"
              value={formData.account_number}
              onChange={(e) => handleChange("account_number", e.target.value)}
              required
              className="w-full px-3.5 py-2.5 rounded-xl border border-border/80 bg-background text-sm font-mono font-bold tracking-wider focus:outline-hidden focus:ring-2 focus:ring-primary/20 focus:border-primary transition-all"
              placeholder="1788-901-044316"
            />
            <p className="text-[11px] text-muted-foreground">
              Always treated as a text string. Hyphens and leading zeros are preserved verbatim.
            </p>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-foreground">
              SWIFT / BIC Code <span className="text-destructive">*</span>
            </label>
            <input
              type="text"
              value={formData.swift_code}
              onChange={(e) => handleChange("swift_code", e.target.value.toUpperCase())}
              required
              className="w-full px-3.5 py-2.5 rounded-xl border border-border/80 bg-background text-sm font-mono uppercase tracking-wider focus:outline-hidden focus:ring-2 focus:ring-primary/20 focus:border-primary transition-all"
              placeholder="e.g. PUBABDDH210"
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-foreground">
              Branch Name <span className="text-destructive">*</span>
            </label>
            <input
              type="text"
              value={formData.branch_name}
              onChange={(e) => handleChange("branch_name", e.target.value)}
              required
              className="w-full px-3.5 py-2.5 rounded-xl border border-border/80 bg-background text-sm font-medium focus:outline-hidden focus:ring-2 focus:ring-primary/20 focus:border-primary transition-all"
              placeholder="e.g. Nawabpur Road Branch"
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-foreground">
              Routing Number <span className="text-destructive">*</span>
            </label>
            <input
              type="text"
              value={formData.routing_number}
              onChange={(e) => handleChange("routing_number", e.target.value)}
              required
              className="w-full px-3.5 py-2.5 rounded-xl border border-border/80 bg-background text-sm font-mono focus:outline-hidden focus:ring-2 focus:ring-primary/20 focus:border-primary transition-all"
              placeholder="e.g. 175271894"
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-foreground">
              Settlement Currency <span className="text-destructive">*</span>
            </label>
            <select
              value={formData.currency}
              onChange={(e) => handleChange("currency", e.target.value.toUpperCase())}
              className="w-full px-3.5 py-2.5 rounded-xl border border-border/80 bg-background text-sm font-semibold focus:outline-hidden focus:ring-2 focus:ring-primary/20 focus:border-primary transition-all cursor-pointer"
            >
              <option value="USD">USD — United States Dollar</option>
              <option value="EUR">EUR — Euro</option>
              <option value="GBP">GBP — British Pound</option>
              <option value="BDT">BDT — Bangladeshi Taka</option>
            </select>
          </div>

          <div className="space-y-1.5 md:col-span-2">
            <label className="text-xs font-semibold text-foreground">
              Branch Physical Address <span className="text-destructive">*</span>
            </label>
            <textarea
              rows={3}
              value={formData.bank_address}
              onChange={(e) => handleChange("bank_address", e.target.value)}
              required
              className="w-full px-3.5 py-2.5 rounded-xl border border-border/80 bg-background text-sm font-medium focus:outline-hidden focus:ring-2 focus:ring-primary/20 focus:border-primary transition-all resize-none"
              placeholder="Full branch address as required by international intermediary wire clearing banks"
            />
          </div>
        </div>
      </div>

      {/* Action Buttons */}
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
          <span>{saving ? "Saving Changes..." : "Save Bank Details"}</span>
        </button>
      </div>
    </form>
  );
}

