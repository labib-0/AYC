"use client";

import { useState, useEffect, useCallback, useRef, useMemo, Suspense } from "react";
import Link from "next/link";
import { usePathname, useSearchParams, useRouter } from "next/navigation";
import { Plus, SlidersHorizontal, CheckCircle2, AlertTriangle, X, Trash2, RefreshCw } from "lucide-react";
import { B2BProductInput } from "@/types/b2b";
import { adminRoute, isAdminRoutePath } from "@/config/site-urls";
import {
  getProductsPaginated,
  getProductStatistics,
  getProductSuppliers,
  deleteProduct,
  bulkDeleteProducts,
  togglePublishStatus,
  reorderProducts,
  moveProductToPosition,
  markProductSoldOut,
  type ProductQueryParams,
} from "@/lib/services/products";
import { brandService } from "@/services/brand.service";
import { categoryService } from "@/services/category.service";
import { productDraftService } from "@/lib/services/product-draft.service";
import { productService, toggleProductStorefrontVisibility, toggleProductPin } from "@/services/product.service";
import { homepageService } from "@/services/homepage.service";
import { sortBrandsAlphabetically } from "@/lib/brand-sort";
import {
  DEFAULT_PRODUCT_SUPPLIER,
  mergeSupplierOptions,
  parseSupplierFilterParam,
  serializeSupplierFilterParam,
} from "@/lib/product-supplier";
import { apiClient } from "@/services/api-client";
import { resolveBulkOfferSheetSelection } from "@/lib/offer-sheet";
import ProductSortModal from "@/components/admin/products/ProductSortModal";

// Authoritative pinned detection aligned with backend catalog ordering
export const isProductPinned = (p: B2BProductInput): boolean => {
  return Boolean(
    (p as any).isPinnedConfigured ??
    (p as any).is_pinned ??
    (p as any).isPinned ??
    (p as any).isFeaturedConfigured ??
    (p as any).is_featured ??
    p.isFeatured ??
    (p as any).featured
  );
};

import {
  ProductSummaryMetrics,
  ProductSearchFilters,
  ProductTable,
  ProductPagination,
  ProductBulkActions,
  DeleteProductModal,
  BulkDeleteProductsModal,
  TrashedProductsModal,
  MarkSoldOutModal,
  ProductOfferSheetModal,
  ProductToast,
} from "@/components/admin/products";
import type { ProductFilters, ToastMessage } from "@/components/admin/products";
import {
  adminInventoryService,
  InventoryRecord,
  LOW_STOCK_THRESHOLD,
} from "@/services/admin/inventory.service";
import {
  StockAdjustmentModal,
  InventoryHistoryModal,
} from "@/components/admin/inventory";
import { useAdminAuth } from "@/lib/AdminAuthContext";
import { AdminPageGate } from "@/components/admin/auth/AdminPageGate";
import { PermissionGate } from "@/components/admin/auth/PermissionGate";
import {
  AdminPageSize,
  ADMIN_PRODUCTS_PAGE_SIZE,
  ADMIN_PRODUCTS_PAGE_SIZE_OPTIONS,
  calculatePaginationRange,
} from "@/types/admin-listing";
import { useTableReorder, TableReorderBanner } from "@/components/admin/ordered-list";

function parseProductsPageSize(raw: string | null): AdminPageSize {
  if (raw && raw.trim().toLowerCase() === "all") {
    return "all";
  }
  const parsed = raw ? Number(raw) : NaN;
  return ([5, 10, 20, 50] as const).includes(parsed as 5 | 10 | 20 | 50)
    ? (parsed as 5 | 10 | 20 | 50)
    : ADMIN_PRODUCTS_PAGE_SIZE;
}

function parseProductsPageNumber(raw: string | null): number {
  const parsed = raw ? parseInt(raw, 10) : NaN;
  return Number.isFinite(parsed) && parsed >= 1 ? parsed : 1;
}

function parseProductsUrlState(params: { get(name: string): string | null }): {
  page: number;
  perPage: AdminPageSize;
  filters: ProductFilters;
} {
  const statusParam = params.get("status");
  const status =
    statusParam === "draft" || statusParam === "published" || statusParam === "featured"
      ? statusParam
      : "all";

  const tabParam = params.get("tab");
  const availParam = params.get("availability");
  const stockControlParam = params.get("stock_control");
  const availability =
    tabParam === "stock-control" || availParam === "low_stock" || stockControlParam === "true"
      ? "low_stock"
      : availParam || "all";

  return {
    page: parseProductsPageNumber(params.get("page")),
    perPage: parseProductsPageSize(params.get("per_page")),
    filters: {
      search: params.get("search") || "",
      brand: params.get("brand") || "all",
      suppliers: parseSupplierFilterParam(params.get("supplier") || params.get("supplier_name")),
      audience: params.get("audience") || "all",
      status,
      category: params.get("category") || "all",
      designType: params.get("design_type") || "all",
      shippingFeeStatus: params.get("shipping_fee_status") || "all",
      purchasePriceStatus: params.get("purchase_price_status") || "all",
      availability,
      sort: params.get("sort") || "manual",
    },
  };
}

function buildProductsUrlQuery(
  page: number,
  perPage: AdminPageSize,
  filters: ProductFilters
): string {
  const params = new URLSearchParams();
  if (perPage === "all") {
    params.set("page", "1");
    params.set("per_page", "all");
  } else if (page > 1 || perPage !== ADMIN_PRODUCTS_PAGE_SIZE) {
    params.set("page", String(page));
    params.set("per_page", String(perPage));
  }
  if (filters.search.trim()) params.set("search", filters.search.trim());
  if (filters.brand !== "all") params.set("brand", filters.brand);
  const encodedSuppliers = serializeSupplierFilterParam(filters.suppliers || []);
  if (encodedSuppliers) params.set("supplier", encodedSuppliers);
  if (filters.audience !== "all") params.set("audience", filters.audience);
  if (filters.status && filters.status !== "all") params.set("status", filters.status);
  if (filters.category !== "all") params.set("category", filters.category);
  if (filters.designType !== "all") params.set("design_type", filters.designType);
  if (filters.shippingFeeStatus !== "all") {
    params.set("shipping_fee_status", filters.shippingFeeStatus);
  }
  if (filters.purchasePriceStatus !== "all") {
    params.set("purchase_price_status", filters.purchasePriceStatus);
  }
  if (filters.availability && filters.availability !== "all") {
    params.set("availability", filters.availability);
  }
  if (filters.sort && filters.sort !== "manual") params.set("sort", filters.sort);
  return params.toString();
}

function mapProductToInventoryRecord(product: B2BProductInput): InventoryRecord {
  const parsedId =
    typeof product.id === "number"
      ? product.id
      : parseInt(String(product.id).replace(/\D/g, ""), 10) || 1;
  const stock =
    product.availableStock !== undefined
      ? Number(product.availableStock)
      : Number(product.stock || 0);

  return {
    id: parsedId,
    product_id: typeof product.id === "number" ? product.id : (parsedId || null),
    quantity: stock,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
    product: {
      id: product.id,
      name: product.name,
      slug: product.slug,
      sku: product.sku || "—",
      wholesale_price: product.wholesalePrice,
      brand: product.brand,
      category: product.categoryName,
      images: product.images,
    },
  };
}


