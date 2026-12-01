"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { AdminUserRecord } from "@/services/admin/admin-user.service";
import { adminAuthService } from "@/services/admin/admin-auth.service";
import { useAdminAuth } from "@/lib/AdminAuthContext";
import { adminRoute } from "@/config/site-urls";
import { 
  UserCheck, 
  X, 
  AlertTriangle, 
  ShieldAlert, 
  ArrowRight,
  Layers 
} from "lucide-react";

export interface AdminImpersonateDialogProps {
  isOpen: boolean;
  onClose: () => void;
  admin: AdminUserRecord | null;
  onSuccess?: () => void;
}

export default function AdminImpersonateDialog({
  isOpen,
  onClose,
  admin,
  onSuccess,
}: AdminImpersonateDialogProps) {
  const router = useRouter();
  const { refreshAdminSession } = useAdminAuth();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!isOpen || !admin) return null;

  const handleImpersonate = async () => {
    setError(null);
    setLoading(true);
    try {
      await adminAuthService.impersonate(admin.id);
      await refreshAdminSession();
      onSuccess?.();
      onClose();
      router.push(adminRoute("/dashboard"));
    } catch (err: any) {
      setError(err?.message || "Failed to establish impersonation session.");
    } finally {
      setLoading(false);
    }
  };

  const roles = admin.roles || [];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-background/80 backdrop-blur-xs animate-in fade-in-0"
      role="dialog"
      aria-modal="true"
      aria-labelledby="impersonate-dialog-title"
    >
      <div className="relative w-full max-w-md rounded-2xl border border-border/80 bg-card p-6 shadow-2xl space-y-5 animate-in zoom-in-95">
        {/* Header */}
        <div className="flex items-start justify-between pb-3 border-b border-border/60">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-amber-500/10 text-amber-500 border border-amber-500/20 flex items-center justify-center shrink-0">
              <UserCheck size={20} />
            </div>
            <div>
              <h2
                id="impersonate-dialog-title"
                className="text-sm font-extrabold uppercase tracking-wider text-foreground"
              >
                Login as This Admin
              </h2>
              <p className="text-[11px] text-muted-foreground">
                Super Administrator Impersonation Session
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={loading}
            className="p-1 rounded-lg text-muted-foreground hover:text-foreground hover:bg-secondary transition-colors cursor-pointer"
            aria-label="Close dialog"
          >
            <X size={16} />
          </button>
        </div>

        {/* Target Details Card */}
        <div className="p-3.5 rounded-xl bg-secondary/50 border border-border/70 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-mono uppercase tracking-wider text-muted-foreground font-bold">
              Target Administrator
            </span>
            <span className="px-1.5 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20">
              {admin.status}
            </span>
          </div>
          <div>
            <div className="text-xs font-bold text-foreground">{admin.name}</div>
            <div className="text-[11px] font-mono text-muted-foreground">{admin.email}</div>
          </div>

          {roles.length > 0 && (
            <div className="pt-2 border-t border-border/50">
              <div className="text-[10px] font-mono uppercase text-muted-foreground mb-1 flex items-center gap-1">
                <Layers size={11} />
                <span>Assigned RBAC Roles ({roles.length})</span>
              </div>
              <div className="flex flex-wrap gap-1">
                {roles.map((r) => (
                  <span
                    key={r.slug}
                    className="px-2 py-0.5 rounded-md bg-card text-[10px] font-mono text-foreground border border-border"
                  >
                    {r.name}
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Warning Notice */}
        <div className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/20 text-amber-700 dark:text-amber-400 text-xs space-y-1.5">
          <div className="flex items-center gap-1.5 font-bold uppercase tracking-wider text-[11px]">
            <AlertTriangle size={14} className="shrink-0" />
            <span>Operational Notice & Parity</span>
          </div>
          <p className="text-[11px] leading-relaxed text-muted-foreground">
            You will view and interact with the application using this administrator&apos;s exact permissions.
            Your Super Admin credentials remain preserved, and all actions taken will be logged in the audit trail
            under your Super Admin account.
          </p>
        </div>

        {/* Error Alert */}
        {error && (
          <div className="p-3 rounded-xl bg-destructive/10 border border-destructive/20 text-destructive text-xs flex items-start gap-2">
            <ShieldAlert size={14} className="shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        {/* Actions */}
        <div className="flex items-center justify-end gap-2 pt-2 border-t border-border/60">
          <button
            type="button"
            onClick={onClose}
            disabled={loading}
            className="px-4 py-2 rounded-xl border border-border bg-secondary/50 text-foreground text-xs font-semibold hover:bg-secondary transition-colors cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            data-testid="btn-confirm-impersonate"
            onClick={handleImpersonate}
            disabled={loading}
            className="px-4 py-2 rounded-xl bg-amber-500 text-neutral-950 text-xs font-bold uppercase tracking-wider hover:bg-amber-400 transition-all shadow-sm flex items-center gap-2 cursor-pointer disabled:opacity-50"
          >
            {loading ? (
              <>
                <div className="w-3.5 h-3.5 border-2 border-black border-t-transparent rounded-full animate-spin" />
                <span>Switching Context...</span>
              </>
            ) : (
              <>
                <span>Login as This Admin</span>
                <ArrowRight size={13} />
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
