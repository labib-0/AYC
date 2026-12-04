"use client";

import React, { useState, useEffect, useRef, useCallback } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useAuth } from "@/lib/AuthContext";
import { apiClient } from "@/services/api-client";
import { Lock, Mail, Eye, EyeOff, AlertCircle, ArrowRight, X } from "lucide-react";
import BrandName from "@/components/common/BrandName";
import { sanitizeRedirectUrl } from "@/lib/safe-redirect";
import { setFlashToast } from "@/lib/flash-toast";
import { isAnyAdminRoutePath } from "@/config/site-urls";

export default function LoginPage() {
  const router = useRouter();
  const { signIn, user } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [error, setError] = useState("");
  const [sessionNotice, setSessionNotice] = useState<string | null>(null);

  const handleClose = useCallback(() => {
    if (typeof window !== "undefined") {
      sessionStorage.removeItem("ayaan_intended_destination");
      sessionStorage.removeItem("ayaan_login_notice");
      sessionStorage.removeItem("ayaan_session_expired_message");
      sessionStorage.removeItem("ayaan_logged_out");

      const params = new URLSearchParams(window.location.search);
      const rawTarget = params.get("returnUrl") || params.get("redirect");
      if (rawTarget) {
        let safe = sanitizeRedirectUrl(rawTarget, "/", false);
        // Do NOT redirect unauthenticated users back to protected routes (like /dashboard, admin routes, /login, /signup)
        // because that will trigger the auth guard and bounce straight back to /login!
        if (
          !safe.startsWith("/dashboard") &&
          !isAnyAdminRoutePath(safe) &&
          safe !== "/login" &&
          safe !== "/signup"
        ) {
          if (safe.includes("openCheckout=true")) {
            safe = safe.replace(/[?&]openCheckout=true/, "").replace(/\?$/, "");
            if (safe === "") safe = "/cart";
          }
          router.replace(safe);
          return;
        }
      }
    }
    // Always navigate to a safe public page (homepage) and replace URL to clear stale login params
    router.replace("/");
  }, [router]);

  // Lock body scroll and register Escape key listener while overlay is active
  useEffect(() => {
    document.body.style.overflow = "hidden";
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        handleClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.body.style.overflow = "";
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [handleClose]);

  useEffect(() => {
    if (typeof window !== "undefined") {
      const params = new URLSearchParams(window.location.search);
      const urlEmail = params.get("email");
      if (urlEmail) {
        setEmail(urlEmail.trim());
      }
      const urlError = params.get("error");
      if (urlError) {
        setError(urlError);
        setSessionNotice(null);
        sessionStorage.removeItem("ayaan_login_notice");
      } else {
        const urlNotice = params.get("notice");
        if (urlNotice) {
          setSessionNotice(urlNotice);
        } else {
          const storedNotice = sessionStorage.getItem("ayaan_login_notice");
          if (storedNotice) {
            setSessionNotice(storedNotice);
            sessionStorage.removeItem("ayaan_login_notice");
          } else {
            const msg = sessionStorage.getItem("ayaan_session_expired_message");
            if (msg) {
              setSessionNotice(msg);
              sessionStorage.removeItem("ayaan_session_expired_message");
            }
          }
        }
      }
    }
  }, []);

  const getRedirectUrl = useCallback(
    (targetUser?: unknown) => {
      const u = (targetUser as { role?: string } | undefined) || user;
      if (u && u.role !== "customer") {
        return "/login";
      }

      if (typeof window !== "undefined") {
        const params = new URLSearchParams(window.location.search);
        const rawTarget =
          params.get("returnUrl") ||
          params.get("redirect") ||
          sessionStorage.getItem("ayaan_intended_destination");

        if (rawTarget) {
          sessionStorage.removeItem("ayaan_intended_destination");
          const safe = sanitizeRedirectUrl(rawTarget, "/dashboard", false);
          return safe;
        }
      }
      return "/dashboard";
    },
    [user]
  );

  const isRedirectingRef = useRef(false);
  // If already logged in as customer, redirect to target or customer dashboard
  useEffect(() => {
    if (user && user.role === "customer" && !isRedirectingRef.current) {
      isRedirectingRef.current = true;
      router.push(getRedirectUrl(user));
    }
  }, [user, router, getRedirectUrl]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    if (!email || !password) {
      setError("Please fill in all fields");
      return;
    }

    setLoading(true);
    const res = await signIn(email.trim(), password);
    setLoading(false);

    if (res.error) {
      const errMsg = typeof res.error === "string" ? res.error : res.error.message || "These credentials cannot be used for customer login.";
      setError(errMsg);
    } else if (res.user && res.user.role === "customer") {
      setFlashToast("success", "Login successful. Welcome back!");
      router.push(getRedirectUrl(res.user));
    } else {
      setError("These credentials cannot be used for customer login.");
    }
  };

  const handleGoogleSignIn = () => {
    setError("");
    setSessionNotice(null);
    setGoogleLoading(true);
    if (typeof window !== "undefined") {
      sessionStorage.removeItem("ayaan_login_notice");
      sessionStorage.removeItem("ayaan_session_expired_message");
    }
    let target = getRedirectUrl();
    if (isAnyAdminRoutePath(target)) {
      target = "/dashboard";
    }
    const apiBase = apiClient.getBaseUrl();
    const targetUrl = new URL(
      `${apiBase}/auth/google/redirect?redirect=${encodeURIComponent(target)}`,
      window.location.origin
    ).toString();
    window.location.assign(targetUrl);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 overflow-y-auto bg-black/60 backdrop-blur-[6px] animate-in fade-in duration-200">
      {/* Background click dismiss */}
      <div className="fixed inset-0" onClick={handleClose} aria-hidden="true" />

      {/* Main Login Card */}
      <div
        className="relative w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/10 rounded-2xl shadow-2xl p-6 sm:p-8 z-10 my-auto animate-in zoom-in-95 duration-200"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-labelledby="customer-login-title"
      >
        {/* Close Button (X) */}
        <button
          type="button"
          onClick={handleClose}
          className="absolute top-4 right-4 p-2 rounded-xl text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/10 transition-colors focus-visible:outline-none cursor-pointer"
          aria-label="Close"
          data-testid="customer-login-close-btn"
        >
          <X size={20} strokeWidth={2} />
        </button>

        {/* Minimal Header: Brand Name + Simple Login Heading */}
        <div className="text-center mb-6">
          <Link href="/" className="inline-block mb-2">
            <BrandName className="text-2xl font-bold tracking-wider text-foreground" />
          </Link>
          <h1
            id="customer-login-title"
            className="text-2xl sm:text-3xl font-bold font-display text-slate-900 dark:text-white tracking-tight"
          >
            Login
          </h1>
        </div>

        {/* Continue with Google */}
        <button
          type="button"
          id="customer-google-signin-btn"
          onClick={handleGoogleSignIn}
          disabled={googleLoading || loading}
          className="w-full flex items-center justify-center gap-3 py-3 px-4 rounded-xl border border-slate-200 dark:border-white/15 bg-white dark:bg-slate-800/80 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-800 dark:text-white font-semibold text-sm transition-all shadow-xs hover:shadow active:scale-[0.99] disabled:opacity-50 cursor-pointer"
        >
          {googleLoading ? (
            <div className="w-5 h-5 border-2 border-slate-400 border-t-amber-600 rounded-full animate-spin" />
          ) : (
            <svg className="w-5 h-5" viewBox="0 0 24 24" aria-hidden="true">
              <path
                fill="#4285F4"
                d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
              />
              <path
                fill="#34A853"
                d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
              />
              <path
                fill="#FBBC05"
                d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"
              />
              <path
                fill="#EA4335"
                d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"
              />
            </svg>
          )}
          <span>{googleLoading ? "Connecting to Google..." : "Continue with Google"}</span>
        </button>

        {/* Minimal Divider with 'Or' */}
        <div className="relative my-5">
          <div className="absolute inset-0 flex items-center">
            <div className="w-full border-t border-slate-200 dark:border-white/10" />
          </div>
          <div className="relative flex justify-center text-xs uppercase">
            <span className="bg-white dark:bg-slate-900 px-3 text-slate-400 font-medium tracking-wider">
              Or
            </span>
          </div>
        </div>

        {sessionNotice && (
          <div className="mb-4 p-3.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900/50 text-amber-800 dark:text-amber-200 text-xs flex items-start gap-2.5">
            <AlertCircle size={16} className="shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
            <span>{sessionNotice}</span>
          </div>
        )}

        {error && (
          <div className="mb-4 p-3.5 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/50 text-red-700 dark:text-red-300 text-xs flex items-start gap-2.5">
            <AlertCircle size={16} className="shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 uppercase tracking-wider mb-1.5">
              Email or phone number
            </label>
            <div className="relative">
              <Mail size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="Enter email or phone number"
                className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-200 dark:border-white/15 bg-slate-50/50 dark:bg-white/[0.04] text-slate-900 dark:text-white text-sm focus:outline-none focus:ring-2 focus:ring-amber-500 transition-colors"
              />
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 uppercase tracking-wider">
                Password
              </label>
              <Link
                href={typeof window !== "undefined" && window.location.search ? `/forgot-password${window.location.search}` : "/forgot-password"}
                id="link-customer-forgot-password"
                className="text-xs font-semibold text-amber-600 dark:text-amber-400 hover:text-amber-700 dark:hover:text-amber-300 transition-colors cursor-pointer"
              >
                Forgot Password?
              </Link>
            </div>
            <div className="relative">
              <Lock size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type={showPassword ? "text" : "password"}
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter password"
                className="w-full pl-10 pr-11 py-2.5 rounded-xl border border-slate-200 dark:border-white/15 bg-slate-50/50 dark:bg-white/[0.04] text-slate-900 dark:text-white text-sm focus:outline-none focus:ring-2 focus:ring-amber-500 transition-colors"
              />
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-white cursor-pointer"
                aria-label={showPassword ? "Hide password" : "Show password"}
              >
                {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
              </button>
            </div>
          </div>

          <button
            type="submit"
            disabled={loading || googleLoading}
            className="w-full py-3 px-4 bg-amber-600 hover:bg-amber-700 text-white font-bold rounded-xl text-sm uppercase tracking-wider shadow-md hover:shadow-lg transition-all flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer"
          >
            {loading ? (
              <div className="w-5 h-5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
            ) : (
              <>
                <span>Sign In</span>
                <ArrowRight size={16} />
              </>
            )}
          </button>
        </form>

        {/* Bottom Switch Link */}
        <div className="mt-6 pt-5 border-t border-slate-100 dark:border-white/10 text-center text-sm text-slate-500 dark:text-slate-400">
          Don&apos;t have an account?{" "}
          <Link
            href={typeof window !== "undefined" && window.location.search ? `/signup${window.location.search}` : "/signup"}
            className="font-bold text-amber-600 dark:text-amber-400 hover:underline"
          >
            Create Account
          </Link>
        </div>
      </div>
    </div>
  );
}
