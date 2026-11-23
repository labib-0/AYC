"use client";

import React, { useState, useEffect, useRef, useCallback } from "react";
import { Minus, Plus, Loader2 } from "lucide-react";
import { CartItem } from "@/lib/CartContext";

export interface CartQuantityInputProps {
  item: CartItem;
  moq?: number;
  availableStock?: number;
  isFullStock?: boolean;
  isUpdating?: boolean;
  onUpdateQuantity: (item: CartItem, newQty: number) => Promise<void> | void;
  size?: "sm" | "md";
  className?: string;
}

export default function CartQuantityInput({
  item,
  moq: propMoq,
  availableStock: propStock,
  isFullStock = false,
  isUpdating = false,
  onUpdateQuantity,
  size = "sm",
  className = "",
}: CartQuantityInputProps) {
  const itemMoq = propMoq ?? (item.product?.moq || 1);
  const currentQty = item.quantity;
  const availableStock = propStock ?? (Number(item.product?.availableStock ?? item.product?.stock) || 999999);

  // Local draft state for direct keyboard typing
  const [draftValue, setDraftValue] = useState<string>(String(currentQty));
  const [isFocused, setIsFocused] = useState<boolean>(false);
  const inputRef = useRef<HTMLInputElement>(null);

  // Keep draftValue in sync with authoritative item.quantity when not actively focused
  useEffect(() => {
    if (!isFocused) {
      setDraftValue(String(currentQty));
    }
  }, [currentQty, isFocused]);

  // Normalize and commit valid quantity
  const commitQuantity = useCallback(
    (raw: string) => {
      const parsed = parseInt(raw.replace(/[^\d]/g, ""), 10);

      // If invalid or empty, revert cleanly to current quantity
      if (isNaN(parsed) || parsed <= 0) {
        setDraftValue(String(currentQty));
        return;
      }

      // If item is at full stock, prevent manual modification above available stock
      if (isFullStock && parsed > currentQty) {
        setDraftValue(String(currentQty));
        return;
      }

      // 1. Lower bound: must be at least MOQ
      let normalized = Math.max(itemMoq, parsed);

      // 2. Exact multiple of MOQ rule (exempt if customer selects the exact available stock)
      if (itemMoq > 1 && normalized % itemMoq !== 0 && (availableStock <= 0 || normalized !== availableStock)) {
        // Round to nearest MOQ multiple
        normalized = Math.max(itemMoq, Math.round(normalized / itemMoq) * itemMoq);
      }

      // 3. Upper bound: cannot exceed live available stock
      if (availableStock > 0 && normalized > availableStock) {
        // Clamp to exact available stock if next increment would exceed it
        normalized = availableStock;
      }

      setDraftValue(String(normalized));

      // Trigger update only if different from active quantity
      if (normalized !== currentQty) {
        onUpdateQuantity(item, normalized);
      }
    },
    [currentQty, itemMoq, isFullStock, availableStock, item, onUpdateQuantity]
  );

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    // Allow typing only numeric characters or temporary empty string while deleting
    const val = e.target.value.replace(/[^\d]/g, "");
    setDraftValue(val);
  };

  const handleFocus = (e: React.FocusEvent<HTMLInputElement>) => {
    setIsFocused(true);
    // Select all on click/focus for instant overwrite capability
    e.currentTarget.select();
  };

  const handleBlur = () => {
    setIsFocused(false);
    commitQuantity(draftValue);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") {
      e.preventDefault();
      inputRef.current?.blur();
    } else if (e.key === "Escape") {
      e.preventDefault();
      setDraftValue(String(currentQty));
      inputRef.current?.blur();
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      if (!isFullStock && !isUpdating) {
        const next = currentQty + itemMoq;
        if (availableStock > 0 && next > availableStock) {
          if (currentQty < availableStock) {
            commitQuantity(String(availableStock));
          }
        } else {
          commitQuantity(String(next));
        }
      }
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      if (!isUpdating && currentQty > itemMoq) {
        let next: number;
        if (availableStock > 0 && currentQty === availableStock && currentQty % itemMoq !== 0) {
          next = Math.max(itemMoq, Math.floor((currentQty - 1) / itemMoq) * itemMoq);
        } else {
          next = Math.max(itemMoq, currentQty - itemMoq);
        }
        commitQuantity(String(next));
      }
    }
  };

  const handleDecrement = () => {
    if (isUpdating || currentQty <= itemMoq) return;
    let nextQty: number;
    if (availableStock > 0 && currentQty === availableStock && currentQty % itemMoq !== 0) {
      // Step down from non-multiple maximum stock to the nearest lower valid step multiple
      nextQty = Math.max(itemMoq, Math.floor((currentQty - 1) / itemMoq) * itemMoq);
    } else {
      nextQty = Math.max(itemMoq, currentQty - itemMoq);
    }
    commitQuantity(String(nextQty));
  };

  const handleIncrement = () => {
    if (isUpdating || isFullStock) return;
    const nextQty = currentQty + itemMoq;
    if (availableStock > 0 && nextQty > availableStock) {
      // If next step exceeds available stock but current quantity is below it, advance to exact available stock
      if (currentQty < availableStock) {
        commitQuantity(String(availableStock));
      }
      return;
    }
    commitQuantity(String(nextQty));
  };

  const isAtMin = currentQty <= itemMoq;
  const isAtMax = availableStock > 0 && currentQty >= availableStock;

  const isSmall = size === "sm";

  return (
    <div
      className={`inline-flex items-center border border-border rounded-md bg-background shadow-2xs ${
        isSmall ? "h-6.5 sm:h-7" : "h-7 sm:h-8"
      } ${className}`}
      data-cart-quantity-stepper
    >
      {/* Minus Button */}
      <button
        type="button"
        onClick={handleDecrement}
        disabled={isAtMin || isUpdating}
        className={`${
          isSmall ? "w-5.5 sm:w-6" : "w-6 sm:w-7"
        } h-full flex items-center justify-center hover:bg-secondary rounded-l-md transition-colors text-xs font-bold disabled:opacity-30 disabled:hover:bg-transparent disabled:cursor-not-allowed cursor-pointer text-muted-foreground hover:text-foreground`}
        aria-label={`Decrease quantity of ${item.product?.name || "item"}`}
        tabIndex={-1}
      >
        <Minus className={isSmall ? "w-2.5 h-2.5 sm:w-3 sm:h-3" : "w-3 h-3"} />
      </button>

      {/* Direct Numeric Keyboard Input */}
      <div className="relative flex items-center justify-center">
        <input
          ref={inputRef}
          type="text"
          inputMode="numeric"
          pattern="[0-9]*"
          autoComplete="off"
          value={draftValue}
          onChange={handleInputChange}
          onFocus={handleFocus}
          onBlur={handleBlur}
          onKeyDown={handleKeyDown}
          disabled={isUpdating || isFullStock}
          title={isFullStock ? "Full stock quantity is fixed" : "Click to type quantity directly"}
          className={`${
            isSmall
              ? "w-11 sm:w-13 px-0.5 text-xs"
              : "w-14 sm:w-16 px-1 text-xs sm:text-sm"
          } h-full text-center font-bold tabular-nums bg-transparent text-foreground border-0 focus:outline-hidden focus:ring-1 focus:ring-primary/40 focus:bg-secondary/20 rounded-none disabled:opacity-40 disabled:cursor-not-allowed`}
          aria-label={`Quantity for ${item.product?.name || "product"}`}
          data-cart-quantity-input
        />
        {isUpdating && (
          <div className="absolute inset-0 flex items-center justify-center bg-background/80 backdrop-blur-2xs">
            <Loader2 className="w-3 h-3 animate-spin text-primary" />
          </div>
        )}
      </div>

      {/* Plus Button */}
      <button
        type="button"
        onClick={handleIncrement}
        disabled={isAtMax || isUpdating}
        title={isFullStock ? "Full stock quantity is already selected" : isAtMax ? "Maximum available stock reached" : undefined}
        className={`${
          isSmall ? "w-5.5 sm:w-6" : "w-6 sm:w-7"
        } h-full flex items-center justify-center hover:bg-secondary rounded-r-md transition-colors text-xs font-bold disabled:opacity-30 disabled:hover:bg-transparent disabled:cursor-not-allowed cursor-pointer text-muted-foreground hover:text-foreground`}
        aria-label={`Increase quantity of ${item.product?.name || "item"}`}
        tabIndex={-1}
      >
        <Plus className={isSmall ? "w-2.5 h-2.5 sm:w-3 sm:h-3" : "w-3 h-3"} />
      </button>
    </div>
  );
}
