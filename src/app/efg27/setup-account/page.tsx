"use client";

import React, { useState, Suspense } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { authService } from "@/services/auth.service";
import { Lock, Mail, CheckCircle2, AlertCircle, ArrowRight, ShieldCheck, Eye, EyeOff } from "lucide-react";
import { ADMIN_BASE_PATH } from "@/config/site-urls";

function SetupAccountForm() {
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
      setError("Account setup token is missing. Please use the exact link sent to your email.");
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
      await authService.setupAdminAccount({
        token,
        email: email.trim().toLowerCase(),
        password,
        password_confirmation: confirmPassword,
      });
      setSuccess(true);
    } catch (err: any) {
      setError(
        err?.message ||
          "Failed to activate administrator account. The token may be expired or already used. Please request a new invitation."
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="w-full max-w-md mx-auto">
      <div className="rounded-3xl border border-border/80 bg-card p-7 sm:p-9 shadow-2xl space-y-6">
        {/* Branding & Header */}
        <div className="text-center space-y-2">
          <div className="w-12 h-12 rounded-2xl bg-primary/10 border border-primary/20 text-primary flex items-center justify-center mx-auto mb-3 shadow-xs">
            <ShieldCheck size={26} />
          </div>
          <h1 className="text-xl sm:text-2xl font-display font-extrabold uppercase tracking-tight text-foreground">
            Activate Admin Account
          </h1>
          <p className="text-xs text-muted-foreground leading-relaxed">
            Establish your confidential password to complete activation of your AYAAN CLOTHING administrator account.
          </p>
        </div>

        {/* Success View */}
        {success ? (
          <div className="space-y-5 text-center animate-in fade-in zoom-in-95">
            <div className="p-4 rounded-2xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-600 dark:text-emerald-400 space-y-2">
              <CheckCircle2 size={32} className="mx-auto" />
              <h2 className="text-sm font-bold uppercase tracking-wider">Account Activated!</h2>
              <p className="text-xs leading-relaxed text-muted-foreground">
                Your credentials have been securely registered and all previous setup tokens invalidated.
              </p>
            </div>

            <Link
              href={ADMIN_BASE_PATH}
              className="w-full inline-flex items-center justify-center gap-2 py-3 px-5 rounded-2xl bg-primary text-primary-foreground text-xs font-bold uppercase tracking-wider hover:opacity-90 transition-all shadow-md cursor-pointer"
            >
              <span>Proceed to Admin Sign In</span>
              <ArrowRight size={14} />
            </Link>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            {/* Error Alert */}
            {error && (
              <div className="p-3.5 rounded-2xl bg-destructive/10 border border-destructive/20 text-destructive text-xs flex items-start gap-2.5 animate-in fade-in">
                <AlertCircle size={16} className="shrink-0 mt-0.5" />
                <span className="leading-relaxed">{error}</span>
              </div>
            )}

            {!token && (
              <div className="p-3.5 rounded-2xl bg-amber-500/10 border border-amber-500/20 text-amber-700 dark:text-amber-400 text-xs flex items-start gap-2.5">
                <AlertCircle size={16} className="shrink-0 mt-0.5" />
                <span className="leading-relaxed">
                  Missing activation token. Please open the link directly from your onboarding invitation email.
                </span>
              </div>
            )}

            {/* Email Field */}
            <div className="space-y-1.5">
              <label className="text-[10px] font-extrabold uppercase tracking-wider text-muted-foreground font-mono block">
                Administrator Email Address *
              </label>
              <div className="relative">
                <Mail size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  readOnly={Boolean(emailParam)}
                  className={`w-full pl-9 pr-3 py-2.5 rounded-xl border text-xs font-mono transition-all focus:outline-none focus:ring-1 focus:ring-foreground ${
                    emailParam
                      ? "bg-secondary/60 border-border/60 text-muted-foreground cursor-not-allowed"
                      : "bg-secondary/40 border-border/80 text-foreground"
                  }`}
                  placeholder="admin@ayaan.local"
                />
              </div>
            </div>

            {/* Password Field */}
            <div className="space-y-1.5">
              <label className="text-[10px] font-extrabold uppercase tracking-wider text-muted-foreground font-mono block">
                Choose New Password (min 8 chars) *
              </label>
              <div className="relative">
                <Lock size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
                <input
                  type={showPassword ? "text" : "password"}
                  required
                  placeholder="••••••••••••"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full pl-9 pr-10 py-2.5 bg-secondary/40 border border-border/80 rounded-xl text-xs focus:outline-none focus:ring-1 focus:ring-foreground transition-all font-mono"
                  autoComplete="new-password"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground cursor-pointer"
                  tabIndex={-1}
                >
                  {showPassword ? <EyeOff size={14} /> : <Eye size={14} />}
                </button>
              </div>
            </div>

            {/* Confirm Password Field */}
            <div className="space-y-1.5">
              <label className="text-[10px] font-extrabold uppercase tracking-wider text-muted-foreground font-mono block">
                Confirm New Password *
              </label>
              <div className="relative">
                <Lock size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
                <input
                  type={showPassword ? "text" : "password"}
                  required
                  placeholder="••••••••••••"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  className="w-full pl-9 pr-3 py-2.5 bg-secondary/40 border border-border/80 rounded-xl text-xs focus:outline-none focus:ring-1 focus:ring-foreground transition-all font-mono"
                  autoComplete="new-password"
                />
              </div>
            </div>

            {/* Security Notice */}
            <p className="text-[11px] text-muted-foreground leading-normal">
              By activating this administrator account, you acknowledge compliance with company security standards. Never share your administrative credentials.
            </p>

            {/* Submit Button */}
            <button
              type="submit"
              disabled={submitting || !token}
              className="w-full py-3 px-5 rounded-2xl bg-amber-500 text-black text-xs font-bold uppercase tracking-wider hover:opacity-90 transition-all shadow-md disabled:opacity-50 flex items-center justify-center gap-2 cursor-pointer"
            >
              {submitting ? (
                <>
                  <div className="w-4 h-4 border-2 border-black border-t-transparent rounded-full animate-spin" />
                  <span>Activating Account...</span>
                </>
              ) : (
                <>
                  <ShieldCheck size={16} />
                  <span>Complete Account Activation</span>
                </>
              )}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}

export default function SetupAccountPage() {
  return (
    <div className="min-h-screen flex items-center justify-center p-4 bg-background">
      <Suspense
        fallback={
          <div className="rounded-3xl border border-border/80 bg-card p-12 text-center text-muted-foreground">
            <div className="w-8 h-8 border-2 border-primary border-t-transparent rounded-full animate-spin mx-auto mb-3" />
            <span className="text-xs font-mono">Loading activation session...</span>
          </div>
        }
      >
        <SetupAccountForm />
      </Suspense>
    </div>
  );
}

