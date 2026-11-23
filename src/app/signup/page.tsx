"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useAuth } from "@/lib/AuthContext";
import { Lock, Mail, User, Eye, EyeOff, AlertCircle, ArrowRight, ShieldCheck, Phone } from "lucide-react";
import BrandName from "@/components/common/BrandName";
import { sanitizeRedirectUrl } from "@/lib/safe-redirect";
import { securityService } from "@/services/security.service";
import HoneypotField from "@/components/common/HoneypotField";

export default function SignUpPage() {
  const router = useRouter();
  const { signUp, user } = useAuth();
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [phone, setPhone] = useState("");
  const [honeypot, setHoneypot] = useState("");
  const [formToken, setFormToken] = useState<string | null>(null);
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [emailConflict, setEmailConflict] = useState(false);
  const [verificationSentEmail, setVerificationSentEmail] = useState<string | null>(null);

  React.useEffect(() => {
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

  const isRedirectingRef = React.useRef(false);
  // If already logged in, redirect to intended target or dashboard
  React.useEffect(() => {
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
      phone: phone ? phone.trim() : undefined,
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
    } else if ((res as any)?.requires_verification) {
      const registeredEmail = (res as any)?.email || trimmedEmail;
      const targetReturn = getRedirectUrl(res.user);
      router.push(`/auth/verify-email?email=${encodeURIComponent(registeredEmail)}&pending=1&returnUrl=${encodeURIComponent(targetReturn)}`);
    } else {
      router.push(getRedirectUrl(res.user));
    }
  };

  if (verificationSentEmail) {
    return (
      <div className="min-h-[80vh] flex items-center justify-center px-4 py-12">
        <div className="w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/10 rounded-2xl shadow-xl p-8 text-center">
          <div className="mb-6">
            <Link href="/" className="inline-block mb-3">
              <BrandName className="text-2xl font-bold tracking-wider text-foreground" />
            </Link>
          </div>
          <div className="w-16 h-16 bg-amber-100 dark:bg-amber-950/60 rounded-full flex items-center justify-center mx-auto mb-4 text-amber-600 dark:text-amber-400">
            <Mail size={32} />
          </div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white mb-2">Verify Your Email Address</h1>
          <p className="text-sm text-slate-600 dark:text-slate-300 mb-6 leading-relaxed">
            We sent a secure verification link to{" "}
            <strong className="text-slate-900 dark:text-white font-semibold">
              {maskEmail(verificationSentEmail)}
            </strong>
            . Verifying your email secures your account and ensures you receive order updates.
          </p>

          <div className="p-4 rounded-xl bg-slate-50 dark:bg-white/[0.04] border border-slate-200 dark:border-white/10 text-xs text-slate-500 dark:text-slate-400 text-left mb-6 space-y-1.5">
            <p className="font-semibold text-slate-700 dark:text-slate-300">Quick Tips:</p>
            <p>&bull; The verification link is time-limited and valid for 60 minutes.</p>
            <p>&bull; Be sure to check your spam or junk folder if the email does not appear in your inbox.</p>
            <p>&bull; You can sign in and complete orders even while email verification is pending.</p>
          </div>

          <div className="space-y-3">
            <Link
              href={`/auth/verify-email?email=${encodeURIComponent(verificationSentEmail)}&pending=1`}
              className="w-full inline-block py-3 px-4 rounded-xl font-medium text-white bg-amber-600 hover:bg-amber-700 transition-colors shadow-md text-sm font-semibold"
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
    <div className="min-h-[80vh] flex items-center justify-center px-4 py-12">
      <div className="w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/10 rounded-2xl shadow-xl p-8">
        <div className="text-center mb-8">
          <Link href="/" className="inline-block mb-3">
            <BrandName className="text-2xl font-bold tracking-wider text-foreground" />
          </Link>
          <h1 className="text-2xl sm:text-3xl font-bold font-display text-slate-900 dark:text-white tracking-tight">
            Create Account
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1.5 font-sans">
            Join AYAAN CLOTHING to track orders, manage purchases, and enjoy fast checkout.
          </p>
        </div>

        {/* Dedicated Privacy-Conscious Registration Conflict Notification */}
        {emailConflict ? (
          <div className="mb-6 p-5 rounded-2xl bg-amber-500/10 border border-amber-500/20 text-slate-900 dark:text-white space-y-3 animate-in fade-in">
            <div className="flex items-start gap-3">
              <AlertCircle size={22} className="text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
              <div>
                <h2 className="text-sm font-bold text-slate-900 dark:text-white">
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
                <span>Customer Sign In</span>
                <ArrowRight size={13} />
              </Link>
              <Link
                href="/forgot-password"
                className="flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl border border-slate-200 dark:border-white/10 hover:bg-slate-100 dark:hover:bg-white/5 text-slate-700 dark:text-slate-300 transition-colors"
              >
                <span>Forgot Password</span>
              </Link>
            </div>

            <div className="flex items-center justify-between text-xs pt-1 border-t border-amber-500/10">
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
              <Link
                href="/ayc"
                className="text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:underline"
              >
                Admin Sign In
              </Link>
            </div>
          </div>
        ) : error ? (
          <div className="mb-6 p-4 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/50 text-red-700 dark:text-red-300 text-sm flex items-start gap-2.5">
            <AlertCircle size={18} className="shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        ) : null}

        <form onSubmit={handleSubmit} className="space-y-4">
          <HoneypotField value={honeypot} onChange={setHoneypot} />
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 uppercase tracking-wider mb-2">
              Full Name
            </label>
            <div className="relative">
              <User size={18} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Your Name"
                className="w-full pl-10 pr-4 py-3 rounded-xl border border-slate-200 dark:border-white/15 bg-slate-50/50 dark:bg-white/[0.04] text-slate-900 dark:text-white text-sm focus:outline-none focus:ring-2 focus:ring-amber-500"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 uppercase tracking-wider mb-2">
              Email Address
            </label>
            <div className="relative">
              <Mail size={18} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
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
                className="w-full pl-10 pr-4 py-3 rounded-xl border border-slate-200 dark:border-white/15 bg-slate-50/50 dark:bg-white/[0.04] text-slate-900 dark:text-white text-sm focus:outline-none focus:ring-2 focus:ring-amber-500"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 uppercase tracking-wider mb-2">
              Password
            </label>
            <div className="relative">
              <Lock size={18} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type={showPassword ? "text" : "password"}
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="At least 6 characters"
                className="w-full pl-10 pr-11 py-3 rounded-xl border border-slate-200 dark:border-white/15 bg-slate-50/50 dark:bg-white/[0.04] text-slate-900 dark:text-white text-sm focus:outline-none focus:ring-2 focus:ring-amber-500"
              />
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-white"
              >
                {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
              </button>
            </div>
          </div>

          <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400 py-1">
            <ShieldCheck size={16} className="text-emerald-500 shrink-0" />
            <span>Secure encryption &amp; privacy guarantee</span>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full py-3.5 px-4 bg-amber-600 hover:bg-amber-700 text-white font-bold rounded-xl text-sm uppercase tracking-wider shadow-md hover:shadow-lg transition-all flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer"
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

        <div className="mt-8 pt-6 border-t border-slate-100 dark:border-white/10 text-center text-sm text-slate-500 dark:text-slate-400 space-y-2">
          <div>
            Already have an account?{" "}
            <Link
              href={typeof window !== "undefined" && window.location.search ? `/login${window.location.search}` : "/login"}
              className="font-bold text-amber-600 dark:text-amber-400 hover:underline"
            >
              Sign In
            </Link>
          </div>
          <div className="text-xs">
            Administrator?{" "}
            <Link href="/ayc" className="font-semibold text-slate-600 dark:text-slate-300 hover:underline">
              Admin Portal
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
