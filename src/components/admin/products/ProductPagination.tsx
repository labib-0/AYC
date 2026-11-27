"use client";

import React from "react";
import AdminPagination from "@/components/admin/common/AdminPagination";
import {
  ADMIN_PRODUCTS_PAGE_SIZE,
  ADMIN_PRODUCTS_PAGE_SIZE_OPTIONS,
  AdminPageSize,
} from "@/types/admin-listing";

export interface ProductPaginationProps {
  /** Current 1-based page index */
  currentPage: number;
  /** Total server pages for the active filter set */
  totalPages?: number;
  /** Authoritative total matching products from the server database */
  totalItems: number;
  /** Selected page size (5, 10, 20, 50, or "all"; default 10) */
  perPage?: AdminPageSize | number;
  /** Navigate to another numbered page */
  onPageChange: (page: number) => void;
  /** Change selected page size (resets caller to page 1) */
  onPerPageChange?: (perPage: AdminPageSize) => void;
}

export default function ProductPagination({
  currentPage,
  totalPages,
  totalItems,
  perPage = ADMIN_PRODUCTS_PAGE_SIZE,
  onPageChange,
  onPerPageChange,
}: ProductPaginationProps) {
  return (
    <AdminPagination
      currentPage={currentPage}
      totalPages={totalPages}
      totalItems={totalItems}
      perPage={perPage}
      onPageChange={onPageChange}
      onPerPageChange={onPerPageChange}
      pageSizeOptions={ADMIN_PRODUCTS_PAGE_SIZE_OPTIONS}
      showPageSizeSelector={true}
      allSummaryFormat="range"
      itemName="products"
      idPrefix="products-pagination"
    />
  );
}
