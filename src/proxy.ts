import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

import { GEO_BLOCKED_HTML } from '@/lib/geo-block-page';

/**
 * Proxy (formerly Middleware) — Next.js 16+
 *
 * Handles subdomain-based admin routing:
 *   admin.localhost  →  /admin/*
 *   admin.*          →  /admin/*
 *
 * And enforces Bangladesh Customer Storefront Access Control via
 * authoritative internal Laravel GeoIP check.
 *
 * The function MUST be named `proxy` (or be the default export)
 * per the Next.js 16 file convention.
 */
export async function proxy(request: NextRequest) {
  const url = request.nextUrl;
  const hostname = request.headers.get('host') || '';

  // Remove port if present for consistent checking
  const currentHost = hostname.replace(`:${url.port}`, '');

  // ── Sitemap & Metadata URL Normalization ─────────────────────────────────
  // Handle requests with leading multiple slashes (e.g. //sitemap.xml when submitted
  // with a leading slash in Google Search Console's prefix-anchored input field).
  // Internally rewrite directly to canonical path instead of issuing an HTTP 308 redirect,
  // preventing crawler "Couldn't fetch" errors.
  if (url.pathname !== '/sitemap.xml' && /^\/+sitemap\.xml\/?$/i.test(url.pathname)) {
    url.pathname = '/sitemap.xml';
    return NextResponse.rewrite(url);
  }
  if (url.pathname !== '/robots.txt' && /^\/+robots\.txt\/?$/i.test(url.pathname)) {
    url.pathname = '/robots.txt';
    return NextResponse.rewrite(url);
  }

  const adminAppUrl = process.env.NEXT_PUBLIC_ADMIN_APP_URL
    ? new URL(process.env.NEXT_PUBLIC_ADMIN_APP_URL)
    : null;

  // Dedicated admin subdomain (legacy or explicit subdomain host like admin.ayaanclothing.com or admin.localhost)
  const isExplicitAdminSubdomain =
    currentHost === 'admin.localhost' ||
    currentHost.startsWith('admin.') ||
    (adminAppUrl && adminAppUrl.hostname.startsWith('admin.') && currentHost === adminAppUrl.hostname);

  const isPort3001 = url.port === '3001' || hostname.includes(':3001');

  const isAdminGateway =
    request.headers.get('x-admin-app') === 'true' ||
    request.headers.get('x-is-admin-host') === '1' ||
    isPort3001;

  const isPathAyc = url.pathname === '/ayc' || url.pathname.startsWith('/ayc/');
  const isPathAdmin = url.pathname === '/admin' || url.pathname.startsWith('/admin/');

  // Retired legacy /admin: explicitly return 404 Not Found (Do NOT redirect to /ayc)
  if (isPathAdmin) {
    url.pathname = '/_not-found';
    return NextResponse.rewrite(url, { status: 404 });
  }

  // If on explicit admin subdomain or port 3001 with unprefixed routes, rewrite to /ayc/*
  if (isExplicitAdminSubdomain || (isPort3001 && !isPathAyc)) {
    const requestHeaders = new Headers(request.headers);
    requestHeaders.set('x-is-admin-host', '1');
    requestHeaders.set('x-admin-app', 'true');

    // If on admin domain and accessing /login, rewrite to /ayc
    if (url.pathname === '/login') {
      url.pathname = '/ayc';
      return NextResponse.rewrite(url, {
        request: {
          headers: requestHeaders,
        },
      });
    }

    // Preserve authentication and static paths without /ayc prefix
    if (
      !url.pathname.startsWith('/ayc') &&
      !url.pathname.startsWith('/api')
    ) {
      url.pathname = url.pathname === '/' ? '/ayc/dashboard' : `/ayc${url.pathname}`;
      return NextResponse.rewrite(url, {
        request: {
          headers: requestHeaders,
        },
      });
    }

    return NextResponse.next({
      request: {
        headers: requestHeaders,
      },
    });
  }

  // If this is an authoritative admin path (/ayc/*) or trusted admin gateway (port 3001), proceed immediately.
  // The administrative portal is NEVER subject to customer storefront country restrictions.
  // Spoofed client headers on customer routes (!isPathAyc) are rejected from bypassing the storefront gate.
  if (isPathAyc || isAdminGateway) {
    if (isPathAyc || isPort3001 || isExplicitAdminSubdomain) {
      const requestHeaders = new Headers(request.headers);
      requestHeaders.set('x-is-admin-host', '1');
      requestHeaders.set('x-admin-app', 'true');
      requestHeaders.set('x-pathname', url.pathname);

      return NextResponse.next({
        request: {
          headers: requestHeaders,
        },
      });
    }
  }

  // Skip static assets and non-storefront paths
  const pathname = url.pathname;
  if (
    pathname.startsWith('/api') ||
    pathname.startsWith('/storage') ||
    pathname.startsWith('/_next') ||
    pathname.endsWith('.ico') ||
    pathname.endsWith('.png') ||
    pathname.endsWith('.jpg') ||
    pathname.endsWith('.jpeg') ||
    pathname.endsWith('.svg') ||
    pathname.endsWith('.webp') ||
    pathname.endsWith('.woff') ||
    pathname.endsWith('.woff2') ||
    pathname.endsWith('.ttf') ||
    pathname.endsWith('.css') ||
    pathname.endsWith('.js') ||
    pathname.endsWith('.txt') ||
    pathname.endsWith('.xml') ||
    pathname.endsWith('.webmanifest')
  ) {
    return NextResponse.next();
  }

  // ── Customer Storefront Access Check (Authoritative Server Enforcement) ──
  // Enforces storefront access restriction across the entire customer-facing storefront:
  // Homepage, products, categories, brands, collections, search, cart, wishlist,
  // customer account (/dashboard, /profile), auth (/login, /signup), RFQ, and legal pages.
  //
  // Authenticated administrators can preview the customer storefront from Bangladesh
  // via an HttpOnly short-lived preview grant cookie (ayc_admin_preview).
  try {
    let rawApiUrl = process.env.INTERNAL_API_URL || 'http://127.0.0.1:8000/api/v1';
    if (rawApiUrl.startsWith('https://') || rawApiUrl.includes('ayaanclothing.com')) {
      rawApiUrl = 'http://127.0.0.1:8000/api/v1';
    }

    const isProd = process.env.NODE_ENV === 'production';
    const internalSecret = process.env.INTERNAL_API_SECRET || (!isProd ? 'ayc_internal_country_lock_secret_2026' : '');

    // In production, strictly fail closed if the deployment-managed internal secret is unset
    if (!internalSecret && isProd) {
      console.error('[proxy] CRITICAL: INTERNAL_API_SECRET is unset in production. Failing closed.');
      return new NextResponse(GEO_BLOCKED_HTML, {
        status: 403,
        headers: {
          'content-type': 'text/html; charset=utf-8',
          'cache-control': 'no-store, no-cache, must-revalidate',
        },
      });
    }

    // Extract client IP forwarded from trusted Nginx upstream.
    // Nginx sets X-Real-IP to $remote_addr (connection socket IP).
    const forwardedHeader = request.headers.get('x-forwarded-for');
    const forwardedLastIp = forwardedHeader ? forwardedHeader.split(',').pop()?.trim() : '';
    let clientIp = (request.headers.get('x-real-ip')?.trim()) || forwardedLastIp || '';

    // Normalize IP format (strip IPv6 brackets or IPv4 port if present)
    if (clientIp.startsWith('[') && clientIp.includes(']')) {
      clientIp = clientIp.replace(/^\[|\](:[0-9]+)?$/g, '').trim();
    } else if (clientIp.includes(':') && clientIp.includes('.')) {
      const parts = clientIp.split(':');
      if (parts.length === 2) {
        clientIp = parts[0].trim();
      }
    }

    if (!clientIp) {
      // If no client IP can be established, allow access safely (fail open)
      return NextResponse.next();
    }

    // Extract short-lived admin preview grant cookie if present
    const previewGrant = request.cookies.get('ayc_admin_preview')?.value;

    const checkUrl = `${rawApiUrl}/internal/storefront/access-check`;

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 2500);

    const checkHeaders: Record<string, string> = {
      'x-internal-secret': internalSecret || '',
      'x-internal-client-ip': clientIp,
      'accept': 'application/json',
    };

    if (previewGrant) {
      checkHeaders['x-admin-preview-grant'] = previewGrant;
    }

    const res = await fetch(checkUrl, {
      method: 'GET',
      headers: checkHeaders,
      signal: controller.signal,
      cache: 'no-store',
    });
    clearTimeout(timeoutId);

    if (res.ok) {
      const data = await res.json();

      if (data && data.allowed === true) {
        const finalHeaders = new Headers(request.headers);
        // Neutralize any client-supplied spoofed headers on customer storefront
        finalHeaders.delete('x-admin-app');
        finalHeaders.delete('x-is-admin-host');
        finalHeaders.delete('x-admin-preview-active');
        finalHeaders.delete('x-admin-preview-user');
        finalHeaders.set('x-pathname', url.pathname);

        // If validated as authorized administrator preview, inject trusted server indicators
        if (data.preview === true) {
          finalHeaders.set('x-admin-preview-active', '1');
          if (data.admin_name) {
            finalHeaders.set('x-admin-preview-user', encodeURIComponent(String(data.admin_name)));
          }
          const response = NextResponse.next({
            request: {
              headers: finalHeaders,
            },
          });
          response.headers.set('Cache-Control', 'private, no-store, no-cache, must-revalidate');
          response.headers.set('Vary', 'Cookie, Accept-Encoding');
          return response;
        }

        return NextResponse.next({
          request: {
            headers: finalHeaders,
          },
        });
      }

      if (data && data.allowed === false) {
        return new NextResponse(GEO_BLOCKED_HTML, {
          status: 403,
          headers: {
            'content-type': 'text/html; charset=utf-8',
            'cache-control': 'no-store, no-cache, must-revalidate',
          },
        });
      }
    } else {
      console.warn(`[proxy] Storefront access check returned non-200 status: ${res.status}`);
    }
  } catch (err) {
    // Fail-safe: Always preserve normal storefront access if check fails or times out
    console.warn('[proxy] Storefront access check warning:', (err as Error)?.message);
  }

  const finalHeaders = new Headers(request.headers);
  // Ensure spoofed preview headers cannot pass through on fallback
  finalHeaders.delete('x-admin-app');
  finalHeaders.delete('x-is-admin-host');
  finalHeaders.delete('x-admin-preview-active');
  finalHeaders.delete('x-admin-preview-user');
  finalHeaders.set('x-pathname', url.pathname);
  return NextResponse.next({
    request: {
      headers: finalHeaders,
    },
  });
}


export const config = {
  matcher: [
    /*
     * Match all request paths except for the ones starting with:
     * - api (API routes)
     * - _next/static (static files)
     * - _next/image (image optimization files)
     * - favicon.ico, sitemap.xml, robots.txt (metadata files)
     */
    '/((?!api|_next/static|_next/image|favicon.ico|sitemap.xml|robots.txt).*)',
  ],
};
