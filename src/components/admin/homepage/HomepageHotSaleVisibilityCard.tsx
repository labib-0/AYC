"use client";

import React, { useState, useEffect, useCallback } from "react";
import { Flame, Loader2 } from "lucide-react";
import { homepageService } from "@/services/homepage.service";

export interface HomepageHotSaleVisibilityCardProps {
  initialVisible?: boolean;
  showToast?: (message: string, type: "success" | "error") => void;
  disabled?: boolean;
  onVisibilityChange?: (visible: boolean) => void;
}

export default function HomepageHotSaleVisibilityCard({
  initialVisible,
  showToast,
  disabled = false,
  onVisibilityChange,
}: HomepageHotSaleVisibilityCardProps) {
  const [isVisible, setIsVisible] = useState<boolean>(
    initialVisible !== undefined ? initialVisible : true
  );
  const [loading, setLoading] = useState(initialVisible === undefined);
  const [updating, setUpdating] = useState(false);

  // Sync if initialVisible changes from parent
  useEffect(() => {
    if (initialVisible !== undefined) {
      setIsVisible(initialVisible);
      setLoading(false);
    }
  }, [initialVisible]);

  // If initialVisible wasn't provided, fetch it
  useEffect(() => {
    if (initialVisible === undefined) {
      let isMounted = true;
      (async () => {
        try {
          const data = await homepageService.getAdminHomepageData();
          if (isMounted) {
            setIsVisible(Boolean(data.hot_sale_visible ?? true));
          }
        } catch {
          // Keep default
        } finally {
          if (isMounted) setLoading(false);
        }
      })();
      return () => {
        isMounted = false;
      };
    }
  }, [initialVisible]);

  const handleToggle = useCallback(
    async (targetState: boolean) => {
      if (disabled || updating || loading || isVisible === targetState) return;

      setUpdating(true);
      try {
        const result = await homepageService.updateHotSaleVisibility(targetState);
        setIsVisible(result);
        onVisibilityChange?.(result);
        const msg = result
          ? "Hot Sale is now visible on the storefront."
          : "Hot Sale is now hidden from the storefront.";
        showToast?.(msg, "success");
      } catch (err: unknown) {
        const msg =
          err instanceof Error
            ? err.message
            : "Failed to update Hot Sale visibility.";
        showToast?.(msg, "error");
      } finally {
        setUpdating(false);
      }
    },
    [disabled, updating, loading, isVisible, onVisibilityChange, showToast]
  );

  return (
    <div className="rounded-2xl border border-border/80 bg-card p-4 sm:p-5 shadow-2xs">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        {/* Left Column: Title, Description, Concise Status */}
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <div
              className={`flex h-7 w-7 items-center justify-center rounded-lg border transition-colors ${
                isVisible
                  ? "bg-amber-500/10 text-amber-600 border-amber-500/20"
                  : "bg-muted text-muted-foreground border-border"
              }`}
            >
              <Flame size={15} />
            </div>
            <h2 className="text-sm sm:text-base font-semibold text-foreground tracking-tight">
              HOT SALE
            </h2>
          </div>

          <p className="text-xs text-muted-foreground">
            Automatically displays 12 randomly selected products in the storefront.
          </p>

          {/* Status Indicator */}
          <div className="pt-0.5">
            {loading ? (
              <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <Loader2 size={12} className="animate-spin" />
                <span>Checking status…</span>
              </div>
            ) : updating ? (
              <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <Loader2 size={12} className="animate-spin" />
                <span>Updating status…</span>
              </div>
            ) : (
              <div className="flex items-center gap-1.5">
                <span
                  className={`h-2 w-2 rounded-full ${
                    isVisible ? "bg-emerald-500" : "bg-zinc-400"
                  }`}
                />
                <span className="text-xs font-medium text-foreground">
                  {isVisible ? "Visible" : "Hidden"}
                </span>
              </div>
            )}
          </div>
        </div>

        {/* Right Column: Segmented ON / OFF Control */}
        <div className="flex items-center gap-3 shrink-0 self-start sm:self-auto">
          <div
            className={`inline-flex items-center p-1 rounded-full border border-border bg-secondary/60 ${
              disabled || updating || loading ? "opacity-60 pointer-events-none" : ""
            }`}
            role="group"
            aria-label="Hot Sale Visibility"
          >
            {/* ON = Hot Sale Visible */}
            <button
              type="button"
              id="btn-hot-sale-on"
              onClick={() => handleToggle(true)}
              disabled={disabled || updating || loading}
              aria-pressed={isVisible}
              className={`px-3.5 py-1.5 rounded-full text-xs font-semibold uppercase tracking-wider transition-all cursor-pointer ${
                isVisible
                  ? "bg-emerald-600 text-white shadow-xs"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              ON
            </button>

            {/* OFF = Hot Sale Hidden */}
            <button
              type="button"
              id="btn-hot-sale-off"
              onClick={() => handleToggle(false)}
              disabled={disabled || updating || loading}
              aria-pressed={!isVisible}
              className={`px-3.5 py-1.5 rounded-full text-xs font-semibold uppercase tracking-wider transition-all cursor-pointer ${
                !isVisible
                  ? "bg-zinc-800 dark:bg-zinc-700 text-white shadow-xs"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              OFF
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
