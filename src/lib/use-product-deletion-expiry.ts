"use client";

import { useEffect, useState } from "react";
import { getProductDeletionCutoff, type ProductDeletionCutoff } from "./product-lifecycle";

export function watchProductDeletionExpiry(cutoff: number | null, onCheck: (now: number) => void): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const checkExpiry = () => {
    if (timer) clearTimeout(timer);
    const now = Date.now();
    onCheck(now);
    if (cutoff !== null && cutoff > now) {
      // Browser timers overflow beyond ~24.8 days; re-check longer schedules safely.
      timer = setTimeout(checkExpiry, Math.min(cutoff - now, 2_147_483_647));
    }
  };
  checkExpiry();
  if (cutoff === null) return () => {};
  window.addEventListener("pageshow", checkExpiry);
  document.addEventListener("visibilitychange", checkExpiry);
  return () => {
    if (timer) clearTimeout(timer);
    window.removeEventListener("pageshow", checkExpiry);
    document.removeEventListener("visibilitychange", checkExpiry);
  };
}

/** Remove already-loaded products at the server cutoff, including restored browser tabs. */
export function useProductDeletionExpiry(product?: ProductDeletionCutoff | null): boolean {
  const cutoff = getProductDeletionCutoff(product);
  const [checkedAt, setCheckedAt] = useState(() => Date.now());

  useEffect(() => watchProductDeletionExpiry(cutoff, setCheckedAt), [cutoff]);

  return cutoff !== null && cutoff <= checkedAt;
}
