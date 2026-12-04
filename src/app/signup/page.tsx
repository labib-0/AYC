"use client";

import React, { useState, useEffect, useRef, useCallback } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useAuth } from "@/lib/AuthContext";
import { Lock, Mail, User, Eye, EyeOff, AlertCircle, ArrowRight, ShieldCheck, X } from "lucide-react";
import BrandName from "@/components/common/BrandName";
import { sanitizeRedirectUrl } from "@/lib/safe-redirect";
import { securityService } from "@/services/security.service";
import HoneypotField from "@/components/common/HoneypotField";
import { setFlashToast } from "@/lib/flash-toast";
import { isAnyAdminRoutePath } from "@/config/site-urls";

export default function SignUpPage() {
  const router = useRouter();
  const { signUp, user } = useAuth();
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [honeypot, setHoneypot] = useState("");
  const [formToken, setFormToken] = useState<string | null>(null);
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [emailConflict, setEmailConflict] = useState(false);
  const [verificationSentEmail] = useState<string | null>(null);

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
    securityService.getFormToken("signup").then(setFormToken);
  }, []);

  const maskEmail = (str: string) => {
    const [local, domain] = str.split("@");
    if (!domain) return str;
    if (local.length <= 2) return `${local}***@${domain}`;
    return `${local[0]}***${local[local.length - 1]}@${domain}`;
  };

  const getRedirectUrl = (_targetUser?: any) => {
    if (typeof window !== "undefined") {
      const params = new URLSearchParams(window.location.search);
      const rawTarget =
        params.get("returnUrl") ||
        params.get("redirect") ||
        sessionStorage.getItem("ayaan_intended_destination");

      if (rawTarget) {
        sessionStorage.removeItem("ayaan_intended_destination");
        return sanitizeRedirectUrl(rawTarget, "/dashboard", false);
      }
    }
    return "/dashboard";
  };

  const isRedirectingRef = useRef(false);
  // If already logged in, redirect to intended target or dashboard
  useEffect(() => {
    if (user && !isRedirectingRef.current) {
      isRedirectingRef.current = true;
      router.push(getRedirectUrl(user));
    }
  }, [user, router]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setEmailConflict(false);

    const trimmedName = fullName.trim();
    const trimmedEmail = email.trim().toLowerCase();

    if (!trimmedName || !trimmedEmail || !password) {
      setError("Please fill in all required fields");
      return;
    }
    if (password.length < 6) {
      setError("Password must be at least 6 characters");
      return;
    }

    setLoading(true);
    const res = await signUp(trimmedEmail, password, trimmedName, {
      website_url_hp: honeypot,
      form_token: formToken || undefined,
    });
    setLoading(false);

    if (res.error) {
      // Security best practice: Never retain password input in memory or form after submission failure
      setPassword("");

      const errMsg = typeof res.error === "string" ? res.error : res.error.message || "Failed to create account. Please try again.";
      const isConflict =
        errMsg.toLowerCase().includes("cannot be used for a new registration") ||
        errMsg.toLowerCase().includes("already been taken") ||
        errMsg.toLowerCase().includes("already registered") ||
        Boolean((res as any)?.errors?.email);

      if (isConflict) {
        setEmailConflict(true);
        setError("This email cannot be used for a new registration. Try signing in to your existing account, use password recovery, or register with another email address.");
      } else {
        setEmailConflict(false);
        setError(errMsg);
      }
    } else {
      setFlashToast("success", "Welcome to Ayaan Clothing! Your account is ready.");
      router.push(getRedirectUrl(res.user));
    }
  };

  if (verificationSentEmail) {
    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4 overflow-y-auto bg-black/60 backdrop-blur-[6px] animate-in fade-in duration-200">
        <div className="fixed inset-0" onClick={handleClose} aria-hidden="true" />
        <div
          className="relative w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/10 rounded-2xl shadow-2xl p-6 sm:p-8 text-center z-10 my-auto animate-in zoom-in-95 duration-200"
          onClick={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            onClick={handleClose}
            className="absolute top-4 right-4 p-2 rounded-xl text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/10 transition-colors focus-visible:outline-none cursor-pointer"
            aria-label="Close"
          >
            <X size={20} strokeWidth={2} />
          </button>
          <div className="mb-4">
            <Link href="/" className="inline-block mb-3">
              <BrandName className="text-2xl font-bold tracking-wider text-foreground" />
            </Link>
          </div>
          <div className="w-14 h-14 bg-amber-100 dark:bg-amber-950/60 rounded-full flex items-center justify-center mx-auto mb-4 text-amber-600 dark:text-amber-400">
            <Mail size={28} />
          </div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white mb-2">Verify Your Email Address</h1>
          <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 mb-5 leading-relaxed">
            We sent a secure verification link to{" "}
            <strong className="text-slate-900 dark:text-white font-semibold">
              {maskEmail(verificationSentEmail)}
            </strong>
            . Verifying your email secures your account and ensures you receive order updates.
          </p>

          <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-white/[0.04] border border-slate-200 dark:border-white/10 text-xs text-slate-500 dark:text-slate-400 text-left mb-5 space-y-1">
            <p className="font-semibold text-slate-700 dark:text-slate-300">Quick Tips:</p>
            <p>&bull; The verification link is time-limited and valid for 60 minutes.</p>
            <p>&bull; Check your spam or junk folder if the email does not appear in your inbox.</p>
            <p>&bull; You can complete orders once signed in.</p>
          </div>

          <div className="space-y-2.5">
            <Link
              href={`/auth/verify-email?email=${encodeURIComponent(verificationSentEmail)}&pending=1`}
              className="w-full inline-block py-2.5 px-4 rounded-xl font-medium text-white bg-amber-600 hover:bg-amber-700 transition-colors shadow-md text-sm font-semibold"
            >
              Go to Verification Page
            </Link>
            <Link
              href="/login"
              className="w-full inline-block py-2 px-4 rounded-xl font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors text-xs"
            >
              Sign In to Your Account
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 overflow-y-auto bg-black/60 backdrop-blur-[6px] animate-in fade-in duration-200">
      {/* Background click dismiss */}
      <div className="fixed inset-0" onClick={handleClose} aria-hidden="true" />

      {/* Main Registration Card */}
      <div
        className="relative w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/10 rounded-2xl shadow-2xl p-6 sm:p-8 z-10 my-auto animate-in zoom-in-95 duration-200"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-labelledby="customer-register-title"
      >
        {/* Close Button (X) */}
        <button
          type="button"
          onClick={handleClose}
          className="absolute top-4 right-4 p-2 rounded-xl text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/10 transition-colors focus-visible:outline-none cursor-pointer"
          aria-label="Close"
          data-testid="customer-signup-close-btn"
        >
          <X size={20} strokeWidth={2} />
        </button>

        {/* Minimal Header: Brand Name + Create Account Heading + Subtitle */}
        <div className="text-center mb-6">
          <Link href="/" className="inline-block mb-2">
            <BrandName className="text-2xl font-bold tracking-wider text-foreground" />
          </Link>
          <h1
            id="customer-register-title"
            className="text-2xl sm:text-3xl font-bold font-display text-slate-900 dark:text-white tracking-tight"
          >
            Create Account
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-1.5 font-sans leading-relaxed">
            Join AYAAN CLOTHING to track orders, manage purchases, and enjoy fast checkout.
          </p>
        </div>

        {/* Dedicated Privacy-Conscious Registration Conflict Notification */}
        {emailConflict ? (
          <div className="mb-5 p-4 rounded-xl bg-amber-500/10 border border-amber-500/20 text-slate-900 dark:text-white space-y-3 animate-in fade-in">
            <div className="flex items-start gap-2.5">
              <AlertCircle size={20} className="text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
              <div>
                <h2 className="text-xs font-bold text-slate-900 dark:text-white">
                  This email cannot be used for a new registration.
                </h2>
                <p className="text-xs text-slate-600 dark:text-slate-300 mt-1 leading-relaxed">
                  Try signing in to your existing account, use password recovery, or register with another email address.
                </p>
                <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400 break-all mt-1">
                  {email.trim().toLowerCase()}
                </p>
              </div>
            </div>

            <div className="pt-2 border-t border-amber-500/20 grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs font-semibold">
              <Link
                href={`/login?email=${encodeURIComponent(email.trim().toLowerCase())}`}
                className="flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl bg-amber-600 hover:bg-amber-700 text-white transition-colors"
              >
                <span>Sign In</span>
                <ArrowRight size={13} />
              </Link>
              <Link
                href="/forgot-password"
                className="flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl border border-slate-200 dark:border-white/10 hover:bg-slate-100 dark:hover:bg-white/5 text-slate-700 dark:text-slate-300 transition-colors"
              >
                <span>Forgot Password</span>
              </Link>
            </div>

            <div className="text-xs pt-1 border-t border-amber-500/10 text-center">
              <button
                type="button"
                onClick={() => {
                  setEmailConflict(false);
                  setError("");
                  setEmail("");
                }}
                className="text-amber-600 dark:text-amber-400 hover:underline cursor-pointer"
              >
                Try Another Email
              </button>
            </div>
          </div>
        ) : error ? (
          <div className="mb-4 p-3.5 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/50 text-red-700 dark:text-red-300 text-xs flex items-start gap-2.5">
            <AlertCircle size={16} className="shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        ) : null}

        <form onSubmit={handleSubmit} className="space-y-3.5">
          <HoneypotField value={honeypot} onChange={setHoneypot} />
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 uppercase tracking-wider mb-1.5">
              Full Name
            </label>
            <div className="relative">
              <User size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Your Name"
                className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-200 dark:border-white/15 bg-slate-50/50 dark:bg-white/[0.04] text-slate-900 dark:text-white text-sm focus:outline-none focus:ring-2 focus:ring-amber-500 transition-colors"
              />
            </div>
          </div>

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
                onChange={(e) => {
                  setEmail(e.target.value);
                  if (emailConflict) {
                    setEmailConflict(false);
                    setError("");
                  }
                }}
                placeholder="you@example.com"
                className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-200 dark:border-white/15 bg-slate-50/50 dark:bg-white/[0.04] text-slate-900 dark:text-white text-sm focus:outline-none focus:ring-2 focus:ring-amber-500 transition-colors"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 uppercase tracking-wider mb-1.5">
              Password
            </label>
            <div className="relative">
              <Lock size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type={showPassword ? "text" : "password"}
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="At least 6 characters"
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

          <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400 py-0.5">
            <ShieldCheck size={16} className="text-emerald-500 shrink-0" />
            <span>Secure encryption &amp; privacy guarantee</span>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full py-3 px-4 bg-amber-600 hover:bg-amber-700 text-white font-bold rounded-xl text-sm uppercase tracking-wider shadow-md hover:shadow-lg transition-all flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer"
          >
            {loading ? (
              <div className="w-5 h-5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
            ) : (
              <>
                <span>Create Account</span>
                <ArrowRight size={16} />
              </>
            )}
          </button>
        </form>

        {/* Bottom Switch Link — Strictly No Admin Portal Link */}
        <div className="mt-6 pt-5 border-t border-slate-100 dark:border-white/10 text-center text-sm text-slate-500 dark:text-slate-400">
          Already have an account?{" "}
          <Link
            href={typeof window !== "undefined" && window.location.search ? `/login${window.location.search}` : "/login"}
            className="font-bold text-amber-600 dark:text-amber-400 hover:underline"
          >
            Sign In
          </Link>
        </div>
      </div>
    </div>
  );
}
