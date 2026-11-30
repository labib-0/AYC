"use client";

import React, { useState, useEffect, Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { ADMIN_PERMISSIONS } from "@/lib/permissions";
import { AdminPageGate } from "@/components/admin/auth/AdminPageGate";
import ProductToast, { ToastMessage } from "@/components/admin/products/ProductToast";
import {
  DocumentManagementHeader,
  DocumentManagementTabs,
  DocumentTabId,
  ExporterDetailsTab,
  BankDetailsTab,
  TaxConfigurationTab,
  DocumentPreviewTab,
  CANONICAL_EXPORTER_DEFAULTS,
  CANONICAL_BANK_DEFAULTS,
  CANONICAL_TAX_DEFAULTS,
  CANONICAL_PRESENTATION_DEFAULTS,
} from "@/components/admin/document-management";
import {
  documentSettingsService,
  DocumentSettingsData,
  ExporterSettings,
  BankSettings,
  TaxSettings,
  PresentationSettings,
} from "@/services/admin/document-settings.service";
import { Loader2 } from "lucide-react";

function DocumentManagementContent() {
  const searchParams = useSearchParams();
  const tabFromQuery = searchParams.get("tab") as DocumentTabId | null;
  const [activeTab, setActiveTab] = useState<DocumentTabId>(tabFromQuery || "exporter");

  const [settings, setSettings] = useState<DocumentSettingsData>({
    exporter: CANONICAL_EXPORTER_DEFAULTS,
    bank: CANONICAL_BANK_DEFAULTS,
    tax: CANONICAL_TAX_DEFAULTS,
    presentation: CANONICAL_PRESENTATION_DEFAULTS,
  });

  const [loading, setLoading] = useState<boolean>(true);
  const [saving, setSaving] = useState<boolean>(false);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const addToast = (type: "success" | "error", message: string) => {
    const id = `toast_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;
    setToasts((prev) => [...prev, { id, type, message }]);
  };

  const removeToast = (id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  };

  useEffect(() => {
    if (tabFromQuery && ["exporter", "bank", "tax", "preview"].includes(tabFromQuery)) {
      setActiveTab(tabFromQuery);
    }
  }, [tabFromQuery]);

  useEffect(() => {
    let isMounted = true;
    const fetchSettings = async () => {
      try {
        setLoading(true);
        const data = await documentSettingsService.getSettings();
        if (isMounted && data) {
          setSettings(data);
        }
      } catch (err: unknown) {
        console.error("Failed to load document settings:", err);
        addToast("error", "Failed to fetch document settings from server. Displaying system defaults.");
      } finally {
        if (isMounted) setLoading(false);
      }
    };

    fetchSettings();
    return () => {
      isMounted = false;
    };
  }, []);

  const handleSaveExporter = async (exporterData: ExporterSettings) => {
    setSaving(true);
    try {
      const updated = await documentSettingsService.updateSettings({ exporter: exporterData });
      setSettings(updated);
      addToast("success", "Exporter and Beneficiary entity details saved successfully.");
    } catch (err: unknown) {
      console.error("Failed to save exporter details:", err);
      const message = (err as { response?: { data?: { message?: string } } })?.response?.data?.message || "Failed to save exporter details.";
      addToast("error", message);
    } finally {
      setSaving(false);
    }
  };

  const handleSaveBank = async (bankData: BankSettings) => {
    setSaving(true);
    try {
      const updated = await documentSettingsService.updateSettings({ bank: bankData });
      setSettings(updated);
      addToast("success", "Beneficiary Bank wire instructions saved successfully.");
    } catch (err: unknown) {
      console.error("Failed to save bank details:", err);
      const message = (err as { response?: { data?: { message?: string } } })?.response?.data?.message || "Failed to save bank details.";
      addToast("error", message);
    } finally {
      setSaving(false);
    }
  };

  const handleSaveTax = async (taxData: TaxSettings) => {
    setSaving(true);
    try {
      const updated = await documentSettingsService.updateSettings({ tax: taxData });
      setSettings(updated);
      addToast("success", `Tax configuration updated successfully to ${Number(taxData.tax_rate_percent).toFixed(2)}%.`);
    } catch (err: unknown) {
      console.error("Failed to save tax settings:", err);
      const message = (err as { response?: { data?: { message?: string } } })?.response?.data?.message || "Failed to save tax configuration.";
      addToast("error", message);
    } finally {
      setSaving(false);
    }
  };

  const handleSavePresentation = async (presData: PresentationSettings) => {
    setSaving(true);
    try {
      const updated = await documentSettingsService.updateSettings({ presentation: presData });
      setSettings(updated);
      addToast("success", "Document presentation settings saved successfully.");
    } catch (err: unknown) {
      console.error("Failed to save presentation settings:", err);
      const message = (err as { response?: { data?: { message?: string } } })?.response?.data?.message || "Failed to save presentation settings.";
      addToast("error", message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <AdminPageGate permission={ADMIN_PERMISSIONS.DOCUMENT_MANAGE} moduleName="Document Management">
      <div className="space-y-6 w-full max-w-full min-w-0 pb-12">
        {/* Header */}
        <DocumentManagementHeader
          taxRate={Number(settings.tax.tax_rate_percent) || 0}
          currency={settings.bank.currency || "USD"}
        />

        {/* Navigation Tabs */}
        <DocumentManagementTabs
          activeTab={activeTab}
          onSelectTab={setActiveTab}
          taxRate={Number(settings.tax.tax_rate_percent) || 0}
        />

        {/* Loading Spinner */}
        {loading ? (
          <div className="flex flex-col items-center justify-center p-12 bg-card border border-border/80 rounded-2xl min-h-[300px]">
            <Loader2 className="w-8 h-8 text-primary animate-spin mb-3" />
            <p className="text-sm font-medium text-muted-foreground">Loading commercial document settings...</p>
          </div>
        ) : (
          <div>
            {activeTab === "exporter" && (
              <ExporterDetailsTab
                initialData={settings.exporter}
                onSave={handleSaveExporter}
                saving={saving}
              />
            )}

            {activeTab === "bank" && (
              <BankDetailsTab
                initialData={settings.bank}
                onSave={handleSaveBank}
                saving={saving}
              />
            )}

            {activeTab === "tax" && (
              <TaxConfigurationTab
                initialData={settings.tax}
                onSave={handleSaveTax}
                saving={saving}
              />
            )}

            {activeTab === "preview" && (
              <DocumentPreviewTab
                initialData={settings.presentation}
                exporter={settings.exporter}
                bank={settings.bank}
                tax={settings.tax}
                onSave={handleSavePresentation}
                saving={saving}
              />
            )}
          </div>
        )}

        {/* Toast Notifications */}
        <ProductToast toasts={toasts} onDismiss={removeToast} />
      </div>
    </AdminPageGate>
  );
}

export default function DocumentManagementPage() {
  return (
    <Suspense
      fallback={
        <div className="flex items-center justify-center p-12 min-h-[400px]">
          <Loader2 className="w-8 h-8 text-primary animate-spin" />
        </div>
      }
    >
      <DocumentManagementContent />
    </Suspense>
  );
}
