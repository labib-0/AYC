"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import { authService } from "@/services/auth.service";
import { securityService } from "@/services/security.service";
import HoneypotField from "@/components/common/HoneypotField";
import BrandName from "@/components/common/BrandName";
import { Mail, ArrowRight, ArrowLeft, Loader2, AlertCircle, CheckCircle2, KeyRound } from "lucide-react";

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [honeypot, setHoneypot] = useState("");
  const [formToken, setFormToken] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitted, setSubmitted] = useState(false);

  useEffect(() => {
    securityService.getFormToken("forgot-password").then(setFormToken).catch(() => {});
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!email.trim() || !email.includes("@")) {
      setError("Please enter a valid email address.");
      return;
    }

    setSubmitting(true);
    try {
      await authService.forgotPassword(email.trim().toLowerCase(), {
        formToken,
        honeypot,
      });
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

  return (
    <div className="min-h-[80vh] flex items-center justify-center px-4 py-12 bg-background">
      <div className="w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/10 rounded-2xl shadow-xl p-8 space-y-6">
        {/* Brand & Heading */}
        <div className="text-center">
          <Link href="/" className="inline-block mb-3">
            <BrandName className="text-2xl font-bold tracking-wider text-foreground" />
          </Link>
          <div className="w-12 h-12 rounded-2xl bg-amber-500/10 border border-amber-500/20 text-amber-600 dark:text-amber-400 flex items-center justify-center mx-auto my-3 shadow-2xs">
            <KeyRound size={24} />
          </div>
          <h1 className="text-2xl font-bold font-display text-slate-900 dark:text-white tracking-tight">
            Forgot Password?
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">
            Enter your email to receive secure password recovery instructions.
          </p>
        </div>

        {/* Success State */}
        {submitted ? (
          <div className="space-y-5 text-center animate-in fade-in zoom-in-95">
            <div className="p-4 rounded-2xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-600 dark:text-emerald-400 space-y-2">
              <CheckCircle2 size={32} className="mx-auto" />
              <h2 className="text-sm font-bold uppercase tracking-wider">Reset Link Dispatched</h2>
              <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                If an account exists matching <strong className="text-slate-900 dark:text-white">{email}</strong>, a secure password reset link expiring in 60 minutes has been sent. Please check your inbox.
              </p>
            </div>

            <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
              Didn&apos;t receive an email? Check your spam folder or ensure the email address matches your account.
            </p>

            <Link
              href="/login"
              className="w-full inline-flex items-center justify-center gap-2 py-3 px-5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold uppercase tracking-wider transition-all shadow-md cursor-pointer"
            >
              <ArrowLeft size={14} />
              <span>Return to Customer Sign In</span>
            </Link>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            <HoneypotField value={honeypot} onChange={setHoneypot} />

            {/* Error Alert */}
            {error && (
              <div
                role="alert"
                className="p-3.5 rounded-xl bg-red-500/10 border border-red-500/20 text-xs text-red-600 dark:text-red-400 font-medium flex items-start gap-2.5 animate-in fade-in"
              >
                <AlertCircle size={16} className="shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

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
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  disabled={submitting}
                  autoComplete="email"
                  className="w-full pl-10 pr-4 py-3 rounded-xl border border-slate-200 dark:border-white/15 bg-slate-50/50 dark:bg-white/[0.04] text-slate-900 dark:text-white text-sm focus:outline-none focus:ring-2 focus:ring-amber-500"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-3.5 px-4 bg-amber-600 hover:bg-amber-700 text-white font-bold rounded-xl text-sm uppercase tracking-wider shadow-md hover:shadow-lg transition-all flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer mt-2"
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

            <div className="pt-2 text-center text-xs text-slate-500 dark:text-slate-400">
              Remember your password?{" "}
              <Link href="/login" className="font-semibold text-amber-600 dark:text-amber-400 hover:underline">
                Sign In
              </Link>
            </div>
          </form>
        )}

        <div className="pt-4 border-t border-slate-100 dark:border-white/10 text-center text-xs text-slate-500 dark:text-slate-400">
          Need an account?{" "}
          <Link href="/signup" className="font-semibold text-amber-600 dark:text-amber-400 hover:underline">
            Create an Account
          </Link>
        </div>
      </div>
    </div>
  );
}
