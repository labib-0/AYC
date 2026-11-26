"use client";

import React from "react";
import { Loader2, RefreshCw, AlertCircle, CheckCircle2 } from "lucide-react";
import AdminPagination from "@/components/admin/common/AdminPagination";
import { AdminPageSize } from "@/types/admin-listing";

export interface ProductPaginationProps {
  /** Number of products currently loaded and displayed in the table */
  loadedCount?: number;
  /** Authoritative total matching products from the server database */
  totalItems: number;
  /** Whether more server pages exist after currently loaded rows */
  hasMore?: boolean;
  /** True while next batch of 10 products is being fetched */
  loadingMore?: boolean;
  /** Non-blocking error message when Load More fails */
  loadMoreError?: string | null;
  /** Callback to append the next batch of products */
  onLoadMore?: () => void;
  /** Callback to retry loading next batch after failure */
  onRetryLoadMore?: () => void;
  /** Batch size (default 10) */
  pageSize?: number;
  /** Optional legacy pagination props kept optional for compatibility */
  currentPage?: number;
  totalPages?: number;
  perPage?: AdminPageSize | number;
  onPageChange?: (page: number) => void;
  onPerPageChange?: (perPage: AdminPageSize) => void;
}

export default function ProductPagination({
  loadedCount,
  totalItems,
  hasMore = false,
  loadingMore = false,
  loadMoreError = null,
  onLoadMore,
  onRetryLoadMore,
  pageSize = 10,
  currentPage = 1,
  totalPages,
  perPage = 10,
  onPageChange,
  onPerPageChange,
}: ProductPaginationProps) {
  // Progressive Load More mode (authoritative Admin Products experience)
  if (onLoadMore !== undefined || loadedCount !== undefined) {
    const displayed = loadedCount ?? 0;
    const total = Math.max(displayed, totalItems);
    const remaining = Math.max(0, total - displayed);
    const nextBatch = Math.min(pageSize, remaining);
    const itemWord = total === 1 ? "product" : "products";

    return (
      <div
        id="products-pagination-footer"
        className="flex flex-col sm:flex-row items-center justify-between gap-3 py-3 px-1"
      >
        <p
          id="products-pagination-summary"
          className="text-xs text-muted-foreground font-medium tabular-nums"
        >
          Showing <span className="font-bold text-foreground">{displayed.toLocaleString()}</span> of{" "}
          <span className="font-bold text-foreground">{total.toLocaleString()}</span> {itemWord}
        </p>

        <div className="flex flex-wrap items-center justify-center sm:justify-end gap-2.5">
          {loadMoreError && (
            <div
              role="alert"
              className="flex items-center gap-2 text-xs text-destructive bg-destructive/10 border border-destructive/20 px-3 py-1.5 rounded-lg"
            >
              <AlertCircle size={13} className="shrink-0" />
              <span>{loadMoreError}</span>
              <button
                type="button"
                id="btn-retry-load-more-products"
                onClick={onRetryLoadMore || onLoadMore}
                disabled={loadingMore}
                className="inline-flex items-center gap-1 font-bold underline underline-offset-2 hover:opacity-80 cursor-pointer"
              >
                <RefreshCw size={11} />
                Retry
              </button>
            </div>
          )}

          {hasMore ? (
            <button
              type="button"
              id="btn-load-more-products"
              data-testid="btn-load-more-products"
              onClick={onLoadMore}
              disabled={loadingMore}
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-foreground text-background hover:bg-foreground/90 disabled:opacity-60 disabled:cursor-not-allowed text-xs font-bold uppercase tracking-wider transition-all shadow-xs cursor-pointer"
            >
              {loadingMore ? (
                <>
                  <Loader2 size={14} className="animate-spin" />
                  <span>Loading More...</span>
                </>
              ) : (
                <>
                  <span>LOAD MORE PRODUCTS</span>
                  {remaining > 0 && (
                    <span className="text-[10px] font-semibold opacity-80 tabular-nums">
                      (+{nextBatch} of {remaining.toLocaleString()})
                    </span>
                  )}
                </>
              )}
            </button>
          ) : (
            displayed > 0 && (
              <span
                id="products-end-of-list"
                className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground"
              >
                <CheckCircle2 size={13} className="text-emerald-600 dark:text-emerald-400 shrink-0" />
                <span>
                  All {total.toLocaleString()} {itemWord} loaded
                </span>
              </span>
            )
          )}
        </div>
      </div>
    );
  }

  return (
    <AdminPagination
      currentPage={currentPage}
      totalPages={totalPages}
      totalItems={totalItems}
      perPage={perPage}
      onPageChange={onPageChange || (() => {})}
      onPerPageChange={onPerPageChange}
      itemName="products"
      idPrefix="products-pagination"
    />
  );
}
