/**
 * Shared financial formatting utilities.
 * The application is strictly USD-only ($).
 */

/**
 * Format any numeric or string monetary amount into a clean USD string.
 * - Normal currency amounts use 2 decimal places (e.g. $1.50, $0.35, $12.00)
 * - Small fractional per-piece rates preserve up to 8 meaningful decimals
 *   without trailing zeros or truncating to $0.00 (e.g. $0.00032, $0.00000125).
 */
export function formatPrice(amount: number | string | null | undefined): string {
  if (amount === null || amount === undefined || String(amount).trim() === "") {
    return "$0.00";
  }

  const parsed = typeof amount === "string" ? parseFloat(amount) : amount;
  if (!Number.isFinite(parsed)) {
    return "$0.00";
  }

  const rounded = Math.round((parsed + Number.EPSILON) * 1e8) / 1e8;
  if (Math.abs(rounded) < 5e-9) {
    return "$0.00";
  }

  const sign = rounded < 0 ? "-" : "";
  const formatted = Math.abs(rounded).toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 8,
  });
  return `${sign}$${formatted}`;
}

/**
 * Convert a numeric/string decimal rate into a clean decimal string suitable for
 * controlled inputs (avoiding scientific notation such as 1.25e-6 and preserving blanks).
 */
export function formatRateInputValue(
  value: number | string | null | undefined
): string {
  if (value === null || value === undefined) return "";
  if (typeof value === "string") {
    const trimmed = value.trim();
    if (trimmed === "") return "";
    if (!/[eE]/.test(trimmed)) {
      const n = Number(trimmed);
      if (!Number.isFinite(n) || n < 0) return trimmed;
      if (trimmed.includes(".")) {
        // Normalize DB fixed-scale strings like "0.00032000" -> "0.00032" and "2.00000000" -> "2"
        const normalized = trimmed.replace(/(\.\d*?[1-9])0+$/, "$1").replace(/\.0+$/, "");
        return normalized === "" ? "0" : normalized;
      }
      return trimmed;
    }
    const parsed = Number(trimmed);
    if (!Number.isFinite(parsed) || parsed < 0) return "";
    return formatRateInputValue(parsed);
  }

  if (!Number.isFinite(value) || value < 0) return "";
  if (value === 0) return "0";
  const fixed = value.toFixed(8);
  return fixed.replace(/(\.\d*?[1-9])0+$/, "$1").replace(/\.0+$/, "");
}

/**
 * Format number with commas for pieces/units (e.g. 5,000 pcs)
 */
export function formatQuantity(qty: number | string | null | undefined, suffix = "pcs"): string {
  if (qty === null || qty === undefined || isNaN(Number(qty))) {
    return `0 ${suffix}`.trim();
  }

  const num = typeof qty === "string" ? parseInt(qty, 10) : qty;
  return `${num.toLocaleString("en-US")} ${suffix}`.trim();
}
