"use client";

import React, { useMemo, useState } from "react";
import { Check, Heart, Link2, Share2 } from "lucide-react";
import { B2BProductInput } from "@/types/b2b";
import { getBrandLogoUrl } from "@/lib/brand-logos";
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
 * the product gallery, combining structured B2B wholesale specifications with the
 * collapsible administrator-authored description and utility actions.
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
  const conditionLabel =
    product.designType === "MASTER COPY"
      ? "Master copy export stock"
      : product.designType === "ORIGINAL"
        ? "Original branded stock"
        : "";

  const cleanSizes = typeof sizeDetailLabel === "string" ? sizeDetailLabel.trim() : "";
  const cleanColours = typeof colourDetailLabel === "string" ? colourDetailLabel.trim() : "";
  const rawMaterial = typeof product.material === "string" ? product.material.trim() : "";
  const hasAuthenticMaterial =
    Boolean(rawMaterial) && (product.materialConfigured ?? true);

  const specRows = useMemo(() => {
    const rows: Array<{ label: string; value: string }> = [];
    if (hasAuthenticMaterial) {
      rows.push({ label: "Material", value: rawMaterial });
    }
    if (conditionLabel) {
      rows.push({ label: "Condition", value: conditionLabel });
    }
    if (stockDetailLabel && stockDetailLabel.trim()) {
      rows.push({ label: "Stock", value: stockDetailLabel.trim() });
    }
    if (assortmentDetailLabel && assortmentDetailLabel.trim()) {
      rows.push({ label: "Assortment", value: assortmentDetailLabel.trim() });
    }
    return rows;
  }, [hasAuthenticMaterial, rawMaterial, conditionLabel, stockDetailLabel, assortmentDetailLabel]);

  const cleanDescription =
    typeof product.description === "string" ? product.description.trim() : "";
  const cleanAssortmentNote =
    typeof assortmentNote === "string" ? assortmentNote.trim() : "";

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

        {/* Brand Identity Row */}
        {(brandName || resolvedBrandLogo || showOriginalBadge) && (
          <div className="pdp-desc-row pdp-desc-brand-row">
            <span className="pdp-desc-label">Brand</span>
            <div className="pdp-desc-brand-value">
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
          </div>
        )}

        {/* Sizes & Colours Row */}
        {(cleanSizes || cleanColours) && (
          <div
            className={`pdp-desc-row pdp-desc-split-row ${
              cleanSizes && cleanColours ? "has-two" : ""
            }`.trim()}
          >
            {cleanSizes && (
              <div className="pdp-desc-spec-pair">
                <span className="pdp-desc-label">Sizes</span>
                <span className="pdp-desc-value">{cleanSizes}</span>
              </div>
            )}
            {cleanColours && (
              <div className="pdp-desc-spec-pair">
                <span className="pdp-desc-label">Colours</span>
                <span className="pdp-desc-value">{cleanColours}</span>
              </div>
            )}
          </div>
        )}

        {/* Structured Material, Condition, Stock & Assortment Row */}
        {(specRows.length > 0 || cleanAssortmentNote) && (
          <div className="pdp-desc-row pdp-desc-specs-row">
            {specRows.length > 0 && (
              <dl className="pdp-desc-specs-grid">
                {specRows.map((row) => (
                  <div key={row.label} className="pdp-desc-spec-item">
                    <dt className="pdp-desc-label">{row.label}</dt>
                    <dd className="pdp-desc-value">{row.value}</dd>
                  </div>
                ))}
              </dl>
            )}

            {cleanAssortmentNote && (
              <p className="pdp-desc-assortment-note">{cleanAssortmentNote}</p>
            )}
          </div>
        )}

        {/* Administrator Description & View more / View less Toggle */}
        {cleanDescription && (
          <div className="pdp-desc-row pdp-desc-copy-row">
            <ProductDescriptionContent description={cleanDescription} />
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
