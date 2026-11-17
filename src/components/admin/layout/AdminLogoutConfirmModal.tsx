"use client";

import React, { useEffect, useRef, useState, useCallback } from "react";
import { createPortal } from "react-dom";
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
  const [mounted, setMounted] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const cancelButtonRef = useRef<HTMLButtonElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLElement | null>(null);

  // Client-side hydration portal mounting check
  useEffect(() => {
    setMounted(true);
  }, []);

  // Helper to get all interactive focusable elements within dialog
  const getFocusableElements = useCallback((): HTMLElement[] => {
    if (!dialogRef.current) return [];
    const selector =
      'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
    return Array.from(dialogRef.current.querySelectorAll<HTMLElement>(selector)).filter(
      (el) => el.offsetParent !== null || el.offsetWidth > 0 || el.offsetHeight > 0
    );
  }, []);

  // Safe close handler that restores focus to original trigger element
  const handleClose = useCallback(() => {
    if (submitting) return;
    setError(null);
    onClose();
    setTimeout(() => {
      if (triggerRef.current && typeof triggerRef.current.focus === "function") {
        triggerRef.current?.focus();
      }
    }, 10);
  }, [submitting, onClose]);

  // Lock document scroll while confirmation modal is open
  useEffect(() => {
    if (!isOpen) return;
    const originalOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = originalOverflow;
    };
  }, [isOpen]);

  // Capture trigger element on open and place initial focus inside modal
  useEffect(() => {
    if (isOpen) {
      triggerRef.current = (document.activeElement as HTMLElement) || null;
      setSubmitting(false);
      setError(null);
      const timer = setTimeout(() => {
        cancelButtonRef.current?.focus();
      }, 50);
      return () => clearTimeout(timer);
    }
  }, [isOpen]);

  // Handle Tab focus trap and Escape key navigation
  useEffect(() => {
    if (!isOpen) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (!submitting) {
          e.preventDefault();
          handleClose();
        }
        return;
      }

      if (e.key === "Tab") {
        const focusables = getFocusableElements();
        if (focusables.length === 0) {
          e.preventDefault();
          return;
        }

        const first = focusables[0];
        const last = focusables[focusables.length - 1];

        if (e.shiftKey) {
          // Shift + Tab: wrap from first to last
          if (document.activeElement === first || !dialogRef.current?.contains(document.activeElement)) {
            e.preventDefault();
            last.focus();
          }
        } else {
          // Tab: wrap from last to first
          if (document.activeElement === last || !dialogRef.current?.contains(document.activeElement)) {
            e.preventDefault();
            first.focus();
          }
        }
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, submitting, handleClose, getFocusableElements]);

  if (!isOpen || !mounted || typeof document === "undefined") return null;

  const handleConfirm = async () => {
    if (submitting) return; // Prevent duplicate submission
    setSubmitting(true);
    setError(null);
    try {
      await onConfirm();
    } catch (err: unknown) {
      setSubmitting(false);
      const message =
        err instanceof Error ? err.message : "Failed to sign out. Please check connection and try again.";
      setError(message);
    }
  };

  const modalElement = (
    <div
      className="fixed inset-0 z-[9999] flex items-center justify-center p-4 sm:p-6 bg-black/60 backdrop-blur-sm overflow-y-auto animate-in fade-in duration-200"
      role="dialog"
      aria-modal="true"
      aria-labelledby="logout-dialog-title"
      aria-describedby="logout-dialog-description"
      ref={dialogRef}
      onClick={handleClose}
    >
      <div
        className="relative w-full max-w-md my-auto bg-card border border-border/80 rounded-2xl shadow-2xl overflow-hidden p-6 space-y-5 animate-in zoom-in-95 duration-200"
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

        {/* Failed logout error banner */}
        {error && (
          <div
            role="alert"
            className="p-3 rounded-xl bg-destructive/10 border border-destructive/20 text-destructive text-xs flex items-center gap-2"
          >
            <AlertCircle size={15} className="shrink-0" />
            <span className="font-sans">{error}</span>
          </div>
        )}

        <div className="flex items-center justify-end gap-3 pt-2 border-t border-border/60">
          <button
            type="button"
            ref={cancelButtonRef}
            id="btn-cancel-admin-logout"
            onClick={handleClose}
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

  return createPortal(modalElement, document.body);
}
