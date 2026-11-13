"use client";

import React, { useState, useEffect } from "react";
import {
  X,
  KeyRound,
  AlertCircle,
  CheckCircle2,
  Lock,
  Mail,
  Send,
  Eye,
  EyeOff,
  ShieldAlert,
  ShieldCheck,
} from "lucide-react";

export interface PasswordManagementTargetUser {
  id: number | string;
  name: string;
  email: string;
  role?: string;
  is_super_admin?: boolean;
  status?: string;
}

export interface AdminResetPasswordModalProps {
  isOpen: boolean;
  onClose: () => void;
  admin?: PasswordManagementTargetUser | null;
  user?: PasswordManagementTargetUser | null;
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
  onSendResetLink?: (
    userId: number | string,
    payload: {
      reason?: string;
      confirm_super_admin?: boolean;
    }
  ) => Promise<void>;
  onReset?: (adminId: number | string, newPassword: string) => Promise<void>;
}

export default function AdminResetPasswordModal({
  isOpen,
  onClose,
  admin,
  user,
  onSetPassword,
  onSendResetLink,
  onReset,
}: AdminResetPasswordModalProps) {
  const target = user || admin || null;

  const [activeTab, setActiveTab] = useState<"set_password" | "send_reset_link">("set_password");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [forcePasswordChange, setForcePasswordChange] = useState(true);
  const [reason, setReason] = useState("");
  const [confirmSuperAdmin, setConfirmSuperAdmin] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  const isTargetSuperAdmin = Boolean(target?.is_super_admin);

  // Reset form state when target or open status changes
  useEffect(() => {
    if (isOpen) {
      setActiveTab("set_password");
      setPassword("");
      setConfirmPassword("");
      setShowPassword(false);
      setForcePasswordChange(true);
      setReason("");
      setConfirmSuperAdmin(false);
      setError(null);
      setSuccessMessage(null);
      setSubmitting(false);
    }
  }, [isOpen, target?.id]);

  if (!isOpen || !target) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccessMessage(null);

    if (isTargetSuperAdmin && !confirmSuperAdmin) {
      setError("You must check the confirmation box before modifying credentials for a Super Administrator.");
      return;
    }

    if (isTargetSuperAdmin && !reason.trim()) {
      setError("An administrative justification reason is required when modifying a Super Administrator account.");
      return;
    }

    setSubmitting(true);
    try {
      if (activeTab === "set_password") {
        if (password.length < 8) {
          setError("Password must be at least 8 characters long.");
          setSubmitting(false);
          return;
        }

        if (password !== confirmPassword) {
          setError("Passwords do not match.");
          setSubmitting(false);
          return;
        }

        if (onSetPassword) {
          await onSetPassword(target.id, {
            password,
            password_confirmation: confirmPassword,
            force_password_change: forcePasswordChange,
            reason: reason.trim() || undefined,
            confirm_super_admin: confirmSuperAdmin,
          });
        } else if (onReset) {
          await onReset(target.id, password);
        }

        setSuccessMessage("Password has been successfully updated and active sessions revoked.");
        setTimeout(() => {
          onClose();
        }, 1200);
      } else {
        if (!onSendResetLink) {
          setError("Sending reset link is not supported in this view.");
          setSubmitting(false);
          return;
        }

        await onSendResetLink(target.id, {
          reason: reason.trim() || undefined,
          confirm_super_admin: confirmSuperAdmin,
        });

        setSuccessMessage(`A single-use password reset link has been dispatched to ${target.email}.`);
        setTimeout(() => {
          onClose();
        }, 1400);
      }
    } catch (err: any) {
      setError(err?.message || "Failed to execute password management action.");
    } finally {
      setSubmitting(false);
    }
  };

  const accountTypeLabel = isTargetSuperAdmin
    ? "Super Administrator"
    : target.role === "admin"
    ? "Administrator"
    : "Customer";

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
            <div className="w-10 h-10 rounded-xl bg-amber-500/10 text-amber-500 border border-amber-500/20 flex items-center justify-center shrink-0">
              <KeyRound size={20} />
            </div>
            <div>
              <h2
                id="password-management-modal-title"
                className="text-sm font-extrabold uppercase tracking-wider text-foreground"
              >
                Password Management
              </h2>
              <div className="flex items-center gap-2 mt-0.5 flex-wrap">
                <span className="text-xs font-semibold text-foreground">{target.name}</span>
                <span className="text-[11px] text-muted-foreground font-mono">({target.email})</span>
                <span className="px-1.5 py-0.5 rounded-md bg-secondary text-foreground text-[10px] font-bold uppercase tracking-wider font-mono border border-border">
                  {accountTypeLabel}
                </span>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            className="p-1.5 rounded-lg text-muted-foreground hover:text-foreground hover:bg-secondary transition-colors cursor-pointer"
            aria-label="Close modal"
          >
            <X size={16} />
          </button>
        </div>

        {/* Tab Selection */}
        <div className="flex items-center rounded-xl bg-secondary/50 p-1 border border-border/60">
          <button
            type="button"
            onClick={() => {
              setActiveTab("set_password");
              setError(null);
            }}
            className={`flex-1 flex items-center justify-center gap-2 py-2 px-3 rounded-lg text-xs font-bold uppercase tracking-wider transition-all cursor-pointer ${
              activeTab === "set_password"
                ? "bg-card text-foreground shadow-xs border border-border/60"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            <Lock size={14} />
            <span>Set Password</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setActiveTab("send_reset_link");
              setError(null);
            }}
            className={`flex-1 flex items-center justify-center gap-2 py-2 px-3 rounded-lg text-xs font-bold uppercase tracking-wider transition-all cursor-pointer ${
              activeTab === "send_reset_link"
                ? "bg-card text-foreground shadow-xs border border-border/60"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            <Send size={14} />
            <span>Send Reset Link</span>
          </button>
        </div>

        {/* Success Alert */}
        {successMessage && (
          <div className="flex items-center gap-2 p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-600 dark:text-emerald-400 text-xs font-medium animate-in fade-in">
            <CheckCircle2 size={16} className="shrink-0" />
            <span>{successMessage}</span>
          </div>
        )}

        {/* Error Alert */}
        {error && (
          <div className="flex items-center gap-2 p-3 rounded-xl bg-destructive/10 border border-destructive/20 text-destructive text-xs font-medium animate-in fade-in">
            <AlertCircle size={16} className="shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {/* Target Super Admin Guard Notice */}
        {isTargetSuperAdmin && (
          <div className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-700 dark:text-amber-400 space-y-2 text-xs">
            <div className="flex items-center gap-2 font-bold uppercase tracking-wide">
              <ShieldAlert size={16} className="shrink-0" />
              <span>Super Administrator Protection</span>
            </div>
            <p className="text-[11px] leading-relaxed">
              You are modifying credentials for another <strong>Super Administrator</strong>. An administrative reason is required for security audit trail governance.
            </p>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          {activeTab === "set_password" ? (
            <div className="space-y-3.5">
              {/* New Password */}
              <div>
                <label className="text-[10px] font-extrabold uppercase tracking-wider text-muted-foreground font-mono block mb-1.5">
                  New Password (min 8 chars) *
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

              {/* Confirm Password */}
              <div>
                <label className="text-[10px] font-extrabold uppercase tracking-wider text-muted-foreground font-mono block mb-1.5">
                  Confirm Password *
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

              {/* Force Password Change Option */}
              <label className="flex items-start gap-2.5 p-3 rounded-xl bg-secondary/30 border border-border/50 cursor-pointer hover:bg-secondary/50 transition-colors">
                <input
                  type="checkbox"
                  checked={forcePasswordChange}
                  onChange={(e) => setForcePasswordChange(e.target.checked)}
                  className="mt-0.5 rounded border-border text-primary focus:ring-primary h-4 w-4"
                />
                <div className="text-xs">
                  <span className="font-bold text-foreground block">
                    Require password change on next login
                  </span>
                  <span className="text-[11px] text-muted-foreground leading-tight block mt-0.5">
                    Recommended for temporary administrative passwords. Access will be restricted until the user selects a private password.
                  </span>
                </div>
              </label>
            </div>
          ) : (
            <div className="p-4 rounded-xl bg-secondary/30 border border-border/60 space-y-2 text-xs">
              <div className="flex items-center gap-2 font-bold text-foreground">
                <Mail size={15} className="text-primary" />
                <span>Expiring Password Reset Link</span>
              </div>
              <p className="text-[11px] text-muted-foreground leading-relaxed">
                A single-use, 60-minute password reset token will be generated and dispatched to{" "}
                <strong className="text-foreground">{target.email}</strong>.
              </p>
              <p className="text-[11px] text-muted-foreground leading-relaxed">
                The user can securely set their new credentials by opening the link. Existing active sessions and tokens will be revoked upon successful password establishment.
              </p>
            </div>
          )}

          {/* Administrative Reason (Required for Super Admin, optional for others) */}
          <div>
            <label className="text-[10px] font-extrabold uppercase tracking-wider text-muted-foreground font-mono block mb-1.5">
              Administrative Justification Reason {isTargetSuperAdmin ? "*" : "(Optional)"}
            </label>
            <textarea
              rows={2}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder={
                isTargetSuperAdmin
                  ? "Explain why credentials are being modified for this Super Administrator..."
                  : "e.g., Requested by user via support ticket, account recovery..."
              }
              className="w-full p-2.5 bg-secondary/40 border border-border/80 rounded-xl text-xs focus:outline-none focus:ring-1 focus:ring-foreground transition-all font-mono resize-none"
            />
          </div>

          {/* Explicit Super Admin Checkbox Confirmation */}
          {isTargetSuperAdmin && (
            <label className="flex items-start gap-2.5 p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 cursor-pointer">
              <input
                type="checkbox"
                required
                checked={confirmSuperAdmin}
                onChange={(e) => setConfirmSuperAdmin(e.target.checked)}
                className="mt-0.5 rounded border-amber-500 text-amber-500 focus:ring-amber-500 h-4 w-4"
              />
              <span className="text-xs font-bold text-amber-700 dark:text-amber-400">
                I explicitly confirm that I intend to modify credentials for Super Administrator &apos;{target.name}&apos;.
              </span>
            </label>
          )}

          {/* Notice on session revocation */}
          <p className="text-[11px] text-muted-foreground leading-normal">
            Applying this change immediately revokes all active Sanctum tokens and authenticated sessions for this account.
          </p>

          {/* Modal Actions */}
          <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-border/60">
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              className="px-4 py-2 rounded-xl border border-border text-xs font-bold uppercase tracking-wider text-muted-foreground hover:text-foreground hover:bg-secondary transition-all cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-5 py-2 rounded-xl bg-amber-500 text-black text-xs font-bold uppercase tracking-wider shadow-sm hover:opacity-90 transition-all disabled:opacity-50 flex items-center gap-1.5 cursor-pointer"
            >
              {submitting ? (
                <>
                  <div className="w-3.5 h-3.5 border-2 border-black border-t-transparent rounded-full animate-spin" />
                  <span>Processing...</span>
                </>
              ) : activeTab === "set_password" ? (
                <>
                  <KeyRound size={14} />
                  <span>Update Password</span>
                </>
              ) : (
                <>
                  <Send size={14} />
                  <span>Dispatch Reset Link</span>
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
