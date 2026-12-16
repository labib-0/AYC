"use client";

import React, { useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Check, Copy } from "lucide-react";
import { renderFormattedProductDescription } from "@/lib/product-description";

export interface ProductDescriptionContentProps {
  description?: string | null;
  brandVisual?: React.ReactNode;
}

/**
 * Renders the full expanded product description safely with Copy Description
 * and optional inline brand badge strip (no collapse truncation).
 */
export default function ProductDescriptionContent({
  description,
  brandVisual,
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
  const [copyStatus, setCopyStatus] = useState<"idle" | "copied" | "error">("idle");

  useLayoutEffect(() => {
    setCopyStatus("idle");
  }, [normalizedDescription]);

  async function copyDescription() {
    const text = bodyRef.current?.innerText.trim();
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopyStatus("copied");
    } catch {
      setCopyStatus("error");
    }
  }

  if (!normalizedDescription || !formattedNodes) {
    if (!brandVisual) {
      return null;
    }
    return <div className="pdp-desc-copy-wrap">{brandVisual}</div>;
  }

  return (
    <div className="pdp-desc-copy-wrap">
      <div className="pdp-desc-copy-toolbar">
        <button type="button" className="pdp-utility-btn" onClick={copyDescription}>
          {copyStatus === "copied" ? <Check size={14} aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />}
          Copy Description
        </button>
        {copyStatus !== "idle" && (
          <span className="text-xs text-muted-foreground" role="status">
            {copyStatus === "copied"
              ? "Description copied."
              : "Could not copy. Select the description text to copy it manually."}
          </span>
        )}
      </div>

      {brandVisual}

      <div id={regionId} ref={bodyRef} className="pdp-desc-body">
        {formattedNodes}
      </div>
    </div>
  );
}
