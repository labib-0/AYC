"use client";

import React, { useEffect, useRef, Suspense } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import {
  META_PIXEL_ID,
  isMetaPixelAllowed,
  trackMetaPageView,
} from "@/lib/analytics/meta-pixel";
import { ADMIN_BASE_PATH, isAnyAdminRoutePath } from "@/config/site-urls";

/**
 * MetaPixelHead — Injected into the document <head> on approved customer storefront routes.
 *
 * Implements the official Meta Pixel base script:
 * - Initializes Pixel ID 754750877548700
 * - Dispatches the canonical initial PageView event
 * - Includes <noscript> fallback image
 * - Strictly gated by environment and approved production hostname check
 */
export function MetaPixelHead() {
  const pixelId = META_PIXEL_ID;
  const isEnabled = process.env.NEXT_PUBLIC_META_PIXEL_ENABLED === "true";

  // If globally disabled in environment, emit zero HTML tags
  if (!isEnabled) {
    return null;
  }

  const baseScript = `
    if ((window.location.hostname === 'ayaanclothing.com' || window.location.hostname === 'www.ayaanclothing.com' || window.__AYC_ALLOW_TEST_META_PIXEL__) && !window.location.pathname.startsWith('${ADMIN_BASE_PATH}') && !window.location.pathname.startsWith('/ayc') && !window.location.pathname.startsWith('/admin')) {
      !function(f,b,e,v,n,t,s)
      {if(f.fbq)return;n=f.fbq=function(){n.callMethod?
      n.callMethod.apply(n,arguments):n.queue.push(arguments)};
      if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version='2.0';
      n.queue=[];
      t=b.createElement(e);t.async=!0;
      t.src=v;s=b.getElementsByTagName(e)[0];
      s.parentNode.insertBefore(t,s)}(window, document,'script',
      'https://connect.facebook.net/en_US/fbevents.js');

      fbq('init', '${pixelId}');
      fbq('track', 'PageView');
    }
  `;

  return (
    <>
      <script
        id="meta-pixel-base"
        dangerouslySetInnerHTML={{ __html: baseScript }}
      />
      <noscript>
        <img
          height="1"
          width="1"
          style={{ display: "none" }}
          src={`https://www.facebook.com/tr?id=${pixelId}&ev=PageView&noscript=1`}
          alt=""
        />
      </noscript>
    </>
  );
}

/**
 * Inner tracker tracking Next.js client-side route transitions (SPA navigation).
 */
function MetaPixelTrackerInner() {
  const pathname = usePathname();
  const searchParams = useSearchParams();

  // Flag indicating if this is the initial document mount
  const isInitialMountRef = useRef<boolean>(true);
  // Last tracked path key to prevent duplicate fires on re-renders or identical paths
  const lastTrackedKeyRef = useRef<string | null>(null);

  useEffect(() => {
    if (!pathname) return;

    // Defense-in-depth: Exclude admin routes (active and retired)
    if (isAnyAdminRoutePath(pathname)) {
      return;
    }

    const cleanPath = pathname.split("#")[0] || "/";

    // Deduplication & Initial Page Load handling:
    // On the initial document load, the MetaPixelHead base snippet in <head>
    // already executed fbq('track', 'PageView'). Firing it here would duplicate
    // the initial PageView event.
    if (isInitialMountRef.current) {
      isInitialMountRef.current = false;
      lastTrackedKeyRef.current = cleanPath;
      return;
    }

    // If navigated to the same path, skip emission
    if (lastTrackedKeyRef.current === cleanPath) {
      return;
    }

    // Only dispatch virtual PageView if allowed in current environment and route
    if (isMetaPixelAllowed(pathname)) {
      trackMetaPageView({ isVirtual: true });
      lastTrackedKeyRef.current = cleanPath;
    }
  }, [pathname, searchParams]);

  return null;
}

/**
 * MetaPixelTracker
 *
 * Reusable client tracking component that captures client-side route transitions:
 * - Omits duplicate initial PageView on landing
 * - Dispatches single virtual PageView on client-side route changes
 * - Excludes admin routes
 * - Safe against re-renders and hash navigation
 */
export function MetaPixelTracker() {
  return (
    <Suspense fallback={null}>
      <MetaPixelTrackerInner />
    </Suspense>
  );
}

export default MetaPixelTracker;
