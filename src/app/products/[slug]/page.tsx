import { Metadata } from "next";
import { redirect } from "next/navigation";
import { getBrandProducts, getProductBySlugOrId } from "@/lib/services/products";
import ProductDetailView from "./ProductDetailView";
import {
  generateProductMetadata,
  generateProductJsonLd,
  generateBreadcrumbJsonLd,
  buildProductBreadcrumbs,
  getAuthoritativeGlobalSeo,
} from "@/lib/seo";
import { siteSettingsService } from "@/services/site-settings.service";
import { isProductDeletionExpired } from "@/lib/product-lifecycle";

export const dynamic = "force-dynamic";

interface ProductPageProps {
  params: Promise<{ slug: string }>;
}

export async function generateMetadata({
  params,
}: ProductPageProps): Promise<Metadata> {
  const { slug } = await params;

  let publicSettings = null;
  try {
    publicSettings = await siteSettingsService.getPublicSettings();
  } catch {
    publicSettings = null;
  }

  const globalSeo = getAuthoritativeGlobalSeo(publicSettings);
  const seoOptions = {
    globalOgImage: globalSeo.ogImage,
    globalRobotsIndex: globalSeo.robotsIndex,
    canonicalDomain: globalSeo.canonicalDomain,
  };

  try {
    const product = await getProductBySlugOrId(slug);
    if (
      !product ||
      product.status === "draft" ||
      isProductDeletionExpired(product) ||
      product.isHiddenFromStorefront ||
      (product as any).is_hidden_from_storefront
    ) {
      return generateProductMetadata(null, slug, seoOptions);
    }
    return generateProductMetadata(product, product.slug || slug, seoOptions);
  } catch {
    return generateProductMetadata(null, slug, seoOptions);
  }
}

export default async function ProductPage({ params }: ProductPageProps) {
  const { slug } = await params;

  let product = null;
  try {
    const fetched = await getProductBySlugOrId(slug);
    if (
      fetched &&
      fetched.status !== "draft" &&
      !isProductDeletionExpired(fetched) &&
      !fetched.isHiddenFromStorefront &&
      !(fetched as any).is_hidden_from_storefront
    ) {
      product = fetched;
    }
  } catch (err) {
    console.warn("Server product fetch notice:", err);
  }

  // If accessed by old slug or previous slug, redirect safely to canonical product URL
  if (product && product.slug && product.slug.toLowerCase() !== slug.toLowerCase()) {
    redirect(`/products/${product.slug}`);
  }

  let initialBrandProducts: Awaited<ReturnType<typeof getBrandProducts>> = [];
  if (product && product.brand) {
    try {
      initialBrandProducts = await getBrandProducts(product, 8);
    } catch {
      initialBrandProducts = [];
    }
  }

  const jsonLdProduct = product ? generateProductJsonLd(product) : null;
  const breadcrumbs = product ? buildProductBreadcrumbs(product) : [];
  const jsonLdBreadcrumb =
    breadcrumbs.length > 0 ? generateBreadcrumbJsonLd(breadcrumbs) : null;

  return (
    <>
      {jsonLdProduct && (
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: JSON.stringify(jsonLdProduct).replace(/</g, "\\u003c"),
          }}
        />
      )}
      {jsonLdBreadcrumb && (
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: JSON.stringify(jsonLdBreadcrumb).replace(/</g, "\\u003c"),
          }}
        />
      )}
      <ProductDetailView
        initialProduct={product}
        initialBrandProducts={initialBrandProducts}
        slug={product?.slug || slug}
      />
    </>
  );
}

