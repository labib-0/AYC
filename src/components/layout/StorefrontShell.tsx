"use client";

import React, { useState, useEffect } from "react";
import { usePathname } from "next/navigation";
import Header from "@/components/layout/Header";
import Footer from "@/components/layout/Footer";
import MiniCart from "@/components/cart/MiniCart";
import ProductQuickAddModal from "@/components/product/ProductQuickAddModal";
import GlobalToast from "@/components/common/GlobalToast";
import GlobalPageViewTracker from "@/components/analytics/GlobalPageViewTracker";
import MetaPixelTracker from "@/components/analytics/MetaPixel";
import AdminPreviewBanner from "@/components/layout/AdminPreviewBanner";
import { isAdminRoutePath } from "@/config/site-urls";

interface StorefrontShellProps {
  children: React.ReactNode;
  isAdminHost?: boolean;
  isPreviewMode?: boolean;
  previewUser?: string;
}

export default function StorefrontShell({
  children,
  isAdminHost = false,
  isPreviewMode = false,
  previewUser,
}: StorefrontShellProps) {
  const pathname = usePathname();
  const [isClientAdmin, setIsClientAdmin] = useState(false);

  // Check client-side host and port safely post-mount to prevent SSR hydration divergence
  useEffect(() => {
    if (
      typeof window !== "undefined" &&
      (window.location.port === "3001" ||
        window.location.hostname.startsWith("admin.") ||
        window.location.hostname === "admin.localhost")
    ) {
      setIsClientAdmin(true);
    }
  }, []);

  const isAdminRoute =
    isAdminHost ||
    isClientAdmin ||
    isAdminRoutePath(pathname);

  // On Admin routes: isolate completely by rendering ONLY the admin hierarchy without customer shell
  if (isAdminRoute) {
    return <main className="min-h-screen bg-background text-foreground">{children}</main>;
  }

  // When customer is on a minimal authentication page, render storefront header/footer non-interactive and softly blurred
  const isAuthPage =
    !isAdminRoute &&
    (pathname === "/login" ||
      pathname === "/signup" ||
      pathname === "/register" ||
      pathname === "/forgot-password");

  // On Storefront routes: render full customer ecommerce layout
  return (
    <div className="flex flex-col min-h-screen bg-background text-foreground relative">
      <GlobalPageViewTracker />
      <MetaPixelTracker />
      {isPreviewMode && <AdminPreviewBanner adminName={previewUser} />}
      <div
        className={isAuthPage ? "pointer-events-none select-none blur-[6px] opacity-40 transition-all duration-300" : ""}
        inert={isAuthPage ? true : undefined}
        aria-hidden={isAuthPage ? true : undefined}
      >
        <Header />
      </div>
      <MiniCart />
      <ProductQuickAddModal />
      <main className="flex-1 min-h-[60vh] pb-safe">{children}</main>
      <div
        className={isAuthPage ? "pointer-events-none select-none blur-[6px] opacity-40 transition-all duration-300" : ""}
        inert={isAuthPage ? true : undefined}
        aria-hidden={isAuthPage ? true : undefined}
      >
        <Footer />
      </div>
      <GlobalToast />
    </div>
  );
}
