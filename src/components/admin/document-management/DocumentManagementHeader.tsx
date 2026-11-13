import React from "react";
import { FileCog, ShieldCheck, DollarSign, Percent } from "lucide-react";

export interface DocumentManagementHeaderProps {
  taxRate: number;
  currency: string;
}

export default function DocumentManagementHeader({
  taxRate,
  currency,
}: DocumentManagementHeaderProps) {
  return (
    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-6 bg-card border border-border/80 rounded-2xl shadow-xs">
      <div className="space-y-1">
        <div className="flex items-center gap-2.5">
          <div className="p-2 rounded-xl bg-primary/10 text-primary">
            <FileCog className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-foreground">
              Commercial Document Management
            </h1>
            <p className="text-xs sm:text-sm text-muted-foreground">
              Centralized configuration for Exporter identity, Beneficiary Bank coordinates, Dynamic Tax Engine, and PI/CI presentation settings.
            </p>
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2.5">
        <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-secondary/80 border border-border/60 text-xs font-semibold text-foreground">
          <DollarSign className="w-3.5 h-3.5 text-primary" />
          <span>Settlement Currency: <strong className="font-bold">{currency || "USD"}</strong></span>
        </div>

        <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-secondary/80 border border-border/60 text-xs font-semibold text-foreground">
          <Percent className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
          <span>Global Tax Rate: <strong className="font-bold text-emerald-600 dark:text-emerald-400">{taxRate.toFixed(2)}%</strong></span>
        </div>

        <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-xs font-semibold text-emerald-600 dark:text-emerald-400">
          <ShieldCheck className="w-3.5 h-3.5" />
          <span>Immutable Snapshots Enforced</span>
        </div>
      </div>
    </div>
  );
}

