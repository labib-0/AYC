import React from "react";
import { Building2, Landmark, Percent, FileText } from "lucide-react";

export type DocumentTabId = "exporter" | "bank" | "tax" | "preview";

export interface DocumentManagementTabsProps {
  activeTab: DocumentTabId;
  onSelectTab: (tab: DocumentTabId) => void;
  taxRate: number;
}

export default function DocumentManagementTabs({
  activeTab,
  onSelectTab,
  taxRate,
}: DocumentManagementTabsProps) {
  const tabs = [
    { id: "exporter" as DocumentTabId, label: "Exporter Profile", icon: Building2 },
    { id: "bank" as DocumentTabId, label: "Beneficiary Bank Details", icon: Landmark },
    {
      id: "tax" as DocumentTabId,
      label: "Tax Engine & Ledger",
      icon: Percent,
      badge: `${taxRate.toFixed(2)}%`,
    },
    { id: "preview" as DocumentTabId, label: "Document Presentation & Preview", icon: FileText },
  ];

  return (
    <div className="flex items-center gap-1.5 p-1 bg-secondary/50 rounded-2xl border border-border/60 overflow-x-auto no-scrollbar max-w-full touch-pan-x">
      {tabs.map((tab) => {
        const Icon = tab.icon;
        const isActive = activeTab === tab.id;

        return (
          <button
            key={tab.id}
            type="button"
            onClick={() => onSelectTab(tab.id)}
            className={`flex items-center gap-2 px-3.5 sm:px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold whitespace-nowrap transition-all cursor-pointer ${
              isActive
                ? "bg-card text-foreground shadow-xs border border-border/80"
                : "text-muted-foreground hover:text-foreground hover:bg-secondary/60"
            }`}
          >
            <Icon size={15} className={isActive ? "text-primary" : ""} />
            <span>{tab.label}</span>
            {tab.badge !== undefined && (
              <span
                className={`text-[10px] font-bold px-1.5 py-0.5 rounded-full ${
                  isActive
                    ? "bg-emerald-600 text-white"
                    : "bg-secondary text-muted-foreground"
                }`}
              >
                {tab.badge}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

