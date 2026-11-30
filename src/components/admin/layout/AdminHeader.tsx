"use client";

import React, { useState, useEffect, useRef, useCallback } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import Image from "next/image";
import { OFFICIAL_AYC_SITE_LOGO_PATH } from "@/lib/site-logo";
import { 
  Menu, 
  X, 
  Store, 
  LogOut, 
  Bell, 
  ExternalLink,
  CheckCheck,
  Loader2
} from "lucide-react";
import { User } from "@/types/api";
import { adminRoute, getCustomerAppUrl } from "@/config/site-urls";
import { adminNotificationService, AdminNotificationItem } from "@/services/admin";
import { useAdminAuth } from "@/lib/AdminAuthContext";
import AdminLogoutConfirmModal from "./AdminLogoutConfirmModal";

export interface AdminHeaderProps {
  user: User | null;
  mobileMenuOpen: boolean;
  onToggleMobileMenu: () => void;
  onSignOut: () => void;
  sidebarCollapsed?: boolean;
  onToggleSidebar?: () => void;
}

function formatRelativeTime(dateString: string): string {
  try {
    const date = new Date(dateString);
    const now = new Date();
    const diffMs = now.getTime() - date.getTime();
    if (isNaN(diffMs) || diffMs < 0) return "Just now";
    const diffSec = Math.floor(diffMs / 1000);
    if (diffSec < 60) return "Just now";
    const diffMin = Math.floor(diffSec / 60);
    if (diffMin < 60) return `${diffMin}m ago`;
    const diffHours = Math.floor(diffMin / 60);
    if (diffHours < 24) return `${diffHours}h ago`;
    const diffDays = Math.floor(diffHours / 24);
    if (diffDays < 7) return `${diffDays}d ago`;
    return date.toLocaleDateString(undefined, { month: "short", day: "numeric" });
  } catch {
    return "";
  }
}

