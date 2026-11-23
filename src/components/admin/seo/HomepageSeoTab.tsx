"use client";

import React, { useState, useEffect, useCallback } from "react";
import {
  Save,
  RotateCcw,
  AlertCircle,
  ShieldCheck,
  Info,
  CheckCircle2,
  ExternalLink,
} from "lucide-react";
import { useAdminAuth } from "@/lib/AdminAuthContext";
import { ADMIN_PERMISSIONS } from "@/lib/permissions";
import { PermissionGate } from "@/components/admin/auth/PermissionGate";
import {
  marketingService,
  HomepageSeoData,
} from "@/services/marketing.service";
import { OgImageUploader } from "./OgImageUploader";
import { SeoPreviewCards } from "./SeoPreviewCards";

interface HomepageSeoTabProps {
  onDataChanged?: () => void;
  showToast: (type: "success" | "error", message: string) => void;
}

export function HomepageSeoTab({ onDataChanged, showToast }: HomepageSeoTabProps) {
  const { can, isSuperAdmin } = useAdminAuth();
  const canManage = isSuperAdmin || can(ADMIN_PERMISSIONS.MARKETING_MANAGE);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [seoData, setSeoData] = useState<HomepageSeoData | null>(null);

  // Form State
  const [metaTitle, setMetaTitle] = useState("");
  const [metaDescription, setMetaDescription] = useState("");
  const [ogTitle, setOgTitle] = useState("");
  const [ogDescription, setOgDescription] = useState("");
  const [canonicalUrl, setCanonicalUrl] = useState("https://ayaanclothing.com");
  const [robotsIndex, setRobotsIndex] = useState(true);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await marketingService.getHomepageSeoSettings();
      setSeoData(data);

      setMetaTitle(data.homepage_seo_meta_title || "");
      setMetaDescription(data.homepage_seo_meta_description || "");
      setOgTitle(data.homepage_seo_og_title || "");
      setOgDescription(data.homepage_seo_og_description || "");
      setCanonicalUrl(data.homepage_seo_canonical_url || data.global_defaults?.canonical_domain || "https://ayaanclothing.com");
      setRobotsIndex(data.homepage_seo_robots_index !== false);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Failed to load Homepage SEO settings.";
      setError(msg);
      showToast("error", msg);
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const updated = await marketingService.updateHomepageSeoSettings({
        homepage_seo_meta_title: metaTitle.trim() || undefined,
        homepage_seo_meta_description: metaDescription.trim() || undefined,
        homepage_seo_og_title: ogTitle.trim() || undefined,
        homepage_seo_og_description: ogDescription.trim() || undefined,
        homepage_seo_canonical_url: canonicalUrl.trim() || undefined,
        homepage_seo_robots_index: robotsIndex,
      });

      setSeoData(updated);
      showToast("success", "Homepage SEO configuration saved and storefront cache invalidated.");
      onDataChanged?.();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Failed to save Homepage SEO settings.";
      showToast("error", msg);
    } finally {
      setSaving(false);
    }
  };

  const handleUploadHomepageOg = async (file: File) => {
    await marketingService.uploadHomepageOgImage(file);
    await loadData();
    onDataChanged?.();
  };

  const handleRemoveHomepageOg = async () => {
    await marketingService.removeHomepageOgImage();
    await loadData();
    onDataChanged?.();
  };

  // Derive effective values for display & live preview
  const isOverridden = Boolean(seoData?.resolved?.is_og_image_overridden);
  const effectiveOgImage = seoData?.resolved?.og_image || "/og-image.jpg";
  const inheritedOgImage = seoData?.resolved?.inherited_og_image || "/og-image.jpg";
  const globalDefaultTitle = seoData?.global_defaults?.meta_title || "Ayaan Clothing | Garment Manufacturer & Exporter in Bangladesh";
  const globalDefaultDesc = seoData?.global_defaults?.meta_description || "Bangladesh garment manufacturer and exporter supplying wholesale apparel, original-branded stock lots, factory surplus, and custom OEM production to international buyers.";
  const globalRobotsIndex = seoData?.global_defaults?.robots_index !== false;

  const previewTitle = metaTitle.trim() || globalDefaultTitle;
  const previewDesc = metaDescription.trim() || globalDefaultDesc;
  const previewOgTitle = ogTitle.trim() || metaTitle.trim() || seoData?.global_defaults?.og_title || previewTitle;
  const previewOgDesc = ogDescription.trim() || metaDescription.trim() || seoData?.global_defaults?.og_description || previewDesc;

  const sourceBadgeText = isOverridden
    ? "Homepage Custom Override"
    : inheritedOgImage !== "/og-image.jpg"
    ? "Inherited from Global SEO"
    : "Application Default";

  const sourceBadgeType: "custom" | "inherited" | "default" = isOverridden
    ? "custom"
    : inheritedOgImage !== "/og-image.jpg"
    ? "inherited"
    : "default";

  return (
    <form
      onSubmit={handleSave}
      className="p-6 rounded-2xl bg-card border border-border space-y-6"
      data-testid="marketing-homepage-seo-pane"
    >
      {/* Pane Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-bold uppercase tracking-wider text-foreground mb-1">
            Homepage SEO &amp; Social Metadata
          </h2>
          <p className="text-xs text-muted-foreground">
            Dedicated metadata specifically for the AYAAN CLOTHING storefront homepage (<code className="font-mono text-foreground font-semibold">/</code>).
          </p>
        </div>
        <div className="flex items-center gap-2">
          {!canManage && (
            <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-500/10 border border-amber-500/20 text-amber-500 text-xs font-medium">
              <AlertCircle size={14} className="shrink-0" />
              <span>Read-Only Mode</span>
            </div>
          )}
          <button
            type="button"
            onClick={loadData}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-border bg-card hover:bg-secondary text-xs font-semibold text-foreground transition-colors cursor-pointer"
          >
            <RotateCcw size={13} className={loading ? "animate-spin" : ""} />
            <span>Reset</span>
          </button>
        </div>
      </div>

      {!canManage && (
        <div className="flex items-center gap-2.5 p-3.5 rounded-xl bg-muted/60 border border-border text-muted-foreground text-xs">
          <ShieldCheck size={16} className="text-amber-500 shrink-0" />
          <span>
            You have read-only access to marketing configurations. Modifying homepage SEO parameters requires administrative <code className="font-mono text-foreground font-semibold">marketing.manage</code> permission.
          </span>
        </div>
      )}

      {error && (
        <div className="p-4 rounded-xl bg-destructive/10 border border-destructive/20 text-destructive text-xs font-semibold flex items-center gap-2">
          <AlertCircle size={16} className="shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* SECTION E: OPEN GRAPH IMAGE (Dedicated with automatic inheritance) */}
      <OgImageUploader
        imageUrl={effectiveOgImage}
        filename={isOverridden ? seoData?.homepage_seo_og_image_filename : seoData?.global_defaults?.og_image_filename}
        dimensions={isOverridden ? seoData?.homepage_seo_og_image_dimensions : seoData?.global_defaults?.og_image_dimensions}
        filesize={isOverridden ? seoData?.homepage_seo_og_image_size : undefined}
        isDefault={!isOverridden && inheritedOgImage === "/og-image.jpg"}
        isOverridden={isOverridden}
        sourceBadgeText={sourceBadgeText}
        sourceBadgeType={sourceBadgeType}
        title="HOMEPAGE OPEN GRAPH IMAGE"
        subtitle="Shared social card image displayed when the homepage is shared across social networks and chat platforms."
        explanationBanner={
          <div className="flex items-start gap-2.5 p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/20 text-xs text-amber-500">
            <Info size={16} className="shrink-0 mt-0.5" />
            <span>
              By default, the homepage uses the Open Graph image configured in Global SEO. Upload a custom image here only when you want the homepage to use a different image.
            </span>
          </div>
        }
        onUpload={handleUploadHomepageOg}
        onRemove={handleRemoveHomepageOg}
        disabled={!canManage || saving || loading}
        removeButtonLabel="Remove Override"
        testIdPrefix="homepage-og-image"
        showToast={showToast}
      />

      {/* Form Fields Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-2">
        {/* Field A: Homepage Meta Title */}
        <div className="space-y-1.5 md:col-span-2">
          <div className="flex items-center justify-between">
            <label
              htmlFor="homepage-seo-meta-title"
              className="text-xs font-bold uppercase tracking-wider text-foreground"
            >
              Homepage Meta Title
            </label>
            <span className="text-[11px] text-muted-foreground tabular-nums">
              {metaTitle.length} / 70 recommended
            </span>
          </div>
          <input
            id="homepage-seo-meta-title"
            data-testid="homepage-seo-meta-title"
            type="text"
            value={metaTitle}
            disabled={!canManage || saving || loading}
            onChange={(e) => setMetaTitle(e.target.value)}
            placeholder={`Default: ${globalDefaultTitle}`}
            className="w-full px-3.5 py-2.5 rounded-xl border border-border bg-background text-foreground text-xs focus:ring-2 focus:ring-amber-500 outline-none disabled:opacity-60 disabled:cursor-not-allowed"
          />
          <p className="text-[11px] text-muted-foreground">
            Leave blank to inherit the global title default. Recommended: 50-60 characters.
          </p>
        </div>

        {/* Field B: Homepage Meta Description */}
        <div className="space-y-1.5 md:col-span-2">
          <div className="flex items-center justify-between">
            <label
              htmlFor="homepage-seo-meta-description"
              className="text-xs font-bold uppercase tracking-wider text-foreground"
            >
              Homepage Meta Description
            </label>
            <span className="text-[11px] text-muted-foreground tabular-nums">
              {metaDescription.length} / 160 recommended
            </span>
          </div>
          <textarea
            id="homepage-seo-meta-description"
            data-testid="homepage-seo-meta-description"
            rows={3}
            value={metaDescription}
            disabled={!canManage || saving || loading}
            onChange={(e) => setMetaDescription(e.target.value)}
            placeholder={`Default: ${globalDefaultDesc}`}
            className="w-full px-3.5 py-2.5 rounded-xl border border-border bg-background text-foreground text-xs focus:ring-2 focus:ring-amber-500 outline-none disabled:opacity-60 disabled:cursor-not-allowed"
          />
          <p className="text-[11px] text-muted-foreground">
            Displayed in Google search snippets for the homepage. Recommended: 140-160 characters.
          </p>
        </div>

        {/* Field C: Homepage Open Graph Title */}
        <div className="space-y-1.5">
          <label
            htmlFor="homepage-seo-og-title"
            className="text-xs font-bold uppercase tracking-wider text-foreground"
          >
            Homepage Open Graph Title
          </label>
          <input
            id="homepage-seo-og-title"
            data-testid="homepage-seo-og-title"
            type="text"
            value={ogTitle}
            disabled={!canManage || saving || loading}
            onChange={(e) => setOgTitle(e.target.value)}
            placeholder="Leave empty to inherit Homepage Meta Title"
            className="w-full px-3.5 py-2.5 rounded-xl border border-border bg-background text-foreground text-xs focus:ring-2 focus:ring-amber-500 outline-none disabled:opacity-60 disabled:cursor-not-allowed"
          />
        </div>

        {/* Field D: Homepage Open Graph Description */}
        <div className="space-y-1.5">
          <label
            htmlFor="homepage-seo-og-description"
            className="text-xs font-bold uppercase tracking-wider text-foreground"
          >
            Homepage Open Graph Description
          </label>
          <input
            id="homepage-seo-og-description"
            data-testid="homepage-seo-og-description"
            type="text"
            value={ogDescription}
            disabled={!canManage || saving || loading}
            onChange={(e) => setOgDescription(e.target.value)}
            placeholder="Leave empty to inherit Homepage Meta Description"
            className="w-full px-3.5 py-2.5 rounded-xl border border-border bg-background text-foreground text-xs focus:ring-2 focus:ring-amber-500 outline-none disabled:opacity-60 disabled:cursor-not-allowed"
          />
        </div>

        {/* Field F: Homepage Canonical URL */}
        <div className="space-y-1.5">
          <label
            htmlFor="homepage-seo-canonical-url"
            className="text-xs font-bold uppercase tracking-wider text-foreground"
          >
            Homepage Canonical URL
          </label>
          <input
            id="homepage-seo-canonical-url"
            data-testid="homepage-seo-canonical-url"
            type="url"
            value={canonicalUrl}
            disabled={!canManage || saving || loading}
            onChange={(e) => setCanonicalUrl(e.target.value)}
            placeholder="https://ayaanclothing.com"
            className="w-full px-3.5 py-2.5 rounded-xl border border-border bg-background text-foreground text-xs focus:ring-2 focus:ring-amber-500 outline-none disabled:opacity-60 disabled:cursor-not-allowed"
          />
          <p className="text-[11px] text-muted-foreground">
            Root canonical production domain. Stripped of query strings or fragment anchors.
          </p>
        </div>

        {/* Field G: Homepage Search Engine Indexing */}
        <div className="space-y-1.5 flex flex-col justify-center">
          <label className="text-xs font-bold uppercase tracking-wider text-foreground block">
            Homepage Search Indexing
          </label>
          <div className="flex items-start gap-3 pt-1">
            <input
              id="homepage-robots-index-toggle"
              data-testid="homepage-robots-index-toggle"
              type="checkbox"
              checked={robotsIndex}
              disabled={!canManage || saving || loading || !globalRobotsIndex}
              onChange={(e) => setRobotsIndex(e.target.checked)}
              className="w-4 h-4 mt-0.5 rounded text-amber-500 focus:ring-amber-500 border-border disabled:opacity-60 disabled:cursor-not-allowed"
            />
            <div className="text-xs">
              <label
                htmlFor="homepage-robots-index-toggle"
                className="text-foreground font-medium cursor-pointer block"
              >
                Allow search engines to index the homepage (index, follow)
              </label>
              {!globalRobotsIndex ? (
                <span className="text-[11px] text-amber-500 font-semibold block mt-0.5">
                  &bull; Global indexing is currently disabled in Global SEO. Homepage indexing is blocked sitewide.
                </span>
              ) : (
                <span className="text-[11px] text-muted-foreground block mt-0.5">
                  Subject to authoritative Global SEO search-indexing settings.
                </span>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Live Google Search and Social Card Previews */}
      <SeoPreviewCards
        title={previewTitle}
        description={previewDesc}
        ogTitle={previewOgTitle}
        ogDescription={previewOgDesc}
        ogImageUrl={effectiveOgImage}
        canonicalDomain={canonicalUrl}
        routePath="/"
        badgeLabel={isOverridden ? "Homepage Custom" : "Inherited"}
      />

      {/* Form Submit Actions */}
      <div className="flex items-center justify-end gap-3 pt-4 border-t border-border">
        <PermissionGate permission={ADMIN_PERMISSIONS.MARKETING_MANAGE}>
          <button
            type="submit"
            id="save-homepage-seo-btn"
            data-testid="save-homepage-seo-btn"
            disabled={saving || !canManage || loading}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold text-xs uppercase tracking-wider transition-colors cursor-pointer disabled:opacity-50"
          >
            <Save size={15} />
            <span>{saving ? "Saving Changes..." : "Save Homepage SEO"}</span>
          </button>
        </PermissionGate>
      </div>
    </form>
  );
}
