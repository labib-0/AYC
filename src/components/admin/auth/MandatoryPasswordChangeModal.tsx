"use client";

import React, { useState } from "react";
import { Lock, KeyRound, ShieldAlert, CheckCircle2, Loader2, LogOut } from "lucide-react";
import { authService } from "@/services/auth.service";
import { useAdminAuth } from "@/lib/AdminAuthContext";
import { setFlashToast } from "@/lib/flash-toast";
import { ADMIN_BASE_PATH } from "@/config/site-urls";

interface MandatoryPasswordChangeModalProps {
  isOpen: boolean;
  userEmail: string;
}

export function MandatoryPasswordChangeModal({
  isOpen,
  userEmail,
}: MandatoryPasswordChangeModalProps) {
  const { refreshAdminSession, signOutAdmin } = useAdminAuth();
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!currentPassword) {
      setError("Please enter your current password.");
      return;
    }

    if (!newPassword || newPassword.length < 8) {
      setError("New password must be at least 8 characters long.");
      return;
    }

    if (newPassword !== confirmPassword) {
      setError("New password and confirm password do not match.");
      return;
    }

    if (newPassword === currentPassword) {
      setError("New password must be different from your current password.");
      return;
    }

    setSubmitting(true);
    try {
      await authService.changePassword({
        current_password: currentPassword,
        password: newPassword,
        password_confirmation: confirmPassword,
      });

      setFlashToast("success", "Password updated successfully. Your session is now fully active.");
      await refreshAdminSession();
    } catch (err: any) {
      setError(err?.message || "Failed to update password. Please verify your current password.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-background/80 backdrop-blur-md overflow-y-auto"
      data-testid="mandatory-password-change-modal"
    >
      <div className="relative w-full max-w-md rounded-2xl bg-card border border-border p-6 sm:p-8 shadow-2xl space-y-6 my-8">
        <div className="text-center space-y-2">
          <div className="w-12 h-12 rounded-2xl bg-amber-50 text-amber-600 dark:bg-amber-950/40 dark:text-amber-400 border border-amber-200 dark:border-amber-800 flex items-center justify-center mx-auto mb-2 shadow-xs">
            <KeyRound size={26} />
          </div>
          <h2 className="text-lg sm:text-xl font-bold tracking-tight text-foreground">
            Password Update Required
          </h2>
          <p className="text-xs text-muted-foreground leading-relaxed">
            Your administrator account (<span className="font-semibold text-foreground">{userEmail}</span>) was created or updated with a temporary password. You must set a private password before continuing.
          </p>
        </div>

        {error && (
          <div className="p-3 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800 text-red-600 dark:text-red-400 text-xs flex items-center gap-2">
            <ShieldAlert size={16} className="shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-foreground uppercase tracking-wider mb-1.5">
              Current Temporary Password
            </label>
            <input
              type="password"
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              placeholder="Enter current password"
              required
              disabled={submitting}
              className="w-full px-3.5 py-2.5 rounded-xl border border-border bg-background text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary transition-all"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-foreground uppercase tracking-wider mb-1.5">
              New Password (min. 8 characters)
            </label>
            <input
              type="password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="Enter new private password"
              required
              minLength={8}
              disabled={submitting}
              className="w-full px-3.5 py-2.5 rounded-xl border border-border bg-background text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary transition-all"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-foreground uppercase tracking-wider mb-1.5">
              Confirm New Password
            </label>
            <input
              type="password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder="Re-enter new private password"
              required
              minLength={8}
              disabled={submitting}
              className="w-full px-3.5 py-2.5 rounded-xl border border-border bg-background text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary transition-all"
            />
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full py-3 px-4 rounded-xl bg-gray-900 dark:bg-white text-white dark:text-gray-900 text-xs font-bold uppercase tracking-wider hover:opacity-90 active:scale-[0.99] transition-all flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
          >
            {submitting ? (
              <>
                <Loader2 size={16} className="animate-spin" />
                <span>Updating Password…</span>
              </>
            ) : (
              <span>Update Password & Continue</span>
            )}
          </button>
        </form>

        <div className="pt-2 border-t border-border/60 text-center">
          <button
            type="button"
            onClick={async () => {
              await signOutAdmin();
              window.location.href = ADMIN_BASE_PATH;
            }}
            className="inline-flex items-center gap-1.5 text-xs text-muted-foreground hover:text-red-600 transition-colors cursor-pointer"
          >
            <LogOut size={14} />
            <span>Sign Out instead</span>
          </button>
        </div>
      </div>
    </div>
  );
}

export default MandatoryPasswordChangeModal;
