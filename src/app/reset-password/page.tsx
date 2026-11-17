"use client";

import React, { useState, Suspense } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { authService } from "@/services/auth.service";
import BrandName from "@/components/common/BrandName";
import { Lock, Mail, CheckCircle2, AlertCircle, ArrowRight, ShieldCheck, Eye, EyeOff, KeyRound } from "lucide-react";

function CustomerResetPasswordForm() {
  const searchParams = useSearchParams();
  const token = searchParams.get("token") || "";
  const emailParam = searchParams.get("email") || "";

  const [email, setEmail] = useState(emailParam);
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!token) {
      setError("Password reset token is missing. Please open the link directly from your reset email.");
      return;
    }

    if (!email.trim() || !email.includes("@")) {
      setError("A valid email address is required.");
      return;
    }

    if (password.length < 8) {
      setError("Password must be at least 8 characters long.");
      return;
    }

    if (password !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }

    setSubmitting(true);
    try {
      await authService.resetPassword({
        token,
        email: email.trim().toLowerCase(),
        password,
        password_confirmation: confirmPassword,
      });
      setSuccess(true);
    } catch (err: unknown) {
      const message =
        err instanceof Error
          ? err.message
          : "Failed to reset password. The token may be expired or already used. Please request a new password reset link.";
      setError(message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="w-full max-w-md mx-auto">
      <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-slate-900 p-8 shadow-xl space-y-6">
        {/* Brand & Header */}
        <div className="text-center space-y-2">
          <Link href="/" className="inline-block mb-1">
            <BrandName className="text-2xl font-bold tracking-wider text-foreground" />
          </Link>
          <div className="w-12 h-12 rounded-2xl bg-amber-500/10 border border-amber-500/20 text-amber-600 dark:text-amber-400 flex items-center justify-center mx-auto my-2 shadow-2xs">
            <KeyRound size={24} />
          </div>
          <h1 className="text-2xl font-bold font-display text-slate-900 dark:text-white tracking-tight">
            Reset Password
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
            Choose a strong, secure new password for your wholesale customer account.
          </p>
        </div>

        {/* Success State */}
        {success ? (
          <div className="space-y-5 text-center animate-in fade-in zoom-in-95">
            <div className="p-4 rounded-2xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-600 dark:text-emerald-400 space-y-2">
              <CheckCircle2 size={32} className="mx-auto" />
              <h2 className="text-sm font-bold uppercase tracking-wider">Password Reset Complete!</h2>
              <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                Your password has been successfully updated and all previous sessions have been invalidated. You may now sign in with your new credentials.
              </p>
            </div>

            <Link
              href="/login"
              className="w-full inline-flex items-center justify-center gap-2 py-3 px-5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold uppercase tracking-wider transition-all shadow-md cursor-pointer"
            >
              <span>Proceed to Sign In</span>
              <ArrowRight size={14} />
            </Link>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            {/* Error Alert */}
            {error && (
              <div
                role="alert"
                className="p-3.5 rounded-xl bg-red-500/10 border border-red-500/20 text-xs text-red-600 dark:text-red-400 font-medium flex items-start gap-2.5 animate-in fade-in"
              >
                <AlertCircle size={16} className="shrink-0 mt-0.5" />
                <span className="leading-relaxed">{error}</span>
              </div>
            )}

            {!token && (
              <div className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/20 text-amber-700 dark:text-amber-400 text-xs flex items-start gap-2.5">
                <AlertCircle size={16} className="shrink-0 mt-0.5" />
                <span className="leading-relaxed">
                  Missing reset token. Please open the link directly from your reset email or{" "}
                  <Link href="/forgot-password" className="font-bold underline">
                    request a new link
                  </Link>.
                </span>
              </div>
            )}

            {/* Email Field */}
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 uppercase tracking-wider block">
                Account Email Address
              </label>
              <div className="relative">
                <Mail size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  readOnly={Boolean(emailParam)}
                  className={`w-full pl-10 pr-3 py-2.5 rounded-xl border text-xs font-mono transition-all focus:outline-none focus:ring-1 focus:ring-amber-500 ${
                    emailParam
                      ? "bg-slate-100 dark:bg-white/5 border-slate-200 dark:border-white/10 text-slate-500 cursor-not-allowed"
                      : "bg-slate-50/50 dark:bg-white/[0.04] border-slate-200 dark:border-white/15 text-slate-900 dark:text-white"
                  }`}
                  placeholder="you@example.com"
                />
              </div>
            </div>

            {/* Password Field */}
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 uppercase tracking-wider block">
                New Password (min 8 chars) *
              </label>
              <div className="relative">
                <Lock size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  type={showPassword ? "text" : "password"}
                  required
                  placeholder="••••••••••••"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full pl-10 pr-10 py-2.5 bg-slate-50/50 dark:bg-white/[0.04] border border-slate-200 dark:border-white/15 rounded-xl text-xs focus:outline-none focus:ring-1 focus:ring-amber-500 transition-all font-mono text-slate-900 dark:text-white"
                  autoComplete="new-password"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-white cursor-pointer"
                  tabIndex={-1}
                >
                  {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
            </div>

            {/* Confirm Password Field */}
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 uppercase tracking-wider block">
                Confirm New Password *
              </label>
              <div className="relative">
                <Lock size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  type={showPassword ? "text" : "password"}
                  required
                  placeholder="••••••••••••"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  className="w-full pl-10 pr-3 py-2.5 bg-slate-50/50 dark:bg-white/[0.04] border border-slate-200 dark:border-white/15 rounded-xl text-xs focus:outline-none focus:ring-1 focus:ring-amber-500 transition-all font-mono text-slate-900 dark:text-white"
                  autoComplete="new-password"
                />
              </div>
            </div>

            <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-normal">
              Password must be at least 8 characters long. Avoid using common phrases or passwords from other accounts.
            </p>

            {/* Submit Button */}
            <button
              type="submit"
              disabled={submitting || !token}
              className="w-full py-3.5 px-4 bg-amber-600 hover:bg-amber-700 text-white font-bold rounded-xl text-xs uppercase tracking-wider shadow-md hover:shadow-lg transition-all flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer"
            >
              {submitting ? (
                <>
                  <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                  <span>Updating Password...</span>
                </>
              ) : (
                <>
                  <ShieldCheck size={16} />
                  <span>Reset Password</span>
                </>
              )}
            </button>

            <div className="pt-2 text-center text-xs text-slate-500 dark:text-slate-400">
              <Link href="/login" className="hover:underline">
                Back to Sign In
              </Link>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}

export default function CustomerResetPasswordPage() {
  return (
    <div className="min-h-[80vh] flex items-center justify-center p-4 bg-background">
      <Suspense
        fallback={
          <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-slate-900 p-12 text-center text-slate-500">
            <div className="w-8 h-8 border-2 border-amber-600 border-t-transparent rounded-full animate-spin mx-auto mb-3" />
            <span className="text-xs font-mono">Loading password reset session...</span>
          </div>
        }
      >
        <CustomerResetPasswordForm />
      </Suspense>
    </div>
  );
}