export default function AdminHeader({
  user,
  mobileMenuOpen,
  onToggleMobileMenu,
  onSignOut,
  sidebarCollapsed = false,
  onToggleSidebar,
}: AdminHeaderProps) {
  const [showNotifications, setShowNotifications] = useState(false);
  const [notifications, setNotifications] = useState<AdminNotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loadingNotifications, setLoadingNotifications] = useState(false);
  const [mounted, setMounted] = useState(false);
  const [popoverPos, setPopoverPos] = useState<{
    left: number;
    top?: number;
    bottom?: number;
    width: number;
    maxHeight: number;
    placement: "bottom" | "top";
  } | null>(null);

  const popoverRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const storefrontUrl = getCustomerAppUrl();
  const { isSuperAdmin, isSalesManagerOnly, requestPreviewGrant } = useAdminAuth();
  const [isPreviewLoading, setIsPreviewLoading] = useState(false);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [showLogoutConfirm, setShowLogoutConfirm] = useState(false);

  const handlePreviewStorefrontClick = async (e: React.MouseEvent) => {
    e.preventDefault();
    if (isPreviewLoading) return;

    setIsPreviewLoading(true);
    setPreviewError(null);

    // Pre-open blank tab synchronously during user gesture to avoid popup blockers
    let newTab: Window | null = null;
    try {
      newTab = window.open("about:blank", "_blank");
      if (newTab) {
        newTab.opener = null;
      }
    } catch {
      newTab = null;
    }

    try {
      const success = await requestPreviewGrant();
      if (!success) {
        if (newTab && !newTab.closed) {
          newTab.close();
        }
        setPreviewError("Unable to establish storefront preview grant. Please ensure your admin session is active.");
        return;
      }

      if (newTab && !newTab.closed) {
        newTab.location.href = storefrontUrl;
      } else {
        window.open(storefrontUrl, "_blank", "noopener,noreferrer");
      }
    } catch (err) {
      if (newTab && !newTab.closed) {
        newTab.close();
      }
      setPreviewError("Failed to establish storefront preview access.");
      console.warn("Notice: Storefront preview grant error:", err);
    } finally {
      setIsPreviewLoading(false);
    }
  };

  useEffect(() => {
    setMounted(true);
  }, []);

  const updatePosition = useCallback(() => {
    if (!buttonRef.current) return;
    const rect = buttonRef.current.getBoundingClientRect();
    const viewportWidth = window.innerWidth;
    const viewportHeight = window.innerHeight;

    // Responsive panel width: 384px on desktop, clamped on mobile with 12px viewport margins
    const panelWidth = Math.min(384, Math.max(280, viewportWidth - 24));

    // Align right edge of popover with right edge of trigger button
    let left = rect.right - panelWidth;

    // Strict viewport boundary clamping:
    // Left edge must never bleed below 12px; right edge must never exceed viewportWidth - 12px
    if (left < 12) {
      left = 12;
    } else if (left + panelWidth > viewportWidth - 12) {
      left = Math.max(12, viewportWidth - panelWidth - 12);
    }

    // Vertical positioning: auto-flip upward when space below is cramped (< 280px)
    const spaceBelow = viewportHeight - rect.bottom - 12;
    const spaceAbove = rect.top - 12;
    const openUpward = spaceBelow < 280 && spaceAbove > spaceBelow;

    let top: number | undefined;
    let bottom: number | undefined;
    let maxHeight: number;

    if (openUpward) {
      bottom = viewportHeight - rect.top + 8;
      maxHeight = Math.min(420, Math.max(160, spaceAbove - 8));
    } else {
      top = rect.bottom + 8;
      maxHeight = Math.min(420, Math.max(160, spaceBelow - 8));
    }

    setPopoverPos({
      left,
      top,
      bottom,
      width: panelWidth,
      maxHeight,
      placement: openUpward ? "top" : "bottom",
    });
  }, []);

  const loadNotifications = useCallback(async () => {
    setLoadingNotifications(true);
    try {
      const res = await adminNotificationService.getNotifications(10);
      setNotifications(res.notifications);
      setUnreadCount(res.unreadCount);
    } catch {
      setNotifications([]);
      setUnreadCount(0);
    } finally {
      setLoadingNotifications(false);
    }
  }, []);

  // Fetch initial unread count on mount
  useEffect(() => {
    let isMounted = true;
    adminNotificationService.getUnreadCount().then((count) => {
      if (isMounted) setUnreadCount(count);
    }).catch(() => {
      if (isMounted) setUnreadCount(0);
    });
    return () => {
      isMounted = false;
    };
  }, []);

  // Load notification details when popover opens and update positioning
  useEffect(() => {
    if (showNotifications) {
      loadNotifications();
      updatePosition();
    }
  }, [showNotifications, loadNotifications, updatePosition]);

  // Viewport resize and scroll tracking
  useEffect(() => {
    if (!showNotifications) return;

    const handleScrollOrResize = () => {
      if (!buttonRef.current) return;
      const rect = buttonRef.current.getBoundingClientRect();
      // Auto-dismiss if trigger scrolls completely out of viewport
      if (rect.bottom < 0 || rect.top > window.innerHeight) {
        setShowNotifications(false);
        return;
      }
      updatePosition();
    };

    window.addEventListener("resize", handleScrollOrResize);
    window.addEventListener("scroll", handleScrollOrResize, true);
    return () => {
      window.removeEventListener("resize", handleScrollOrResize);
      window.removeEventListener("scroll", handleScrollOrResize, true);
    };
  }, [showNotifications, updatePosition]);

  // Click outside and Escape key handler for popover dismissal
  useEffect(() => {
    if (!showNotifications) return;

    const handleClickOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        popoverRef.current &&
        !popoverRef.current.contains(target) &&
        buttonRef.current &&
        !buttonRef.current.contains(target)
      ) {
        setShowNotifications(false);
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setShowNotifications(false);
        buttonRef.current?.focus();
      }
    };

    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [showNotifications]);

  const handleMarkAllAsRead = async () => {
    await adminNotificationService.markAllAsRead();
    setUnreadCount(0);
    setNotifications((prev) =>
      prev.map((n) => ({ ...n, read_at: n.read_at || new Date().toISOString() }))
    );
  };

  const handleItemClick = async (notif: AdminNotificationItem) => {
    if (!notif.read_at) {
      await adminNotificationService.markAsRead(notif.id);
      setUnreadCount((c) => Math.max(0, c - 1));
      setNotifications((prev) =>
        prev.map((n) => (n.id === notif.id ? { ...n, read_at: new Date().toISOString() } : n))
      );
    }
    setShowNotifications(false);
  };

  return (
    <header className="sticky top-0 z-40 h-14 bg-card/95 backdrop-blur-md border-b border-border/80 px-4 sm:px-6 flex items-center justify-between shadow-xs shrink-0">
      {/* Left: Mobile Toggle & Admin Brand */}
      <div className="flex items-center gap-2 sm:gap-3 min-w-0">
        <button
          type="button"
          id="admin-mobile-menu-toggle"
          onClick={onToggleMobileMenu}
          className="md:hidden p-2 rounded-xl border border-border bg-secondary hover:bg-secondary/80 text-foreground transition-colors cursor-pointer shrink-0"
          aria-label="Toggle navigation sidebar"
        >
          {mobileMenuOpen ? <X size={18} /> : <Menu size={18} />}
        </button>

        <Link
          href={isSalesManagerOnly ? adminRoute("/coupon-sales") : adminRoute("/dashboard")}
          className="flex items-center gap-2 sm:gap-2.5 group focus:outline-none min-w-0"
          aria-label={isSalesManagerOnly ? "Ayaan Clothing Coupon Sales Dashboard" : "Ayaan Clothing Admin Portal Dashboard"}
        >
          <div className="relative w-7 h-7 sm:w-8.5 sm:h-8.5 shrink-0 flex items-center justify-center">
            <Image
              src={OFFICIAL_AYC_SITE_LOGO_PATH}
              alt="Ayaan Clothing"
              width={34}
              height={34}
              priority
              className="w-full h-full object-contain pointer-events-none drop-shadow-2xs"
            />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 sm:gap-2">
              <span className="font-extrabold text-xs sm:text-base tracking-wider text-foreground font-display uppercase truncate max-w-[110px] min-[400px]:max-w-none">
                AYAAN CLOTHING
              </span>
              <span className="text-[9px] sm:text-[10px] font-bold uppercase tracking-widest bg-primary/10 text-primary border border-primary/20 px-1.5 sm:px-2 py-0.5 rounded-full shrink-0">
                ADMIN
              </span>
            </div>
            <p className="text-xs text-muted-foreground font-medium -mt-0.5 hidden sm:block">
              Internal Export Management System
            </p>
          </div>
        </Link>
      </div>

      {/* Right: Notifications, Admin User, Logout, and Storefront Link */}
      <div className="flex items-center gap-2.5 sm:gap-3.5">
        {/* Environment Status Indicator */}
        {!isSalesManagerOnly && (
          <div className="hidden lg:inline-flex items-center gap-2 text-xs font-medium text-emerald-700 dark:text-emerald-400">
            <span
              aria-hidden="true"
              className="h-2 w-2 rounded-full bg-emerald-500 shrink-0"
            />
            <span>Admin Workspace Active</span>
          </div>
        )}

        {/* Notifications Popover Toggle */}
        {!isSalesManagerOnly && (
          <div className="relative">
            <button
              ref={buttonRef}
              type="button"
              onClick={() => setShowNotifications((prev) => !prev)}
              className="p-2 rounded-xl border border-border bg-card hover:bg-secondary text-muted-foreground hover:text-foreground transition-colors relative cursor-pointer"
              aria-label="View system notifications"
              aria-expanded={showNotifications}
              aria-haspopup="dialog"
              title="Notifications"
              id="btn-admin-notifications"
            >
              <Bell size={16} />
              {unreadCount > 0 && (
                <span
                  className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-primary ring-2 ring-card"
                  aria-label={`${unreadCount} unread notifications`}
                />
              )}
            </button>

            {showNotifications && (() => {
              const popoverElement = (
                <div
                  ref={popoverRef}
                  style={{
                    position: "fixed",
                    left: popoverPos?.left ?? 12,
                    top: popoverPos?.top !== undefined ? popoverPos.top : undefined,
                    bottom: popoverPos?.bottom !== undefined ? popoverPos.bottom : undefined,
                    width: popoverPos?.width ?? "calc(100vw - 24px)",
                    maxHeight: popoverPos?.maxHeight ?? 420,
                    zIndex: 9999,
                  }}
                  data-placement={popoverPos?.placement || "bottom"}
                  className="bg-card border border-border rounded-2xl shadow-2xl animate-in fade-in zoom-in-95 duration-150 overflow-hidden flex flex-col max-w-[calc(100vw-24px)]"
                  role="region"
                  aria-label="Notifications panel"
                  id="admin-notifications-popover"
                >
                  {/* Header */}
                  <div className="flex items-center justify-between px-4 py-3 border-b border-border/80 bg-secondary/20 shrink-0">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-bold text-foreground">Notifications</span>
                      {unreadCount > 0 && (
                        <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-primary/10 text-primary">
                          {unreadCount} new
                        </span>
                      )}
                    </div>
                    {unreadCount > 0 && (
                      <button
                        type="button"
                        onClick={handleMarkAllAsRead}
                        className="text-[11px] font-medium text-muted-foreground hover:text-foreground flex items-center gap-1 cursor-pointer"
                      >
                        <CheckCheck size={13} />
                        <span>Mark all read</span>
                      </button>
                    )}
                  </div>

                  {/* List / Empty State */}
                  <div className="overflow-y-auto subtle-scrollbar divide-y divide-border/50 text-xs flex-1 min-h-0">
                    {loadingNotifications ? (
                      <div className="py-8 px-4 text-center text-muted-foreground text-xs">
                        Loading notifications...
                      </div>
                    ) : notifications.length > 0 ? (
                      notifications.map((notif) => {
                        const isUnread = !notif.read_at;
                        const orderId = notif.data?.order_id;
                        const message =
                          notif.data?.message ||
                          (notif.data?.order_number
                            ? `Order update: ${notif.data.order_number}`
                            : "System Notification");
                        const relativeTime = formatRelativeTime(notif.created_at);

                        const content = (
                          <div
                            key={notif.id}
                            onClick={() => handleItemClick(notif)}
                            className={`p-3.5 flex items-start gap-3 hover:bg-secondary/40 transition-colors cursor-pointer ${
                              isUnread ? "bg-primary/5" : ""
                            }`}
                          >
                            <div
                              className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 mt-0.5 ${
                                isUnread
                                  ? "bg-primary/10 text-primary"
                                  : "bg-secondary text-muted-foreground"
                              }`}
                            >
                              <Bell size={13} />
                            </div>
                            <div className="flex-1 min-w-0 space-y-0.5">
                              <p
                                className={`text-xs leading-snug line-clamp-2 break-words ${
                                  isUnread ? "font-semibold text-foreground" : "text-muted-foreground"
                                }`}
                              >
                                {message}
                              </p>
                              <div className="flex items-center gap-2 text-[10px] text-muted-foreground">
                                {relativeTime && <span>{relativeTime}</span>}
                                {Boolean(notif.data?.status) && (
                                  <span className="uppercase font-mono text-[9px] px-1.5 py-0.5 rounded-md bg-secondary">
                                    {String(notif.data?.status)}
                                  </span>
                                )}
                              </div>
                            </div>
                            {isUnread && (
                              <span className="w-1.5 h-1.5 rounded-full bg-primary mt-2 shrink-0" />
                            )}
                          </div>
                        );

                        return orderId ? (
                          <Link
                            key={notif.id}
                            href={adminRoute(`/orders/${orderId}`)}
                            onClick={() => handleItemClick(notif)}
                            className="block"
                          >
                            {content}
                          </Link>
                        ) : (
                          content
                        );
                      })
                    ) : (
                      <div className="py-8 px-4 text-center space-y-2">
                        <div className="w-9 h-9 rounded-full bg-secondary flex items-center justify-center mx-auto text-muted-foreground">
                          <Bell size={16} />
                        </div>
                        <p className="text-xs font-semibold text-foreground">No notifications</p>
                        <p className="text-[11px] text-muted-foreground max-w-[200px] mx-auto">
                          You have no pending alerts or unread notifications.
                        </p>
                      </div>
                    )}
                  </div>
                </div>
              );

              return mounted && typeof document !== "undefined"
                ? createPortal(popoverElement, document.body)
                : popoverElement;
            })()}
          </div>
        )}

        {/* Admin User Profile Pill */}
        {user && (
          <div className="flex items-center gap-2 pl-2 sm:pl-3 border-l border-border/80">
            <div className="w-8 h-8 rounded-xl bg-foreground text-background text-xs font-bold font-mono flex items-center justify-center shrink-0 shadow-xs">
              {user.name ? user.name.charAt(0).toUpperCase() : "A"}
            </div>
            <div className="hidden md:block text-left text-xs leading-tight">
              <p className="font-bold text-foreground truncate max-w-[130px]">
                {user.name || "Ayaan Admin"}
              </p>
              <span className="text-[10px] text-muted-foreground font-semibold uppercase">
                {user.role || "ADMINISTRATOR"}
              </span>
            </div>

            <button
              type="button"
              id="btn-admin-sign-out"
              onClick={() => setShowLogoutConfirm(true)}
              className="p-2 rounded-xl border border-border/80 bg-card hover:bg-red-500/10 hover:border-red-500/20 text-muted-foreground hover:text-red-600 dark:hover:text-red-400 transition-colors cursor-pointer ml-1"
              title="Sign Out of Admin Portal"
              aria-label="Sign Out"
            >
              <LogOut size={15} />
            </button>
          </div>
        )}

        {/* View Customer Storefront External Link (Restricted Strictly to Super Admin) */}
        {isSuperAdmin && (
          <div className="relative">
            <button
              type="button"
              onClick={handlePreviewStorefrontClick}
              disabled={isPreviewLoading}
              id="btn-admin-preview-storefront"
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-border/60 bg-secondary/50 hover:bg-secondary text-muted-foreground hover:text-foreground text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
              title="Open Customer Ecommerce Storefront in a new tab with Admin Preview access"
            >
              {isPreviewLoading ? (
                <Loader2 size={14} className="text-amber-500 shrink-0 animate-spin" />
              ) : (
                <Store size={14} className="text-amber-500 shrink-0" />
              )}
              <span className="hidden sm:inline">
                {isPreviewLoading ? "Connecting..." : "Preview Store"}
              </span>
              <ExternalLink size={11} className="text-muted-foreground shrink-0" />
            </button>
            {previewError && (
              <div
                role="alert"
                className="absolute right-0 top-full mt-1.5 w-64 p-2 bg-destructive/10 border border-destructive/20 text-destructive text-[11px] rounded-lg shadow-lg z-50 animate-in fade-in slide-in-from-top-1"
              >
                {previewError}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Confirmation Modal for Admin Logout (Requirement 22) */}
      <AdminLogoutConfirmModal
        isOpen={showLogoutConfirm}
        onClose={() => setShowLogoutConfirm(false)}
        onConfirm={async () => {
          await onSignOut();
          setShowLogoutConfirm(false);
        }}
        adminName={user?.name}
      />
    </header>
  );
}
