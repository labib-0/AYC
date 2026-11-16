"use client";

import React, { useState, useEffect } from "react";
import {
  X,
  KeyRound,
  AlertCircle,
  CheckCircle2,
  Mail,
  Send,
  ShieldAlert,
  ShieldCheck,
  Clock,
} from "lucide-react";
import { adminUserService } from "@/services/admin/admin-user.service";

export interface PasswordManagementTargetUser {
  id: number | string;
  name: string;
  email: string;
  role?: string;
  is_super_admin?: boolean;
  status?: string;
  invitation_status?: string | null;
}

export interface AdminResetPasswordModalProps {
  isOpen: boolean;
  onClose: () => void;
  admin?: PasswordManagementTargetUser | null;
  user?: PasswordManagementTargetUser | null;
  onSendResetLink?: (
    userId: number | string,
    payload: {
      reason?: string;
      confirm_super_admin?: boolean;
    }
  ) => Promise<void>;
  onResendInvitation?: (userId: number | string) => Promise<void>;
  // Deprecated callbacks retained for backwards compatibility
  onSetPassword?: (userId: number | string, payload: any) => Promise<void>;
  onReset?: (adminId: number | string, newPassword: string) => Promise<void>;
}

export default function AdminResetPasswordModal({
  isOpen,
  onClose,
  admin,
  user,
  onSendResetLink,
  onResendInvitation,
}: AdminResetPasswordModalProps) {
  const target = user || admin || null;

  const [reason, setReason] = useState("");
  const [confirmSuperAdmin, setConfirmSuperAdmin] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  const isTargetSuperAdmin = Boolean(target?.is_super_admin);
  const isPending = target?.status === "pending_activation" || target?.invitation_status === "pending";
  const isInactive = target?.status === "inactive";
  const isActive = !isPending && !isInactive;

  // Mask target email for secure feedback (e.g. j***@gmail.com)
  const maskEmail = (emailStr: string) => {
    const parts = emailStr.split("@");
    if (parts.length !== 2) return emailStr;
    const name = parts[0];
    const domain = parts[1];
    const visibleChars = Math.min(2, Math.max(1, Math.floor(name.length / 2)));
    const maskedName = name.slice(0, visibleChars) + "***";
    return `${maskedName}@${domain}`;
  };

  useEffect(() => {
    if (isOpen) {
      setReason("");
      setConfirmSuperAdmin(false);
      setError(null);
      setSuccessMessage(null);
      setSubmitting(false);
    }
  }, [isOpen, target?.id]);

  if (!isOpen || !target) return null;

  const handleAction = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccessMessage(null);

    if (isInactive) {
      setError("This account is inactive. Please activate the account before managing credentials.");
      return;
    }

    if (isTargetSuperAdmin && !confirmSuperAdmin) {
      setError("You must check the confirmation box before requesting credentials update for a Super Administrator.");
      return;
    }

    if (isTargetSuperAdmin && !reason.trim()) {
      setError("An administrative justification reason is required when modifying a Super Administrator account.");
      return;
    }

    setSubmitting(true);
    try {
      if (isPending) {
        if (onResendInvitation) {
          await onResendInvitation(target.id);
        } else {
          await adminUserService.resendInvitation(target.id);
        }
        setSuccessMessage(`Account setup link successfully dispatched to ${maskEmail(target.email)}.`);
      } else {
        if (onSendResetLink) {
          await onSendResetLink(target.id, {
            reason: reason.trim() || undefined,
            confirm_super_admin: confirmSuperAdmin,
          });
        } else {
          await adminUserService.sendResetLink(target.id, {
            reason: reason.trim() || undefined,
            confirm_super_admin: confirmSuperAdmin,
          });
        }
        setSuccessMessage(`Single-use password reset link successfully dispatched to ${maskEmail(target.email)}.`);
      }

      setTimeout(() => {
        onClose();
      }, 1600);
    } catch (err: any) {
      setError(err?.message || "Failed to dispatch email link. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  const statusBadge = isPending ? (
    <span className="px-2 py-0.5 rounded-md bg-sky-500/10 text-sky-600 dark:text-sky-400 text-[10px] font-bold uppercase tracking-wider font-mono border border-sky-500/20">
      Pending Setup
    </span>
  ) : isInactive ? (
    <span className="px-2 py-0.5 rounded-md bg-destructive/10 text-destructive text-[10px] font-bold uppercase tracking-wider font-mono border border-destructive/20">
      Inactive
    </span>
  ) : (
    <span className="px-2 py-0.5 rounded-md bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 text-[10px] font-bold uppercase tracking-wider font-mono border border-emerald-500/20">
      Active
    </span>
  );

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-background/80 backdrop-blur-xs animate-in fade-in-0"
      role="dialog"
      aria-modal="true"
      aria-labelledby="password-management-modal-title"
    >
      <div className="relative w-full max-w-lg rounded-2xl border border-border/80 bg-card p-6 shadow-2xl space-y-5 animate-in zoom-in-95">
        {/* Header */}
        <div className="flex items-start justify-between pb-3 border-b border-border/60">
          <div className="flex items-center gap-3">
            <div
              className={`w-10 h-10 rounded-xl border flex items-center justify-center shrink-0 ${
                isPending
                  ? "bg-sky-500/10 text-sky-500 border-sky-500/20"
                  : isInactive
                  ? "bg-destructive/10 text-destructive border-destructive/20"
                  : "bg-amber-500/10 text-amber-500 border-amber-500/20"
              }`}
            >
              {isPending ? <Mail size={20} /> : isInactive ? <AlertCircle size={20} /> : <KeyRound size={20} />}
            </div>
            <div>
              <h2
                id="password-management-modal-title"
                className="text-sm font-extrabold uppercase tracking-wider text-foreground"
              >
                {isPending ? "Account Onboarding Setup" : "Password Management"}
              </h2>
              <div className="flex items-center gap-2 mt-0.5 flex-wrap">
                <span className="text-xs font-semibold text-foreground">{target.name}</span>
                <span className="text-[11px] text-muted-foreground font-mono">({target.email})</span>
                {statusBadge}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            className="p-1.5 rounded-xl text-muted-foreground hover:text-foreground hover:bg-secondary transition-colors cursor-pointer"
            aria-label="Close modal"
          >
            <X size={16} />
          </button>
        </div>

        {/* Feedback Messages */}
        {successMessage && (
          <div className="p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-600 dark:text-emerald-400 text-xs flex items-center gap-2.5 animate-in fade-in">
            <CheckCircle2 size={16} className="shrink-0" />
            <span className="font-semibold leading-relaxed">{successMessage}</span>
          </div>
        )}

        {error && (
          <div className="p-3.5 rounded-xl bg-destructive/10 border border-destructive/20 text-destructive text-xs flex items-start gap-2.5 animate-in fade-in">
            <AlertCircle size={16} className="shrink-0 mt-0.5" />
            <span className="leading-relaxed">{error}</span>
          </div>
        )}

        {/* Dynamic State Card */}
        {isInactive ? (
          <div className="p-4 rounded-xl bg-destructive/10 border border-destructive/20 text-destructive text-xs space-y-2">
            <div className="flex items-center gap-1.5 font-bold uppercase tracking-wider text-[11px]">
              <AlertCircle size={14} className="shrink-0" />
              <span>Account is Currently Inactive</span>
            </div>
            <p className="text-[11px] leading-relaxed text-muted-foreground">
              This administrator account is disabled. Inactive accounts cannot receive password reset or onboarding links.
              Please activate this account first from the administrator actions menu.
            </p>
          </div>
        ) : isPending ? (
          <div className="p-4 rounded-xl bg-secondary/50 border border-border/70 space-y-2">
            <div className="flex items-center gap-2 text-xs font-bold text-foreground">
              <Clock size={14} className="text-sky-500 shrink-0" />
              <span>Pending Initial Activation</span>
            </div>
            <p className="text-xs text-muted-foreground leading-relaxed">
              This administrator account has not yet established its initial password. Dispatching a setup link
              will generate a fresh, secure activation token and email it to the user so they can activate their account.
            </p>
          </div>
        ) : (
          <div className="p-4 rounded-xl bg-secondary/50 border border-border/70 space-y-2">
            <div className="flex items-center gap-2 text-xs font-bold text-foreground">
              <KeyRound size={14} className="text-amber-500 shrink-0" />
              <span>Secure Password Reset</span>
            </div>
            <p className="text-xs text-muted-foreground leading-relaxed">
              A secure, single-use password reset link expiring in 60 minutes will be dispatched to this administrator&apos;s
              registered email address. The recipient can securely choose a new password in a private session.
            </p>
          </div>
        )}

        <form onSubmit={handleAction} className="space-y-4">
          {/* Super Admin Escalation Protection */}
          {isTargetSuperAdmin && !isInactive && (
            <div className="p-3.5 rounded-xl bg-destructive/10 border border-destructive/20 space-y-3">
              <div className="flex items-center gap-2 text-destructive text-xs font-bold uppercase tracking-wider">
                <ShieldAlert size={14} />
                <span>Super Administrator Account Safeguard</span>
              </div>
              <div className="space-y-2">
                <label className="text-[10px] font-mono uppercase tracking-wider text-muted-foreground block font-bold">
                  Administrative Justification *
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Annual security cycle, reported lost device"
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  className="w-full px-3 py-2 bg-card border border-border/80 rounded-xl text-xs focus:outline-none focus:ring-1 focus:ring-foreground transition-all"
                />
              </div>
              <label className="flex items-center gap-2 text-xs text-foreground cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={confirmSuperAdmin}
                  onChange={(e) => setConfirmSuperAdmin(e.target.checked)}
                  className="rounded border-border text-primary focus:ring-primary"
                />
                <span className="text-[11px] font-medium">
                  I confirm requesting credentials dispatch for a Super Administrator.
                </span>
              </label>
            </div>
          )}

          {/* Action Buttons */}
          <div className="flex items-center justify-end gap-2 pt-2 border-t border-border/60">
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              className="px-4 py-2 rounded-xl border border-border bg-secondary/50 text-foreground text-xs font-semibold hover:bg-secondary transition-colors cursor-pointer"
            >
              Cancel
            </button>

            {isInactive ? (
              <button
                type="button"
                disabled
                className="px-4 py-2 rounded-xl bg-secondary text-muted-foreground text-xs font-bold uppercase tracking-wider opacity-60 cursor-not-allowed"
              >
                Account is Inactive
              </button>
            ) : isPending ? (
              <button
                type="submit"
                data-testid="btn-resend-setup-link"
                disabled={submitting}
                className="px-4 py-2 rounded-xl bg-sky-500 text-white text-xs font-bold uppercase tracking-wider hover:bg-sky-400 transition-all shadow-sm flex items-center gap-2 cursor-pointer disabled:opacity-50"
              >
                {submitting ? (
                  <>
                    <div className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                    <span>Dispatching Setup Link...</span>
                  </>
                ) : (
                  <>
                    <Send size={13} />
                    <span>Resend Account Setup Link</span>
                  </>
                )}
              </button>
            ) : (
              <button
                type="submit"
                data-testid="btn-send-reset-link"
                disabled={submitting}
                className="px-4 py-2 rounded-xl bg-amber-500 text-neutral-950 text-xs font-bold uppercase tracking-wider hover:bg-amber-400 transition-all shadow-sm flex items-center gap-2 cursor-pointer disabled:opacity-50"
              >
                {submitting ? (
                  <>
                    <div className="w-3.5 h-3.5 border-2 border-black border-t-transparent rounded-full animate-spin" />
                    <span>Dispatching Reset Link...</span>
                  </>
                ) : (
                  <>
                    <Mail size={13} />
                    <span>Send Password Reset Link</span>
                  </>
                )}
              </button>
            )}
          </div>
        </form>
      </div>
    </div>
  );
}
