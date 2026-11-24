"use client";

import React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ShieldCheck,
  Lock,
  UserPlus,
  ArrowRight,
  X,
  ArrowLeft,
  CheckCircle2,
  FileText,
  MapPin,
  Tag,
  KeyRound,
} from "lucide-react";
import { formatPrice } from "@/lib/formatters";

interface CheckoutAuthGateModalProps {
  isOpen: boolean;
  onClose: () => void;
  onNavigateToAuth?: (targetRoute: "/login" | "/signup" | "/forgot-password") => void;
  consigneeName?: string;
  consigneeDestination?: string;
  totalUnits?: number;
  subtotal: number;
  total: number;
  couponCode?: string | null;
  discountAmount?: number;
}

export default function CheckoutAuthGateModal({
  isOpen,
  onClose,
  onNavigateToAuth,
  consigneeName,
  consigneeDestination,
  totalUnits,
  subtotal,
  total,
  couponCode,
  discountAmount,
}: CheckoutAuthGateModalProps) {
  const router = useRouter();

  if (!isOpen) return null;

  const returnUrl = encodeURIComponent("/cart?openCheckout=true");

  const handleSignIn = () => {
    if (onNavigateToAuth) {
      onNavigateToAuth("/login");
    } else {
      onClose();
      router.push(`/login?returnUrl=${returnUrl}`);
    }
  };

  const handleSignUp = () => {
    if (onNavigateToAuth) {
      onNavigateToAuth("/signup");
    } else {
      onClose();
      router.push(`/signup?returnUrl=${returnUrl}`);
    }
  };

  const handleForgotPassword = () => {
    if (onNavigateToAuth) {
      onNavigateToAuth("/forgot-password");
    } else {
      onClose();
      router.push(`/forgot-password?returnUrl=${returnUrl}`);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[10000] flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm animate-in fade-in duration-200"
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-gate-title"
    >
      <div
        className="w-full max-w-lg bg-background border border-border/80 rounded-2xl shadow-2xl overflow-hidden flex flex-col text-foreground animate-in zoom-in-95 duration-200"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="relative p-6 pb-4 border-b border-border/60 bg-gradient-to-b from-secondary/50 to-background">
          <button
            type="button"
            onClick={onClose}
            className="absolute top-4 right-4 p-2 rounded-xl text-muted-foreground hover:text-foreground hover:bg-secondary/80 transition-colors"
            aria-label="Return to checkout"
          >
            <X size={18} />
          </button>

          <div className="w-12 h-12 rounded-2xl bg-amber-500/10 border border-amber-500/20 text-amber-600 dark:text-amber-400 flex items-center justify-center mb-3">
            <Lock size={22} className="stroke-[2.2]" />
          </div>

          <h2 id="auth-gate-title" className="text-xl font-bold tracking-tight text-foreground">
            Sign in to confirm your order
          </h2>
          <p className="text-xs sm:text-sm text-muted-foreground mt-1 leading-relaxed">
            Your checkout details are ready. Sign in or create an account to complete your order.
          </p>
        </div>

        {/* Saved Checkout Summary Box */}
        <div className="p-6 space-y-4">
          <div className="p-4 rounded-xl bg-secondary/50 border border-border/80 space-y-3">
            <div className="flex items-center justify-between text-xs font-semibold text-emerald-600 dark:text-emerald-400 pb-2 border-b border-border/60">
              <span className="flex items-center gap-1.5">
                <CheckCircle2 size={14} className="stroke-[2.5]" />
                All checkout information is safely preserved
              </span>
              <span className="text-[11px] font-mono text-muted-foreground">Session Draft Active</span>
            </div>

            <div className="grid grid-cols-2 gap-3 text-xs">
              {consigneeName && (
                <div>
                  <span className="text-muted-foreground block text-[11px]">Consignee</span>
                  <span className="font-semibold text-foreground truncate block">
                    {consigneeName}
                  </span>
                </div>
              )}

              {consigneeDestination && (
                <div>
                  <span className="text-muted-foreground block text-[11px]">Destination</span>
                  <span className="font-semibold text-foreground truncate block">
                    {consigneeDestination}
                  </span>
                </div>
              )}

              {totalUnits !== undefined && totalUnits > 0 && (
                <div>
                  <span className="text-muted-foreground block text-[11px]">Order Volume</span>
                  <span className="font-semibold text-foreground">
                    {totalUnits.toLocaleString()} units
                  </span>
                </div>
              )}

              <div>
                <span className="text-muted-foreground block text-[11px]">Payable Total</span>
                <span className="font-bold text-foreground text-sm text-primary">
                  {formatPrice(total)}
                </span>
              </div>
            </div>

            {couponCode && (
              <div className="flex items-center justify-between pt-2 border-t border-border/60 text-xs">
                <span className="flex items-center gap-1 text-muted-foreground">
                  <Tag size={12} className="text-amber-500" />
                  Promo Applied: <strong className="font-mono text-foreground">{couponCode}</strong>
                </span>
                {discountAmount !== undefined && discountAmount > 0 && (
                  <span className="font-semibold text-emerald-600 dark:text-emerald-400">
                    -{formatPrice(discountAmount)}
                  </span>
                )}
              </div>
            )}
          </div>

          {/* Action Buttons */}
          <div className="space-y-2.5 pt-1">
            <button
              type="button"
              onClick={handleSignIn}
              data-testid="auth-gate-signin-btn"
              className="w-full flex items-center justify-center gap-2 py-3 px-4 rounded-xl bg-primary hover:bg-primary/90 text-primary-foreground font-semibold text-sm transition-all shadow-md active:scale-[0.99] cursor-pointer"
            >
              <Lock size={15} />
              <span>Customer Sign In</span>
              <ArrowRight size={15} className="ml-0.5" />
            </button>

            <button
              type="button"
              onClick={handleSignUp}
              data-testid="auth-gate-signup-btn"
              className="w-full flex items-center justify-center gap-2 py-3 px-4 rounded-xl bg-secondary hover:bg-secondary/80 text-foreground font-semibold text-sm transition-all border border-border/80 active:scale-[0.99] cursor-pointer"
            >
              <UserPlus size={15} className="text-muted-foreground" />
              <span>Create an Account</span>
            </button>
          </div>

          {/* Footer Options */}
          <div className="flex items-center justify-between pt-2 text-xs text-muted-foreground">
            <button
              type="button"
              onClick={handleForgotPassword}
              className="hover:text-foreground hover:underline transition-colors cursor-pointer flex items-center gap-1"
            >
              <KeyRound size={12} />
              <span>Forgot Password?</span>
            </button>

            <button
              type="button"
              onClick={onClose}
              data-testid="auth-gate-return-btn"
              className="font-medium text-foreground hover:underline transition-colors cursor-pointer flex items-center gap-1"
            >
              <ArrowLeft size={12} />
              <span>Return to Checkout</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
