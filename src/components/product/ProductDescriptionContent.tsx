"use client";

import React, { useCallback, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, ChevronUp } from "lucide-react";
import { renderFormattedProductDescription } from "@/lib/product-description";

export interface ProductDescriptionContentProps {
  description?: string | null;
}

const COLLAPSED_LINE_COUNT = 4;

/**
 * Renders formatted product description copy safely with a responsive ~4-line
 * collapsed preview and inline "View more" / "View less" toggle when content overflows.
 */
export default function ProductDescriptionContent({
  description,
}: ProductDescriptionContentProps) {
  const normalizedDescription = useMemo(
    () => (typeof description === "string" ? description.trim() : ""),
    [description]
  );
  const formattedNodes = useMemo(
    () =>
      normalizedDescription
        ? renderFormattedProductDescription(normalizedDescription)
        : null,
    [normalizedDescription]
  );

  const regionId = useId();
  const bodyRef = useRef<HTMLDivElement>(null);
  const [isExpanded, setIsExpanded] = useState(false);
  const [needsToggle, setNeedsToggle] = useState(false);
  const [collapsedMaxHeight, setCollapsedMaxHeight] = useState<number>(88);

  const measureOverflow = useCallback(() => {
    const el = bodyRef.current;
    if (!el || typeof window === "undefined") {
      setNeedsToggle(false);
      return;
    }

    const computed = window.getComputedStyle(el);
    const parsedLineHeight = parseFloat(computed.lineHeight);
    const fontSize = parseFloat(computed.fontSize) || 13.5;
    const lineHeight = Number.isFinite(parsedLineHeight)
      ? parsedLineHeight
      : fontSize * 1.65;
    const limitPx = Math.ceil(lineHeight * COLLAPSED_LINE_COUNT);

    setCollapsedMaxHeight(limitPx);
    setNeedsToggle(el.scrollHeight > limitPx + 3);
  }, []);

  useLayoutEffect(() => {
    setIsExpanded(false);
  }, [normalizedDescription]);

  useLayoutEffect(() => {
    measureOverflow();

    const el = bodyRef.current;
    if (!el) return;

    if (typeof ResizeObserver !== "undefined") {
      const observer = new ResizeObserver(() => measureOverflow());
      observer.observe(el);
      return () => observer.disconnect();
    }

    window.addEventListener("resize", measureOverflow);
    return () => window.removeEventListener("resize", measureOverflow);
  }, [measureOverflow, normalizedDescription]);

  if (!normalizedDescription || !formattedNodes) {
    return null;
  }

  const showFadeMask = !isExpanded && needsToggle;

  return (
    <div className="pdp-desc-copy-wrap">
      <div
        id={regionId}
        ref={bodyRef}
        className={`pdp-desc-body ${isExpanded ? "is-expanded" : "is-collapsed"} ${
          showFadeMask ? "has-fade" : ""
        }`.trim()}
        style={
          !isExpanded
            ? { maxHeight: `${collapsedMaxHeight}px` }
            : undefined
        }
      >
        {formattedNodes}
      </div>

      {needsToggle && (
        <button
          type="button"
          className="pdp-desc-toggle-btn"
          aria-expanded={isExpanded}
          aria-controls={regionId}
          onClick={() => setIsExpanded((prev) => !prev)}
        >
          <span>{isExpanded ? "View less" : "View more"}</span>
          {isExpanded ? (
            <ChevronUp size={15} aria-hidden="true" />
          ) : (
            <ChevronDown size={15} aria-hidden="true" />
          )}
        </button>
      )}
    </div>
  );
}
