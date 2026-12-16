/**
 * Admin-only product supplier normalization, deduplication, and filter helpers.
 */

export const DEFAULT_PRODUCT_SUPPLIER = "AYC";
export const ONLY_EXTERNAL_SUPPLIERS_FILTER = "__only_suppliers__";

function collapseSupplierWhitespace(value?: string | null): string {
  return (value ?? "").trim().replace(/\s+/g, " ");
}

function isSupplierModeToken(value?: string | null): boolean {
  const lower = collapseSupplierWhitespace(value).toLowerCase();
  return (
    lower === ONLY_EXTERNAL_SUPPLIERS_FILTER ||
    lower === "only_suppliers" ||
    lower === "non_ayc"
  );
}

export function isOnlyExternalSuppliersFilter(
  selected?: string[] | null
): boolean {
  return (
    Array.isArray(selected) &&
    selected.some((item) => isSupplierModeToken(item))
  );
}

export function isDefaultSupplierAlias(value?: string | null): boolean {
  const collapsed = collapseSupplierWhitespace(value).toLowerCase();
  return (
    collapsed === "" ||
    collapsed === "ayc" ||
    collapsed === "ayaan clothing"
  );
}

export interface SupplierCarryingProduct {
  supplier_name?: string | null;
  supplierName?: string | null;
  supplier?: { name?: string | null; [key: string]: unknown } | string | null;
}

export function normalizeSupplierName(value?: string | null): string {
  const collapsed = collapseSupplierWhitespace(value);
  if (isDefaultSupplierAlias(collapsed)) {
    return DEFAULT_PRODUCT_SUPPLIER;
  }
  return collapsed;
}

export function matchesSupplierQuery(option: string, rawQuery: string): boolean {
  const q = collapseSupplierWhitespace(rawQuery).toLowerCase();
  if (!q) return true;
  if (option.toLowerCase().includes(q)) return true;
  if (option === DEFAULT_PRODUCT_SUPPLIER && "ayaan clothing".includes(q)) {
    return true;
  }
  return false;
}

export function extractProductSupplierName(
  product: SupplierCarryingProduct | null | undefined
): string {
  if (!product) return DEFAULT_PRODUCT_SUPPLIER;
  const raw =
    product.supplier_name ??
    product.supplierName ??
    (typeof product.supplier === "string"
      ? product.supplier
      : product.supplier?.name);
  return normalizeSupplierName(raw);
}

export function mergeSupplierOptions(
  ...rawLists: Array<Array<string | null | undefined> | null | undefined>
): string[] {
  const seen = new Map<string, string>();

  for (const list of rawLists) {
    if (!Array.isArray(list)) continue;
    for (const item of list) {
      const collapsed = collapseSupplierWhitespace(item);
      if (!collapsed) continue;
      if (isDefaultSupplierAlias(collapsed) || isSupplierModeToken(collapsed)) continue;
      const lower = collapsed.toLowerCase();

      const existing = seen.get(lower);
      if (!existing) {
        seen.set(lower, collapsed);
      } else {
        const currentHasUpper = /[A-Z]/.test(existing);
        const nextHasUpper = /[A-Z]/.test(collapsed);
        if (nextHasUpper && !currentHasUpper) {
          seen.set(lower, collapsed);
        }
      }
    }
  }

  const others = Array.from(seen.values()).sort((a, b) =>
    a.localeCompare(b, undefined, { sensitivity: "base", numeric: true })
  );

  return [DEFAULT_PRODUCT_SUPPLIER, ...others];
}

export function parseSupplierFilterParam(
  raw: string | string[] | null | undefined
): string[] {
  if (!raw) return [];

  let items: string[] = [];
  if (Array.isArray(raw)) {
    items = raw.map((v) => String(v));
  } else {
    const trimmed = String(raw).trim();
    if (!trimmed) return [];
    if (trimmed.startsWith("[") && trimmed.endsWith("]")) {
      try {
        const parsed = JSON.parse(trimmed);
        if (Array.isArray(parsed)) {
          items = parsed.map((v) => String(v));
        } else {
          items = trimmed.split(",");
        }
      } catch {
        items = trimmed.split(",");
      }
    } else {
      items = trimmed.split(",");
    }
  }

  const seen = new Set<string>();
  const result: string[] = [];
  for (const item of items) {
    const cleaned = collapseSupplierWhitespace(item);
    if (!cleaned || cleaned.toLowerCase() === "all") continue;
    if (isSupplierModeToken(cleaned)) {
      return [ONLY_EXTERNAL_SUPPLIERS_FILTER];
    }
    const canonical = normalizeSupplierName(cleaned);
    const key = canonical.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      result.push(canonical);
    }
  }

  return result;
}

export function serializeSupplierFilterParam(selected: string[]): string | undefined {
  const clean = parseSupplierFilterParam(selected);
  if (clean.length === 0) return undefined;
  return clean.some((item) => item.includes(","))
    ? JSON.stringify(clean)
    : clean.join(",");
}

export function formatSupplierFilterLabel(selected: string[]): string {
  const clean = parseSupplierParamForLabel(selected);
  if (clean.length === 0) return "All Suppliers";
  if (isOnlyExternalSuppliersFilter(clean)) return "Only Suppliers";
  if (clean.length === 1) return clean[0];
  return `Suppliers (${clean.length})`;
}

export function formatSupplierChipLabel(value: string): string {
  return isSupplierModeToken(value) ? "Only Suppliers (Excl. AYC)" : value;
}

function parseSupplierParamForLabel(selected: string[]): string[] {
  return parseSupplierFilterParam(selected);
}
