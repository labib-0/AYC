/**
 * Headers used only by the local production release gate when it audits page routes
 * by connecting directly to the Next.js upstream (port 3000), bypassing Nginx.
 *
 * Nginx normally injects X-Real-IP. The local release-gate connection is loopback,
 * so it must supply a known allowed-country address to exercise normal storefront
 * rendering without weakening the production proxy's fail-closed IP policy.
 */
export const RELEASE_GATE_ALLOWED_CLIENT_IP = "8.8.8.8";

export function buildPageAuditHeaders(route) {
  if (route?.isAdmin === true) {
    return {
      "x-admin-app": "true",
      "x-is-admin-host": "1",
    };
  }

  return {
    "x-real-ip": RELEASE_GATE_ALLOWED_CLIENT_IP,
  };
}
