"use client";

import { Search, X, SlidersHorizontal, Tag, ChevronDown, Check } from "lucide-react";
import { useState, useEffect, useMemo, useRef } from "react";
import { sortBrandsAlphabetically } from "@/lib/brand-sort";
import {
  DEFAULT_PRODUCT_SUPPLIER,
  ONLY_EXTERNAL_SUPPLIERS_FILTER,
  formatSupplierChipLabel,
  formatSupplierFilterLabel,
  isDefaultSupplierAlias,
  isOnlyExternalSuppliersFilter,
  matchesSupplierQuery,
  mergeSupplierOptions,
  parseSupplierFilterParam,
} from "@/lib/product-supplier";

export interface ProductFilters {
  search: string;
  brand: string;
  suppliers?: string[];
  audience: string;
  status: string;
  category: string;
  designType: string;
  shippingFeeStatus: string;
  purchasePriceStatus: string;
  availability: string;
  sort?: string;
}

interface ProductSearchFiltersProps {
  filters: ProductFilters;
  onFilterChange: (filters: ProductFilters) => void;
  brands: Array<{ id: string; name: string }>;
  categories: Array<{ id: string; name: string }>;
  suppliers?: string[];
}

const AUDIENCES = [
  { value: "all", label: "All Audiences" },
  { value: "MEN", label: "Men" },
  { value: "WOMEN", label: "Women" },
  { value: "BOYS", label: "Boys" },
  { value: "GIRLS", label: "Girls" },
  { value: "UNISEX", label: "Unisex" },
];

const STATUSES = [
  { value: "all", label: "All Statuses" },
  { value: "published", label: "Published" },
  { value: "draft", label: "Draft" },
  { value: "featured", label: "Featured" },
];

const AVAILABILITIES = [
  { value: "all", label: "All Availability" },
  { value: "ready_stock", label: "Ready Stock" },
  { value: "low_stock", label: "Low Stock (< 200 pcs)" },
  { value: "out_of_stock", label: "Out of Stock (0 pcs)" },
  { value: "preorder", label: "Pre-Order" },
  { value: "sold_out", label: "Sold Out" },
];

const PURCHASE_PRICE_STATUSES = [
  { value: "all", label: "All Purchase Prices" },
  { value: "pending", label: "Purchase Price Pending" },
  { value: "updated", label: "Purchase Price Updated" },
];

const SHIPPING_FEE_STATUSES = [
  { value: "all", label: "All Shipping Fees" },
  { value: "pending", label: "Shipping Fee Pending" },
  { value: "configured", label: "Door-to-Door Set" },
];

const DESIGN_TYPES = [
  { value: "all", label: "All Design Types" },
  { value: "original", label: "Original" },
  { value: "master_copy", label: "Master Copy" },
];

const DATE_SORTS = [
  { value: "manual", label: "Catalog Order" },
  { value: "newest", label: "Newest First" },
  { value: "oldest", label: "Oldest First" },
];

