export const PRODUCT_LIFECYCLE_TIME_ZONE = "Asia/Dhaka";

interface ProductDeletionFields {
  scheduledDeletionDate?: string | null;
  scheduled_deletion_date?: string | null;
}

export interface ProductDeletionCutoff {
  scheduledDeletionAt?: string | null;
  scheduled_deletion_at?: string | null;
}

/** The public API supplies this read-only UTC instant, including its timezone. */
export function getScheduledDeletionAt(product?: ProductDeletionCutoff | null): string | null | undefined {
  return product?.scheduled_deletion_at !== undefined
    ? product.scheduled_deletion_at
    : product?.scheduledDeletionAt;
}

export function getProductDeletionCutoff(product?: ProductDeletionCutoff | null): number | null {
  const raw = getScheduledDeletionAt(product);
  if (!raw) return null;
  const cutoff = new Date(raw).getTime();
  return Number.isFinite(cutoff) ? cutoff : null;
}

export interface StorefrontAccessibilityFields extends ProductDeletionCutoff {
  status?: string | null;
  isDraft?: boolean | null;
  isHiddenFromStorefront?: boolean | null;
  is_hidden_from_storefront?: boolean | null;
}

export function isProductPubliclyAccessible(
  product?: StorefrontAccessibilityFields | null,
  now = Date.now(),
): boolean {
  if (!product) return false;
  const status = typeof product.status === "string" ? product.status.trim().toLowerCase() : "";
  if (status && status !== "published") return false;
  if (!status && product.isDraft) return false;
  if (product.isHiddenFromStorefront || product.is_hidden_from_storefront) return false;
  if (isProductDeletionExpired(product, now)) return false;
  return true;
}

export function getProductStorefrontBlockReason(
  product?: StorefrontAccessibilityFields | null,
  now = Date.now(),
): string | null {
  if (!product) return "Unavailable";
  const status = typeof product.status === "string" ? product.status.trim().toLowerCase() : "";
  if (status === "draft" || (!status && product.isDraft)) return "Draft";
  if (status && status !== "published") return status.charAt(0).toUpperCase() + status.slice(1);
  if (product.isHiddenFromStorefront || product.is_hidden_from_storefront) {
    return "Hidden from Storefront";
  }
  if (isProductDeletionExpired(product, now)) return "Scheduled Deletion Expired";
  return null;
}

export function isProductDeletionExpired(product?: ProductDeletionCutoff | null, now = Date.now()): boolean {
  const cutoff = getProductDeletionCutoff(product);
  return cutoff !== null && cutoff <= now;
}

/** Preserve an explicit null: it cancels a previously saved deletion timer. */
export function getScheduledDeletionDate(product?: ProductDeletionFields): string | null | undefined {
  return product?.scheduled_deletion_date !== undefined
    ? product.scheduled_deletion_date
    : product?.scheduledDeletionDate;
}

/** Calendar dates must use the store's timezone, never the administrator's device timezone. */
export function getDhakaCalendarDate(now: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: PRODUCT_LIFECYCLE_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find((entry) => entry.type === type)?.value;
  return `${part("year")}-${part("month")}-${part("day")}`;
}

export function validateProductDeletionDate(
  enabled: boolean,
  date: string,
  previousDate?: string | null,
  now: Date = new Date(),
): string | null {
  if (!enabled) return null;
  if (!date) return "Choose a deletion date, or turn off automatic deletion.";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return "Choose a valid deletion date.";
  const parsed = new Date(`${date}T00:00:00.000Z`);
  if (!Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== date) {
    return "Choose a valid deletion date.";
  }
  // An unchanged expired schedule may accompany unrelated edits. It stays hidden
  // until the admin clears/reschedules it or the server moves the product to Trash.
  if (date !== previousDate && date < getDhakaCalendarDate(now)) {
    return "Choose today or a future date in Asia/Dhaka.";
  }
  return null;
}

export function formatProductLifecycleTimestamp(value?: string | null): string {
  if (!value) return "—";
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return "—";
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: PRODUCT_LIFECYCLE_TIME_ZONE,
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(date);
}

export function isProductTrashExpired(value?: string | null, now: Date = new Date()): boolean {
  if (!value) return false;
  const cutoff = new Date(value).getTime();
  return Number.isFinite(cutoff) && cutoff <= now.getTime();
}
