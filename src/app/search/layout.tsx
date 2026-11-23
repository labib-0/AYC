import type { Metadata } from "next";
import { generateStorefrontRouteMetadata } from "@/lib/seo";
import { siteSettingsService } from "@/services/site-settings.service";

export async function generateMetadata(): Promise<Metadata> {
  let publicSettings = null;
  try {
    publicSettings = await siteSettingsService.getPublicSettings();
  } catch {
    publicSettings = null;
  }

  return generateStorefrontRouteMetadata(
    {
      title: "Wholesale Apparel Catalog & B2B Sourcing",
      description:
        "Explore our complete B2B wholesale clothing catalog from Bangladesh. Ready-made garments, t-shirts, sweaters, hoodies, trousers, and custom apparel manufacturing.",
      canonicalPath: "/search",
    },
    publicSettings
  );
}

export default function SearchLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
