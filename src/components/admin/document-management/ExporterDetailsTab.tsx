import React, { useState } from "react";
import { Building2, Phone, ShieldCheck, Save, RotateCcw, Info } from "lucide-react";
import { ExporterSettings } from "@/services/admin/document-settings.service";

export interface ExporterDetailsTabProps {
  initialData: ExporterSettings;
  onSave: (data: ExporterSettings) => Promise<void>;
  saving: boolean;
}

export const CANONICAL_EXPORTER_DEFAULTS: ExporterSettings = {
  company_name: "AYAAN CLOTHING",
  company_tagline: "Ready-made Garments Manufacturer & Exporter",
  office_address: "House #33 (2nd floor), Road #12, Sector #11, Uttara, Dhaka-1230, Bangladesh",
  country_of_origin: "Bangladesh",
  contact_email: "sales@ayaanclothing.com",
  whatsapp_display: "+880 1620-853502",
  whatsapp_number: "8801620853502",
  reg_number: "TRAD/DNCC/012458/2022",
  tin_number: "124589632514",
  bin_number: "002345891-0101",
  erc_number: "26-024589",
};

export default function ExporterDetailsTab({
  initialData,
  onSave,
  saving,
}: ExporterDetailsTabProps) {
  const [formData, setFormData] = useState<ExporterSettings>({
    ...CANONICAL_EXPORTER_DEFAULTS,
    ...initialData,
  });

  const handleChange = (field: keyof ExporterSettings, value: string) => {
    setFormData((prev) => ({ ...prev, [field]: value }));
  };

  const handleReset = () => {
    setFormData(CANONICAL_EXPORTER_DEFAULTS);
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
          <p className="font-semibold text-foreground">Authoritative Exporter / Beneficiary Entity</p>
          <p className="text-muted-foreground text-xs leading-relaxed">
            These corporate details populate the Exporter / Beneficiary block across all generated export documents, including Proforma Invoices (PI), Commercial Invoices (CI), Offer Sheets, and transactional order confirmation emails.
          </p>
        </div>
      </div>

      <div className="bg-card border border-border/80 rounded-2xl p-6 shadow-xs space-y-6">
        <div className="flex items-center gap-2 pb-4 border-b border-border/60">
          <Building2 className="w-5 h-5 text-primary" />
          <h2 className="text-base sm:text-lg font-bold text-foreground">Company Identity & Registration</h2>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-foreground">
              Company Name <span className="text-destructive">*</span>
            </label>
            <input
              type="text"
              value={formData.company_name}
              onChange={(e) => handleChange("company_name", e.target.value)}
              required
              className="w-full px-3.5 py-2.5 rounded-xl border border-border/80 bg-background text-sm font-medium focus:outline-hidden focus:ring-2 focus:ring-primary/20 focus:border-primary transition-all"
              placeholder="e.g. AYAAN CLOTHING"
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-foreground">
              Business Type / Tagline
            </label>
            <input
              type="text"
              value={formData.company_tagline}
              onChange={(e) => handleChange("company_tagline", e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-border/80 bg-background text-sm font-medium focus:outline-hidden focus:ring-2 focus:ring-primary/20 focus:border-primary transition-all"
              placeholder="e.g. Ready-made Garments Manufacturer & Exporter"
            />
          </div>

          <div className="space-y-1.5 md:col-span-2">
            <label className="text-xs font-semibold text-foreground">
              Official Registered Address <span className="text-destructive">*</span>
            </label>
            <textarea
              rows={2}
              value={formData.office_address}
              onChange={(e) => handleChange("office_address", e.target.value)}
              required
              className="w-full px-3.5 py-2.5 rounded-xl border border-border/80 bg-background text-sm font-medium focus:outline-hidden focus:ring-2 focus:ring-primary/20 focus:border-primary transition-all resize-none"
              placeholder="Full registered factory or office address"
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-foreground">
              Country of Origin <span className="text-destructive">*</span>
            </label>
            <input
              type="text"
              value={formData.country_of_origin}
              onChange={(e) => handleChange("country_of_origin", e.target.value)}
              required
              className="w-full px-3.5 py-2.5 rounded-xl border border-border/80 bg-background text-sm font-medium focus:outline-hidden focus:ring-2 focus:ring-primary/20 focus:border-primary transition-all"
              placeholder="e.g. Bangladesh"
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-foreground">
              Trade License / Registration No. <span className="text-destructive">*</span>
            </label>
            <input
              type="text"
              value={formData.reg_number}
              onChange={(e) => handleChange("reg_number", e.target.value)}
              required
              className="w-full px-3.5 py-2.5 rounded-xl border border-border/80 bg-background text-sm font-mono text-xs focus:outline-hidden focus:ring-2 focus:ring-primary/20 focus:border-primary transition-all"
              placeholder="e.g. TRAD/DNCC/012458/2022"
            />
          </div>
        </div>
      </div>

      {/* Contact Coordinates */}
      <div className="bg-card border border-border/80 rounded-2xl p-6 shadow-xs space-y-6">
        <div className="flex items-center gap-2 pb-4 border-b border-border/60">
          <Phone className="w-5 h-5 text-primary" />
          <h2 className="text-base sm:text-lg font-bold text-foreground">Export Desk & Official Contacts</h2>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-foreground">
              Official Contact Email <span className="text-destructive">*</span>
            </label>
            <div className="relative">
              <input
                type="email"
                value={formData.contact_email}
                onChange={(e) => handleChange("contact_email", e.target.value)}
                required
                className="w-full px-3.5 py-2.5 rounded-xl border border-border/80 bg-background text-sm font-medium focus:outline-hidden focus:ring-2 focus:ring-primary/20 focus:border-primary transition-all"
                placeholder="sales@ayaanclothing.com"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-foreground">
              WhatsApp Export Support (Canonical Display) <span className="text-destructive">*</span>
            </label>
            <input
              type="text"
              value={formData.whatsapp_display}
              onChange={(e) => handleChange("whatsapp_display", e.target.value)}
              required
              className="w-full px-3.5 py-2.5 rounded-xl border border-border/80 bg-background text-sm font-medium focus:outline-hidden focus:ring-2 focus:ring-primary/20 focus:border-primary transition-all"
              placeholder="+880 1620-853502"
            />
            <p className="text-[11px] text-muted-foreground">
              Used in PI and transactional emails for immediate buyer export support.
            </p>
          </div>
        </div>
      </div>

      {/* Statutory Customs & Tax Identifiers */}
      <div className="bg-card border border-border/80 rounded-2xl p-6 shadow-xs space-y-6">
        <div className="flex items-center gap-2 pb-4 border-b border-border/60">
          <ShieldCheck className="w-5 h-5 text-primary" />
          <h2 className="text-base sm:text-lg font-bold text-foreground">Statutory Customs & Trade Codes</h2>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-foreground">
              TIN (Tax Identification Number)
            </label>
            <input
              type="text"
              value={formData.tin_number || ""}
              onChange={(e) => handleChange("tin_number", e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-border/80 bg-background text-sm font-mono text-xs focus:outline-hidden focus:ring-2 focus:ring-primary/20 focus:border-primary transition-all"
              placeholder="124589632514"
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-foreground">
              BIN / VAT Registration
            </label>
            <input
              type="text"
              value={formData.bin_number || ""}
              onChange={(e) => handleChange("bin_number", e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-border/80 bg-background text-sm font-mono text-xs focus:outline-hidden focus:ring-2 focus:ring-primary/20 focus:border-primary transition-all"
              placeholder="002345891-0101"
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-foreground">
              ERC (Export Registration Certificate)
            </label>
            <input
              type="text"
              value={formData.erc_number || ""}
              onChange={(e) => handleChange("erc_number", e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-border/80 bg-background text-sm font-mono text-xs focus:outline-hidden focus:ring-2 focus:ring-primary/20 focus:border-primary transition-all"
              placeholder="26-024589"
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
          <span>{saving ? "Saving Changes..." : "Save Exporter Details"}</span>
        </button>
      </div>
    </form>
  );
}