function AdminProductsContent() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const { can, isSuperAdmin } = useAdminAuth();
  const canAdjustStock = isSuperAdmin || can("inventory.adjust");
  const canViewHistory = isSuperAdmin || can("inventory.audit");
  const canMarkSoldOut = isSuperAdmin || can("product.edit");
  const canPublish = isSuperAdmin || can("product.publish");
  const canDelete = isSuperAdmin || can("product.delete");
  const canDeleteOrRestore = isSuperAdmin || can("product.delete") || can("product.restore");

  const initialUrlState = useMemo(() => parseProductsUrlState(searchParams), [searchParams]);

  // ── Data State (Server-side Numbered Pagination, default 10 products/page; supports All) ──
  const [products, setProducts] = useState<B2BProductInput[]>([]);
  const [filteredTotal, setFilteredTotal] = useState<number>(0);
  const [currentPage, setCurrentPage] = useState<number>(initialUrlState.page);
  const [perPage, setPerPage] = useState<AdminPageSize>(initialUrlState.perPage);
  const [totalPages, setTotalPages] = useState<number>(1);
  const [allTruncatedNotice, setAllTruncatedNotice] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // ── Global Authoritative Catalog Metrics ──
  const [metricsLoading, setMetricsLoading] = useState(true);
  const [globalPinnedCount, setGlobalPinnedCount] = useState<number | null>(null);
  const [globalMetrics, setGlobalMetrics] = useState({
    total: 0,
    published: 0,
    draft: 0,
    lowStock: 0,
    shippingFeePending: 0,
    purchasePricePending: 0,
    featured: 0,
  });

  // ── Filter State ──
  const [filters, setFilters] = useState<ProductFilters>(initialUrlState.filters);

  // ── Selection & Pinning State ──
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [selectedViaSelectAll, setSelectedViaSelectAll] = useState<boolean>(false);
  const [pinningIds, setPinningIds] = useState<Set<string>>(new Set());
  const [selectedProductMetaById, setSelectedProductMetaById] = useState<
    Map<string, { id: string; name: string; sku?: string | null }>
  >(() => new Map());

  const selectedProductsForModal = useMemo(() => {
    const productById = new Map(products.map((p) => [p.id, p]));
    return Array.from(selectedIds).map((id) => {
      const live = productById.get(id);
      if (live) {
        return {
          id: live.id,
          name: live.name,
          sku: live.sku || null,
        };
      }
      return (
        selectedProductMetaById.get(id) || {
          id,
          name: `Product #${id}`,
          sku: null,
        }
      );
    });
  }, [selectedIds, products, selectedProductMetaById]);

  // History synchronization flags
  const isInitialUrlMountRef = useRef(true);
  const skipNextUrlSyncRef = useRef(false);
  const pushNextUrlChangeRef = useRef(false);

  const currentListQuery = useMemo(
    () => buildProductsUrlQuery(currentPage, perPage, filters),
    [currentPage, perPage, filters]
  );
  const currentListUrl = useMemo(
    () => `${pathname}${currentListQuery ? `?${currentListQuery}` : ""}`,
    [pathname, currentListQuery]
  );

  // ── Sync URL Query String (page, per_page, active filters) ──
  useEffect(() => {
    if (typeof window === "undefined") return;
    if (isInitialUrlMountRef.current) {
      isInitialUrlMountRef.current = false;
      return;
    }
    if (skipNextUrlSyncRef.current) {
      skipNextUrlSyncRef.current = false;
      return;
    }

    const currentQuery = window.location.search.replace(/^\?/, "");
    if (currentQuery !== currentListQuery) {
      if (pushNextUrlChangeRef.current) {
        window.history.pushState(null, "", currentListUrl);
      } else {
        window.history.replaceState(null, "", currentListUrl);
      }
    }
    pushNextUrlChangeRef.current = false;
  }, [currentListQuery, currentListUrl]);

  // Restore page, page size, and filters on Browser Back/Forward
  useEffect(() => {
    if (typeof window === "undefined") return;
    const handlePopState = () => {
      const nextState = parseProductsUrlState(new URLSearchParams(window.location.search));
      skipNextUrlSyncRef.current = true;
      pushNextUrlChangeRef.current = false;
      setCurrentPage(nextState.page);
      setPerPage(nextState.perPage);
      setFilters(nextState.filters);
      setSelectedIds(new Set());
      setSelectedViaSelectAll(false);
    };
    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, []);

  // Handle URL redirect query params from legacy inventory route
  useEffect(() => {
    const currentTab = searchParams.get("tab");
    const currentAvail = searchParams.get("availability");
    const currentStockControl = searchParams.get("stock_control");
    if (currentTab === "stock-control" || currentAvail === "low_stock" || currentStockControl === "true") {
      setFilters((prev) => ({ ...prev, availability: "low_stock" }));
      setCurrentPage(1);
    }
  }, [searchParams]);

  // ── Modals ──
  const [deleteTarget, setDeleteTarget] = useState<B2BProductInput | null>(null);
  const [isBulkDeleteOpen, setIsBulkDeleteOpen] = useState(false);
  const [isBulkDeleting, setIsBulkDeleting] = useState(false);
  const [bulkDeleteError, setBulkDeleteError] = useState<string | null>(null);
  const [soldOutTarget, setSoldOutTarget] = useState<B2BProductInput | null>(null);
  const [isTrashModalOpen, setIsTrashModalOpen] = useState(false);
  const [modalLoading, setModalLoading] = useState(false);

  // ── Inventory Integration Modals ──
  const [isAdjustModalOpen, setIsAdjustModalOpen] = useState(false);
  const [adjustingItem, setAdjustingItem] = useState<InventoryRecord | null>(null);
  const [isHistoryModalOpen, setIsHistoryModalOpen] = useState(false);
  const [historyItem, setHistoryItem] = useState<InventoryRecord | null>(null);

  // ── Offer Sheet Preview Modal State ──
  const [offerSheetProduct, setOfferSheetProduct] = useState<B2BProductInput | null>(null);
  const [bulkOfferSheetLoading, setBulkOfferSheetLoading] = useState(false);
  const [rebuildOfferSheetsLoading, setRebuildOfferSheetsLoading] = useState(false);

  // ── Product Position Sort Modal State ──
  const [isSortModalOpen, setIsSortModalOpen] = useState(false);
  const [sortModalProduct, setSortModalProduct] = useState<B2BProductInput | null>(null);
  const [sortModalPosition, setSortModalPosition] = useState<number>(0);

  const handleViewOfferSheet = useCallback((product: B2BProductInput) => {
    setOfferSheetProduct(product);
  }, []);

  // ── Bulk Stock Adjustment State ──
  const [isBulkAdjustOpen, setIsBulkAdjustOpen] = useState(false);
  const [bulkDeltaQuantity, setBulkDeltaQuantity] = useState("50");
  const [bulkDeltaSign, setBulkDeltaSign] = useState<"+" | "-">("+");
  const [bulkReason, setBulkReason] = useState("New Stock Received");
  const [bulkNotes, setBulkNotes] = useState("");
  const [isBulkSubmitting, setIsBulkSubmitting] = useState(false);
  const [bulkError, setBulkError] = useState<string | null>(null);

  // ── Toast ──
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const toastIdRef = useRef(0);

  // ── Reference Data ──
  const [brandsList, setBrandsList] = useState<Array<{ id: string; name: string }>>([]);
  const [categoriesList, setCategoriesList] = useState<Array<{ id: string; name: string }>>([]);
  const [suppliersList, setSuppliersList] = useState<string[]>([DEFAULT_PRODUCT_SUPPLIER]);

  // ── Search Request In-Flight Management (Protects against stale overwrites) ──
  const searchRequestIdRef = useRef<number>(0);
  const abortControllerRef = useRef<AbortController | null>(null);

  // ── Helpers ──
  const addToast = useCallback((type: "success" | "error", message: string) => {
    const id = `toast_${++toastIdRef.current}`;
    setToasts((prev) => [...prev, { id, type, message }]);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  // ── Load Global Metrics (Always reflects the authoritative entire server catalog) ──
  const loadGlobalMetrics = useCallback(async () => {
    try {
      setMetricsLoading(true);
      const stats = await getProductStatistics();

      setGlobalMetrics({
        total: stats.total,
        published: stats.published,
        draft: stats.draft,
        lowStock: stats.lowStock,
        shippingFeePending: stats.shippingFeePending ?? 0,
        purchasePricePending: stats.purchasePricePending,
        featured: stats.featured || 0,
      });
    } catch {
      // Fallback handled by initial or meta counts
    } finally {
      setMetricsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadGlobalMetrics();
  }, [loadGlobalMetrics]);

  // ── Load Reference Data ──
  useEffect(() => {
    async function loadReferenceData() {
      try {
        const brands = await brandService.getBrands({ all: true, isAdmin: true });
        setBrandsList(sortBrandsAlphabetically(brands.map((b) => ({ id: String(b.id), name: b.name }))));
      } catch {
        // Use empty list
      }

      try {
        const cats = await categoryService.getCategories({ all: true });
        setCategoriesList(cats.map((c) => ({ id: String(c.id), name: c.name })));
      } catch {
        // Use empty list
      }

      try {
        const sups = await getProductSuppliers();
        setSuppliersList(mergeSupplierOptions(sups));
      } catch {
        // Default AYC remains available
      }
    }
    loadReferenceData();
  }, []);

  const hasActiveFilters =
    filters.search.trim() !== "" ||
    filters.brand !== "all" ||
    (filters.suppliers?.length ?? 0) > 0 ||
    filters.audience !== "all" ||
    filters.status !== "all" ||
    filters.category !== "all" ||
    filters.designType !== "all" ||
    filters.shippingFeeStatus !== "all" ||
    filters.purchasePriceStatus !== "all" ||
    Boolean(filters.availability && filters.availability !== "all") ||
    Boolean(filters.sort && filters.sort !== "manual");

  const buildQueryParams = useCallback(
    (page: number = currentPage, perPageCount: AdminPageSize = perPage): ProductQueryParams => ({
      isAdmin: true,
      page: perPageCount === "all" ? 1 : page,
      per_page: perPageCount,
      all: perPageCount === "all" ? true : undefined,
      sort: filters.sort || "manual",
      search: filters.search.trim() || undefined,
      brand: filters.brand !== "all" ? filters.brand : undefined,
      supplier: serializeSupplierFilterParam(filters.suppliers || []),
      audience: filters.audience !== "all" ? filters.audience : undefined,
      status: filters.status !== "all" && filters.status !== "featured" ? filters.status : undefined,
      is_featured: filters.status === "featured" ? true : undefined,
      category: filters.category !== "all" ? filters.category : undefined,
      design_type: filters.designType !== "all" ? filters.designType : undefined,
      shipping_fee_status: filters.shippingFeeStatus !== "all" ? filters.shippingFeeStatus : undefined,
      purchase_price_status: filters.purchasePriceStatus !== "all" ? filters.purchasePriceStatus : undefined,
      availability:
        filters.availability && filters.availability !== "all" ? (filters.availability as any) : undefined,
    }),
    [filters, currentPage, perPage]
  );

  const syncMetricsFromResponseCounts = useCallback(
    (counts?: {
      total: number;
      published: number;
      draft: number;
      archived: number;
      low_stock: number;
      shipping_fee_pending?: number;
      price_pending: number;
      featured: number;
      pinned?: number;
    }) => {
      if (!counts) return;
      setGlobalMetrics((prev) => ({
        total: counts.total,
        published: counts.published,
        draft: counts.draft,
        lowStock: counts.low_stock,
        shippingFeePending: counts.shipping_fee_pending ?? prev.shippingFeePending,
        purchasePricePending: counts.price_pending,
        featured: counts.featured ?? 0,
      }));
      setMetricsLoading(false);
      if (counts.pinned !== undefined) {
        setGlobalPinnedCount(counts.pinned);
      }
    },
    []
  );

  // ── Load Authoritative Paginated Products Page (10 per page default) ──
  const loadProducts = useCallback(async () => {
    const currentRequestId = ++searchRequestIdRef.current;

    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
    }
    const abortController = new AbortController();
    abortControllerRef.current = abortController;

    setLoading(true);
    setError(null);

    try {
      const res = await getProductsPaginated(
        buildQueryParams(currentPage, perPage),
        abortController.signal
      );

      if (currentRequestId !== searchRequestIdRef.current) {
        return;
      }

      const deduplicated: B2BProductInput[] = [];
      const seenIds = new Set<string>();
      for (const p of res.data) {
        const key = String(p.id);
        if (!seenIds.has(key)) {
          seenIds.add(key);
          deduplicated.push(p);
        }
      }

      const total = Number(res.meta.total ?? deduplicated.length);
      const numericFallbackPerPage = perPage === "all" ? Math.max(1, total) : Number(perPage);
      const serverLastPage =
        perPage === "all"
          ? 1
          : Math.max(1, Number(res.meta.last_page ?? Math.ceil(total / Math.max(1, numericFallbackPerPage))));

      if (perPage === "all" && (Boolean(res.meta.truncated) || (total > 0 && deduplicated.length < total))) {
        setAllTruncatedNotice(
          `Only ${deduplicated.length.toLocaleString()} of ${total.toLocaleString()} matching products could be loaded due to a server response limit.`
        );
      } else {
        setAllTruncatedNotice(null);
      }

      // If current page became out of range after deletion or filter narrowing, clamp safely
      if (deduplicated.length === 0 && currentPage > 1 && total > 0 && serverLastPage < currentPage) {
        setFilteredTotal(total);
        setTotalPages(serverLastPage);
        syncMetricsFromResponseCounts(res.meta.counts);
        setCurrentPage(serverLastPage);
        return;
      }

      setProducts(deduplicated);
      setSelectedProductMetaById((prev) => {
        const next = new Map(prev);
        deduplicated.forEach((p) => {
          next.set(p.id, {
            id: p.id,
            name: p.name,
            sku: p.sku || null,
          });
        });
        return next;
      });
      setFilteredTotal(total);
      setTotalPages(serverLastPage);
      syncMetricsFromResponseCounts(res.meta.counts);
      if (Array.isArray(res.meta.suppliers)) {
        setSuppliersList(mergeSupplierOptions(res.meta.suppliers));
      }
    } catch (err: unknown) {
      if ((err as any)?.name === "AbortError" || abortController.signal.aborted) {
        return;
      }
      if (currentRequestId === searchRequestIdRef.current) {
        setError(err instanceof Error ? err.message : "Failed to load products.");
      }
    } finally {
      if (currentRequestId === searchRequestIdRef.current) {
        setLoading(false);
      }
    }
  }, [buildQueryParams, currentPage, perPage, syncMetricsFromResponseCounts]);

  useEffect(() => {
    loadProducts();
  }, [loadProducts]);

  // Scope selection to active page/filter view so bulk actions never target hidden rows
  useEffect(() => {
    setSelectedIds(new Set());
    setSelectedViaSelectAll(false);
  }, [filters, currentPage, perPage]);

  const handleFiltersChange = useCallback(
    (next: ProductFilters | ((prev: ProductFilters) => ProductFilters)) => {
      pushNextUrlChangeRef.current = false;
      setFilters((prev) => (typeof next === "function" ? next(prev) : next));
      setCurrentPage(1);
      setSelectedIds(new Set());
      setSelectedViaSelectAll(false);
    },
    []
  );

  const handlePageChange = useCallback(
    (nextPage: number) => {
      const targetPage = Math.max(1, Math.min(nextPage, Math.max(1, totalPages)));
      if (targetPage === currentPage) return;
      pushNextUrlChangeRef.current = true;
      setCurrentPage(targetPage);
      setSelectedIds(new Set());
      setSelectedViaSelectAll(false);
    },
    [currentPage, totalPages]
  );

  const handlePerPageChange = useCallback(
    (nextSize: AdminPageSize) => {
      const normalized = parseProductsPageSize(String(nextSize));
      if (normalized === perPage && currentPage === 1) return;
      pushNextUrlChangeRef.current = true;
      setPerPage(normalized);
      setCurrentPage(1);
      setSelectedIds(new Set());
      setSelectedViaSelectAll(false);
    },
    [perPage, currentPage]
  );

  const totalProducts = filteredTotal;
  const displayedCount = products.length;
  const pageStartIndex = perPage === "all" ? 0 : (currentPage - 1) * Number(perPage);
  const paginationRange = calculatePaginationRange(currentPage, perPage, totalProducts);

  // ── KPI Disambiguation ──
  // Identifies whether a KPI card is driving the primary filter AND whether
  // additional (non-KPI) filters are further narrowing the result set.
  // Used to render a contextual count banner so administrators understand the
  // relationship between the KPI aggregate count and the table result count.
  const activeKpi: { label: string; count: number } | null = (() => {
    if (filters.availability === "low_stock")
      return { label: "Low Stock (< 200 pcs)", count: globalMetrics.lowStock };
    if (filters.availability === "out_of_stock")
      return { label: "Out of Stock", count: globalMetrics.lowStock }; // no separate metric; suppress by returning null below
    if (filters.status === "draft") return { label: "Draft", count: globalMetrics.draft };
    if (filters.status === "published") return { label: "Published", count: globalMetrics.published };
    if (filters.status === "featured") return { label: "Featured", count: globalMetrics.featured };
    if (filters.shippingFeeStatus === "pending")
      return { label: "Shipping Fee Pending", count: globalMetrics.shippingFeePending };
    if (filters.purchasePriceStatus === "pending")
      return { label: "Cost Pending", count: globalMetrics.purchasePricePending };
    return null;
  })();

  // "Additional" filters: those that are neither search-only nor KPI-driven.
  // These are the filters that are stacking on top of an active KPI card and
  // reducing the table count below the KPI aggregate.
  const hasAdditionalFilters =
    filters.search.trim() !== "" ||
    filters.brand !== "all" ||
    (filters.suppliers?.length ?? 0) > 0 ||
    filters.audience !== "all" ||
    filters.category !== "all" ||
    filters.designType !== "all";

  // Only show the disambiguation banner when a KPI is active AND additional
  // non-KPI filters are further narrowing the set AND the table count differs
  // from the KPI aggregate count.
  const showKpiBanner =
    activeKpi !== null &&
    hasAdditionalFilters &&
    !metricsLoading &&
    !loading &&
    totalProducts !== activeKpi.count;

  // Reordering in-table is enabled when viewing the unfiltered manual sequence
  const isReorderEligible = !hasActiveFilters && !loading && !error && displayedCount > 0;

  // Boundary tracking for Pinned vs Non-Pinned groups
  const pinnedLoadedCount = useMemo(() => products.filter(isProductPinned).length, [products]);
  const effectivePinnedCount = globalPinnedCount ?? pinnedLoadedCount;

  // Persistent Reordering Hook (operates within current page window with global sort_order offsets)
  const reorder = useTableReorder<B2BProductInput>({
    items: products,
    onItemsChange: (newItems) => {
      const pinned = newItems.filter(isProductPinned);
      const nonPinned = newItems.filter((p) => !isProductPinned(p));
      const updated = [...pinned, ...nonPinned].map((item, idx) => ({
        ...item,
        sort_order: pageStartIndex + idx + 1,
        sortOrder: pageStartIndex + idx + 1,
        catalogPosition: pageStartIndex + idx + 1,
        catalog_position: pageStartIndex + idx + 1,
        position: pageStartIndex + idx + 1,
      }));
      setProducts(updated);
    },
    getItemId: (p) => p.id,
    getItemTitle: (p) => p.name,
    isReorderDisabled: !isReorderEligible, // isReorderDisabled: hasActiveFilters
    disabledReason:
      "Reordering is disabled while search or catalog filters are active. Clear filters to return to manual sequence.",
    currentPage: 1,
    pageSize: Math.max(1, displayedCount),
    onPersistOrder: async (newItems) => {
      const pinned = newItems.filter(isProductPinned);
      const nonPinned = newItems.filter((p) => !isProductPinned(p));
      const safeSequence = [...pinned, ...nonPinned];
      await reorderProducts(
        safeSequence.map((p, idx) => ({ id: p.id, sort_order: pageStartIndex + idx + 1 }))
      );
      if (typeof window !== "undefined") {
        homepageService.invalidateStorefrontCache();
        window.dispatchEvent(new CustomEvent("ayaan:homepage-updated"));
      }
      return safeSequence.map((item, idx) => ({
        ...item,
        sort_order: pageStartIndex + idx + 1,
        sortOrder: pageStartIndex + idx + 1,
        catalogPosition: pageStartIndex + idx + 1,
        catalog_position: pageStartIndex + idx + 1,
        position: pageStartIndex + idx + 1,
      }));
    },
    showToast: (message, type) => addToast(type, message),
  });

  // Guarded group boundary controls within current page
  const customIsFirstItem = useCallback(
    (localIdx: number) => {
      if (localIdx <= 0) return true;
      const currentItem = products[localIdx];
      const prevItem = products[localIdx - 1];
      if (currentItem && prevItem && !isProductPinned(currentItem) && isProductPinned(prevItem)) {
        return true;
      }
      return false;
    },
    [products]
  );

  const customIsLastItem = useCallback(
    (localIdx: number) => {
      if (localIdx >= products.length - 1) return true;
      const currentItem = products[localIdx];
      const nextItem = products[localIdx + 1];
      if (currentItem && nextItem && isProductPinned(currentItem) && !isProductPinned(nextItem)) {
        return true;
      }
      return false;
    },
    [products]
  );

  const handleMoveUp = useCallback(
    async (localIdx: number) => {
      if (customIsFirstItem(localIdx)) {
        return;
      }
      await reorder.moveUp(localIdx);
    },
    [customIsFirstItem, reorder]
  );

  const handleMoveDown = useCallback(
    async (localIdx: number) => {
      if (customIsLastItem(localIdx)) {
        return;
      }
      await reorder.moveDown(localIdx);
    },
    [customIsLastItem, reorder]
  );

  // ── Product Position Calculation ──
  const getProductPosition = useCallback(
    (product: B2BProductInput, localIndex: number) => {
      const authoritativePos =
        product.catalogPosition ??
        (product as any).catalog_position ??
        (product as any).position;
      if (typeof authoritativePos === "number" && authoritativePos > 0) {
        return authoritativePos;
      }
      const so = product.sort_order ?? product.sortOrder;
      if (typeof so === "number" && so > 0) return so;
      return pageStartIndex + localIndex + 1;
    },
    [pageStartIndex]
  );

  const catalogTotal = useMemo(() => {
    const authoritativeTotal = Number(globalMetrics.total || 0);
    if (authoritativeTotal > 0) {
      return authoritativeTotal;
    }
    return Math.max(filteredTotal, products.length);
  }, [globalMetrics.total, filteredTotal, products.length]);

  const sortModalScope = useMemo(() => {
    if (!sortModalProduct) return { min: 1, max: Math.max(1, catalogTotal) };
    const isPinned = isProductPinned(sortModalProduct);
    if (effectivePinnedCount > 0) {
      if (isPinned) {
        return { min: 1, max: effectivePinnedCount };
      } else {
        return { min: effectivePinnedCount + 1, max: Math.max(effectivePinnedCount + 1, catalogTotal) };
      }
    }
    return { min: 1, max: Math.max(1, catalogTotal) };
  }, [sortModalProduct, effectivePinnedCount, catalogTotal]);

  const handleOpenSortModal = useCallback((product: B2BProductInput, currentPos: number) => {
    setSortModalProduct(product);
    setSortModalPosition(currentPos);
    setIsSortModalOpen(true);
  }, []);

  const handleSaveSortPosition = useCallback(
    async (product: B2BProductInput, newPos: number) => {
      await moveProductToPosition(product.id, newPos);
      addToast("success", `Product "${product.name || `#${product.id}`}" moved to position ${newPos} successfully.`);
      await Promise.all([loadProducts(), loadGlobalMetrics()]);
      if (typeof window !== "undefined") {
        homepageService.invalidateStorefrontCache();
        window.dispatchEvent(new CustomEvent("ayaan:homepage-updated"));
      }
    },
    [addToast, loadProducts, loadGlobalMetrics]
  );

  // ── Status Filter Click from Summary Cards ──
  const handleStatusFilterClick = (targetStatus: "all" | "published" | "draft" | "featured") => {
    handleFiltersChange((prev) => ({
      ...prev,
      status: targetStatus,
      ...(targetStatus === "all" ? { availability: "all", purchasePriceStatus: "all", shippingFeeStatus: "all" } : {}),
      availability: "all",
      purchasePriceStatus: "all",
      shippingFeeStatus: "all",
    }));
  };

  // ── Pin / Unpin Product Handler ──
  const handleToggleFeatured = async (product: B2BProductInput) => {
    if (pinningIds.has(product.id)) {
      return; // In-flight request protection
    }
    const isPinned = isProductPinned(product);
    const nextPinned = !isPinned;

    setPinningIds((prev) => new Set(prev).add(product.id));

    // Save previous state for rollback on error
    const previousProducts = [...products];

    // Optimistically update UI
    const updatedProducts = products.map((p) => {
      if (p.id === product.id) {
        return {
          ...p,
          isPinned: nextPinned,
          is_pinned: nextPinned,
          isPinnedConfigured: nextPinned,
          isFeatured: nextPinned,
          is_featured: nextPinned,
          isFeaturedConfigured: nextPinned,
        };
      }
      return p;
    });

    // Re-partition pinned first and non-pinned
    const pinnedGroup = updatedProducts.filter(isProductPinned);
    const nonPinnedGroup = updatedProducts.filter((p) => !isProductPinned(p));
    setProducts([...pinnedGroup, ...nonPinnedGroup]);

    try {
      await toggleProductPin(product.id, nextPinned);
      addToast(
        "success",
        `Product "${product.name || `#${product.id}`}" is now ${nextPinned ? "pinned" : "unpinned"}.`
      );
      if (typeof window !== "undefined") {
        homepageService.invalidateStorefrontCache();
        window.dispatchEvent(new CustomEvent("ayaan:homepage-updated"));
      }
      Promise.all([loadProducts(), loadGlobalMetrics()]).catch(() => { });
    } catch (err: any) {
      // Restore previous state on failure
      setProducts(previousProducts);
      addToast("error", err?.message || `Failed to ${nextPinned ? "pin" : "unpin"} product.`);
    } finally {
      setPinningIds((prev) => {
        const next = new Set(prev);
        next.delete(product.id);
        return next;
      });
    }
  };

  // ── Selection Handlers ──
  const handleSelect = (id: string, selected: boolean) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (selected) next.add(id);
      else next.delete(id);
      return next;
    });
    if (!selected) {
      setSelectedViaSelectAll(false);
    }
  };

  const handleSelectAll = (selected: boolean) => {
    if (selected) {
      setSelectedIds(new Set(products.map((p) => p.id)));
      setSelectedViaSelectAll(true);
    } else {
      setSelectedIds(new Set());
      setSelectedViaSelectAll(false);
    }
  };

  // ── Actions ──
  const handleTogglePublish = async (product: B2BProductInput) => {
    const newStatus = product.status === "published" ? "draft" : "published";
    try {
      await togglePublishStatus(product.id, newStatus);
      addToast("success", `Product ${newStatus === "published" ? "published" : "unpublished"}.`);
      await Promise.all([loadProducts(), loadGlobalMetrics()]);
    } catch (err: any) {
      const msg =
        err?.data?.message ||
        err?.message ||
        "Failed to update product status.";
      addToast("error", msg);
    }
  };

  const handleToggleStorefrontVisibility = async (product: B2BProductInput) => {
    const isHidden = Boolean(product.isHiddenFromStorefront || (product as any).is_hidden_from_storefront);
    try {
      await toggleProductStorefrontVisibility(product.id, !isHidden);
      addToast(
        "success",
        `Product is now ${!isHidden ? "hidden from" : "visible on"} storefront.`
      );
      await loadProducts();
    } catch {
      addToast("error", "Failed to update storefront visibility.");
    }
  };

  const handleDeleteConfirm = async () => {
    if (!deleteTarget) return;
    setModalLoading(true);
    try {
      const isLocalDraft =
        deleteTarget.id === "draft_local_new" ||
        deleteTarget.id.startsWith("draft_");

      if (isLocalDraft) {
        productDraftService.clearDraft("new");
        if (deleteTarget.id !== "draft_local_new") {
          productDraftService.clearDraft(deleteTarget.id);
        }
        addToast("success", "Draft product discarded.");
        setDeleteTarget(null);
        setSelectedIds((prev) => {
          const next = new Set(prev);
          next.delete(deleteTarget.id);
          return next;
        });
        setSelectedViaSelectAll(false);
        await Promise.all([loadProducts(), loadGlobalMetrics()]);
        return;
      }

      await deleteProduct(deleteTarget.id);
      productDraftService.clearDraft(deleteTarget.id);
      addToast("success", "Product deleted successfully.");
      setDeleteTarget(null);
      setSelectedIds((prev) => {
        const next = new Set(prev);
        next.delete(deleteTarget.id);
        return next;
      });
      setSelectedViaSelectAll(false);
      await Promise.all([loadProducts(), loadGlobalMetrics()]);
    } catch (err: any) {
      const msg =
        err?.data?.message ||
        err?.message ||
        "Failed to delete product. Please try again.";
      addToast("error", msg);
    } finally {
      setModalLoading(false);
    }
  };

  const handleMarkSoldOutConfirm = async (reason?: string) => {
    if (!soldOutTarget) return;
    setModalLoading(true);
    try {
      await markProductSoldOut(soldOutTarget.id, reason);
      addToast("success", `"${soldOutTarget.name}" has been marked as sold out.`);
      setSoldOutTarget(null);
      await Promise.all([loadProducts(), loadGlobalMetrics()]);
    } catch (err: any) {
      const msg =
        err?.data?.message ||
        err?.message ||
        "Failed to mark product as sold out. Please try again.";
      addToast("error", msg);
    } finally {
      setModalLoading(false);
    }
  };

  // ── Bulk Actions ──
  const handleBulkPublish = async () => {
    const ids = Array.from(selectedIds);
    if (ids.length === 0) return;

    try {
      const result = await productService.bulkPublishProducts(ids);
      if (result.failed_count > 0 && result.published_count === 0) {
        const firstMsg = result.failed[0]?.message || "Mandatory publish readiness requirements (packaging, pricing/MOQ, or sufficient available stock) are incomplete.";
        addToast("error", `Blocked ${result.failed_count} product${result.failed_count !== 1 ? "s" : ""}: ${firstMsg}`);
      } else if (result.failed_count > 0) {
        const firstMsg = result.failed[0]?.message || "incomplete setup";
        addToast(
          "error",
          `Published ${result.published_count} product${result.published_count !== 1 ? "s" : ""}; ${result.failed_count} remained in Draft (${firstMsg}).`
        );
      } else {
        addToast(
          "success",
          `${result.published_count} product${result.published_count !== 1 ? "s" : ""} published.`
        );
      }
    } catch (err: any) {
      addToast("error", err?.data?.message || err?.message || "Failed to publish selected products.");
    }
    setSelectedIds(new Set());
    setSelectedViaSelectAll(false);
    await Promise.all([loadProducts(), loadGlobalMetrics()]);
  };

  const handleBulkUnpublish = async () => {
    const ids = Array.from(selectedIds);
    let successCount = 0;
    for (const id of ids) {
      try {
        await togglePublishStatus(id, "draft");
        successCount++;
      } catch {
        // Continue with rest
      }
    }
    addToast(
      "success",
      `${successCount} product${successCount !== 1 ? "s" : ""} unpublished.`
    );
    setSelectedIds(new Set());
    setSelectedViaSelectAll(false);
    await Promise.all([loadProducts(), loadGlobalMetrics()]);
  };

  const handleBulkDeleteConfirm = async () => {
    const ids = Array.from(selectedIds);
    if (ids.length === 0 || isBulkDeleting) return;

    setIsBulkDeleting(true);
    setBulkDeleteError(null);

    const localDraftIds: string[] = [];
    const backendIds: number[] = [];
    const invalidIds: Array<{ id: string; sku?: string | null; name?: string | null; message: string }> = [];

    for (const rawId of ids) {
      if (rawId === "draft_local_new" || rawId.startsWith("draft_")) {
        localDraftIds.push(rawId);
        continue;
      }
      const numId = Number(rawId);
      if (Number.isInteger(numId) && numId > 0) {
        backendIds.push(numId);
      } else {
        invalidIds.push({
          id: rawId,
          message: "Invalid product identifier.",
        });
      }
    }

    const succeededSet = new Set<string>();
    const failedList: Array<{ id: string; sku?: string | null; name?: string | null; message: string }> = [...invalidIds];

    for (const draftId of localDraftIds) {
      productDraftService.clearDraft(draftId === "draft_local_new" ? "new" : draftId);
      succeededSet.add(draftId);
    }

    try {
      if (backendIds.length > 0) {
        const res = await bulkDeleteProducts(backendIds);
        (res.deleted_ids || []).forEach((id) => succeededSet.add(String(id)));
        if (Array.isArray(res.failed) && res.failed.length > 0) {
          failedList.push(...res.failed);
        }
      }

      if (succeededSet.size > 0) {
        setSelectedIds((prev) => {
          const next = new Set(prev);
          succeededSet.forEach((id) => next.delete(id));
          return next;
        });
        setSelectedViaSelectAll(false);
      }

      await Promise.all([loadProducts(), loadGlobalMetrics()]);

      if (failedList.length === 0) {
        const count = succeededSet.size;
        addToast(
          "success",
          `${count} product${count !== 1 ? "s" : ""} moved to Trash.`
        );
        setIsBulkDeleteOpen(false);
        setBulkDeleteError(null);
      } else {
        const firstErr = failedList[0]?.message || "Some selected products could not be moved to Trash.";
        const errMsg =
          succeededSet.size > 0
            ? `Moved ${succeededSet.size} product${succeededSet.size !== 1 ? "s" : ""} to Trash, but ${failedList.length} failed: ${firstErr}`
            : `Failed to move selected products to Trash: ${firstErr}`;
        setBulkDeleteError(errMsg);
        addToast("error", errMsg);
      }
    } catch (err: any) {
      const errData = err?.data?.data;
      if (errData && Array.isArray(errData.failed) && errData.failed.length > 0) {
        const firstErr = errData.failed[0]?.message || err?.message || "Invalid selection.";
        setBulkDeleteError(firstErr);
        addToast("error", firstErr);
      } else {
        const msg = err?.data?.message || err?.message || "Failed to move selected products to Trash.";
        setBulkDeleteError(msg);
        addToast("error", msg);
      }
      if (succeededSet.size > 0) {
        await Promise.all([loadProducts(), loadGlobalMetrics()]);
      }
    } finally {
      setIsBulkDeleting(false);
    }
  };

  const handleBulkOfferSheet = async () => {
    if (selectedIds.size === 0) return;

    const { productIds: ids, excludedSoldOutCount } = resolveBulkOfferSheetSelection(
      products,
      selectedIds,
      selectedViaSelectAll
    );

    if (ids.length === 0) {
      addToast(
        "error",
        "All selected products are sold out. No available products remain for the combined Offer Sheet."
      );
      return;
    }

    const numericIds = ids.map((id) => parseInt(id, 10)).filter((n) => !isNaN(n));
    if (numericIds.length === 0) return;

    setBulkOfferSheetLoading(true);
    addToast(
      "success",
      excludedSoldOutCount > 0
        ? `Checking Offer Sheet readiness for ${numericIds.length} product${numericIds.length !== 1 ? "s" : ""} (${excludedSoldOutCount} sold-out excluded)...`
        : `Checking Offer Sheet readiness for ${numericIds.length} selected product${numericIds.length !== 1 ? "s" : ""}...`
    );

    try {
      const baseUrl = apiClient.getBaseUrl();
      const token = apiClient.getToken();
      const headers: Record<string, string> = {
        "Content-Type": "application/json",
        Accept: "application/json",
      };
      if (token) {
        headers["Authorization"] = `Bearer ${token}`;
      }

      // 1. Initial readiness check (with check_only flag, which automatically queues background jobs for any pending items)
      let isReady = false;
      let attempts = 0;
      const maxAttempts = 20;

      while (!isReady && attempts < maxAttempts) {
        attempts++;
        const checkRes = await fetch(`${baseUrl}/products/bulk-offer-sheet`, {
          method: "POST",
          headers,
          body: JSON.stringify({
            product_ids: numericIds,
            check_only: true,
            exclude_sold_out: selectedViaSelectAll,
          }),
        });

        if (!checkRes.ok) {
          const errData = await checkRes.json().catch(() => null);
          throw new Error(errData?.message || `Readiness check failed (HTTP ${checkRes.status})`);
        }

        const checkJson = await checkRes.json();
        const data = checkJson?.data || {};

        if (data.status === "ready") {
          isReady = true;
          break;
        }

        if (attempts === 1) {
          addToast(
            "success",
            `Generating latest Offer Sheets for ${data.pending_ids?.length || 1} product(s)... Merging when ready.`
          );
        }

        // Wait 1.5s between poll checks
        await new Promise((resolve) => setTimeout(resolve, 1500));
      }

      // 2. Fetch merged PDF binary
      const pdfHeaders: Record<string, string> = {
        "Content-Type": "application/json",
        Accept: "application/pdf",
      };
      if (token) {
        pdfHeaders["Authorization"] = `Bearer ${token}`;
      }

      const mergeRes = await fetch(`${baseUrl}/products/bulk-offer-sheet`, {
        method: "POST",
        headers: pdfHeaders,
        body: JSON.stringify({
          product_ids: numericIds,
          exclude_sold_out: selectedViaSelectAll,
        }),
      });

      if (!mergeRes.ok) {
        const errData = await mergeRes.json().catch(() => null);
        throw new Error(errData?.message || `Failed to download combined Offer Sheet (HTTP ${mergeRes.status})`);
      }

      const blob = await mergeRes.blob();
      if (blob.size === 0) {
        throw new Error("Received empty combined PDF document from server.");
      }

      // Extract filename from disposition or construct clean name
      const disposition = mergeRes.headers.get("content-disposition") || "";
      const filenameMatch = disposition.match(/filename\*?=['"]?(?:UTF-\d['"]*)?([^;\r\n"']*)['"]?/i);
      const filename = filenameMatch?.[1]
        ? decodeURIComponent(filenameMatch[1])
        : `AYC_Combined_Offer_Sheets_${numericIds.length}_Products_${new Date().toISOString().slice(0, 10)}.pdf`;

      const downloadUrl = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = downloadUrl;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(downloadUrl), 1000);

      addToast("success", `Combined Offer Sheet successfully downloaded (${(blob.size / 1024 / 1024).toFixed(2)} MB).`);
    } catch (err: any) {
      console.error("[AYC] Bulk Offer Sheet error:", err);
      addToast("error", err?.message || "Failed to generate combined Offer Sheet.");
    } finally {
      setBulkOfferSheetLoading(false);
    }
  };

  const handleRebuildAllOfferSheets = async () => {
    setRebuildOfferSheetsLoading(true);
    try {
      const baseUrl = apiClient.getBaseUrl();
      const token = apiClient.getToken();
      const headers: Record<string, string> = {
        "Content-Type": "application/json",
        Accept: "application/json",
      };
      if (token) {
        headers["Authorization"] = `Bearer ${token}`;
      }

      const res = await fetch(`${baseUrl}/products/offer-sheets/rebuild-all`, {
        method: "POST",
        headers,
        body: JSON.stringify({ force: false }),
      });

      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(json?.message || `Failed to queue Offer Sheet rebuild (HTTP ${res.status})`);
      }

      const d = json?.data || {};
      addToast(
        "success",
        `Offer Sheet rebuild: ${d.queued_count ?? 0} queued, ${d.already_current_count ?? 0} already current${d.needs_attention_count ? `, ${d.needs_attention_count} needing attention` : ""}.`
      );
    } catch (err: any) {
      addToast("error", err?.message || "Failed to trigger bulk Offer Sheet rebuild.");
    } finally {
      setRebuildOfferSheetsLoading(false);
    }
  };

  const handleClearFilters = () => {
    pushNextUrlChangeRef.current = false;
    setFilters({
      search: "",
      brand: "all",
      suppliers: [],
      audience: "all",
      status: "all",
      category: "all",
      designType: "all",
      shippingFeeStatus: "all",
      purchasePriceStatus: "all",
      availability: "all",
      sort: "manual",
    });
    setCurrentPage(1);
    setSelectedIds(new Set());
    setSelectedViaSelectAll(false);
    addToast(
      "success",
      "Filters cleared. Showing catalog in manual sequence. Reordering enabled."
    );
  };

  // ── Inventory Integration Actions ──
  const inventoryRecords: InventoryRecord[] = products.map(mapProductToInventoryRecord);

  const handleToggleLowStockFilter = () => {
    handleFiltersChange((prev) => ({
      ...prev,
      availability: prev.availability === "low_stock" ? "all" : "low_stock",
      ...(prev.availability !== "low_stock"
        ? { status: "all", purchasePriceStatus: "all", shippingFeeStatus: "all" }
        : {}),
    }));
  };

  const handleOpenRowAdjust = (product: B2BProductInput) => {
    router.push(`${adminRoute("/inventory")}?productId=${encodeURIComponent(String(product.id))}`);
  };

  const handleOpenRowHistory = (product: B2BProductInput) => {
    setHistoryItem(mapProductToInventoryRecord(product));
    setIsHistoryModalOpen(true);
  };

  const handleMutationSuccess = (message: string) => {
    addToast("success", message);
    Promise.all([loadProducts(), loadGlobalMetrics()]);
  };

  const handleOpenBulkAdjust = () => {
    setBulkError(null);
    setBulkDeltaQuantity("50");
    setBulkDeltaSign("+");
    setBulkReason("New Stock Received");
    setBulkNotes("");
    setIsBulkAdjustOpen(true);
  };

  const handleBulkAdjustSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const rawDelta = parseInt(bulkDeltaQuantity, 10);
    if (isNaN(rawDelta) || rawDelta <= 0) {
      setBulkError("Please enter a valid positive quantity delta.");
      return;
    }
    if (!bulkReason.trim()) {
      setBulkError("Please specify a reason for this inventory adjustment.");
      return;
    }

    const signedDelta = bulkDeltaSign === "+" ? rawDelta : -rawDelta;
    const selectedProducts = products.filter((p) => selectedIds.has(p.id));

    if (signedDelta < 0) {
      const invalidProduct = selectedProducts.find((p) => {
        const curStock =
          p.availableStock !== undefined
            ? Number(p.availableStock)
            : Number(p.stock || 0);
        return curStock + signedDelta < 0;
      });
      if (invalidProduct) {
        setBulkError(
          `Adjustment would reduce stock below zero for ${invalidProduct.name} (Current: ${invalidProduct.stock || 0}).`
        );
        return;
      }
    }

    setIsBulkSubmitting(true);
    setBulkError(null);
    let updatedCount = 0;

    try {
      for (const product of selectedProducts) {
        const parsedId =
          typeof product.id === "number"
            ? product.id
            : parseInt(String(product.id).replace(/\D/g, ""), 10) || 1;
        await adminInventoryService.adjustInventory({
          product_id: product.id,
          inventory_id: (product as any).inventory_id || undefined,
          adjustment_amount: signedDelta,
          reason: bulkReason.trim(),
          notes: bulkNotes.trim() || undefined,
        });
        updatedCount++;
      }

      addToast(
        "success",
        `Successfully adjusted stock (${bulkDeltaSign}${rawDelta} units) across ${updatedCount} products.`
      );
      setIsBulkAdjustOpen(false);
      setSelectedIds(new Set());
      setSelectedViaSelectAll(false);
      await Promise.all([loadProducts(), loadGlobalMetrics()]);
    } catch (err: unknown) {
      setBulkError(
        (err as Error)?.message ||
        "Failed to complete bulk adjustment. Please verify input."
      );
    } finally {
      setIsBulkSubmitting(false);
    }
  };

  const isUnderAdminPath = isAdminRoutePath(pathname);
  const addProductHref = isUnderAdminPath ? adminRoute("/products/new") : "/products/new";

  return (
    <div className="space-y-5 max-w-full">
      {/* Page Header */}
      <div className="flex items-start sm:items-center justify-between gap-4 flex-col sm:flex-row">
        <div>
          <h1 className="text-lg font-bold text-foreground tracking-tight">Products</h1>
          <p className="text-xs text-muted-foreground mt-0.5">
            Manage your wholesale product catalog and physical inventory.
          </p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          {canDeleteOrRestore && (
            <button
              type="button"
              onClick={() => setIsTrashModalOpen(true)}
              id="btn-view-trashed-products"
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl border border-border bg-card hover:bg-secondary text-xs font-bold uppercase tracking-wider text-muted-foreground hover:text-foreground transition-colors cursor-pointer shadow-2xs"
              title="View soft-deleted products and restore them"
            >
              <Trash2 size={13} className="text-destructive/80" />
              <span>Trash</span>
            </button>
          )}

          <PermissionGate permission="product.edit">
            <button
              type="button"
              onClick={handleRebuildAllOfferSheets}
              disabled={rebuildOfferSheetsLoading}
              id="btn-rebuild-all-offer-sheets"
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl border border-border bg-card hover:bg-secondary text-xs font-bold uppercase tracking-wider text-muted-foreground hover:text-foreground transition-colors cursor-pointer shadow-2xs disabled:opacity-50"
              title="Audit and queue Offer Sheet regeneration for stale or missing products"
            >
              <RefreshCw size={13} className={rebuildOfferSheetsLoading ? "animate-spin text-primary" : "text-primary"} />
              <span>{rebuildOfferSheetsLoading ? "Rebuilding..." : "Rebuild Offer Sheets"}</span>
            </button>
          </PermissionGate>

          <PermissionGate permission="product.create">
            <Link
              href={addProductHref}
              id="btn-add-product-contextual"
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold uppercase tracking-wider bg-foreground text-background hover:bg-foreground/90 transition-all shadow-xs shrink-0 cursor-pointer"
            >
              <Plus size={14} />
              <span>Add Product</span>
            </Link>
          </PermissionGate>
        </div>
      </div>

      {/* Summary Metrics (Clickable Draft and other status cards) */}
      <ProductSummaryMetrics
        total={globalMetrics.total}
        published={globalMetrics.published}
        draft={globalMetrics.draft}
        lowStock={globalMetrics.lowStock}
        shippingFeePending={globalMetrics.shippingFeePending}
        purchasePricePending={globalMetrics.purchasePricePending}
        featured={globalMetrics.featured}
        activeStatus={filters.status}
        loading={metricsLoading}
        onStatusClick={handleStatusFilterClick}
        onLowStockClick={handleToggleLowStockFilter}
        isLowStockActive={filters.availability === "low_stock"}
        onShippingFeePendingClick={() =>
          handleFiltersChange((f) => ({
            ...f,
            shippingFeeStatus: f.shippingFeeStatus === "pending" ? "all" : "pending",
            ...(f.shippingFeeStatus !== "pending"
              ? { status: "all", availability: "all", purchasePriceStatus: "all" }
              : {}),
          }))
        }
        isShippingFeePendingActive={filters.shippingFeeStatus === "pending"}
        onPurchasePricePendingClick={() =>
          handleFiltersChange((f) => ({
            ...f,
            purchasePriceStatus: f.purchasePriceStatus === "pending" ? "all" : "pending",
            ...(f.shippingFeeStatus !== "pending"
              ? { status: "all", availability: "all", shippingFeeStatus: "all" }
              : { status: "all", availability: "all", shippingFeeStatus: "all" }),
          }))
        }
        isPricePendingActive={filters.purchasePriceStatus === "pending"}
      />

      {/* KPI vs. Table Count Disambiguation Banner */}
      {/* Shown when a KPI card is active AND additional filters narrow the
          results below the KPI aggregate count. Explains to administrators
          why the table shows fewer products than the KPI card count. */}
      {showKpiBanner && activeKpi && (
        <div
          role="status"
          aria-live="polite"
          className="flex items-center gap-2 px-3.5 py-2.5 rounded-lg border border-amber-200 dark:border-amber-800/50 bg-amber-50 dark:bg-amber-950/20 text-xs text-amber-800 dark:text-amber-300"
        >
          <span className="shrink-0 text-amber-500 dark:text-amber-400" aria-hidden="true">
            ▲
          </span>
          <span>
            <strong className="font-semibold">{totalProducts}</strong> of{" "}
            <strong className="font-semibold">{activeKpi.count}</strong>{" "}
            <span className="font-medium">{activeKpi.label}</span> products match the active additional
            filters.{" "}
            <button
              type="button"
              onClick={handleClearFilters}
              className="underline underline-offset-2 font-semibold hover:text-amber-600 dark:hover:text-amber-200 cursor-pointer transition-colors"
            >
              Clear all filters
            </button>{" "}
            to see the full {activeKpi.label} set.
          </span>
        </div>
      )}

      {/* Search & Filters */}
      <ProductSearchFilters
        filters={filters}
        onFilterChange={handleFiltersChange}
        brands={brandsList}
        categories={categoriesList}
        suppliers={suppliersList}
      />

      {/* Bulk Actions */}
      <ProductBulkActions
        selectedCount={selectedIds.size}
        onBulkOfferSheet={handleBulkOfferSheet}
        offerSheetLoading={bulkOfferSheetLoading}
        onBulkPublish={canPublish ? handleBulkPublish : undefined}
        onBulkUnpublish={canPublish ? handleBulkUnpublish : undefined}
        onBulkAdjustStock={canAdjustStock ? handleOpenBulkAdjust : undefined}
        onBulkDelete={
          canDelete
            ? () => {
              setBulkDeleteError(null);
              setIsBulkDeleteOpen(true);
            }
            : undefined
        }
        loading={isBulkDeleting || modalLoading}
        onClearSelection={() => {
          setSelectedIds(new Set());
          setSelectedViaSelectAll(false);
        }}
      />

      {/* Reorder Status & Filter Guard Banner */}
      <TableReorderBanner
        isSaving={reorder.isSaving}
        isReorderDisabled={false}
        hideDisabledBanner={true}
        onClearFilters={handleClearFilters}
        isReady={isReorderEligible}
        readyMessage={`Showing ${paginationRange.from}–${paginationRange.to} of ${totalProducts} products in manual sequence. Drag handles, Move Up / Down, and Sort are enabled.`}
      />

      {allTruncatedNotice && (
        <div
          data-testid="products-all-truncated-warning"
          className="px-4 py-2.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-800 dark:text-amber-300 text-xs font-medium"
        >
          {allTruncatedNotice}
        </div>
      )}

      {/* Product Table with integrated Numbered Pagination footer */}
      <ProductTable
        products={products}
        loading={loading}
        error={error}
        selectedIds={selectedIds}
        onSelect={handleSelect}
        onSelectAll={handleSelectAll}
        onTogglePublish={canPublish ? handleTogglePublish : undefined}
        onToggleStorefrontVisibility={can("product.edit") ? handleToggleStorefrontVisibility : undefined}
        onToggleFeatured={can("product.edit") ? handleToggleFeatured : undefined}
        pinningIds={pinningIds}
        onDelete={canDelete ? (p) => setDeleteTarget(p) : undefined}
        onMarkSoldOut={canMarkSoldOut ? (p) => setSoldOutTarget(p) : undefined}
        onAdjustStock={canAdjustStock ? handleOpenRowAdjust : undefined}
        onViewStockHistory={canViewHistory ? handleOpenRowHistory : undefined}
        onViewOfferSheet={handleViewOfferSheet}
        getProductPosition={getProductPosition}
        onSortProduct={handleOpenSortModal}
        onRetry={loadProducts}
        onClearFilters={handleClearFilters}
        hasActiveFilters={hasActiveFilters}
        startIndex={pageStartIndex}
        editReturnUrl={currentListUrl}
        showReorderControls={isReorderEligible}
        isReorderDisabled={!isReorderEligible}
        disabledReason={reorder.disabledReason}
        onPointerDown={
          isReorderEligible
            ? (e, _globalIdx, localIdx) => reorder.handlePointerDown(e, localIdx, localIdx)
            : undefined
        }
        onMoveUp={
          isReorderEligible
            ? (globalIdx) => handleMoveUp(globalIdx - pageStartIndex)
            : undefined
        }
        onMoveDown={
          isReorderEligible
            ? (globalIdx) => handleMoveDown(globalIdx - pageStartIndex)
            : undefined
        }
        isFirstItem={(globalIdx) => customIsFirstItem(globalIdx - pageStartIndex)}
        isLastItem={(globalIdx) => customIsLastItem(globalIdx - pageStartIndex)}
        getRowVisualClass={
          isReorderEligible
            ? (globalIdx) => reorder.getRowVisualClass(globalIdx - pageStartIndex)
            : undefined
        }
        pagination={
          !loading && !error && products.length > 0 ? (
            <ProductPagination
              currentPage={currentPage}
              totalPages={totalPages}
              totalItems={filteredTotal}
              perPage={perPage}
              onPageChange={handlePageChange}
              onPerPageChange={handlePerPageChange}
            />
          ) : undefined
        }
      />

      {/* Delete Modal */}
      <DeleteProductModal
        open={deleteTarget !== null}
        productName={deleteTarget?.name || ""}
        onConfirm={handleDeleteConfirm}
        onCancel={() => setDeleteTarget(null)}
        loading={modalLoading}
      />

      {/* Bulk Delete (Move to Trash) Modal */}
      <BulkDeleteProductsModal
        open={isBulkDeleteOpen}
        selectedProducts={selectedProductsForModal}
        selectedCount={selectedIds.size}
        onConfirm={handleBulkDeleteConfirm}
        onCancel={() => {
          if (!isBulkDeleting) {
            setIsBulkDeleteOpen(false);
            setBulkDeleteError(null);
          }
        }}
        loading={isBulkDeleting}
        errorMessage={bulkDeleteError}
      />

      {/* Trashed Products Modal (Restore Soft-Deleted Products) */}
      <TrashedProductsModal
        open={isTrashModalOpen}
        onClose={() => setIsTrashModalOpen(false)}
        onProductRestored={(prodName, restoredStatus) => {
          addToast("success", `Product "${prodName}" restored ${restoredStatus === "published" ? "as published" : "as a draft for review"}. Automatic deletion is off.`);
          loadProducts();
          loadGlobalMetrics();
        }}
        onError={(msg) => addToast("error", msg)}
      />

      {/* Mark as Sold Out Modal */}
      <MarkSoldOutModal
        open={soldOutTarget !== null}
        product={soldOutTarget}
        onConfirm={handleMarkSoldOutConfirm}
        onCancel={() => setSoldOutTarget(null)}
        loading={modalLoading}
      />

      {/* Stock Adjustment Modal (Row-preselected or Global Item Picker) */}
      <StockAdjustmentModal
        isOpen={isAdjustModalOpen}
        onClose={() => setIsAdjustModalOpen(false)}
        inventoryItem={adjustingItem}
        allItems={inventoryRecords}
        onSuccess={handleMutationSuccess}
      />

      {/* Stock Movement History Audit Trail Modal */}
      <InventoryHistoryModal
        isOpen={isHistoryModalOpen}
        onClose={() => setIsHistoryModalOpen(false)}
        inventoryItem={historyItem}
      />

      {/* Product Offer Sheet Preview Modal */}
      <ProductOfferSheetModal
        isOpen={offerSheetProduct !== null}
        onClose={() => setOfferSheetProduct(null)}
        product={offerSheetProduct}
      />

      {/* Bulk Stock Adjustment Modal */}
      {isBulkAdjustOpen && (
        <div
          className="fixed inset-0 z-50 bg-ink/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 overflow-y-auto"
          role="dialog"
          aria-modal="true"
          aria-labelledby="bulk-stock-adjust-title"
        >
          <div className="bg-card border border-border/80 rounded-3xl p-5 sm:p-7 max-w-lg w-full shadow-2xl space-y-4 my-8 animate-in zoom-in-95 text-xs">
            <div className="flex items-start justify-between pb-3 border-b border-border/60">
              <div>
                <h3
                  id="bulk-stock-adjust-title"
                  className="font-display font-bold text-base uppercase tracking-tight text-foreground"
                >
                  Bulk Adjust Stock ({selectedIds.size} Products)
                </h3>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Record unified inventory revisions across all selected products.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsBulkAdjustOpen(false)}
                disabled={isBulkSubmitting}
                className="text-muted-foreground hover:text-foreground p-1 rounded-lg hover:bg-secondary transition-colors cursor-pointer"
                aria-label="Close modal"
              >
                <X size={18} />
              </button>
            </div>

            {bulkError && (
              <div className="p-3 rounded-xl bg-destructive/10 border border-destructive/20 text-destructive text-xs font-semibold flex items-center gap-2">
                <AlertTriangle size={15} className="shrink-0" />
                <span>{bulkError}</span>
              </div>
            )}

            <form onSubmit={handleBulkAdjustSubmit} className="space-y-4">
              <div className="space-y-1.5">
                <label className="font-bold uppercase tracking-wider text-muted-foreground text-[11px]">
                  Adjustment Delta *
                </label>
                <div className="flex items-center gap-2">
                  <div className="flex p-1 bg-secondary/40 rounded-xl border border-border/60">
                    <button
                      type="button"
                      onClick={() => setBulkDeltaSign("+")}
                      disabled={isBulkSubmitting}
                      className={`px-3 py-2 rounded-lg font-bold text-xs transition-colors cursor-pointer ${bulkDeltaSign === "+"
                        ? "bg-emerald-500 text-white shadow-xs"
                        : "text-muted-foreground hover:text-foreground"
                        }`}
                    >
                      + Add
                    </button>
                    <button
                      type="button"
                      onClick={() => setBulkDeltaSign("-")}
                      disabled={isBulkSubmitting}
                      className={`px-3 py-2 rounded-lg font-bold text-xs transition-colors cursor-pointer ${bulkDeltaSign === "-"
                        ? "bg-rose-500 text-white shadow-xs"
                        : "text-muted-foreground hover:text-foreground"
                        }`}
                    >
                      - Deduct
                    </button>
                  </div>
                  <input
                    type="number"
                    min={1}
                    required
                    placeholder="e.g. 50"
                    value={bulkDeltaQuantity}
                    onChange={(e) => setBulkDeltaQuantity(e.target.value)}
                    disabled={isBulkSubmitting}
                    className="flex-1 px-3.5 py-2 rounded-xl border border-border bg-secondary/30 text-foreground font-display font-bold text-base focus:ring-1 focus:ring-primary outline-none"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="font-bold uppercase tracking-wider text-muted-foreground text-[11px]">
                  Reason for Adjustment *
                </label>
                <div className="flex flex-wrap gap-1.5 mb-1.5">
                  {[
                    "New Stock Received",
                    "Factory Shipment Arrival",
                    "Physical Audit Correction",
                    "Damaged Goods Write-off",
                    "Customer Return Restock",
                  ].map((r) => (
                    <button
                      key={r}
                      type="button"
                      onClick={() => setBulkReason(r)}
                      disabled={isBulkSubmitting}
                      className={`text-[10px] px-2.5 py-1 rounded-full font-semibold border transition-all cursor-pointer ${bulkReason === r
                        ? "bg-foreground text-background border-foreground shadow-2xs"
                        : "bg-secondary/30 border-border/70 text-muted-foreground hover:text-foreground hover:bg-secondary"
                        }`}
                    >
                      {r}
                    </button>
                  ))}
                </div>
                <input
                  type="text"
                  required
                  placeholder="Or enter custom reason..."
                  value={bulkReason}
                  onChange={(e) => setBulkReason(e.target.value)}
                  disabled={isBulkSubmitting}
                  className="w-full px-3.5 py-2 text-xs rounded-xl border border-border bg-secondary/30 text-foreground placeholder:text-muted-foreground focus:ring-1 focus:ring-primary outline-none"
                />
              </div>

              <div className="space-y-1.5">
                <label className="font-bold uppercase tracking-wider text-muted-foreground text-[11px]">
                  Notes (Optional)
                </label>
                <textarea
                  rows={2}
                  placeholder="Batch adjustment reference or audit note..."
                  value={bulkNotes}
                  onChange={(e) => setBulkNotes(e.target.value)}
                  disabled={isBulkSubmitting}
                  className="w-full px-3.5 py-2 text-xs rounded-xl border border-border bg-secondary/30 text-foreground placeholder:text-muted-foreground focus:ring-1 focus:ring-primary outline-none resize-none"
                />
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-border/60">
                <button
                  type="button"
                  onClick={() => setIsBulkAdjustOpen(false)}
                  disabled={isBulkSubmitting}
                  className="px-4 py-2 rounded-full border border-border bg-card hover:bg-secondary text-foreground text-xs font-bold uppercase tracking-wider transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isBulkSubmitting || !bulkReason.trim() || !bulkDeltaQuantity}
                  className="inline-flex items-center gap-2 px-5 py-2 rounded-full bg-primary text-primary-foreground text-xs font-bold uppercase tracking-wider hover:opacity-90 disabled:opacity-50 transition-all shadow-xs cursor-pointer"
                >
                  {isBulkSubmitting ? (
                    <>
                      <div className="w-3.5 h-3.5 border-2 border-current border-t-transparent rounded-full animate-spin" />
                      <span>Updating Stock...</span>
                    </>
                  ) : (
                    <>
                      <CheckCircle2 size={14} />
                      <span>Confirm Bulk Adjustment</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Product Position Sort Modal */}
      <ProductSortModal
        isOpen={isSortModalOpen}
        onClose={() => setIsSortModalOpen(false)}
        product={sortModalProduct}
        currentPosition={sortModalPosition}
        totalProducts={catalogTotal}
        minPosition={sortModalScope.min}
        maxPosition={sortModalScope.max}
        onSave={handleSaveSortPosition}
      />

      {/* Toast Notifications */}
      <ProductToast toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
}

export default function AdminProductsPage() {
  return (
    <AdminPageGate permission="product.view" moduleName="Product Catalog">
      <Suspense fallback={<div className="p-6 text-xs text-muted-foreground">Loading products catalog...</div>}>
        <AdminProductsContent />
      </Suspense>
    </AdminPageGate>
  );
}

