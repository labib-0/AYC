"use client";

import React, { useState, useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";
import { AdminAuthProvider, useAdminAuth } from "@/lib/AdminAuthContext";
import { AdminHeader, AdminSidebar, AdminFooter, AdminBreadcrumbs } from "@/components/admin/layout";
import AdminImpersonationBanner from "@/components/admin/administrators/AdminImpersonationBanner";
import AdminLoginPage from "./page";
import GlobalToast from "@/components/common/GlobalToast";
import { setFlashToast } from "@/lib/flash-toast";
import MandatoryPasswordChangeModal from "@/components/admin/auth/MandatoryPasswordChangeModal";
import { ADMIN_BASE_PATH, adminRoute } from "@/config/site-urls";

function AdminLayoutInner({
  children,
}: {
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const { adminUser, loading, isAdmin, isSalesManagerOnly, signOutAdmin } = useAdminAuth();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);

  // Restore collapsed state preference safely
  useEffect(() => {
    if (typeof window !== "undefined") {
      try {
        const saved = localStorage.getItem("ayc_sidebar_collapsed");
        if (saved === "true") {
          setSidebarCollapsed(true);
        } else if (saved === "false") {
          setSidebarCollapsed(false);
        }
      } catch {
        // Fallback safely if storage is disabled or unavailable
      }
    }
  }, []);

  const handleToggleCollapse = () => {
    setSidebarCollapsed((prev) => {
      const next = !prev;
      if (typeof window !== "undefined") {
        try {
          localStorage.setItem("ayc_sidebar_collapsed", String(next));
        } catch {
          // Fallback safely if storage is disabled or unavailable
        }
      }
      return next;
    });
  };

  // Close mobile drawer on Escape key
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && mobileMenuOpen) {
        setMobileMenuOpen(false);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [mobileMenuOpen]);

  const isLoginPage =
    pathname === ADMIN_BASE_PATH ||
    pathname === adminRoute("/login") ||
    pathname === "/admin/login" ||
    pathname === "/login";

  const isSetupAccountPage =
    pathname === adminRoute("/setup-account") ||
    pathname === "/admin/set-password" ||
    pathname === "/admin/setup-account" ||
    pathname === adminRoute("/reset-password") ||
    pathname === adminRoute("/forgot-password");

  const isCouponSalesPath = pathname === adminRoute("/coupon-sales");

  // Route Protection: If user is Sales Manager (Coupon) only, redirect any restricted admin route to coupon sales
  useEffect(() => {
    if (!loading && isAdmin && isSalesManagerOnly && !isCouponSalesPath && !isLoginPage && !isSetupAccountPage) {
      router.replace(adminRoute("/coupon-sales"));
    }
  }, [loading, isAdmin, isSalesManagerOnly, isCouponSalesPath, isLoginPage, isSetupAccountPage, router]);

  // 0. Public Admin Setup / Reset-Password Guard:
  // Administrators must be able to establish or reset credentials without
  // requiring a pre-existing authenticated admin session.
  if (isSetupAccountPage) {
    return (
      <div className="min-h-screen bg-secondary/30 text-foreground flex flex-col justify-center items-center p-4 sm:p-6">
        {children}
        <GlobalToast />
      </div>
    );
  }

  // 1. Initial Admin Session Loading Skeleton
  if (loading) {
    return (
      <div className="min-h-screen bg-secondary/30 text-foreground flex flex-col">
        <header className="h-14 bg-card border-b border-border/80 px-6 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-3">
            <div className="h-6 w-32 bg-secondary animate-pulse rounded-xl" />
            <div className="h-5 w-16 bg-secondary animate-pulse rounded-full" />
          </div>
          <div className="h-8 w-28 bg-secondary animate-pulse rounded-full" />
        </header>
        <div className="flex-1 flex w-full min-w-0">
          <aside className="hidden md:block w-64 shrink-0 border-r border-border/80 bg-card p-4 space-y-4">
            {Array.from({ length: 8 }).map((_, i) => (
              <div key={i} className="h-10 bg-secondary animate-pulse rounded-xl" />
            ))}
          </aside>
          <main className="flex-1 p-4 sm:p-6 lg:p-8 min-w-0 space-y-4">
            <div className="h-8 w-48 bg-secondary animate-pulse rounded-lg" />
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {Array.from({ length: 4 }).map((_, i) => (
                <div key={i} className="h-24 bg-secondary animate-pulse rounded-2xl" />
              ))}
            </div>
            <div className="h-72 bg-secondary animate-pulse rounded-2xl" />
          </main>
        </div>
      </div>
    );
  }

  // 2. Authentication Guard: Restrict access if not logged in with Admin role
  // Unauthenticated visitors always receive the ONE dedicated Admin Login page
  if (!isAdmin) {
    return <AdminLoginPage />;
  }

  // If on login page but already authenticated as admin, AdminLoginPage handles redirection
  if (isLoginPage) {
    return <AdminLoginPage />;
  }

  // 2.5 Strict Isolation Guard: For Sales Manager (Coupon) only, prevent mounting restricted page trees
  if (isSalesManagerOnly && !isCouponSalesPath) {
    return (
      <div className="min-h-screen bg-secondary/30 text-foreground flex items-center justify-center p-6">
        <div className="flex flex-col items-center gap-3 text-center">
          <div className="w-8 h-8 border-2 border-primary border-t-transparent rounded-full animate-spin" />
          <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground font-mono">
            Redirecting to Coupon Sales Dashboard...
          </p>
        </div>
      </div>
    );
  }

  // 3. Authenticated Admin Shell
  const requiresPasswordChange = Boolean(
    adminUser?.password_change_required || (adminUser as any)?.requires_password_change
  );

  return (
    <div className="min-h-screen bg-secondary/30 text-foreground flex flex-col justify-between">
      {/* Persistent Impersonation Banner */}
      <AdminImpersonationBanner />

      {/* Mandatory Password Change Barrier for Newly Created or Reset Admins */}
      <MandatoryPasswordChangeModal
        isOpen={requiresPasswordChange}
        userEmail={adminUser?.email || ""}
      />

      {/* Top Admin Bar */}
      <AdminHeader
        user={adminUser}
        mobileMenuOpen={mobileMenuOpen}
        onToggleMobileMenu={() => setMobileMenuOpen(!mobileMenuOpen)}
        sidebarCollapsed={sidebarCollapsed}
        onToggleSidebar={handleToggleCollapse}
        onSignOut={async () => {
          try {
            await signOutAdmin();
            setFlashToast("success", "Logged out successfully.");
          } catch (err) {
            console.warn("Admin sign out failed:", err);
          }
          router.push(ADMIN_BASE_PATH);
        }}
      />

      {/* Main Admin Workspace (Sidebar + Content) */}
      <div className="flex-1 flex w-full min-w-0 min-h-[calc(100vh-7rem)]">
        {/* Desktop Sidebar (Collapsible: w-64 expanded, w-16 collapsed) */}
        <div
          className={`hidden md:block shrink-0 transition-all duration-200 ${
            sidebarCollapsed ? "w-16" : "w-64"
          }`}
        >
          <div className="sticky top-14 h-[calc(100vh-3.5rem)]">
            <AdminSidebar
              isCollapsed={sidebarCollapsed}
              onToggleCollapse={handleToggleCollapse}
            />
          </div>
        </div>

        {/* Mobile Sidebar Drawer */}
        {mobileMenuOpen && (
          <div className="fixed inset-0 z-50 md:hidden bg-ink/60 backdrop-blur-xs flex animate-in fade-in">
            <div className="w-72 max-w-[85vw] bg-card h-full shadow-2xl flex flex-col animate-in slide-in-from-left duration-200">
              <AdminSidebar
                isMobileDrawer={true}
                onCloseDrawer={() => setMobileMenuOpen(false)}
                onNavigate={() => setMobileMenuOpen(false)}
              />
            </div>
            <div
              className="flex-1 cursor-pointer"
              onClick={() => setMobileMenuOpen(false)}
              aria-label="Close navigation overlay"
            />
          </div>
        )}

        {/* Content Area with Breadcrumbs */}
        <main className="flex-1 p-4 sm:p-6 lg:p-8 min-w-0 space-y-4">
          <AdminBreadcrumbs />
          <div className="w-full min-w-0">
            {children}
          </div>
        </main>
      </div>

      {/* Admin Minimal Footer */}
      <AdminFooter />
    </div>
  );
}

export default function AdminLayoutClient({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <AdminAuthProvider>
      <AdminLayoutInner>{children}</AdminLayoutInner>
      <GlobalToast />
    </AdminAuthProvider>
  );
}
