import React from "react";
import Link from "next/link";
import { RfqRecord } from "@/types/b2b";
import RfqStatusBadge from "./RfqStatusBadge";
import { Eye, Trash2, RotateCcw } from "lucide-react";
import { useAdminAuth } from "@/lib/AdminAuthContext";
import { adminRoute } from "@/config/site-urls";

export interface RfqTableRowProps {
  rfq: RfqRecord;
  detailBaseUrl?: string;
  onDeleteRfq?: (rfq: RfqRecord) => void;
  onRestoreRfq?: (rfq: RfqRecord) => void;
}

export default function RfqTableRow({
  rfq,
  detailBaseUrl = adminRoute("/rfq"),
  onDeleteRfq,
  onRestoreRfq,
}: RfqTableRowProps) {
  const { can } = useAdminAuth();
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
  const deletedDateFormatted = deletedDate
    ? new Date(deletedDate).toLocaleDateString("en-US", {
        month: "short",
        day: "numeric",
        year: "numeric",
      })
    : null;

  const detailHref = `${detailBaseUrl}/${rfq.id}`;

  return (
    <tr className={`border-b border-border/50 hover:bg-secondary/20 transition-colors text-xs group ${isDeleted ? "bg-secondary/10" : ""}`} data-testid={`rfq-row-${rfq.id}`}>
      {/* 1. RFQ # */}
      <td className="py-3 px-4">
        {can("rfq.view") && !isDeleted ? (
          <Link
            href={detailHref}
            className="font-mono font-bold text-foreground hover:text-primary transition-colors block"
          >
            {rfq.rfqNumber}
          </Link>
        ) : (
          <span className="font-mono font-bold text-foreground block">
            {rfq.rfqNumber}
          </span>
        )}
      </td>

      {/* 2. Customer */}
      <td className="py-3 px-4">
        <span className="font-bold text-foreground block truncate max-w-[150px]">
          {customerName}
        </span>
        <span className="text-[10px] text-muted-foreground block truncate max-w-[150px]">
          {rfq.buyerEmail}
        </span>
      </td>

      {/* 3. Company */}
      <td className="py-3 px-4">
        {companyName ? (
          <span className="text-foreground font-medium block truncate max-w-[140px]">
            {companyName}
          </span>
        ) : (
          <span className="text-muted-foreground">—</span>
        )}
      </td>

      {/* 4. Date */}
      <td className="py-3 px-4">
        <span className="text-muted-foreground block font-mono">
          {formattedDate}
        </span>
        {isDeleted && deletedDateFormatted && (
          <span className="text-[10px] text-destructive block font-mono font-medium" title={`Soft-deleted on ${deletedDate}`}>
            Del: {deletedDateFormatted}
          </span>
        )}
      </td>

      {/* 5. Total Units */}
      <td className="py-3 px-4">
        <span className="font-mono font-bold text-foreground block">
          {totalUnits.toLocaleString()} pcs
        </span>
        <span className="text-[10px] text-muted-foreground block font-mono">
          {rfq.items?.length || 0} {rfq.items?.length === 1 ? "line" : "lines"}
        </span>
      </td>

      {/* 6. Status */}
      <td className="py-3 px-4">
        {isDeleted ? (
          <div className="flex flex-col gap-0.5 items-start">
            <RfqStatusBadge status="DELETED" size="sm" />
            {rfq.status && rfq.status.toUpperCase() !== "DELETED" && (
              <span className="text-[10px] text-muted-foreground font-mono truncate max-w-[120px]" title={`Previous status: ${rfq.status}`}>
                Was: {rfq.status}
              </span>
            )}
          </div>
        ) : (
          <RfqStatusBadge status={rfq.status} size="sm" />
        )}
      </td>

      {/* 7. Action (Sticky Right: Guaranteed zero horizontal scroll clipping) */}
      <td className="py-3 px-4 text-right sticky right-0 bg-card group-hover:bg-card/95 backdrop-blur-xs shadow-[-6px_0_8px_-4px_rgba(0,0,0,0.06)]">
        <div className="inline-flex items-center gap-1.5 justify-end">
          {isDeleted ? (
            can("rfq.update_status") && onRestoreRfq && (
              <button
                type="button"
                onClick={() => onRestoreRfq(rfq)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 text-xs font-bold uppercase tracking-wider transition-colors cursor-pointer shadow-xs whitespace-nowrap"
                title="Restore RFQ from trash"
                id={`btn-restore-rfq-${rfq.id}`}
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
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border border-border bg-card hover:bg-secondary text-foreground text-xs font-bold uppercase tracking-wider transition-colors cursor-pointer shadow-xs"
                  title="View RFQ details"
                >
                  <Eye size={12} />
                  <span>View</span>
                </Link>
              )}

              {can("rfq.update_status") && onDeleteRfq && (
                <button
                  type="button"
                  onClick={() => onDeleteRfq(rfq)}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-full border border-rose-500/30 bg-rose-500/10 hover:bg-rose-500/20 text-rose-600 dark:text-rose-400 text-xs font-bold uppercase tracking-wider transition-colors cursor-pointer shadow-xs"
                  title="Move RFQ to Trash"
                  id={`btn-delete-rfq-${rfq.id}`}
                >
                  <Trash2 size={12} />
                  <span className="sr-only sm:not-sr-only">Delete</span>
                </button>
              )}
            </>
          )}
        </div>
      </td>
    </tr>
  );
}
