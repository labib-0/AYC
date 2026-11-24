"use client";

import React, { createContext, useContext, useEffect, useState, useCallback, useMemo } from "react";
import { adminAuthService } from "@/services/admin/admin-auth.service";
import { rbacService, MyRbacProfile } from "@/services/admin/rbac.service";
import { User } from "@/types/api";

interface AdminAuthContextType {
  adminUser: User | null;
  loading: boolean;
  isAdmin: boolean;
  isSuperAdmin: boolean;
  isSalesManagerOnly: boolean;
  isImpersonating: boolean;
  impersonationContext: any | null;
  rbacProfile: MyRbacProfile | null;
  can: (permissionSlug: string) => boolean;
  canAny: (permissionSlugs: string[]) => boolean;
  canAll: (permissionSlugs: string[]) => boolean;
  signInAdmin: (
    email: string,
    password: string,
    honeypot?: string,
    formToken?: string
  ) => Promise<{ error?: string; user?: User }>;
  signOutAdmin: () => Promise<void>;
  refreshAdminSession: () => Promise<void>;
  exitImpersonation: () => Promise<void>;
  requestPreviewGrant: () => Promise<boolean>;
  revokePreviewGrant: () => Promise<boolean>;
}

const AdminAuthContext = createContext<AdminAuthContextType | undefined>(undefined);

