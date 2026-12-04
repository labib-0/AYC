"use client";

import React, { useState, useCallback } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import Image from "next/image";
import { OFFICIAL_AYC_SITE_LOGO_PATH } from "@/lib/site-logo";
import { 
  Lock, 
  Mail, 
  ArrowRight, 
  Store, 
  Loader2, 
  AlertCircle,
  KeyRound
} from "lucide-react";
import { useAdminAuth } from "@/lib/AdminAuthContext";
import {
  ADMIN_BASE_PATH,
  RETIRED_ADMIN_BASE_PATHS,
  adminRoute,
  getCustomerAppUrl,
} from "@/config/site-urls";
import { securityService } from "@/services/security.service";
import HoneypotField from "@/components/common/HoneypotField";
import { setFlashToast } from "@/lib/flash-toast";

export default function AdminLoginPage() {
  const router = useRouter();
  const { signInAdmin, isAdmin, isSalesManagerOnly } = useAdminAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [honeypot, setHoneypot] = useState("");
  const [formToken, setFormToken] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const storefrontUrl = getCustomerAppUrl();

  React.useEffect(() => {
    securityService.getFormToken("admin-login").then(setFormToken);
  }, []);

  const getRedirectTarget = useCallback(() => {
    if (isSalesManagerOnly) {
      return adminRoute("/coupon-sales");
    }
    if (typeof window !== "undefined") {
      const params = new URLSearchParams(window.location.search);
      let target = params.get("redirect");
      if (target && target.startsWith("/")) {
        for (const retired of RETIRED_ADMIN_BASE_PATHS) {
          if (target === retired || target === `${retired}/login`) {
            return adminRoute("/dashboard");
          }
          if (target.startsWith(`${retired}/`)) {
            target = `${ADMIN_BASE_PATH}${target.slice(retired.length)}`;
            break;
          }
        }
        if (target === ADMIN_BASE_PATH || target === adminRoute("/login")) {
          return adminRoute("/dashboard");
        }
        return target;
      }
    }
    return adminRoute("/dashboard");
  }, [isSalesManagerOnly]);

  // If already authenticated as admin, redirect to intended target or Admin Dashboard
  React.useEffect(() => {
    if (isAdmin) {
      router.push(getRedirectTarget());
    }
  }, [isAdmin, router, getRedirectTarget]);

  const handleAdminLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setLoading(true);

    try {
      const res = await signInAdmin(email, password, honeypot, formToken || undefined);
      if (res?.error) {
        setError(res.error);
      } else if (res?.user) {
        setFlashToast("success", "Login successful. Welcome back!");
        router.push(getRedirectTarget());
      } else {
        setError("Failed to authenticate administrator.");
      }
    } catch (err: any) {
      setError(err?.message || "Failed to authenticate administrator.");
    } finally {
      setLoading(false);
      securityService.getFormToken("admin-login").then(setFormToken).catch(() => {});
    }
  };

  return (
    <div className="min-h-screen bg-secondary/30 text-foreground flex flex-col justify-between p-4 sm:p-6 lg:p-8">
      {/* Top Bar */}
      <div className="w-full max-w-5xl mx-auto flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <div className="relative w-8 h-8 sm:w-8.5 sm:h-8.5 shrink-0 flex items-center justify-center">
            <Image
              src={OFFICIAL_AYC_SITE_LOGO_PATH}
              alt="Ayaan Clothing"
              width={34}
              height={34}
              priority
              className="w-full h-full object-contain pointer-events-none drop-shadow-2xs"
            />
          </div>
          <span className="font-extrabold text-sm sm:text-base tracking-wider text-foreground uppercase font-display">
            AYAAN CLOTHING ADMIN
          </span>
        </div>

        <a
          href={storefrontUrl}
          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full border border-border bg-card hover:bg-secondary text-foreground text-xs font-bold uppercase tracking-wider transition-colors cursor-pointer"
        >
          <Store size={13} />
          <span>Customer Store</span>
        </a>
      </div>

      {/* Main Login Card */}
      <div className="w-full max-w-md mx-auto my-8">
        <div className="bg-card border border-border/90 rounded-3xl p-6 sm:p-8 shadow-xl space-y-6">
          {/* Card Header */}
          <div className="text-center space-y-2">
            <div className="w-12 h-12 rounded-2xl bg-primary/10 text-primary flex items-center justify-center mx-auto shadow-2xs">
              <KeyRound size={24} />
            </div>
            <h1 className="text-lg sm:text-xl font-bold font-display text-foreground uppercase tracking-wide">
              Admin Portal Access
            </h1>
            <p className="text-xs text-muted-foreground max-w-xs mx-auto leading-relaxed">
              Wholesale catalog management, inventory control, and export orders.
            </p>
          </div>

          {/* Error Banner */}
          {error && (
            <div className="p-3.5 rounded-2xl bg-red-500/10 border border-red-500/20 text-xs text-red-600 dark:text-red-400 font-medium flex items-start gap-2.5 animate-in fade-in">
              <AlertCircle size={16} className="shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {/* Login Form */}
          <form onSubmit={handleAdminLogin} className="space-y-4">
            <HoneypotField value={honeypot} onChange={setHoneypot} />
            <div>
              <label className="text-xs font-semibold text-foreground block mb-1.5">
                Admin Email
              </label>
              <div className="relative">
                <Mail size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="admin@ayaanclothing.com"
                  required
                  disabled={loading}
                  className="w-full pl-9.5 pr-4 py-2.5 text-xs rounded-xl border border-border bg-background text-foreground font-mono focus:outline-none focus:ring-1 focus:ring-primary outline-none"
                />
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="text-xs font-semibold text-foreground block">
                  Password
                </label>
                <Link
                  href={adminRoute("/forgot-password")}
                  id="link-admin-forgot-password"
                  className="text-[11px] font-semibold text-amber-500 hover:text-amber-400 dark:hover:text-amber-300 transition-colors cursor-pointer"
                >
                  Forgot Password?
                </Link>
              </div>
              <div className="relative">
                <Lock size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
                <input
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  required
                  disabled={loading}
                  className="w-full pl-9.5 pr-4 py-2.5 text-xs rounded-xl border border-border bg-background text-foreground font-mono focus:outline-none focus:ring-1 focus:ring-primary outline-none"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full h-11 rounded-xl bg-foreground text-background hover:opacity-90 font-bold text-xs uppercase tracking-wider transition-all flex items-center justify-center gap-2 cursor-pointer shadow-md disabled:opacity-50 mt-2"
            >
              {loading ? (
                <>
                  <Loader2 size={15} className="animate-spin" />
                  <span>Authenticating...</span>
                </>
              ) : (
                <>
                  <span>Sign In to Admin Workspace</span>
                  <ArrowRight size={14} />
                </>
              )}
            </button>
          </form>
        </div>
      </div>

      {/* Footer */}
      <div className="w-full max-w-5xl mx-auto text-center text-[11px] text-muted-foreground">
        AYAAN CLOTHING ADMIN · © 2026 Internal Management System
      </div>
    </div>
  );
}
