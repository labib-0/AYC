/**
 * Canonical URL & Domain Configuration Module
 * Ayaan Clothing Architecture
 *
 * Centralizes resolution of Customer and Admin origins and routes for:
 * - Cross-environment navigation
 * - Host isolation
 * - Local development and Hostinger VPS production (https://ayaanclothing.com)
 */

export const ADMIN_BASE_PATH = "/efg27";
export const RETIRED_ADMIN_BASE_PATHS = ["/ayc", "/admin"] as const;
export const ADMIN_API_BASE_PATH = `${ADMIN_BASE_PATH}/api/v1`;
export const ADMIN_STORAGE_BASE_PATH = `${ADMIN_BASE_PATH}/storage`;

export const DEFAULT_CUSTOMER_APP_URL = "https://ayaanclothing.com";
export const DEFAULT_ADMIN_APP_URL = `https://ayaanclothing.com${ADMIN_BASE_PATH}`;

/**
 * Strips query string and hash fragment and returns a normalized lowercase pathname.
 */
function normalizePathname(pathname?: string | null): string {
  if (!pathname) return "";
  return pathname.split("?")[0].split("#")[0].trim().toLowerCase();
}

/**
 * Returns true strictly for the active administrative route namespace (/efg27).
 */
export function isAdminRoutePath(pathname?: string | null): boolean {
  const clean = normalizePathname(pathname);
  if (!clean) return false;
  return clean === ADMIN_BASE_PATH || clean.startsWith(`${ADMIN_BASE_PATH}/`);
}

/**
 * Returns true for retired legacy admin route namespaces (/ayc, /admin).
 */
export function isRetiredAdminRoutePath(pathname?: string | null): boolean {
  const clean = normalizePathname(pathname);
  if (!clean) return false;
  return RETIRED_ADMIN_BASE_PATHS.some(
    (prefix) => clean === prefix || clean.startsWith(`${prefix}/`)
  );
}

/**
 * Returns true for active or retired administrative route namespaces.
 * Used for security isolation guards (open-redirect prevention, tracking suppression).
 */
export function isAnyAdminRoutePath(pathname?: string | null): boolean {
  return isAdminRoutePath(pathname) || isRetiredAdminRoutePath(pathname);
}

/**
 * Builds an internal Next.js App Router path under the centralized admin portal prefix.
 */
export function adminRoute(subpath = ""): string {
  if (!subpath || subpath === "/") {
    return ADMIN_BASE_PATH;
  }
  const normalized = subpath.startsWith("/") ? subpath : `/${subpath}`;
  return `${ADMIN_BASE_PATH}${normalized}`;
}

/**
 * Resolves the absolute URL for the public customer storefront.
 */
export function getCustomerAppUrl(): string {
  if (typeof process !== "undefined" && process.env.NEXT_PUBLIC_CUSTOMER_APP_URL) {
    return process.env.NEXT_PUBLIC_CUSTOMER_APP_URL.replace(/\/$/, "");
  }
  if (typeof process !== "undefined" && process.env.NEXT_PUBLIC_SITE_URL) {
    return process.env.NEXT_PUBLIC_SITE_URL.replace(/\/$/, "");
  }
  if (typeof window !== "undefined") {
    const { protocol, hostname, port } = window.location;
    // If on admin port 3001 in local development, point to customer port 3000
    if (port === "3001") {
      return `${protocol}//${hostname}:3000`;
    }
    // If on admin subdomain e.g. admin.ayaanclothing.com, point to apex
    if (hostname.startsWith("admin.")) {
      const apex = hostname.replace(/^admin\./, "");
      return `${protocol}//${apex}${port ? `:${port}` : ""}`;
    }
    return `${protocol}//${hostname}${port ? `:${port}` : ""}`;
  }
  return DEFAULT_CUSTOMER_APP_URL;
}

/**
 * Resolves the absolute URL for the private admin management portal.
 */
export function getAdminAppUrl(): string {
  if (typeof process !== "undefined" && process.env.NEXT_PUBLIC_ADMIN_APP_URL) {
    let url = process.env.NEXT_PUBLIC_ADMIN_APP_URL.replace(/\/$/, "");
    for (const retired of RETIRED_ADMIN_BASE_PATHS) {
      if (url.endsWith(retired)) {
        url = url.slice(0, -retired.length);
        break;
      }
    }
    if (!url.endsWith(ADMIN_BASE_PATH) && !url.includes(`${ADMIN_BASE_PATH}/`)) {
      url = `${url}${ADMIN_BASE_PATH}`;
    }
    return url;
  }
  if (typeof window !== "undefined") {
    const { protocol, hostname, port } = window.location;
    // If on customer port 3000 in local development, point to admin port 3001
    if (port === "3000") {
      return `${protocol}//${hostname}:3001${ADMIN_BASE_PATH}`;
    }
    return `${protocol}//${hostname}${port ? `:${port}` : ""}${ADMIN_BASE_PATH}`;
  }
  return DEFAULT_ADMIN_APP_URL;
}
