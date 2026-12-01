import React from "react";
import Link from "next/link";
import { RfqRecord } from "@/types/b2b";
import RfqTableRow from "./RfqTableRow";
import RfqStatusBadge from "./RfqStatusBadge";
import { FileText, AlertCircle, RefreshCw, RotateCcw, Trash2 } from "lucide-react";
import { useAdminAuth } from "@/lib/AdminAuthContext";
import { adminRoute } from "@/config/site-urls";

export interface RfqTableProps {
  rfqs: RfqRecord[];
  isLoading: boolean;
  isError: boolean;
  errorMessage?: string;
  onRetry: () => void;
  hasFilters: boolean;
  onResetFilters: () => void;
  detailBaseUrl?: string;
  onDeleteRfq?: (rfq: RfqRecord) => void;
  onRestoreRfq?: (rfq: RfqRecord) => void;
  isTrashView?: boolean;
}

export default function RfqTable({
  rfqs,
  isLoading,
  isError,
  errorMessage,
  onRetry,
  hasFilters,
  onResetFilters,
  detailBaseUrl = adminRoute("/rfq"),
  onDeleteRfq,
  onRestoreRfq,
  isTrashView = false,
}: RfqTableProps) {
  const { can } = useAdminAuth();

  // Error State
  if (isError) {
    return (
      <div className="p-8 bg-card border border-destructive/30 rounded-3xl text-center space-y-4 max-w-md mx-auto my-8">
        <AlertCircle size={36} className="text-destructive mx-auto" />
        <h3 className="text-base font-bold uppercase text-foreground">
          Unable to load RFQs
        </h3>
        <p className="text-xs text-muted-foreground">
          {errorMessage || "An unexpected error occurred while fetching RFQs."}
        </p>
        <button
          type="button"
          onClick={onRetry}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-primary text-primary-foreground font-bold text-xs uppercase tracking-wider hover:opacity-90 transition-opacity cursor-pointer shadow-sm"
        >
          <RefreshCw size={13} />
          <span>Retry</span>
        </button>
      </div>
    );
  }

  // Loading State
  if (isLoading) {
    return (
      <div className="bg-card border border-border/70 rounded-3xl overflow-hidden shadow-xs">
        <div className="p-4 border-b border-border/60">
          <div className="h-4 w-40 bg-secondary/80 rounded animate-pulse" />
        </div>
        <div className="divide-y divide-border/50">
          {[1, 2, 3, 4, 5, 6].map((i) => (
            <div key={i} className="p-4 flex items-center justify-between gap-4 animate-pulse">
              <div className="space-y-2">
                <div className="h-4 w-28 bg-secondary rounded" />
                <div className="h-3 w-20 bg-secondary/60 rounded" />
              </div>
              <div className="space-y-2 hidden sm:block">
                <div className="h-4 w-32 bg-secondary rounded" />
                <div className="h-3 w-24 bg-secondary/60 rounded" />
              </div>
              <div className="h-5 w-16 bg-secondary rounded" />
              <div className="h-5 w-20 bg-secondary rounded" />
              <div className="h-8 w-14 bg-secondary rounded" />
            </div>
          ))}
        </div>
      </div>
    );
  }

  // Empty State: Filters return nothing
  if (rfqs.length === 0 && hasFilters) {
    return (
      <div className="p-12 bg-card border border-border/70 rounded-3xl text-center space-y-3 shadow-xs">
        {isTrashView ? (
          <Trash2 size={36} className="text-muted-foreground mx-auto stroke-1" />
        ) : (
          <FileText size={36} className="text-muted-foreground mx-auto stroke-1" />
        )}
        <h3 className="text-base font-bold text-foreground">
          {isTrashView ? "No deleted RFQs match your current filters." : "No RFQs match your current filters."}
        </h3>
        <p className="text-xs text-muted-foreground max-w-sm mx-auto">
          {isTrashView
            ? "Try clearing your search query or adjusting date filters to view deleted RFQs."
            : "Try clearing your search query or changing the status filters to view more RFQs."}
        </p>
        <button
          type="button"
          onClick={onResetFilters}
          className="mt-2 inline-flex items-center gap-1.5 px-4 py-2 rounded-full border border-border bg-card hover:bg-secondary text-xs font-bold uppercase tracking-wider transition-colors cursor-pointer"
        >
          <span>Clear Filters</span>
        </button>
      </div>
    );
  }

  // Empty State: Absolutely no RFQs
  if (rfqs.length === 0) {
    return (
      <div className="p-12 bg-card border border-border/70 rounded-3xl text-center space-y-3 shadow-xs">
        {isTrashView ? (
          <Trash2 size={40} className="text-muted-foreground mx-auto stroke-1" />
        ) : (
          <FileText size={40} className="text-muted-foreground mx-auto stroke-1" />
        )}
        <h3 className="text-base font-bold text-foreground">
          {isTrashView ? "Trash is empty." : "No RFQs yet."}
        </h3>
        <p className="text-xs text-muted-foreground max-w-sm mx-auto">
          {isTrashView
            ? "There are no soft-deleted RFQs in the system. Deleted records will appear here."
            : "Customer RFQs will appear here once submitted."}
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Desktop / Tablet Table */}
      <div className="hidden md:block bg-card border border-border/70 rounded-3xl overflow-hidden shadow-xs">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-border/60 bg-secondary/20 text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                <th className="py-3 px-4">RFQ #</th>
                <th className="py-3 px-4">Customer</th>
                <th className="py-3 px-4">Company</th>
                <th className="py-3 px-4">Date</th>
                <th className="py-3 px-4">Total Units</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4 text-right sticky right-0 bg-secondary/90 backdrop-blur-xs shadow-[-6px_0_8px_-4px_rgba(0,0,0,0.06)]">Action</th>
              </tr>
            </thead>
            <tbody>
              {rfqs.map((rfq) => (
                <RfqTableRow
                  key={rfq.id}
                  rfq={rfq}
                  detailBaseUrl={detailBaseUrl}
                  onDeleteRfq={onDeleteRfq}
                  onRestoreRfq={onRestoreRfq}
                />
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Mobile Card Stack */}
      <div className="md:hidden space-y-3" data-testid="rfq-mobile-cards">
        {rfqs.map((rfq) => {
          const detailHref = `${detailBaseUrl}/${rfq.id}`;
          const customerName = rfq.buyerName || "Guest Buyer";
          const companyName = rfq.companyName || null;
          const totalUnits = (rfq.items || []).reduce((sum, item) => sum + (item.quantity || 0), 0);
          const isDeleted = Boolean(rfq.is_deleted || rfq.deletedAt || rfq.deleted_at);
          const createdDate = rfq.createdAt;
          const formattedDate = createdDate
            ? new Date(createdDate).toLocaleDateString("en-US", {
                month: "short",
                day: "numeric",
                year: "numeric",
              })
            : "—";

          const deletedDate = rfq.deletedAt || rfq.deleted_at;
          const formattedDeletedDate = deletedDate
            ? new Date(deletedDate).toLocaleDateString("en-US", {
                month: "short",
                day: "numeric",
                year: "numeric",
              })
            : null;

          return (
            <div
              key={rfq.id}
              className={`bg-card border border-border/70 rounded-2xl p-4 shadow-xs space-y-3 ${
                isDeleted ? "bg-secondary/15 opacity-90" : ""
              }`}
              data-testid={`rfq-card-${rfq.id}`}
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  {can("rfq.view") && !isDeleted ? (
                    <Link
                      href={detailHref}
                      className="font-mono font-bold text-foreground text-sm hover:text-primary transition-colors"
                    >
                      {rfq.rfqNumber}
                    </Link>
                  ) : (
                    <span className="font-mono font-bold text-foreground text-sm">
                      {rfq.rfqNumber}
                    </span>
                  )}
                  <span className="text-[10px] text-muted-foreground block font-mono">
                    {formattedDate}
                  </span>
                </div>
                <RfqStatusBadge status={isDeleted ? "DELETED" : rfq.status} size="sm" />
              </div>

              <div className="space-y-0.5 text-xs">
                <span className="font-bold text-foreground block">{customerName}</span>
                {companyName && (
                  <span className="text-muted-foreground text-[11px] block truncate">
                    {companyName}
                  </span>
                )}
                <span className="text-muted-foreground text-[10px] block truncate">
                  {rfq.buyerEmail}
                </span>
                {isDeleted && formattedDeletedDate && (
                  <span className="text-destructive font-mono text-[10px] block pt-0.5">
                    Deleted on: {formattedDeletedDate}
                  </span>
                )}
              </div>

              <div className="flex items-center justify-between pt-2 border-t border-border/50 text-xs gap-2">
                <div>
                  <span className="text-muted-foreground text-[10px] uppercase block">
                    {rfq.items?.length || 0} {(rfq.items?.length || 0) === 1 ? "line" : "lines"}
                  </span>
                  <span className="font-bold font-mono text-sm text-foreground">
                    {totalUnits.toLocaleString()} pcs
                  </span>
                </div>

                <div className="flex items-center gap-2">
                  {isDeleted ? (
                    can("rfq.update_status") && onRestoreRfq && (
                      <button
                        type="button"
                        onClick={() => onRestoreRfq(rfq)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 text-xs font-bold uppercase tracking-wider transition-colors cursor-pointer shadow-xs"
                        id={`btn-mobile-restore-rfq-${rfq.id}`}
                      >
                        <RotateCcw size={12} />
                        <span>Restore</span>
                      </button>
                    )
                  ) : (
                    <>
                      {can("rfq.view") && (
                        <Link
                          href={detailHref}
                          className="py-1.5 px-3 rounded-full border border-border bg-secondary/50 hover:bg-secondary text-foreground text-xs font-bold uppercase tracking-wider text-center transition-colors"
                        >
                          View
                        </Link>
                      )}
                      {can("rfq.update_status") && onDeleteRfq && (
                        <button
                          type="button"
                          onClick={() => onDeleteRfq(rfq)}
                          className="p-1.5 rounded-full border border-rose-500/30 bg-rose-500/10 hover:bg-rose-500/20 text-rose-600 dark:text-rose-400 transition-colors cursor-pointer shadow-xs"
                          title="Move to Trash"
                          id={`btn-mobile-delete-rfq-${rfq.id}`}
                        >
                          <Trash2 size={13} />
                        </button>
                      )}
                    </>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
