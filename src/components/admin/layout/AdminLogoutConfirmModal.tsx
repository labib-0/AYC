"use client";

import React, { useEffect, useRef, useState } from "react";
import { LogOut, Loader2, AlertCircle } from "lucide-react";

export interface AdminLogoutConfirmModalProps {
  isOpen: boolean;
  onClose: () => void;
  onConfirm: () => Promise<void>;
  adminName?: string;
}

export default function AdminLogoutConfirmModal({
  isOpen,
  onClose,
  onConfirm,
  adminName,
}: AdminLogoutConfirmModalProps) {
  const [submitting, setSubmitting] = useState(false);
  const cancelButtonRef = useRef<HTMLButtonElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);

  // Focus cancel button on open for safe keyboard navigation
  useEffect(() => {
    if (isOpen) {
      setSubmitting(false);
      const timer = setTimeout(() => {
        cancelButtonRef.current?.focus();
      }, 50);
      return () => clearTimeout(timer);
    }
  }, [isOpen]);

  // Handle Escape key to dismiss dialog safely without logging out
  useEffect(() => {
    if (!isOpen) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !submitting) {
        e.preventDefault();
        onClose();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, submitting, onClose]);

  if (!isOpen) return null;

  const handleConfirm = async () => {
    if (submitting) return; // Prevent duplicate submission
    setSubmitting(true);
    try {
      await onConfirm();
    } catch {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-in fade-in duration-200"
      role="dialog"
      aria-modal="true"
      aria-labelledby="logout-dialog-title"
      aria-describedby="logout-dialog-description"
      ref={dialogRef}
    >
      <div
        className="w-full max-w-md bg-card border border-border/80 rounded-2xl shadow-2xl overflow-hidden p-6 space-y-5 animate-in zoom-in-95 duration-200"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start gap-4">
          <div className="w-11 h-11 rounded-xl bg-red-500/10 text-red-600 dark:text-red-400 flex items-center justify-center shrink-0">
            <LogOut size={22} />
          </div>
          <div className="space-y-1.5 flex-1 min-w-0">
            <h2
              id="logout-dialog-title"
              className="text-base font-bold text-foreground font-sans tracking-tight"
            >
              Sign Out of Admin Portal?
            </h2>
            <p
              id="logout-dialog-description"
              className="text-xs text-muted-foreground font-sans leading-relaxed"
            >
              {adminName ? (
                <>
                  You are currently signed in as <strong className="text-foreground">{adminName}</strong>.
                </>
              ) : (
                "You are about to end your administrative session."
              )}{" "}
              Signing out will terminate your administrative tokens and sessions. Any unsaved edits will be discarded.
            </p>
          </div>
        </div>

        <div className="flex items-center justify-end gap-3 pt-2 border-t border-border/60">
          <button
            type="button"
            ref={cancelButtonRef}
            id="btn-cancel-admin-logout"
            onClick={onClose}
            disabled={submitting}
            className="px-4 py-2 rounded-xl border border-border/80 bg-secondary/50 hover:bg-secondary text-xs font-semibold text-muted-foreground hover:text-foreground transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
          >
            Cancel
          </button>
          <button
            type="button"
            id="btn-confirm-admin-logout"
            onClick={handleConfirm}
            disabled={submitting}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-semibold shadow-xs hover:shadow-md transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {submitting ? (
              <>
                <Loader2 size={13} className="animate-spin" />
                <span>Signing out...</span>
              </>
            ) : (
              <>
                <LogOut size={13} />
                <span>Confirm Sign Out</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
