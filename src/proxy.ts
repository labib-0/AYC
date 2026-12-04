import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

import {
  ADMIN_BASE_PATH,
  adminRoute,
  isAdminRoutePath,
  isRetiredAdminRoutePath,
} from '@/config/site-urls';
import { GEO_BLOCKED_HTML, SERVICE_UNAVAILABLE_HTML } from '@/lib/geo-block-page';

function makeServiceUnavailableResponse(): NextResponse {
  return new NextResponse(SERVICE_UNAVAILABLE_HTML, {
    status: 503,
    headers: {
      'content-type': 'text/html; charset=utf-8',
      'cache-control': 'no-store, no-cache, must-revalidate',
    },
  });
}

function createInternalRewriteUrl(request: NextRequest, pathname: string): URL {
  // Preserve `request.url` origin (`127.0.0.1:<port>`) rather than `request.nextUrl`
  // (`localhost:<port>`) so NextResponse.rewrite resolves internally even with X-Forwarded-Proto: https.
  const rewriteUrl = new URL(request.url);
  rewriteUrl.pathname = pathname;
  return rewriteUrl;
}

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

  // Remove port if present for consistent checking (strip trailing :port even if nextUrl.port is empty)
  const currentHost = hostname.replace(/:\d+$/, '').toLowerCase();

  // ── Sitemap & Metadata URL Normalization ─────────────────────────────────
  // Handle requests with leading multiple slashes (e.g. //sitemap.xml when submitted
  // with a leading slash in Google Search Console's prefix-anchored input field).
  // Internally rewrite directly to canonical path instead of issuing an HTTP 308 redirect,
  // preventing crawler "Couldn't fetch" errors.
  if (url.pathname !== '/sitemap.xml' && /^\/+sitemap\.xml\/?$/i.test(url.pathname)) {
    url.pathname = '/sitemap.xml';
    return NextResponse.rewrite(createInternalRewriteUrl(request, url.pathname));
  }
  if (url.pathname !== '/robots.txt' && /^\/+robots\.txt\/?$/i.test(url.pathname)) {
    url.pathname = '/robots.txt';
    return NextResponse.rewrite(createInternalRewriteUrl(request, url.pathname));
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

  const isPathAdmin = isAdminRoutePath(url.pathname);
  const isPathRetiredAdmin = isRetiredAdminRoutePath(url.pathname);

  // Internal rewrite for legacy email-link onboarding/reset URLs so unauthenticated probes never receive a redirect disclosing ADMIN_BASE_PATH
  if (url.pathname === '/admin/set-password' || url.pathname === '/admin/setup-account') {
    const requestHeaders = new Headers(request.headers);
    requestHeaders.set('x-is-admin-host', '1');
    requestHeaders.set('x-admin-app', 'true');
    requestHeaders.set('x-pathname', url.pathname);
    url.pathname = adminRoute('/setup-account');
    const response = NextResponse.rewrite(createInternalRewriteUrl(request, url.pathname), {
      request: {
        headers: requestHeaders,
      },
    });
    response.headers.set('X-Robots-Tag', 'noindex, nofollow, noarchive');
    return response;
  }

  // Retired legacy admin paths (/ayc, /ayc/*, /admin, /admin/*): explicitly return 404 Not Found without redirecting
  if (isPathRetiredAdmin) {
    url.pathname = '/_not-found';
    return NextResponse.rewrite(createInternalRewriteUrl(request, url.pathname), { status: 404 });
  }

  // If on explicit admin subdomain or port 3001 with unprefixed routes, internally rewrite to /efg27/*
  if (isExplicitAdminSubdomain || (isPort3001 && !isPathAdmin)) {
    // Never rewrite static assets or storage paths when served on admin host
    if (
      url.pathname.startsWith('/_next') ||
      url.pathname.startsWith('/storage') ||
      /\.(ico|png|jpg|jpeg|svg|webp|woff2?|ttf|css|js|txt|xml|webmanifest)$/i.test(url.pathname)
    ) {
      return NextResponse.next();
    }

    const requestHeaders = new Headers(request.headers);
    requestHeaders.set('x-is-admin-host', '1');
    requestHeaders.set('x-admin-app', 'true');
    requestHeaders.set('x-pathname', url.pathname);

    // If on admin domain and accessing /login, rewrite to /efg27
    if (url.pathname === '/login') {
      url.pathname = ADMIN_BASE_PATH;
      const response = NextResponse.rewrite(createInternalRewriteUrl(request, url.pathname), {
        request: {
          headers: requestHeaders,
        },
      });
      response.headers.set('X-Robots-Tag', 'noindex, nofollow, noarchive');
      return response;
    }

    // Preserve authentication and static paths without admin prefix
    if (
      !url.pathname.startsWith(ADMIN_BASE_PATH) &&
      !url.pathname.startsWith('/api')
    ) {
      url.pathname = url.pathname === '/' ? adminRoute('/dashboard') : adminRoute(url.pathname);
      const response = NextResponse.rewrite(createInternalRewriteUrl(request, url.pathname), {
        request: {
          headers: requestHeaders,
        },
      });
      response.headers.set('X-Robots-Tag', 'noindex, nofollow, noarchive');
      return response;
    }

    const response = NextResponse.next({
      request: {
        headers: requestHeaders,
      },
    });
    response.headers.set('X-Robots-Tag', 'noindex, nofollow, noarchive');
    return response;
  }

  // If this is an authoritative admin path (/efg27/*) or trusted admin gateway (port 3001), proceed immediately.
  // The administrative portal is NEVER subject to customer storefront country restrictions.
  // Spoofed client headers on customer routes (!isPathAdmin) are rejected from bypassing the storefront gate.
  if (isPathAdmin || isAdminGateway) {
    if (isPathAdmin || isPort3001 || isExplicitAdminSubdomain) {
      const requestHeaders = new Headers(request.headers);
      requestHeaders.set('x-is-admin-host', '1');
      requestHeaders.set('x-admin-app', 'true');
      requestHeaders.set('x-pathname', url.pathname);

      const response = NextResponse.next({
        request: {
          headers: requestHeaders,
        },
      });
      response.headers.set('X-Robots-Tag', 'noindex, nofollow, noarchive');
      return response;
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
    const realIp = request.headers.get('x-real-ip')?.trim() || '';
    const forwardedHeader = request.headers.get('x-forwarded-for');
    const forwardedLastIp = forwardedHeader ? forwardedHeader.split(',').pop()?.trim() : '';

    // Next.js base-server automatically populates x-forwarded-for with socket.remoteAddress (127.0.0.1)
    // when missing. In a reverse-proxied topology, loopback on x-forwarded-for without x-real-ip
    // indicates the upstream proxy failed to forward the client IP.
    let clientIp = realIp;
    if (
      !clientIp &&
      forwardedLastIp &&
      forwardedLastIp !== '127.0.0.1' &&
      forwardedLastIp !== '::1' &&
      forwardedLastIp !== '::ffff:127.0.0.1'
    ) {
      clientIp = forwardedLastIp;
    }

    // Normalize IP format (strip IPv6 brackets or IPv4 port if present)
    if (clientIp.startsWith('[') && clientIp.includes(']')) {
      clientIp = clientIp.replace(/^\[|\](:[0-9]+)?$/g, '').trim();
    } else if (clientIp.includes(':') && clientIp.includes('.')) {
      const parts = clientIp.split(':');
      if (parts.length === 2) {
        clientIp = parts[0].trim();
      }
    }

    // In local development or loopback testing without an upstream reverse proxy,
    // establish loopback client IP so local developers can access the storefront.
    if (!clientIp && (!isProd || currentHost === 'localhost' || currentHost === '127.0.0.1')) {
      clientIp = '127.0.0.1';
    }

    if (!clientIp) {
      // Inability to establish trusted client IP fails closed to protect restricted storefront
      console.warn('[proxy] Storefront access check failed: missing or unresolvable client IP');
      return makeServiceUnavailableResponse();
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

    let res: Response;
    try {
      res = await fetch(checkUrl, {
        method: 'GET',
        headers: checkHeaders,
        signal: controller.signal,
        cache: 'no-store',
      });
    } finally {
      clearTimeout(timeoutId);
    }

    if (!res.ok) {
      console.warn(`[proxy] Storefront access check returned non-200 status: ${res.status}`);
      return makeServiceUnavailableResponse();
    }

    let data: any;
    try {
      data = await res.json();
    } catch {
      console.warn('[proxy] Storefront access check returned malformed JSON payload');
      return makeServiceUnavailableResponse();
    }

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
        // Refresh the preview cookie sliding TTL in browser cookie jar on storefront navigation
        if (previewGrant) {
          response.cookies.set({
            name: 'ayc_admin_preview',
            value: previewGrant,
            path: '/',
            httpOnly: true,
            secure: process.env.NODE_ENV === 'production',
            sameSite: 'lax',
            maxAge: 1800,
          });
        }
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

    // Malformed schema (neither allowed: true nor false) -> fail closed safely
    console.warn('[proxy] Storefront access check returned unexpected schema:', data);
    return makeServiceUnavailableResponse();
  } catch (err) {
    // Fail-closed: Infrastructure exceptions or timeouts must not fall through to unverified access
    console.warn('[proxy] Storefront access check exception:', (err as Error)?.message);
    return makeServiceUnavailableResponse();
  }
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
