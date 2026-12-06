"use client";

import { useCallback, useEffect, useRef, useState } from "react";

/**
 * Checks whether a CSP violation event blocked framing or plugin execution for a blob: preview.
 */
export function isBlobFrameCspViolation(
  event: Pick<SecurityPolicyViolationEvent, "effectiveDirective" | "violatedDirective" | "blockedURI">
): string | null {
  const directive = event.effectiveDirective || event.violatedDirective || "";
  const blockedUri = event.blockedURI || "";
  const targetsFrameOrObject =
    directive.startsWith("frame-src") || directive.startsWith("object-src");
  const targetsBlob =
    blockedUri === "blob" ||
    blockedUri.startsWith("blob:") ||
    blockedUri === "";

  return targetsFrameOrObject && targetsBlob ? directive : null;
}

/**
 * Monitors browser CSP violations and iframe error signals when previewing a blob: document URL.
 */
export function useBlobIframeCspGuard(active: boolean) {
  const [blockedDirective, setBlockedDirective] = useState<string | null>(null);
  const blockedRef = useRef(false);

  const resetBlock = useCallback(() => {
    blockedRef.current = false;
    setBlockedDirective(null);
  }, []);

  const markBlocked = useCallback((directive: string = "frame-src") => {
    blockedRef.current = true;
    setBlockedDirective(directive);
  }, []);

  useEffect(() => {
    if (!active) return;

    const handleViolation = (event: SecurityPolicyViolationEvent) => {
      const directive = isBlobFrameCspViolation(event);
      if (directive) {
        markBlocked(directive);
      }
    };

    window.addEventListener("securitypolicyviolation", handleViolation, true);
    return () => {
      window.removeEventListener("securitypolicyviolation", handleViolation, true);
    };
  }, [active, markBlocked]);

  return {
    blockedDirective,
    isBlocked: blockedDirective !== null,
    blockedRef,
    resetBlock,
    markBlocked,
  };
}
