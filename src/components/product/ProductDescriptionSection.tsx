"use client";

import React, { useMemo, useState } from "react";
import { Check, Heart, Link2, Share2 } from "lucide-react";
import { B2BProductInput } from "@/types/b2b";
import { getBrandLogoUrl } from "@/lib/brand-logos";
import { composePdpDescriptionText } from "@/lib/product-description-display";
import ProductDescriptionContent from "./ProductDescriptionContent";

export interface ProductDescriptionSectionProps {
  product: B2BProductInput;
  fullStockQuantity: number;
  moqQuantity: number;
  sizeDetailLabel?: string | null;
  colourDetailLabel?: string | null;
  stockDetailLabel?: string | null;
  assortmentDetailLabel?: string | null;
  assortmentNote?: string | null;
  wishlisted: boolean;
  wishlistProcessing: boolean;
  copiedLink: boolean;
  onToggleWishlist: () => void;
  onCopyLink: () => void;
  onShare: () => void;
}

/**
 * Authoritative left-column Product Description section displayed directly beneath
 * the product gallery, combining the top stock/MOQ summary header with the unified,
 * copy-ready product description and buyer utility actions.
 */
export default function ProductDescriptionSection({
  product,
  fullStockQuantity,
  moqQuantity,
  sizeDetailLabel,
  colourDetailLabel,
  stockDetailLabel,
  assortmentDetailLabel,
  assortmentNote,
  wishlisted,
  wishlistProcessing,
  copiedLink,
  onToggleWishlist,
  onCopyLink,
  onShare,
}: ProductDescriptionSectionProps) {
  const [logoLoadError, setLogoLoadError] = useState(false);

  const brandName = useMemo(() => {
    const raw =
      typeof product.brand === "string"
        ? product.brand
        : (product.brand as { name?: string } | null)?.name || product.brandData?.name || "";
    return String(raw || "").trim();
  }, [product.brand, product.brandData?.name]);

  const resolvedBrandLogo = useMemo(() => {
    const legacyLogo = (product as { brand_logo?: string | null }).brand_logo;
    const explicitLogo =
      product.brandLogo ||
      legacyLogo ||
      product.brandData?.logo_url ||
      product.brandData?.logo ||
      product.brand_data?.logo_url ||
      product.brand_data?.logo ||
      null;
    return getBrandLogoUrl(brandName || undefined, explicitLogo);
  }, [brandName, product]);

  const showOriginalBadge = product.designType === "ORIGINAL";
  const cleanSizes = typeof sizeDetailLabel === "string" ? sizeDetailLabel.trim() : "";
  const cleanColours = typeof colourDetailLabel === "string" ? colourDetailLabel.trim() : "";
  const rawMaterial = typeof product.material === "string" ? product.material.trim() : "";
  const hasAuthenticMaterial =
    Boolean(rawMaterial) && (product.materialConfigured ?? true);
  const cleanStock = typeof stockDetailLabel === "string" ? stockDetailLabel.trim() : "";
  const cleanAssortment =
    typeof assortmentDetailLabel === "string" ? assortmentDetailLabel.trim() : "";
  const cleanAssortmentNote =
    typeof assortmentNote === "string" ? assortmentNote.trim() : "";

  const composedDescription = useMemo(
    () =>
      composePdpDescriptionText({
        rawDescription: product.description,
        productName: product.name,
        brandName,
        designType: product.designType,
        material: hasAuthenticMaterial ? rawMaterial : null,
        stockLabel: cleanStock,
        coloursLabel: cleanColours,
        sizesLabel: cleanSizes,
        assortmentLabel: cleanAssortment,
        assortmentNote: cleanAssortmentNote,
      }),
    [
      product.description,
      product.name,
      product.designType,
      brandName,
      hasAuthenticMaterial,
      rawMaterial,
      cleanStock,
      cleanColours,
      cleanSizes,
      cleanAssortment,
      cleanAssortmentNote,
    ]
  );

  const hasBrandVisual = Boolean(brandName || (resolvedBrandLogo && !logoLoadError) || showOriginalBadge);
  const brandVisualNode = hasBrandVisual ? (
    <div className="pdp-desc-inline-brand" aria-label="Brand details">
      {resolvedBrandLogo && !logoLoadError && (
        <img
          src={resolvedBrandLogo}
          alt={brandName ? `${brandName} logo` : "Brand logo"}
          className="pdp-desc-brand-logo"
          onError={() => setLogoLoadError(true)}
        />
      )}
      {brandName && <span className="pdp-desc-brand-name">{brandName}</span>}
      {showOriginalBadge && (
        <span className="pdp-desc-original-badge">ORIGINAL</span>
      )}
    </div>
  ) : undefined;

  return (
    <section className="pdp-desc-section" aria-labelledby="details-title">
      <div className="pdp-desc-header">
        <h2 id="details-title" className="pdp-desc-heading">
          PRODUCT DESCRIPTION
        </h2>
      </div>

      <div className="pdp-desc-card">
        {/* Top Summary Row: Product Name | Full Stock | MOQ */}
        <div className="pdp-desc-row pdp-desc-summary-row">
          <div className="pdp-desc-summary-name">{product.name}</div>
          <div className="pdp-desc-summary-metrics" aria-label="Stock and minimum order quantity">
            <div className="pdp-desc-metric">
              <span className="pdp-desc-metric-label">Full stock</span>
              <strong className="pdp-desc-metric-value">
                {fullStockQuantity.toLocaleString("en-US")} pcs
              </strong>
            </div>
            <span className="pdp-desc-metric-divider" aria-hidden="true" />
            <div className="pdp-desc-metric">
              <span className="pdp-desc-metric-label">MOQ</span>
              <strong className="pdp-desc-metric-value">
                {moqQuantity.toLocaleString("en-US")} pcs
              </strong>
            </div>
          </div>
        </div>

        {/* Unified Expanded Description, Brand Badge & Merged Specifications */}
        {(composedDescription || brandVisualNode) && (
          <div className="pdp-desc-row pdp-desc-copy-row">
            <ProductDescriptionContent
              description={composedDescription}
              brandVisual={brandVisualNode}
            />
          </div>
        )}

        {/* Secondary Product Utility Actions */}
        <div className="pdp-desc-row pdp-desc-actions-row">
          <div className="pdp-utility-row">
            <button
              type="button"
              id="wishlist-toggle-button"
              className="pdp-utility-btn"
              disabled={wishlistProcessing}
              onClick={onToggleWishlist}
            >
              <Heart size={13} fill={wishlisted ? "currentColor" : "none"} />
              {wishlisted ? "Saved to wishlist" : "Save to wishlist"}
            </button>
            <button
              type="button"
              id="copy-product-link-button"
              className="pdp-utility-btn"
              onClick={onCopyLink}
            >
              {copiedLink ? <Check size={13} /> : <Link2 size={13} />}
              {copiedLink ? "Link copied" : "Copy link"}
            </button>
            <button
              type="button"
              id="share-product-button"
              className="pdp-utility-btn"
              onClick={onShare}
            >
              <Share2 size={13} />
              Share
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
