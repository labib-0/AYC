"use client";

import React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChevronRight, Home } from "lucide-react";
import { useAdminAuth } from "@/lib/AdminAuthContext";
import { ADMIN_BASE_PATH, adminRoute } from "@/config/site-urls";

interface BreadcrumbItem {
  label: string;
  href?: string;
  isCurrent?: boolean;
}

function stripAdminPrefix(pathname: string): string {
  if (pathname === ADMIN_BASE_PATH) return "/";
  if (pathname.startsWith(`${ADMIN_BASE_PATH}/`)) {
    return pathname.slice(ADMIN_BASE_PATH.length);
  }
  return pathname || "/";
}

export function getAdminBreadcrumbs(pathname: string): BreadcrumbItem[] {
  const rel = stripAdminPrefix(pathname);

  // Base root
  const items: BreadcrumbItem[] = [
    { label: "Dashboard", href: adminRoute("/dashboard") },
  ];

  if (rel === "/" || rel === "/dashboard") {
    items[0].isCurrent = true;
    return items;
  }

  // Catalog
  if (rel === "/products") {
    items.push({ label: "Catalog" });
    items.push({ label: "Products", isCurrent: true });
    return items;
  }
  if (rel === "/products/new") {
    items.push({ label: "Catalog" });
    items.push({ label: "Products", href: adminRoute("/products") });
    items.push({ label: "Add Product", isCurrent: true });
    return items;
  }
  if (rel === "/products/stock" || rel === "/inventory") {
    items.push({ label: "Catalog" });
    items.push({ label: "Inventory", isCurrent: true });
    return items;
  }
  if (rel.startsWith("/products/") && rel.endsWith("/edit")) {
    items.push({ label: "Catalog" });
    items.push({ label: "Products", href: adminRoute("/products") });
    items.push({ label: "Edit Product", isCurrent: true });
    return items;
  }
  if (rel.startsWith("/products/")) {
    items.push({ label: "Catalog" });
    items.push({ label: "Products", href: adminRoute("/products") });
    items.push({ label: "Product Details", isCurrent: true });
    return items;
  }
  if (rel === "/categories") {
    items.push({ label: "Catalog" });
    items.push({ label: "Categories", isCurrent: true });
    return items;
  }
  if (rel === "/brands") {
    items.push({ label: "Catalog" });
    items.push({ label: "Brands", isCurrent: true });
    return items;
  }

  // Commerce
  if (rel === "/orders") {
    items.push({ label: "Commerce" });
    items.push({ label: "Orders", isCurrent: true });
    return items;
  }
  if (rel.startsWith("/orders/")) {
    const orderId = rel.replace("/orders/", "");
    items.push({ label: "Commerce" });
    items.push({ label: "Orders", href: adminRoute("/orders") });
    items.push({ label: `Order #${orderId}`, isCurrent: true });
    return items;
  }
  if (rel === "/rfq") {
    items.push({ label: "Commerce" });
    items.push({ label: "RFQs", isCurrent: true });
    return items;
  }
  if (rel.startsWith("/rfq/")) {
    const rfqId = rel.replace("/rfq/", "");
    items.push({ label: "Commerce" });
    items.push({ label: "RFQs", href: adminRoute("/rfq") });
    items.push({ label: `RFQ #${rfqId}`, isCurrent: true });
    return items;
  }
  if (rel === "/rfq-quotes" || rel === "/quotations") {
    items.push({ label: "Commerce" });
    items.push({ label: "RFQs", href: adminRoute("/rfq") });
    items.push({ label: "Quotations", isCurrent: true });
    return items;
  }
  if (rel === "/pos") {
    items.push({ label: "Commerce" });
    items.push({ label: "POS", isCurrent: true });
    return items;
  }
  if (rel === "/customers") {
    items.push({ label: "Commerce" });
    items.push({ label: "Customers", isCurrent: true });
    return items;
  }
  if (rel.startsWith("/customers/")) {
    const custId = rel.replace("/customers/", "");
    items.push({ label: "Commerce" });
    items.push({ label: "Customers", href: adminRoute("/customers") });
    items.push({ label: `Customer #${custId}`, isCurrent: true });
    return items;
  }

  // Marketing
  if (rel === "/coupons") {
    items.push({ label: "Marketing" });
    items.push({ label: "Coupons", isCurrent: true });
    return items;
  }
  if (rel === "/coupon-sales") {
    items.push({ label: "Marketing" });
    items.push({ label: "Coupon Sales", isCurrent: true });
    return items;
  }

  // Storefront
  if (rel === "/homepage") {
    items.push({ label: "Storefront" });
    items.push({ label: "Homepage", isCurrent: true });
    return items;
  }

  // Documents
  if (rel === "/documents") {
    items.push({ label: "Documents" });
    items.push({ label: "Commercial Documents", isCurrent: true });
    return items;
  }
  if (rel.startsWith("/documents/")) {
    const parts = rel.replace("/documents/", "").split("/");
    const docType = parts[0] ? parts[0].toUpperCase() : "DOC";
    const docId = parts[1] || "";
    items.push({ label: "Documents" });
    items.push({ label: "Commercial Documents", href: adminRoute("/documents") });
    items.push({ label: `${docType} #${docId}`, isCurrent: true });
    return items;
  }

  // Administration
  if (rel === "/administrators" || rel === "/admins") {
    items.push({ label: "Administration" });
    items.push({ label: "Administrators", isCurrent: true });
    return items;
  }
  if (rel === "/roles") {
    items.push({ label: "Administration" });
    items.push({ label: "Roles & Permissions", href: adminRoute("/roles") });
    items.push({ label: "Roles", isCurrent: true });
    return items;
  }
  if (rel === "/permissions") {
    items.push({ label: "Administration" });
    items.push({ label: "Roles & Permissions", href: adminRoute("/roles") });
    items.push({ label: "Permissions Matrix", isCurrent: true });
    return items;
  }
  if (rel === "/settings") {
    items.push({ label: "Administration" });
    items.push({ label: "Settings & Config", isCurrent: true });
    return items;
  }

  // Fallback for unmapped routes
  const cleanPath = rel.replace(/^\//, "").replace("/", " ");
  items.push({ label: cleanPath || "Page", isCurrent: true });
  return items;
}

export default function AdminBreadcrumbs() {
  const pathname = usePathname();
  const { isSalesManagerOnly } = useAdminAuth();

  // Don't render on login pages
  if (
    pathname === adminRoute("/login") ||
    pathname === "/admin/login" ||
    pathname === "/login"
  ) {
    return null;
  }

  // If user is sales manager only, render dedicated single crumb
  if (isSalesManagerOnly) {
    return (
      <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-xs text-muted-foreground pb-1">
        <span className="flex items-center gap-1.5 font-bold uppercase tracking-wider text-foreground">
          <Home size={13} className="text-primary" />
          <span>Coupon Sales</span>
        </span>
      </nav>
    );
  }

  const breadcrumbs = getAdminBreadcrumbs(pathname);

  // If on Dashboard root, render compact indicator
  if (pathname === ADMIN_BASE_PATH || pathname === adminRoute("/dashboard")) {
    return (
      <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-xs text-muted-foreground pb-1">
        <span className="flex items-center gap-1.5 font-bold uppercase tracking-wider text-foreground">
          <Home size={13} className="text-primary" />
          <span>Dashboard Overview</span>
        </span>
      </nav>
    );
  }

  return (
    <nav aria-label="Breadcrumb" className="flex items-center flex-wrap gap-1.5 text-xs text-muted-foreground pb-1">
      <Link
        href={isSalesManagerOnly ? adminRoute("/coupon-sales") : adminRoute("/dashboard")}
        className="flex items-center gap-1 hover:text-foreground transition-colors p-1 -m-1 rounded-md"
        title={isSalesManagerOnly ? "Go to Coupon Sales" : "Go to Dashboard"}
      >
        <Home size={13} className="text-primary" />
        <span className="sr-only sm:not-sr-only text-[11px] font-bold uppercase tracking-wider">
          Admin
        </span>
      </Link>

      {breadcrumbs.slice(1).map((crumb, idx) => (
        <React.Fragment key={idx}>
          <ChevronRight size={12} className="text-muted-foreground/60 shrink-0" />
          {crumb.isCurrent ? (
            <span
              className="font-bold text-foreground truncate max-w-[200px] sm:max-w-none text-[11px] uppercase tracking-wider"
              aria-current="page"
            >
              {crumb.label}
            </span>
          ) : crumb.href ? (
            <Link
              href={crumb.href}
              className="hover:text-foreground transition-colors truncate max-w-[150px] sm:max-w-none text-[11px] font-semibold uppercase tracking-wider"
            >
              {crumb.label}
            </Link>
          ) : (
            <span className="text-muted-foreground/80 text-[11px] font-semibold uppercase tracking-wider">
              {crumb.label}
            </span>
          )}
        </React.Fragment>
      ))}
    </nav>
  );
}