export function AdminAuthProvider({ children }: { children: React.ReactNode }) {
  const [adminUser, setAdminUser] = useState<User | null>(null);
  const [rbacProfile, setRbacProfile] = useState<MyRbacProfile | null>(null);
  const [isImpersonating, setIsImpersonating] = useState(false);
  const [impersonationContext, setImpersonationContext] = useState<any | null>(null);
  const [loading, setLoading] = useState(true);

  const fetchSession = useCallback(async () => {
    setLoading(true);
    setAdminUser(null);
    setRbacProfile(null);
    try {
      const user = await adminAuthService.verifyAdminSession();
      if (user && user.role === "admin") {
        setAdminUser(user);
        if ((user as any).impersonation?.is_impersonating) {
          setIsImpersonating(true);
          setImpersonationContext((user as any).impersonation);
        } else {
          setIsImpersonating(false);
          setImpersonationContext(null);
        }
        // Load effective permissions from PostgreSQL RBAC backend
        try {
          const profile = await rbacService.getMyPermissions();
          setRbacProfile(profile);
        } catch (rbacErr) {
          console.warn("Failed to resolve administrator RBAC profile:", rbacErr);
          setRbacProfile(null);
        }
      } else {
        setAdminUser(null);
        setRbacProfile(null);
        setIsImpersonating(false);
        setImpersonationContext(null);
      }
    } catch (err) {
      console.warn("Admin session resolution notice:", err);
      setAdminUser(null);
      setRbacProfile(null);
      setIsImpersonating(false);
      setImpersonationContext(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchSession();

    const handleAuthChange = () => {
      fetchSession();
    };

    window.addEventListener("ayaan:admin-auth-changed", handleAuthChange);
    return () => {
      window.removeEventListener("ayaan:admin-auth-changed", handleAuthChange);
    };
  }, [fetchSession]);

  const isSuperAdmin = useMemo(() => {
    return Boolean(
      (adminUser as any)?.is_super_admin ||
      rbacProfile?.is_super_admin
    );
  }, [adminUser, rbacProfile]);

  const effectiveSet = useMemo(() => {
    return new Set(rbacProfile?.effective_permissions || []);
  }, [rbacProfile]);

  const can = useCallback((permissionSlug: string): boolean => {
    if (!adminUser || adminUser.role !== "admin") return false;
    if (isSuperAdmin) return true;
    return effectiveSet.has(permissionSlug);
  }, [adminUser, isSuperAdmin, effectiveSet]);

  const canAny = useCallback((permissionSlugs: string[]): boolean => {
    if (!adminUser || adminUser.role !== "admin") return false;
    if (isSuperAdmin) return true;
    return permissionSlugs.some((slug) => effectiveSet.has(slug));
  }, [adminUser, isSuperAdmin, effectiveSet]);

  const canAll = useCallback((permissionSlugs: string[]): boolean => {
    if (!adminUser || adminUser.role !== "admin") return false;
    if (isSuperAdmin) return true;
    return permissionSlugs.every((slug) => effectiveSet.has(slug));
  }, [adminUser, isSuperAdmin, effectiveSet]);

  const isSalesManagerOnly = useMemo(() => {
    if (!adminUser || adminUser.role !== "admin" || isSuperAdmin) return false;

    const roles = rbacProfile?.assigned_roles || [];
    const hasOnlySalesManagerRole =
      roles.length > 0 && roles.every((r) => r === "sales_manager_coupon");

    const perms = rbacProfile?.effective_permissions || [];
    const hasCouponSalesView = perms.includes("coupon.sales.view");
    const nonSalesPerms = perms.filter((p) => p !== "coupon.sales.view");

    if (hasOnlySalesManagerRole) return true;
    if (
      hasCouponSalesView &&
      (nonSalesPerms.length === 0 ||
        (!effectiveSet.has("analytics.dashboard.view") &&
          !effectiveSet.has("order.view") &&
          !effectiveSet.has("product.view") &&
          !effectiveSet.has("admin.view") &&
          !effectiveSet.has("coupon.view")))
    ) {
      return true;
    }

    return false;
  }, [adminUser, isSuperAdmin, rbacProfile, effectiveSet]);

  const signInAdmin = async (
    email: string,
    password: string,
    honeypot?: string,
    formToken?: string
  ) => {
    try {
      const res = await adminAuthService.loginAdmin({
        email,
        password,
        website_url_hp: honeypot,
        form_token: formToken,
      });
      if (res?.user) {
        setAdminUser(res.user);
        try {
          const profile = await rbacService.getMyPermissions();
          setRbacProfile(profile);
        } catch {
          setRbacProfile(null);
        }
        return { user: res.user };
      }
      return { error: "Failed to authenticate administrator." };
    } catch (err: any) {
      return { error: err?.message || "Invalid administrator credentials." };
    }
  };

  const signOutAdmin = async () => {
    try {
      await adminAuthService.logoutAdmin();
    } finally {
      setAdminUser(null);
      setRbacProfile(null);
    }
  };

  const refreshAdminSession = async () => {
    await fetchSession();
  };

  const exitImpersonation = useCallback(async (): Promise<void> => {
    try {
      await adminAuthService.exitImpersonation();
    } catch (err) {
      console.warn("Failed to exit impersonation on server:", err);
    }
    await fetchSession();
  }, [fetchSession]);

  const requestPreviewGrant = useCallback(async (): Promise<boolean> => {
    return adminAuthService.requestPreviewGrant();
  }, []);

  const revokePreviewGrant = useCallback(async (): Promise<boolean> => {
    return adminAuthService.revokePreviewGrant();
  }, []);

  return (
    <AdminAuthContext.Provider
      value={{
        adminUser,
        loading,
        isAdmin: Boolean(adminUser && adminUser.role === "admin"),
        isSuperAdmin,
        isSalesManagerOnly,
        isImpersonating,
        impersonationContext,
        rbacProfile,
        can,
        canAny,
        canAll,
        signInAdmin,
        signOutAdmin,
        refreshAdminSession,
        exitImpersonation,
        requestPreviewGrant,
        revokePreviewGrant,
      }}
    >
      {children}
    </AdminAuthContext.Provider>
  );
}

export function useAdminAuth() {
  const context = useContext(AdminAuthContext);
  if (context === undefined) {
    throw new Error("useAdminAuth must be used within an AdminAuthProvider");
  }
  return context;
}

export function useOptionalAdminAuth() {
  return useContext(AdminAuthContext);
}

export { AdminAuthContext };
export type { AdminAuthContextType };
