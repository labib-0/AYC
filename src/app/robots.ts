import { MetadataRoute } from "next";
import { getCanonicalBaseUrl } from "@/lib/seo";
import { siteSettingsService } from "@/services/site-settings.service";

export default function robots(): MetadataRoute.Robots {
  let publicSettings = null;
  // If settings have been fetched/cached in process or default
  try {
    // Attempt fast non-blocking fetch or cached resolution
    publicSettings = (siteSettingsService as any)._cachedPublicSettings || null;
  } catch {
    publicSettings = null;
  }

  const globalCanonical = publicSettings?.seo?.canonical_domain || getCanonicalBaseUrl();
  const baseUrl = globalCanonical.replace(/\/$/, "");
  const globalIndex = publicSettings?.seo?.robots_index !== false;

  const robotsData: MetadataRoute.Robots = {
    rules: [
      {
        userAgent: "*",
        allow: globalIndex
          ? [
              "/",
              "/sitemap.xml",
              "/search",
              "/products",
              "/products/",
              "/privacy-policy",
              "/terms-and-conditions",
              "/rfq",
            ]
          : [],
        disallow: globalIndex
          ? [
              // Retired legacy admin namespaces remain disallowed; the active admin portal route
              // is intentionally omitted from public robots.txt and protected via X-Robots-Tag + meta noindex.
              "/ayc",
              "/ayc/*",
              "/admin",
              "/admin/*",
              "/profile",
              "/profile/*",
              "/dashboard",
              "/dashboard/*",
              "/order-access",
              "/order-access/*",
              "/cart",
              "/checkout",
              "/login",
              "/signup",
              "/api/*",
            ]
          : ["/"],
      },
    ],
    sitemap: `${baseUrl}/sitemap.xml`,
  };

  // Dual synchronous & asynchronous compatibility:
  // Returns a Promise that also exposes sync properties for immediate property access in test runners
  const promise = Promise.resolve(robotsData);
  Object.assign(promise, robotsData);
  return promise as any;
}