export default function ProductSearchFilters({
  filters,
  onFilterChange,
  brands,
  categories,
  suppliers = [],
}: ProductSearchFiltersProps) {
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [inputValue, setInputValue] = useState(filters.search);
  const [isSupplierOpen, setIsSupplierOpen] = useState(false);
  const [supplierQuery, setSupplierQuery] = useState("");
  const supplierDropdownRef = useRef<HTMLDivElement>(null);

  // Sync internal input value if external filters.search changes
  useEffect(() => {
    setInputValue(filters.search);
  }, [filters.search]);

  useEffect(() => {
    if (!isSupplierOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (
        supplierDropdownRef.current &&
        !supplierDropdownRef.current.contains(e.target as Node)
      ) {
        setIsSupplierOpen(false);
        setSupplierQuery("");
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setIsSupplierOpen(false);
        setSupplierQuery("");
      }
    };
    document.addEventListener("mousedown", handleOutside);
    document.addEventListener("keydown", handleKey);
    return () => {
      document.removeEventListener("mousedown", handleOutside);
      document.removeEventListener("keydown", handleKey);
    };
  }, [isSupplierOpen]);

  // Debounce search update (approx 300ms) to prevent race conditions and excessive API calls
  useEffect(() => {
    const timer = setTimeout(() => {
      if (inputValue !== filters.search) {
        onFilterChange({ ...filters, search: inputValue });
      }
    }, 300);
    return () => clearTimeout(timer);
  }, [inputValue, filters, onFilterChange]);

  // Deterministically alphabetize brands for administrative selection
  const sortedBrands = useMemo(() => sortBrandsAlphabetically(brands), [brands]);

  const selectedSuppliers = useMemo(
    () => parseSupplierFilterParam(filters.suppliers),
    [filters.suppliers]
  );

  const isOnlyExternalSelected = useMemo(
    () => isOnlyExternalSuppliersFilter(selectedSuppliers),
    [selectedSuppliers]
  );

  const isAycOnlySelected = useMemo(
    () =>
      selectedSuppliers.length === 1 &&
      selectedSuppliers[0].toLowerCase() === DEFAULT_PRODUCT_SUPPLIER.toLowerCase(),
    [selectedSuppliers]
  );

  const selectedSupplierKeys = useMemo(
    () => new Set(selectedSuppliers.map((s) => s.toLowerCase())),
    [selectedSuppliers]
  );

  const allSupplierOptions = useMemo(
    () => mergeSupplierOptions(suppliers, selectedSuppliers),
    [suppliers, selectedSuppliers]
  );

  const visibleSupplierOptions = useMemo(() => {
    const q = supplierQuery.trim();
    if (!q) return allSupplierOptions;
    return allSupplierOptions.filter((sup) => matchesSupplierQuery(sup, q));
  }, [allSupplierOptions, supplierQuery]);

  const toggleSupplier = (supplierName: string) => {
    const targetKey = supplierName.toLowerCase();
    if (isOnlyExternalSelected) {
      if (isDefaultSupplierAlias(supplierName)) {
        // Adding home AYC to "Only Suppliers (Excl. AYC)" covers every supplier -> All Suppliers
        onFilterChange({ ...filters, search: inputValue, suppliers: [] });
        return;
      }
      // Deselecting one external supplier keeps every other external supplier selected
      const remainingExternal = allSupplierOptions.filter(
        (sup) => !isDefaultSupplierAlias(sup) && sup.toLowerCase() !== targetKey
      );
      onFilterChange({ ...filters, search: inputValue, suppliers: remainingExternal });
      return;
    }

    const exists = selectedSuppliers.some((s) => s.toLowerCase() === targetKey);
    const next = exists
      ? selectedSuppliers.filter((s) => s.toLowerCase() !== targetKey)
      : [...selectedSuppliers, supplierName];
    onFilterChange({ ...filters, search: inputValue, suppliers: next });
  };

  const clearSuppliers = () => {
    onFilterChange({ ...filters, search: inputValue, suppliers: [] });
  };

  const selectOnlyExternalSuppliers = () => {
    onFilterChange({
      ...filters,
      search: inputValue,
      suppliers: [ONLY_EXTERNAL_SUPPLIERS_FILTER],
    });
  };

  const selectAycOnly = () => {
    onFilterChange({
      ...filters,
      search: inputValue,
      suppliers: [DEFAULT_PRODUCT_SUPPLIER],
    });
  };

  const hasActiveFilters =
    filters.brand !== "all" ||
    selectedSuppliers.length > 0 ||
    filters.audience !== "all" ||
    filters.status !== "all" ||
    filters.category !== "all" ||
    filters.designType !== "all" ||
    filters.shippingFeeStatus !== "all" ||
    filters.purchasePriceStatus !== "all" ||
    (filters.availability && filters.availability !== "all") ||
    filters.search.trim() !== "";

  const activeFilterCount = [
    filters.brand !== "all",
    selectedSuppliers.length > 0,
    filters.audience !== "all",
    filters.status !== "all",
    filters.category !== "all",
    filters.designType !== "all",
    filters.shippingFeeStatus !== "all",
    filters.purchasePriceStatus !== "all",
    filters.availability && filters.availability !== "all",
  ].filter(Boolean).length;

  const update = (key: keyof ProductFilters, value: string) => {
    onFilterChange({ ...filters, search: inputValue, [key]: value });
  };

  // ── Active Filter Chips ──
  // Build a list of human-readable chips for every active (non-default) filter
  // so the administrator can see exactly what is narrowing the results and
  // remove any individual filter with a single click.
  const activeChips = useMemo(() => {
    const chips: Array<{
      id: string;
      key: keyof ProductFilters;
      label: string;
      resetValue: string;
      supplierValue?: string;
    }> = [];

    if (filters.search.trim() !== "") {
      chips.push({ id: "search", key: "search", label: `Search: "${filters.search.trim()}"`, resetValue: "" });
    }
    if (filters.brand !== "all") {
      chips.push({ id: "brand", key: "brand", label: `Brand: ${filters.brand}`, resetValue: "all" });
    }
    for (const sup of selectedSuppliers) {
      chips.push({
        id: `supplier:${sup.toLowerCase()}`,
        key: "suppliers",
        label: `Supplier: ${formatSupplierChipLabel(sup)}`,
        resetValue: "all",
        supplierValue: sup,
      });
    }
    if (filters.audience !== "all") {
      const found = AUDIENCES.find((a) => a.value === filters.audience);
      chips.push({ id: "audience", key: "audience", label: `Audience: ${found?.label ?? filters.audience}`, resetValue: "all" });
    }
    if (filters.status !== "all") {
      const found = STATUSES.find((s) => s.value === filters.status);
      chips.push({ id: "status", key: "status", label: `Status: ${found?.label ?? filters.status}`, resetValue: "all" });
    }
    if (filters.availability && filters.availability !== "all") {
      const found = AVAILABILITIES.find((av) => av.value === filters.availability);
      chips.push({ id: "availability", key: "availability", label: `Availability: ${found?.label ?? filters.availability}`, resetValue: "all" });
    }
    if (filters.category !== "all") {
      chips.push({ id: "category", key: "category", label: `Category: ${filters.category}`, resetValue: "all" });
    }
    if (filters.designType !== "all") {
      const found = DESIGN_TYPES.find((d) => d.value === filters.designType);
      chips.push({ id: "designType", key: "designType", label: `Design: ${found?.label ?? filters.designType}`, resetValue: "all" });
    }
    if (filters.shippingFeeStatus !== "all") {
      const found = SHIPPING_FEE_STATUSES.find((s) => s.value === filters.shippingFeeStatus);
      chips.push({
        id: "shippingFeeStatus",
        key: "shippingFeeStatus",
        label: `Shipping Fee: ${filters.shippingFeeStatus === "pending" ? "Pending" : (found?.label ?? filters.shippingFeeStatus)}`,
        resetValue: "all",
      });
    }
    if (filters.purchasePriceStatus !== "all") {
      const found = PURCHASE_PRICE_STATUSES.find((s) => s.value === filters.purchasePriceStatus);
      chips.push({
        id: "purchasePriceStatus",
        key: "purchasePriceStatus",
        label: `Price: ${found?.label ?? filters.purchasePriceStatus}`,
        resetValue: "all",
      });
    }

    return chips;
  }, [filters, selectedSuppliers]);

  const clearAll = () => {
    setInputValue("");
    setSupplierQuery("");
    setIsSupplierOpen(false);
    onFilterChange({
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
    });
  };

  const selectClasses =
    "h-9 px-3 rounded-lg border border-border/80 bg-card text-xs font-semibold text-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-primary transition-colors cursor-pointer shadow-2xs hover:bg-secondary/40";

  return (
    <div className="space-y-2.5">
      {/* Search & Filter Row */}
      <div className="flex items-center gap-2.5 sm:gap-3 flex-wrap">
        {/* Search Input */}
        <div className="relative flex-1 min-w-[240px] sm:min-w-[280px]">
          <Search
            size={15}
            className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground pointer-events-none"
          />
          <input
            type="text"
            placeholder="Search products by name, SKU, brand, or supplier…"
            value={inputValue}
            onChange={(e) => setInputValue(e.target.value)}
            className="w-full h-9 pl-9 pr-9 rounded-lg border border-border/80 bg-card text-xs font-medium text-foreground placeholder:text-muted-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-primary transition-colors shadow-2xs"
          />
          {inputValue && (
            <button
              type="button"
              onClick={() => {
                setInputValue("");
                onFilterChange({ ...filters, search: "" });
              }}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-md text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
              aria-label="Clear search"
            >
              <X size={13} />
            </button>
          )}
        </div>

        {/* Primary Filters */}
        <div className="flex items-center gap-2 sm:gap-2.5 flex-wrap">
          <select
            value={filters.brand}
            onChange={(e) => update("brand", e.target.value)}
            className={`${selectClasses} min-w-[125px]`}
            aria-label="Filter by brand"
          >
            <option value="all">All Brands</option>
            {sortedBrands.map((b) => (
              <option key={b.id} value={b.name}>
                {b.name}
              </option>
            ))}
          </select>

          {/* Multi-select Supplier Filter Dropdown */}
          <div className="relative" ref={supplierDropdownRef}>
            <button
              type="button"
              id="admin-supplier-filter-button"
              onClick={() => setIsSupplierOpen((prev) => !prev)}
              aria-label="Filter by supplier"
              aria-haspopup="listbox"
              aria-expanded={isSupplierOpen}
              className={`${selectClasses} min-w-[135px] flex items-center justify-between gap-2 ${
                selectedSuppliers.length > 0 ? "border-primary text-primary font-bold" : ""
              }`}
              title={
                isOnlyExternalSelected
                  ? "Only Suppliers (Excl. AYC)"
                  : selectedSuppliers.length > 0
                    ? `Suppliers: ${selectedSuppliers.join(", ")}`
                    : "All Suppliers"
              }
            >
              <span className="truncate">{formatSupplierFilterLabel(selectedSuppliers)}</span>
              <ChevronDown
                size={13}
                className={`shrink-0 text-muted-foreground transition-transform duration-150 ${
                  isSupplierOpen ? "rotate-180" : ""
                }`}
              />
            </button>

            {isSupplierOpen && (
              <div
                role="listbox"
                aria-multiselectable="true"
                aria-label="Supplier options"
                className="absolute z-50 left-0 mt-1.5 w-60 rounded-xl border border-border/80 bg-popover text-popover-foreground shadow-xl p-1.5 space-y-1"
              >
                {allSupplierOptions.length >= 7 && (
                  <div className="relative pb-1">
                    <Search
                      size={12}
                      className="absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground pointer-events-none"
                    />
                    <input
                      type="text"
                      value={supplierQuery}
                      onChange={(e) => setSupplierQuery(e.target.value)}
                      placeholder="Filter suppliers…"
                      className="w-full h-7 pl-7 pr-6 rounded-lg border border-border bg-background text-xs font-medium text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-ring"
                    />
                    {supplierQuery && (
                      <button
                        type="button"
                        onClick={() => setSupplierQuery("")}
                        className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground cursor-pointer"
                        aria-label="Clear supplier search"
                      >
                        <X size={11} />
                      </button>
                    )}
                  </div>
                )}

                <div className="space-y-0.5">
                  <button
                    type="button"
                    role="option"
                    aria-selected={selectedSuppliers.length === 0}
                    onClick={clearSuppliers}
                    className={`w-full px-2.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-2 text-left transition-colors cursor-pointer ${
                      selectedSuppliers.length === 0
                        ? "bg-primary/10 text-primary"
                        : "hover:bg-secondary/60 text-foreground"
                    }`}
                  >
                    <span
                      className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 ${
                        selectedSuppliers.length === 0
                          ? "bg-primary border-primary text-primary-foreground"
                          : "border-border bg-background"
                      }`}
                    >
                      {selectedSuppliers.length === 0 && <Check size={11} strokeWidth={2.75} />}
                    </span>
                    <span className="truncate flex-1">All Suppliers</span>
                  </button>

                  <button
                    type="button"
                    role="option"
                    aria-selected={isOnlyExternalSelected}
                    onClick={selectOnlyExternalSuppliers}
                    className={`w-full px-2.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-2 text-left transition-colors cursor-pointer ${
                      isOnlyExternalSelected
                        ? "bg-primary/10 text-primary"
                        : "hover:bg-secondary/60 text-foreground"
                    }`}
                  >
                    <span
                      className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 ${
                        isOnlyExternalSelected
                          ? "bg-primary border-primary text-primary-foreground"
                          : "border-border bg-background"
                      }`}
                    >
                      {isOnlyExternalSelected && <Check size={11} strokeWidth={2.75} />}
                    </span>
                    <span className="truncate flex-1">Only Suppliers</span>
                    <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-secondary text-muted-foreground shrink-0">
                      Excl. AYC
                    </span>
                  </button>

                  <button
                    type="button"
                    role="option"
                    aria-selected={isAycOnlySelected}
                    onClick={selectAycOnly}
                    className={`w-full px-2.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-2 text-left transition-colors cursor-pointer ${
                      isAycOnlySelected
                        ? "bg-primary/10 text-primary"
                        : "hover:bg-secondary/60 text-foreground"
                    }`}
                  >
                    <span
                      className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 ${
                        isAycOnlySelected
                          ? "bg-primary border-primary text-primary-foreground"
                          : "border-border bg-background"
                      }`}
                    >
                      {isAycOnlySelected && <Check size={11} strokeWidth={2.75} />}
                    </span>
                    <span className="truncate flex-1">AYC Only</span>
                    <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-secondary text-muted-foreground shrink-0">
                      Home
                    </span>
                  </button>
                </div>

                <div className="border-t border-border/60 my-1" />

                <div className="max-h-56 overflow-y-auto space-y-0.5">
                  {visibleSupplierOptions.length === 0 ? (
                    <div className="px-2.5 py-2 text-[11px] text-muted-foreground text-center">
                      No matching suppliers
                    </div>
                  ) : (
                    visibleSupplierOptions.map((sup) => {
                      const isChecked = isOnlyExternalSelected
                        ? !isDefaultSupplierAlias(sup)
                        : selectedSupplierKeys.has(sup.toLowerCase());
                      return (
                        <button
                          key={sup}
                          type="button"
                          role="option"
                          aria-selected={isChecked}
                          onClick={() => toggleSupplier(sup)}
                          className={`w-full px-2.5 py-1.5 rounded-lg text-xs font-medium flex items-center gap-2 text-left transition-colors cursor-pointer ${
                            isChecked
                              ? "bg-primary/10 text-primary font-semibold"
                              : "hover:bg-secondary/60 text-foreground"
                          }`}
                        >
                          <span
                            className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 ${
                              isChecked
                                ? "bg-primary border-primary text-primary-foreground"
                                : "border-border bg-background"
                            }`}
                          >
                            {isChecked && <Check size={11} strokeWidth={2.75} />}
                          </span>
                          <span className="truncate flex-1">{sup}</span>
                          {sup === DEFAULT_PRODUCT_SUPPLIER && (
                            <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-secondary text-muted-foreground shrink-0">
                              Default
                            </span>
                          )}
                        </button>
                      );
                    })
                  )}
                </div>
              </div>
            )}
          </div>

          <select
            value={filters.audience}
            onChange={(e) => update("audience", e.target.value)}
            className={`${selectClasses} min-w-[120px]`}
            aria-label="Filter by audience"
          >
            {AUDIENCES.map((a) => (
              <option key={a.value} value={a.value}>
                {a.label}
              </option>
            ))}
          </select>

          <select
            value={filters.status}
            onChange={(e) => update("status", e.target.value)}
            className={`${selectClasses} min-w-[115px]`}
            aria-label="Filter by status"
          >
            {STATUSES.map((s) => (
              <option key={s.value} value={s.value}>
                {s.label}
              </option>
            ))}
          </select>

          <select
            value={filters.availability || "all"}
            onChange={(e) => update("availability", e.target.value)}
            className={`${selectClasses} min-w-[135px] ${filters.availability && filters.availability !== "all" ? "border-primary text-primary font-bold" : ""}`}
            aria-label="Filter by availability"
          >
            {AVAILABILITIES.map((av) => (
              <option key={av.value} value={av.value}>
                {av.label}
              </option>
            ))}
          </select>

          <select
            value={filters.sort || "manual"}
            onChange={(e) => update("sort", e.target.value)}
            className={`${selectClasses} min-w-[125px] ${filters.sort && filters.sort !== "manual" ? "border-primary text-primary font-bold" : ""}`}
            aria-label="Sort products by date or manual sequence"
          >
            {DATE_SORTS.map((ds) => (
              <option key={ds.value} value={ds.value}>
                {ds.label}
              </option>
            ))}
          </select>

          {/* Advanced Filters Toggle */}
          <button
            type="button"
            onClick={() => setShowAdvanced(!showAdvanced)}
            className={`h-9 px-3 rounded-lg border text-xs font-bold uppercase tracking-wider flex items-center gap-2 transition-all cursor-pointer shadow-2xs focus:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
              showAdvanced || activeFilterCount > 3
                ? "bg-foreground text-background border-foreground"
                : "border-border/80 text-muted-foreground hover:text-foreground hover:bg-secondary bg-card"
            }`}
            aria-label="Toggle advanced filters"
          >
            <SlidersHorizontal size={13} />
            <span className="hidden sm:inline">More</span>
            {activeFilterCount > 0 && (
              <span className="w-4.5 h-4.5 rounded-full bg-primary text-primary-foreground text-[10px] font-bold flex items-center justify-center">
                {activeFilterCount}
              </span>
            )}
          </button>

          {/* Clear Filters */}
          {hasActiveFilters && (
            <button
              type="button"
              onClick={clearAll}
              className="h-9 px-3 rounded-lg text-xs font-bold uppercase tracking-wider text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 border border-red-200 dark:border-red-800/50 transition-colors flex items-center gap-1.5 cursor-pointer shadow-2xs"
            >
              <X size={13} />
              Clear
            </button>
          )}
        </div>
      </div>

      {/* Advanced Filters Row */}
      {showAdvanced && (
        <div className="flex items-center gap-3 flex-wrap pl-0 sm:pl-0">
          <select
            value={filters.category}
            onChange={(e) => update("category", e.target.value)}
            className={selectClasses}
            aria-label="Filter by category"
          >
            <option value="all">All Categories</option>
            {categories.map((c) => (
              <option key={c.id} value={c.name}>
                {c.name}
              </option>
            ))}
          </select>

          <select
            value={filters.designType}
            onChange={(e) => update("designType", e.target.value)}
            className={selectClasses}
            aria-label="Filter by design type"
          >
            {DESIGN_TYPES.map((d) => (
              <option key={d.value} value={d.value}>
                {d.label}
              </option>
            ))}
          </select>

          <select
            value={filters.shippingFeeStatus}
            onChange={(e) => update("shippingFeeStatus", e.target.value)}
            className={`${selectClasses} ${filters.shippingFeeStatus === "pending" ? "text-amber-600 dark:text-amber-400 border-amber-300 dark:border-amber-700" : ""}`}
            aria-label="Filter by shipping fee status"
          >
            {SHIPPING_FEE_STATUSES.map((s) => (
              <option key={s.value} value={s.value}>
                {s.label}
              </option>
            ))}
          </select>

          <select
            value={filters.purchasePriceStatus}
            onChange={(e) => update("purchasePriceStatus", e.target.value)}
            className={`${selectClasses} ${filters.purchasePriceStatus === "pending" ? "text-amber-600 dark:text-amber-400 border-amber-300 dark:border-amber-700" : ""}`}
            aria-label="Filter by purchase price status"
          >
            {PURCHASE_PRICE_STATUSES.map((s) => (
              <option key={s.value} value={s.value}>
                {s.label}
              </option>
            ))}
          </select>
        </div>
      )}

      {/* Active Filter Chips Row */}
      {/* Renders one dismissible chip per active filter so the administrator
          can immediately see what is narrowing the table and remove any
          individual filter without opening the Advanced panel or clearing all. */}
      {activeChips.length > 0 && (
        <div className="flex items-center gap-1.5 flex-wrap" role="list" aria-label="Active filters">
          <span className="flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground shrink-0 select-none">
            <Tag size={11} />
            Active:
          </span>
          {activeChips.map((chip) => (
            <button
              key={chip.id}
              type="button"
              role="listitem"
              onClick={() => {
                if (chip.key === "search") {
                  setInputValue("");
                  onFilterChange({ ...filters, search: "" });
                } else if (chip.key === "suppliers" && chip.supplierValue) {
                  const target = chip.supplierValue.toLowerCase();
                  onFilterChange({
                    ...filters,
                    suppliers: selectedSuppliers.filter((s) => s.toLowerCase() !== target),
                  });
                } else {
                  onFilterChange({ ...filters, [chip.key]: chip.resetValue });
                }
              }}
              className="inline-flex items-center gap-1 h-6 pl-2 pr-1.5 rounded-full border border-border/60 bg-secondary/60 text-[10px] font-semibold text-foreground hover:bg-destructive/10 hover:border-destructive/40 hover:text-destructive transition-colors cursor-pointer shadow-2xs"
              aria-label={`Remove filter: ${chip.label}`}
            >
              <span className="max-w-[200px] truncate">{chip.label}</span>
              <X size={10} className="shrink-0 opacity-60" />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
