"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import Image from "next/image";
import { OFFICIAL_AYC_SITE_LOGO_PATH } from "@/lib/site-logo";
import { authService } from "@/services/auth.service";
import { securityService } from "@/services/security.service";
import { ApiError } from "@/services/api-client";
import HoneypotField from "@/components/common/HoneypotField";
import { Mail, ArrowRight, ArrowLeft, Loader2, AlertCircle, CheckCircle2, ShieldAlert } from "lucide-react";
import { ADMIN_BASE_PATH } from "@/config/site-urls";

export default function AdminForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [honeypot, setHoneypot] = useState("");
  const [formToken, setFormToken] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitted, setSubmitted] = useState(false);
  const [adminNotice, setAdminNotice] = useState<{
    type: "not_found" | "pending_activation" | "inactive";
    title: string;
    message: string;
  } | null>(null);

  useEffect(() => {
    securityService.getFormToken("forgot-password").then(setFormToken).catch(() => {});
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setAdminNotice(null);

    if (!email.trim() || !email.includes("@")) {
      setError("Please enter a valid administrator email address.");
      return;
    }

    setSubmitting(true);
    try {
      await authService.adminForgotPassword(email.trim().toLowerCase(), {
        formToken,
        honeypot,
      });
      setSubmitted(true);
    } catch (err: unknown) {
      if (err instanceof ApiError) {
        const code = (err.data as any)?.error_code;
        if (err.status === 404 || code === "ADMIN_NOT_FOUND") {
          setAdminNotice({
            type: "not_found",
            title: "Administrator Not Found",
            message: "No eligible administrator account exists with this email address. Check your email or contact the system administrator.",
          });
          return;
        }
        if (err.status === 403 && (code === "ACCOUNT_PENDING_ACTIVATION" || err.message.includes("pending activation"))) {
          setAdminNotice({
            type: "pending_activation",
            title: "Account Pending Activation",
            message: "This administrator account is pending activation. Please use the original activation invitation link sent to your email to complete setup.",
          });
          return;
        }
        if (err.status === 403 && (code === "ADMIN_INACTIVE" || err.message.includes("inactive"))) {
          setAdminNotice({
            type: "inactive",
            title: "Administrator Account Inactive",
            message: "This administrator account is inactive. Please contact the system administrator for assistance.",
          });
          return;
        }
      }
      const message =
        err instanceof Error
          ? err.message
          : "An unexpected error occurred. Please try again or contact your Super Administrator.";
      setError(message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-secondary/30 text-foreground flex flex-col justify-between p-4 sm:p-6 lg:p-8">
      {/* Top Header */}
      <div className="w-full max-w-5xl mx-auto flex items-center justify-between">
        <Link href={ADMIN_BASE_PATH} className="flex items-center gap-2.5 group">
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
          <span className="font-extrabold text-sm sm:text-base tracking-wider text-foreground uppercase font-display group-hover:text-amber-500 transition-colors">
            AYAAN CLOTHING ADMIN
          </span>
        </Link>

        <Link
          href={ADMIN_BASE_PATH}
          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full border border-border bg-card hover:bg-secondary text-foreground text-xs font-bold uppercase tracking-wider transition-colors cursor-pointer"
        >
          <ArrowLeft size={13} />
          <span>Back to Sign In</span>
        </Link>
      </div>

      {/* Main Card */}
      <div className="w-full max-w-md mx-auto my-8">
        <div className="bg-card border border-border/90 rounded-3xl p-6 sm:p-8 shadow-xl space-y-6">
          {/* Card Header */}
          <div className="text-center space-y-2">
            <div className="w-12 h-12 rounded-2xl bg-amber-500/10 border border-amber-500/20 text-amber-500 flex items-center justify-center mx-auto shadow-2xs">
              <ShieldAlert size={24} />
            </div>
            <h1 className="text-lg sm:text-xl font-bold font-display text-foreground uppercase tracking-wide">
              Admin Password Recovery
            </h1>
            <p className="text-xs text-muted-foreground max-w-xs mx-auto leading-relaxed">
              Enter your registered administrator email to receive single-use credentials recovery instructions.
            </p>
          </div>

          {/* Case A: Success State */}
          {submitted ? (
            <div className="space-y-5 text-center animate-in fade-in zoom-in-95">
              <div className="p-4 rounded-2xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-600 dark:text-emerald-400 space-y-2">
                <CheckCircle2 size={32} className="mx-auto" />
                <h2 className="text-sm font-bold uppercase tracking-wider">Recovery Link Dispatched</h2>
                <p className="text-xs leading-relaxed text-muted-foreground">
                  If an eligible administrator account exists for this email address, a secure password reset link has been sent. Please check your inbox.
                </p>
              </div>

              <div className="text-xs text-muted-foreground text-left space-y-2 p-3 bg-secondary/40 rounded-xl border border-border/60">
                <p className="font-semibold text-foreground">Security Note:</p>
                <p>• Single-use token expires in 60 minutes.</p>
                <p>• Pending administrators awaiting account activation must use their original onboarding invitation link.</p>
                <p>• Deactivated administrator accounts cannot initiate self-service recovery.</p>
              </div>

              <Link
                href={ADMIN_BASE_PATH}
                className="w-full inline-flex items-center justify-center gap-2 py-3 px-5 rounded-2xl bg-foreground text-background text-xs font-bold uppercase tracking-wider hover:opacity-90 transition-all shadow-md cursor-pointer"
              >
                <span>Return to Admin Sign In</span>
                <ArrowRight size={14} />
              </Link>
            </div>
          ) : adminNotice ? (
            /* Cases B, C, D: Admin Notice State */
            <div className="space-y-5 text-center animate-in fade-in zoom-in-95">
              <div
                className={`p-4 rounded-2xl border space-y-2 ${
                  adminNotice.type === "not_found"
                    ? "bg-amber-500/10 border-amber-500/20 text-amber-700 dark:text-amber-400"
                    : adminNotice.type === "pending_activation"
                    ? "bg-sky-500/10 border-sky-500/20 text-sky-700 dark:text-sky-400"
                    : "bg-rose-500/10 border-rose-500/20 text-rose-700 dark:text-rose-400"
                }`}
              >
                <AlertCircle size={32} className="mx-auto" />
                <h2 className="text-sm font-bold uppercase tracking-wider">{adminNotice.title}</h2>
                <p className="text-xs leading-relaxed text-muted-foreground">
                  {adminNotice.message}
                </p>
                <p className="text-[11px] font-mono text-muted-foreground break-all">
                  {email}
                </p>
              </div>

              <div className="space-y-2.5">
                <Link
                  href={ADMIN_BASE_PATH}
                  className="w-full inline-flex items-center justify-center gap-2 py-3 px-5 rounded-2xl bg-foreground text-background text-xs font-bold uppercase tracking-wider hover:opacity-90 transition-all shadow-md cursor-pointer"
                >
                  <ArrowLeft size={14} />
                  <span>Return to Admin Sign In</span>
                </Link>

                <button
                  type="button"
                  onClick={() => {
                    setAdminNotice(null);
                    setError(null);
                  }}
                  className="text-xs text-amber-600 dark:text-amber-400 hover:underline cursor-pointer pt-1"
                >
                  Try Another Administrator Email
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
                  className="p-3.5 rounded-2xl bg-red-500/10 border border-red-500/20 text-xs text-red-600 dark:text-red-400 font-medium flex items-start gap-2.5 animate-in fade-in"
                >
                  <AlertCircle size={16} className="shrink-0 mt-0.5" />
                  <span>{error}</span>
                </div>
              )}

              <div>
                <label className="text-xs font-semibold text-foreground block mb-1.5">
                  Administrator Email Address
                </label>
                <div className="relative">
                  <Mail size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="admin@ayaanclothing.com"
                    required
                    disabled={submitting}
                    autoComplete="email"
                    className="w-full pl-9.5 pr-4 py-2.5 text-xs rounded-xl border border-border bg-background text-foreground font-mono focus:outline-none focus:ring-1 focus:ring-primary outline-none"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full h-11 rounded-xl bg-foreground text-background hover:opacity-90 font-bold text-xs uppercase tracking-wider transition-all flex items-center justify-center gap-2 cursor-pointer shadow-md disabled:opacity-50 mt-2"
              >
                {submitting ? (
                  <>
                    <Loader2 size={15} className="animate-spin" />
                    <span>Processing Request...</span>
                  </>
                ) : (
                  <>
                    <span>Send Reset Instructions</span>
                    <ArrowRight size={14} />
                  </>
                )}
              </button>

              <div className="text-center pt-2">
                <Link
                  href={ADMIN_BASE_PATH}
                  className="text-xs text-muted-foreground hover:text-foreground font-medium transition-colors"
                >
                  Remember your password? Sign in
                </Link>
              </div>
            </form>
          )}
        </div>
      </div>

      {/* Footer */}
      <div className="w-full max-w-5xl mx-auto text-center text-[11px] text-muted-foreground">
        AYAAN CLOTHING ADMIN · © 2026 Internal Management System
      </div>
    </div>
  );
}
