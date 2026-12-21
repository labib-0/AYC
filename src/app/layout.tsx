import type { Metadata } from "next";
import { Manrope, Inter } from "next/font/google";
import { AuthProvider } from "@/lib/AuthContext";
import { CartProvider } from "@/lib/CartContext";
import { WishlistProvider } from "@/lib/WishlistContext";
import { RfqProvider } from "@/lib/RfqContext";
import { ProductModalProvider } from "@/lib/ProductModalContext";
import { PreferencesProvider } from "@/lib/PreferencesContext";
import { SiteSettingsProvider } from "@/lib/SiteSettingsContext";
import { headers } from "next/headers";
import StorefrontShell from "@/components/layout/StorefrontShell";
import GlobalNumberInputWheelGuard from "@/components/common/GlobalNumberInputWheelGuard";
import { generateOrganizationJsonLd, generateWebSiteJsonLd, SITE_URL, generateGlobalRootMetadata } from "@/lib/seo";
import {
  StorefrontHeadTracking,
  StorefrontBodyTracking,
  StorefrontBodyEndScripts,
} from "@/components/analytics/StorefrontTrackingTags";
import { MetaPixelHead } from "@/components/analytics/MetaPixel";
import { siteSettingsService } from "@/services/site-settings.service";
import { PublicSiteSettings } from "@/types/settings";
import { isAdminRoutePath } from "@/config/site-urls";
import "./globals.css";

const manrope = Manrope({
  subsets: ["latin"],
  variable: "--font-manrope",
  display: "swap",
});

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
  display: "swap",
});

const siteUrl = SITE_URL;

export async function generateMetadata(): Promise<Metadata> {
  let publicSettings: PublicSiteSettings | null = null;
  try {
    publicSettings = await siteSettingsService.getPublicSettings();
  } catch (err) {
    console.warn("Notice: Root layout metadata fetch failed, using fallback:", err);
  }
  return generateGlobalRootMetadata(publicSettings);
}

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const jsonLdOrg = generateOrganizationJsonLd();
  const jsonLdWebSite = generateWebSiteJsonLd();

  const headersList = await headers();
  const host = headersList.get("host") || "";
  const pathname = headersList.get("x-pathname") || "";
  const isAdminHeader = headersList.get("x-is-admin-host") === "1" || headersList.get("x-admin-app") === "true";
  const isAdminHost = isAdminHeader || host.includes(":3001") || host.startsWith("admin.") || host === "admin.localhost";
  const isAdminRoute = isAdminHost || isAdminRoutePath(pathname);
  const isPreviewMode = headersList.get("x-admin-preview-active") === "1";
  const previewUser = headersList.get("x-admin-preview-user")
    ? decodeURIComponent(headersList.get("x-admin-preview-user")!)
    : undefined;

  let publicSettings: PublicSiteSettings | null = null;
  if (!isAdminRoute) {
    try {
      publicSettings = await siteSettingsService.getPublicSettings(true);
    } catch {
      publicSettings = null;
    }
  }

  return (
    <html lang="en" dir="ltr">
      <head>
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLdOrg) }}
        />
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLdWebSite) }}
        />
        {!isAdminRoute && (
          <>
            <StorefrontHeadTracking snippet={publicSettings?.google_tag_head_code} />
            <MetaPixelHead />
          </>
        )}
      </head>
      <body className={`${inter.variable} ${manrope.variable} font-sans bg-background text-foreground antialiased selection:bg-primary selection:text-primary-foreground`}>
        {!isAdminRoute && (
          <StorefrontBodyTracking snippet={publicSettings?.google_tag_body_code} />
        )}
        <GlobalNumberInputWheelGuard />
        <AuthProvider>
          <SiteSettingsProvider initialSettings={publicSettings}>
            <PreferencesProvider>
              <CartProvider>
                <WishlistProvider>
                  <RfqProvider>
                    <ProductModalProvider>
                      <StorefrontShell isAdminHost={isAdminHost} isPreviewMode={isPreviewMode} previewUser={previewUser}>{children}</StorefrontShell>
                    </ProductModalProvider>
                  </RfqProvider>
                </WishlistProvider>
              </CartProvider>
            </PreferencesProvider>
          </SiteSettingsProvider>
        </AuthProvider>
        {!isAdminRoute && (
          <StorefrontBodyEndScripts snippet={publicSettings?.body_end_script} />
        )}
      </body>
    </html>
  );
}

