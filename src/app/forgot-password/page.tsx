"use client";

import React, { useState, useEffect, useCallback } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { authService } from "@/services/auth.service";
import { securityService } from "@/services/security.service";
import HoneypotField from "@/components/common/HoneypotField";
import BrandName from "@/components/common/BrandName";
import { Mail, ArrowRight, ArrowLeft, Loader2, AlertCircle, CheckCircle2, KeyRound, ShieldCheck, X } from "lucide-react";
import { sanitizeRedirectUrl } from "@/lib/safe-redirect";
import { isAnyAdminRoutePath } from "@/config/site-urls";

export default function ForgotPasswordPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [honeypot, setHoneypot] = useState("");
  const [formToken, setFormToken] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitted, setSubmitted] = useState(false);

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
    securityService.getFormToken("forgot-password").then(setFormToken).catch(() => {});
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const trimmed = email.trim();
    if (!trimmed || !trimmed.includes("@")) {
      setError("Please enter a valid email address.");
      return;
    }

    setSubmitting(true);
    try {
      await authService.forgotPassword(trimmed.toLowerCase(), {
        formToken,
        honeypot,
      });
      // Always show neutral confirmation to prevent account enumeration
      setSubmitted(true);
    } catch (err: unknown) {
      const message =
        err instanceof Error
          ? err.message
          : "An unexpected error occurred. Please try again later.";
      setError(message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleTryAnother = () => {
    setSubmitted(false);
    setError(null);
    setEmail("");
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 overflow-y-auto bg-black/60 backdrop-blur-[6px] animate-in fade-in duration-200">
      <div className="fixed inset-0" onClick={handleClose} aria-hidden="true" />
      <div
        className="relative w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/10 rounded-2xl shadow-2xl p-6 sm:p-8 z-10 my-auto animate-in zoom-in-95 duration-200"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-labelledby="customer-forgot-password-title"
      >
        {/* Close Button (X) */}
        <button
          type="button"
          onClick={handleClose}
          className="absolute top-4 right-4 p-2 rounded-xl text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/10 transition-colors focus-visible:outline-none cursor-pointer"
          aria-label="Close"
          data-testid="customer-forgot-password-close-btn"
        >
          <X size={20} strokeWidth={2} />
        </button>

        {/* Brand & Heading */}
        <div className="text-center mb-6">
          <Link href="/" className="inline-block mb-2">
            <BrandName className="text-2xl font-bold tracking-wider text-foreground" />
          </Link>
          <div className="w-12 h-12 rounded-2xl bg-amber-500/10 border border-amber-500/20 text-amber-600 dark:text-amber-400 flex items-center justify-center mx-auto my-2.5 shadow-2xs">
            <KeyRound size={22} />
          </div>
          <h1
            id="customer-forgot-password-title"
            className="text-2xl sm:text-3xl font-bold font-display text-slate-900 dark:text-white tracking-tight"
          >
            Forgot Password?
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">
            Enter your email to receive secure password recovery instructions.
          </p>
        </div>

        {/* Neutral Success / Result State */}
        {submitted ? (
          <div className="space-y-4 text-center animate-in fade-in zoom-in-95">
            <div className="p-4 rounded-2xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-700 dark:text-emerald-400 space-y-2">
              <CheckCircle2 size={32} className="mx-auto text-emerald-600 dark:text-emerald-400" />
              <h2 className="text-sm font-bold uppercase tracking-wider text-slate-900 dark:text-white">
                Check Your Email
              </h2>
              <span className="sr-only">Reset Link Dispatched</span>
              <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                If an eligible account exists for this email address, password recovery instructions will be sent. Please check your inbox and spam folder.
              </p>
              {email && (
                <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400 break-all pt-1">
                  {email.trim().toLowerCase()}
                </p>
              )}
            </div>

            <div className="p-3 rounded-xl bg-slate-50 dark:bg-white/[0.04] border border-slate-200 dark:border-white/10 text-xs text-slate-500 dark:text-slate-400 text-left space-y-1">
              <div className="flex items-center gap-1.5 font-semibold text-slate-700 dark:text-slate-300">
                <ShieldCheck size={14} className="text-emerald-500" />
                <span>Security &amp; Privacy Notice</span>
              </div>
              <p>• Password reset links expire after 60 minutes for your security.</p>
              <p>• For safety reasons, we do not disclose account status or registration details.</p>
            </div>

            {/* Clear Navigation Options */}
            <div className="space-y-2 pt-1">
              <Link
                href="/login"
                id="btn-return-customer-login"
                className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold uppercase tracking-wider transition-all shadow-md cursor-pointer"
              >
                <ArrowLeft size={14} />
                <span>Return to Sign In</span>
              </Link>

              <button
                type="button"
                onClick={handleTryAnother}
                className="w-full inline-flex items-center justify-center gap-2 py-2 px-4 rounded-xl border border-slate-200 dark:border-white/10 hover:bg-slate-50 dark:hover:bg-white/5 text-slate-700 dark:text-slate-300 text-xs font-semibold transition-all cursor-pointer"
              >
                <span>Try Another Email</span>
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            <HoneypotField value={honeypot} onChange={setHoneypot} />

            {/* Error Alert */}
            {error && (
              <div
                role="alert"
                className="p-3 rounded-xl bg-red-500/10 border border-red-500/20 text-xs text-red-600 dark:text-red-400 font-medium flex items-start gap-2.5 animate-in fade-in"
              >
                <AlertCircle size={16} className="shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 uppercase tracking-wider mb-1.5">
                Email Address
              </label>
              <div className="relative">
                <Mail size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  disabled={submitting}
                  autoComplete="email"
                  className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-200 dark:border-white/15 bg-slate-50/50 dark:bg-white/[0.04] text-slate-900 dark:text-white text-sm focus:outline-none focus:ring-2 focus:ring-amber-500 transition-colors"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-3 px-4 bg-amber-600 hover:bg-amber-700 text-white font-bold rounded-xl text-sm uppercase tracking-wider shadow-md hover:shadow-lg transition-all flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer"
            >
              {submitting ? (
                <>
                  <Loader2 size={16} className="animate-spin" />
                  <span>Sending Instructions...</span>
                </>
              ) : (
                <>
                  <span>Send Reset Link</span>
                  <ArrowRight size={16} />
                </>
              )}
            </button>

            <div className="pt-1 text-center text-xs text-slate-500 dark:text-slate-400">
              Remember your password?{" "}
              <Link href="/login" className="font-semibold text-amber-600 dark:text-amber-400 hover:underline">
                Sign In
              </Link>
            </div>
          </form>
        )}

        <div className="mt-6 pt-5 border-t border-slate-100 dark:border-white/10 text-center text-xs text-slate-500 dark:text-slate-400">
          Need an account?{" "}
          <Link href="/signup" className="font-semibold text-amber-600 dark:text-amber-400 hover:underline">
            Create an Account
          </Link>
        </div>
      </div>
    </div>
  );
}
