"use client";

import { CalendarClock, AlertCircle } from "lucide-react";
import { getDhakaCalendarDate } from "@/lib/product-lifecycle";

interface ProductDeletionScheduleSectionProps {
  enabled: boolean;
  date: string;
  error?: string;
  canEdit: boolean;
  disabled?: boolean;
  onEnabledChange: (enabled: boolean) => void;
  onDateChange: (date: string) => void;
}

export default function ProductDeletionScheduleSection({
  enabled,
  date,
  error,
  canEdit,
  disabled = false,
  onEnabledChange,
  onDateChange,
}: ProductDeletionScheduleSectionProps) {
  return (
    <section id="section-product-deletion" className="rounded-2xl border border-border bg-card p-5 space-y-4">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <CalendarClock size={18} className="text-muted-foreground shrink-0" />
          <h3 id="product-deletion-title" className="text-xs font-bold uppercase tracking-wider text-foreground">
            Automatic deletion
          </h3>
        </div>
        <button
          id="product-deletion-toggle"
          type="button"
          role="switch"
          aria-checked={enabled}
          aria-labelledby="product-deletion-title"
          aria-describedby="product-deletion-description"
          disabled={disabled || !canEdit}
          onClick={() => onEnabledChange(!enabled)}
          className={`relative inline-flex h-6 w-11 shrink-0 rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:opacity-50 disabled:cursor-not-allowed ${enabled ? "bg-primary" : "bg-muted"}`}
        >
          <span className={`pointer-events-none mt-0.5 h-5 w-5 rounded-full bg-white shadow-sm transition-transform ${enabled ? "translate-x-5.5" : "translate-x-0.5"}`} />
        </button>
      </div>
      <p id="product-deletion-description" className="text-xs leading-relaxed text-muted-foreground">
        At the end of the chosen date in Asia/Dhaka, this product will be hidden from the storefront and moved to Trash. Deleted products can be restored for 60 days before permanent deletion.
      </p>
      {enabled && (
        <div>
          <label htmlFor="product-deletion-date" className="block text-xs font-semibold text-foreground mb-1.5">
            Delete at end of date (Asia/Dhaka)
          </label>
          <input
            id="product-deletion-date"
            name="scheduled_deletion_date"
            type="date"
            value={date}
            min={getDhakaCalendarDate()}
            required
            disabled={disabled || !canEdit}
            onChange={(event) => onDateChange(event.target.value)}
            aria-invalid={Boolean(error)}
            aria-describedby={error ? "product-deletion-error" : "product-deletion-description"}
            className={`w-full h-10 px-3.5 rounded-xl border bg-card text-xs text-foreground focus:outline-none focus:ring-2 focus:ring-ring/40 disabled:opacity-60 ${error ? "border-red-500" : "border-border"}`}
          />
        </div>
      )}
      {error && (
        <p id="product-deletion-error" role="alert" className="text-xs text-red-500 flex items-start gap-1.5">
          <AlertCircle size={14} className="shrink-0" />
          {error}
        </p>
      )}
      {!canEdit && (
        <p className="text-[11px] text-muted-foreground">You need permission to delete products to change this timer.</p>
      )}
      {!enabled && canEdit && (
        <p className="text-[11px] text-muted-foreground">No automatic deletion is scheduled. Save your changes to apply this setting.</p>
      )}
    </section>
  );
}
