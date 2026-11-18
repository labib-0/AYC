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
  Eye,
  EyeOff,
  Lock,
  UserCheck,
  UserX,
} from "lucide-react";
import { adminUserService } from "@/services/admin/admin-user.service";
import { adminCustomerService } from "@/services/admin/customer.service";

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
  accountType?: "customer" | "admin";
  onSendResetLink?: (
    userId: number | string,
    payload: {
      reason?: string;
      confirm_super_admin?: boolean;
    }
  ) => Promise<void>;
  onResendInvitation?: (userId: number | string) => Promise<void>;
  onSetPassword?: (
    userId: number | string,
    payload: {
      password: string;
      password_confirmation: string;
      force_password_change?: boolean;
      reason?: string;
      confirm_super_admin?: boolean;
    }
  ) => Promise<void>;
  // Deprecated callback retained for backwards compatibility
  onReset?: (adminId: number | string, newPassword: string) => Promise<void>;
}

export default function AdminResetPasswordModal({
  isOpen,
  onClose,
  admin,
  user,
  accountType,
  onSendResetLink,
  onResendInvitation,
  onSetPassword,
}: AdminResetPasswordModalProps) {
  const target = user || admin || null;

  // Option selection: "reset_link" | "manual_password"
  const [activeTab, setActiveTab] = useState<"reset_link" | "manual_password">("reset_link");

  // Shared state
  const [reason, setReason] = useState("");
  const [confirmSuperAdmin, setConfirmSuperAdmin] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  // Manual password inputs
  const [manualPassword, setManualPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [forcePasswordChange, setForcePasswordChange] = useState(true);

  const isCustomerAccount =
    accountType === "customer" || target?.role === "customer";
  const isTargetSuperAdmin = Boolean(target?.is_super_admin);
  const isPending =
    target?.status === "pending_activation" ||
    target?.invitation_status === "pending";
  const isInactive =
    target?.status === "inactive" ||
    target?.status === "suspended" ||
    target?.status === "deleted";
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

  // Reset all state when modal opens or closes
  useEffect(() => {
    if (isOpen) {
      setActiveTab("reset_link");
      setReason("");
      setConfirmSuperAdmin(false);
      setError(null);
      setSuccessMessage(null);
      setSubmitting(false);
      setManualPassword("");
      setConfirmPassword("");
      setShowPassword(false);
      setShowConfirmPassword(false);
      setForcePasswordChange(true);
    } else {
      // Clear sensitive password inputs from memory on close
      setManualPassword("");
      setConfirmPassword("");
    }
  }, [isOpen, target?.id]);

  if (!isOpen || !target) return null;

  // Handle Option 1: Send Reset Link
  const handleSendResetLink = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccessMessage(null);

    if (isInactive) {
      setError(
        `This ${isCustomerAccount ? "customer" : "administrator"} account is inactive or suspended. Reactivate the account before dispatching reset links.`
      );
      return;
    }

    if (isTargetSuperAdmin && !confirmSuperAdmin) {
      setError(
        "You must check the confirmation box before requesting credentials update for a Super Administrator."
      );
      return;
    }

    if (isTargetSuperAdmin && !reason.trim()) {
      setError(
        "An administrative justification reason is required when modifying a Super Administrator account."
      );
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
        setSuccessMessage(
          `Account setup link successfully dispatched to ${maskEmail(target.email)}.`
        );
      } else {
        const payload = {
          reason: reason.trim() || undefined,
          confirm_super_admin: confirmSuperAdmin,
        };

        if (onSendResetLink) {
          await onSendResetLink(target.id, payload);
        } else if (isCustomerAccount) {
          await adminCustomerService.sendResetLink(target.id, payload);
        } else {
          await adminUserService.sendResetLink(target.id, payload);
        }

        setSuccessMessage(
          `Single-use password reset link (valid 60 minutes) successfully dispatched to ${maskEmail(target.email)}.`
        );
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

  // Handle Option 2: Set New Password Manually
  const handleSetManualPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccessMessage(null);

    if (isInactive) {
      setError(
        `This ${isCustomerAccount ? "customer" : "administrator"} account is inactive or suspended. Reactivate the account before setting a password.`
      );
      return;
    }

    if (!manualPassword) {
      setError("Please enter a new password.");
      return;
    }

    if (manualPassword.length < 8) {
      setError("Password must be at least 8 characters in length.");
      return;
    }

    if (manualPassword !== confirmPassword) {
      setError("New password and confirm password do not match.");
      return;
    }

    if (isTargetSuperAdmin && !confirmSuperAdmin) {
      setError(
        "You must check the confirmation box before updating credentials for a Super Administrator."
      );
      return;
    }

    if (isTargetSuperAdmin && !reason.trim()) {
      setError(
        "An administrative justification reason is required when modifying credentials for a Super Administrator."
      );
      return;
    }

    setSubmitting(true);
    try {
      const payload = {
        password: manualPassword,
        password_confirmation: confirmPassword,
        force_password_change: forcePasswordChange,
        reason: reason.trim() || undefined,
        confirm_super_admin: confirmSuperAdmin,
      };

      if (onSetPassword) {
        await onSetPassword(target.id, payload);
      } else if (isCustomerAccount) {
        await adminCustomerService.setPassword(target.id, payload);
      } else {
        await adminUserService.setPassword(target.id, payload);
      }

      // Clear plain passwords immediately upon successful confirmation
      setManualPassword("");
      setConfirmPassword("");

      setSuccessMessage(
        `New password successfully established for ${target.name}. Active sessions and tokens revoked.`
      );

      setTimeout(() => {
        onClose();
      }, 1600);
    } catch (err: any) {
      setError(err?.message || "Failed to establish password. Please verify requirements and try again.");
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
      Inactive / Suspended
    </span>
  ) : (
    <span className="px-2 py-0.5 rounded-md bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 text-[10px] font-bold uppercase tracking-wider font-mono border border-emerald-500/20">
      Active
    </span>
  );

  const accountTypeBadge = isCustomerAccount ? (
    <span className="px-2 py-0.5 rounded-md bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 text-[10px] font-bold uppercase tracking-wider border border-indigo-500/20">
      Customer Account
    </span>
  ) : isTargetSuperAdmin ? (
    <span className="px-2 py-0.5 rounded-md bg-rose-500/10 text-rose-600 dark:text-rose-400 text-[10px] font-bold uppercase tracking-wider border border-rose-500/20">
      Super Admin
    </span>
  ) : (
    <span className="px-2 py-0.5 rounded-md bg-amber-500/10 text-amber-600 dark:text-amber-400 text-[10px] font-bold uppercase tracking-wider border border-amber-500/20">
      Administrator
    </span>
  );

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-background/80 backdrop-blur-xs animate-in fade-in-0"
      role="dialog"
      aria-modal="true"
      aria-labelledby="password-management-modal-title"
    >
      <div className="relative w-full max-w-lg rounded-2xl border border-border/80 bg-card p-6 shadow-2xl space-y-5 animate-in zoom-in-95 max-h-[90vh] overflow-y-auto">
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
              {isPending ? (
                <Mail size={20} />
              ) : isInactive ? (
                <AlertCircle size={20} />
              ) : (
                <KeyRound size={20} />
              )}
            </div>
            <div>
              <h2
                id="password-management-modal-title"
                className="text-sm font-extrabold uppercase tracking-wider text-foreground"
              >
                Password Management
              </h2>
              <div className="flex items-center gap-2 mt-1 flex-wrap">
                <span className="text-xs font-semibold text-foreground">
                  {target.name}
                </span>
                <span className="text-[11px] text-muted-foreground font-mono">
                  ({target.email})
                </span>
                {accountTypeBadge}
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

        {/* Inactive Account Blocker Notice */}
        {isInactive && (
          <div className="p-4 rounded-xl bg-destructive/10 border border-destructive/20 text-destructive text-xs space-y-2">
            <div className="flex items-center gap-1.5 font-bold uppercase tracking-wider text-[11px]">
              <AlertCircle size={14} className="shrink-0" />
              <span>Account is Currently Inactive or Suspended</span>
            </div>
            <p className="text-[11px] leading-relaxed text-muted-foreground">
              This account cannot receive password resets or manual password changes while in an inactive or suspended status.
              Please activate or restore this account first from administrative management.
            </p>
          </div>
        )}

        {/* Segmented Control / Tab Switcher: Option 1 vs Option 2 */}
        {!isInactive && (
          <div className="grid grid-cols-2 gap-1.5 p-1 bg-secondary/60 rounded-xl border border-border/80">
            <button
              type="button"
              id="tab-send-reset-link"
              onClick={() => {
                setActiveTab("reset_link");
                setError(null);
              }}
              className={`py-2 px-3 rounded-lg text-xs font-bold transition-all flex items-center justify-center gap-2 cursor-pointer ${
                activeTab === "reset_link"
                  ? "bg-card text-foreground shadow-xs border border-border"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              <Mail size={14} />
              <span>Option 1: Send Reset Link</span>
            </button>

            <button
              type="button"
              id="tab-set-manual-password"
              onClick={() => {
                setActiveTab("manual_password");
                setError(null);
              }}
              className={`py-2 px-3 rounded-lg text-xs font-bold transition-all flex items-center justify-center gap-2 cursor-pointer ${
                activeTab === "manual_password"
                  ? "bg-card text-foreground shadow-xs border border-border"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              <Lock size={14} />
              <span>Option 2: Set New Password</span>
            </button>
          </div>
        )}

        {/* TAB 1: SEND RESET LINK */}
        {!isInactive && activeTab === "reset_link" && (
          <form onSubmit={handleSendResetLink} className="space-y-4">
            <div className="p-4 rounded-xl bg-secondary/40 border border-border/70 space-y-2">
              <div className="flex items-center gap-2 text-xs font-bold text-foreground">
                {isPending ? (
                  <>
                    <Clock size={14} className="text-sky-500 shrink-0" />
                    <span>Pending Account Onboarding Setup</span>
                  </>
                ) : (
                  <>
                    <KeyRound size={14} className="text-amber-500 shrink-0" />
                    <span>Secure Password Reset Link</span>
                  </>
                )}
              </div>
              <p className="text-xs text-muted-foreground leading-relaxed">
                {isPending
                  ? `Dispatch an onboarding activation link to ${target.email} allowing the user to configure their initial credentials.`
                  : "Send a secure, single-use password reset link to the registered email address. The link expires in 60 minutes and guarantees the account owner creates their password privately."}
              </p>
            </div>

            {/* Super Admin Safeguard Check */}
            {isTargetSuperAdmin && (
              <div className="p-3.5 rounded-xl bg-destructive/10 border border-destructive/20 space-y-3">
                <div className="flex items-center gap-2 text-destructive text-xs font-bold uppercase tracking-wider">
                  <ShieldAlert size={14} />
                  <span>Super Administrator Safeguard</span>
                </div>
                <div className="space-y-1.5">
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

            {/* Actions */}
            <div className="flex items-center justify-end gap-2 pt-2 border-t border-border/60">
              <button
                type="button"
                onClick={onClose}
                disabled={submitting}
                className="px-4 py-2 rounded-xl border border-border bg-secondary/50 text-foreground text-xs font-semibold hover:bg-secondary transition-colors cursor-pointer"
              >
                Cancel
              </button>

              <button
                type="submit"
                id="btn-send-reset-link"
                disabled={submitting}
                className="px-4 py-2 rounded-xl bg-amber-500 text-neutral-950 text-xs font-bold uppercase tracking-wider hover:bg-amber-400 transition-all shadow-sm flex items-center gap-2 cursor-pointer disabled:opacity-50"
              >
                {submitting ? (
                  <>
                    <div className="w-3.5 h-3.5 border-2 border-black border-t-transparent rounded-full animate-spin" />
                    <span>Dispatching...</span>
                  </>
                ) : (
                  <>
                    <Send size={13} />
                    <span>
                      {isPending
                        ? "Resend Account Setup Link"
                        : "Send Password Reset Link"}
                    </span>
                  </>
                )}
              </button>
            </div>
          </form>
        )}

        {/* TAB 2: MANUALLY SET NEW PASSWORD */}
        {!isInactive && activeTab === "manual_password" && (
          <form onSubmit={handleSetManualPassword} className="space-y-4">
            <div className="p-4 rounded-xl bg-secondary/40 border border-border/70 space-y-1.5">
              <div className="flex items-center gap-2 text-xs font-bold text-foreground">
                <Lock size={14} className="text-indigo-500 shrink-0" />
                <span>Authorized Manual Password Override</span>
              </div>
              <p className="text-xs text-muted-foreground leading-relaxed">
                Set a new password directly for this account. The password is cryptographically hashed with Bcrypt before persistence. Existing active sessions and API tokens will be revoked immediately.
              </p>
            </div>

            {/* New Password Field */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label
                  htmlFor="input-manual-new-password"
                  className="text-xs font-bold text-foreground uppercase tracking-wider"
                >
                  New Password *
                </label>
                <span className="text-[11px] text-muted-foreground">
                  Min. 8 characters
                </span>
              </div>
              <div className="relative">
                <input
                  id="input-manual-new-password"
                  type={showPassword ? "text" : "password"}
                  required
                  autoComplete="new-password"
                  value={manualPassword}
                  onChange={(e) => setManualPassword(e.target.value)}
                  placeholder="Enter secure new password"
                  className="w-full px-3 py-2 pr-10 bg-card border border-border/80 rounded-xl text-xs focus:outline-none focus:ring-1 focus:ring-foreground transition-all"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground p-1 rounded-md"
                  aria-label={showPassword ? "Hide password" : "Show password"}
                >
                  {showPassword ? <EyeOff size={14} /> : <Eye size={14} />}
                </button>
              </div>
            </div>

            {/* Confirm Password Field */}
            <div className="space-y-1.5">
              <label
                htmlFor="input-manual-confirm-password"
                className="text-xs font-bold text-foreground uppercase tracking-wider block"
              >
                Confirm New Password *
              </label>
              <div className="relative">
                <input
                  id="input-manual-confirm-password"
                  type={showConfirmPassword ? "text" : "password"}
                  required
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Re-enter new password"
                  className="w-full px-3 py-2 pr-10 bg-card border border-border/80 rounded-xl text-xs focus:outline-none focus:ring-1 focus:ring-foreground transition-all"
                />
                <button
                  type="button"
                  onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground p-1 rounded-md"
                  aria-label={showConfirmPassword ? "Hide confirm password" : "Show confirm password"}
                >
                  {showConfirmPassword ? <EyeOff size={14} /> : <Eye size={14} />}
                </button>
              </div>
              {confirmPassword && manualPassword !== confirmPassword && (
                <p className="text-[11px] text-destructive font-medium">
                  Passwords do not match
                </p>
              )}
            </div>

            {/* Force Password Change on Next Login Checkbox */}
            <div className="pt-1">
              <label className="flex items-center gap-2 text-xs text-foreground cursor-pointer select-none">
                <input
                  type="checkbox"
                  id="checkbox-force-password-change"
                  checked={forcePasswordChange}
                  onChange={(e) => setForcePasswordChange(e.target.checked)}
                  className="rounded border-border text-primary focus:ring-primary"
                />
                <span className="text-[11px] font-medium text-foreground">
                  Require password change on next login
                </span>
              </label>
            </div>

            {/* Super Admin Safeguard Check */}
            {isTargetSuperAdmin && (
              <div className="p-3.5 rounded-xl bg-destructive/10 border border-destructive/20 space-y-3">
                <div className="flex items-center gap-2 text-destructive text-xs font-bold uppercase tracking-wider">
                  <ShieldAlert size={14} />
                  <span>Super Administrator Safeguard</span>
                </div>
                <div className="space-y-1.5">
                  <label className="text-[10px] font-mono uppercase tracking-wider text-muted-foreground block font-bold">
                    Administrative Justification *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Critical credential override, recovery request"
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
                    I confirm modifying credentials directly for a Super Administrator.
                  </span>
                </label>
              </div>
            )}

            {/* Actions */}
            <div className="flex items-center justify-end gap-2 pt-2 border-t border-border/60">
              <button
                type="button"
                onClick={onClose}
                disabled={submitting}
                className="px-4 py-2 rounded-xl border border-border bg-secondary/50 text-foreground text-xs font-semibold hover:bg-secondary transition-colors cursor-pointer"
              >
                Cancel
              </button>

              <button
                type="submit"
                id="btn-set-manual-password"
                disabled={
                  submitting ||
                  !manualPassword ||
                  manualPassword.length < 8 ||
                  manualPassword !== confirmPassword ||
                  (isTargetSuperAdmin && (!confirmSuperAdmin || !reason.trim()))
                }
                className="px-4 py-2 rounded-xl bg-foreground text-background text-xs font-bold uppercase tracking-wider hover:opacity-90 transition-all shadow-sm flex items-center gap-2 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {submitting ? (
                  <>
                    <div className="w-3.5 h-3.5 border-2 border-background border-t-transparent rounded-full animate-spin" />
                    <span>Setting Password...</span>
                  </>
                ) : (
                  <>
                    <Lock size={13} />
                    <span>Set New Password</span>
                  </>
                )}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
