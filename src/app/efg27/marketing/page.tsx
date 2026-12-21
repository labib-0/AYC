"use client";

import React, { useState, useEffect, useCallback } from "react";
import {
  Globe,
  Search,
  FileCode,
  ShieldCheck,
  CheckCircle2,
  AlertCircle,
  ExternalLink,
  Save,
  RotateCcw,
  Layers,
  Package,
  Code2,
} from "lucide-react";
import { AdminPageGate } from "@/components/admin/auth/AdminPageGate";
import { PermissionGate } from "@/components/admin/auth/PermissionGate";
import { useAdminAuth } from "@/lib/AdminAuthContext";
import { ADMIN_PERMISSIONS } from "@/lib/permissions";
import ProductToast, { ToastMessage } from "@/components/admin/products/ProductToast";
import {
  HomepageSeoManager,
  GoogleTagsManager,
} from "@/components/admin/homepage";
import {
  OgImageUploader,
  SeoPreviewCards,
  HomepageSeoTab,
} from "@/components/admin/seo";
import {
  marketingService,
  MarketingOverviewData,
  GlobalSeoData,
} from "@/services/marketing.service";

export default function AdminMarketingPage() {
  const { can, isSuperAdmin } = useAdminAuth();
  const canManage = isSuperAdmin || can(ADMIN_PERMISSIONS.MARKETING_MANAGE);
  const canEditTags = isSuperAdmin || can(ADMIN_PERMISSIONS.SETTINGS_EDIT);

  const [activeTab, setActiveTab] = useState<"overview" | "global_seo" | "homepage_seo" | "gsc" | "tracking">("overview");
  const [overview, setOverview] = useState<MarketingOverviewData | null>(null);
  const [seoSettings, setSeoSettings] = useState<GlobalSeoData | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  // SEO Form State
  const [metaTitle, setMetaTitle] = useState("");
  const [metaDescription, setMetaDescription] = useState("");
  const [ogTitle, setOgTitle] = useState("");
  const [ogDescription, setOgDescription] = useState("");
  const [ogImage, setOgImage] = useState("");
  const [canonicalDomain, setCanonicalDomain] = useState("https://ayaanclothing.com");
  const [robotsIndex, setRobotsIndex] = useState(true);

  const addToast = useCallback((type: "success" | "error", message: string) => {
    const id = `toast_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev, { id, type, message }]);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [overviewData, seoData] = await Promise.all([
        marketingService.getOverview(),
        marketingService.getSeoSettings(),
      ]);

      setOverview(overviewData);
      setSeoSettings(seoData);

      setMetaTitle(seoData.seo_meta_title || "");
      setMetaDescription(seoData.seo_meta_description || "");
      setOgTitle(seoData.seo_og_title || "");
      setOgDescription(seoData.seo_og_description || "");
      setOgImage(seoData.seo_og_image || "/og-image.jpg");
      setCanonicalDomain(seoData.seo_canonical_domain || "https://ayaanclothing.com");
      setRobotsIndex(seoData.seo_robots_index !== false);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Failed to load marketing settings.";
      setError(msg);
      addToast("error", msg);
    } finally {
      setLoading(false);
    }
  }, [addToast]);

  const handleUploadGlobalOg = async (file: File) => {
    const res = await marketingService.uploadGlobalOgImage(file);
    setOgImage(res.url);
    await loadData();
  };

  const handleRemoveGlobalOg = async () => {
    const res = await marketingService.removeGlobalOgImage();
    setOgImage(res.url);
    await loadData();
  };

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleSaveSeo = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const updated = await marketingService.updateSeoSettings({
        seo_meta_title: metaTitle.trim(),
        seo_meta_description: metaDescription.trim(),
        seo_og_title: ogTitle.trim(),
        seo_og_description: ogDescription.trim(),
        seo_og_image: ogImage.trim(),
        seo_canonical_domain: canonicalDomain.trim(),
        seo_robots_index: robotsIndex,
      });

      setSeoSettings(updated);
      addToast("success", "Global SEO configurations saved and storefront cache invalidated.");
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Failed to save SEO settings.";
      addToast("error", msg);
    } finally {
      setSaving(false);
    }
  };

  return (
    <AdminPageGate permission={ADMIN_PERMISSIONS.MARKETING_VIEW} moduleName="Marketing & SEO">
      <div className="space-y-6 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-border">
          <div>
            <div className="flex items-center gap-2.5">
              <div className="w-10 h-10 rounded-xl bg-amber-500/10 text-amber-500 flex items-center justify-center">
                <Globe size={22} />
              </div>
              <div>
                <h1 className="text-xl sm:text-2xl font-black tracking-tight text-foreground uppercase font-display">
                  MARKETING &amp; SEO
                </h1>
                <p className="text-xs text-muted-foreground">
                  Manage search visibility, website metadata and tracking integrations.
                </p>
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={loadData}
              disabled={loading}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-border bg-card hover:bg-secondary text-xs font-semibold text-foreground transition-colors cursor-pointer"
            >
              <RotateCcw size={14} className={loading ? "animate-spin" : ""} />
              <span>Refresh</span>
            </button>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="flex border-b border-border gap-2 overflow-x-auto">
          <button
            type="button"
            data-testid="tab-seo-overview"
            onClick={() => setActiveTab("overview")}
            className={`px-4 py-2.5 text-xs font-bold uppercase tracking-wider border-b-2 transition-all cursor-pointer whitespace-nowrap ${
              activeTab === "overview"
                ? "border-amber-500 text-amber-500"
                : "border-transparent text-muted-foreground hover:text-foreground"
            }`}
          >
            SEO Overview
          </button>
          <button
            type="button"
            data-testid="tab-global-seo"
            onClick={() => setActiveTab("global_seo")}
            className={`px-4 py-2.5 text-xs font-bold uppercase tracking-wider border-b-2 transition-all cursor-pointer whitespace-nowrap ${
              activeTab === "global_seo"
                ? "border-amber-500 text-amber-500"
                : "border-transparent text-muted-foreground hover:text-foreground"
            }`}
          >
            Global SEO
          </button>
          <button
            type="button"
            data-testid="tab-homepage-seo"
            onClick={() => setActiveTab("homepage_seo")}
            className={`px-4 py-2.5 text-xs font-bold uppercase tracking-wider border-b-2 transition-all cursor-pointer whitespace-nowrap ${
              activeTab === "homepage_seo"
                ? "border-amber-500 text-amber-500"
                : "border-transparent text-muted-foreground hover:text-foreground"
            }`}
          >
            Homepage SEO
          </button>
          <button
            type="button"
            data-testid="tab-google-search-console"
            onClick={() => setActiveTab("gsc")}
            className={`px-4 py-2.5 text-xs font-bold uppercase tracking-wider border-b-2 transition-all cursor-pointer whitespace-nowrap ${
              activeTab === "gsc"
                ? "border-amber-500 text-amber-500"
                : "border-transparent text-muted-foreground hover:text-foreground"
            }`}
          >
            Google Search Console
          </button>
          <button
            type="button"
            data-testid="tab-google-tags"
            onClick={() => setActiveTab("tracking")}
            className={`px-4 py-2.5 text-xs font-bold uppercase tracking-wider border-b-2 transition-all cursor-pointer whitespace-nowrap ${
              activeTab === "tracking"
                ? "border-amber-500 text-amber-500"
                : "border-transparent text-muted-foreground hover:text-foreground"
            }`}
          >
            Google Tags &amp; Tracking
          </button>
        </div>

        {error && (
          <div className="p-4 rounded-xl bg-destructive/10 border border-destructive/20 text-destructive text-xs font-semibold flex items-center gap-2">
            <AlertCircle size={16} className="shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {/* TAB 1: SEO OVERVIEW */}
        {activeTab === "overview" && (
          <div className="space-y-6" data-testid="marketing-seo-overview-pane">
            {/* Top Stat Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {/* Card 1: Product SEO */}
              <div className="p-4 rounded-2xl bg-card border border-border shadow-2xs space-y-2">
                <div className="flex items-center justify-between text-muted-foreground">
                  <span className="text-xs font-bold uppercase tracking-wider">Product SEO</span>
                  <Package size={16} />
                </div>
                <div className="flex items-baseline gap-2">
                  <span className="text-2xl font-black tabular-nums text-foreground">
                    {overview?.catalog_seo.product_seo_percentage ?? 0}%
                  </span>
                  <span className="text-xs text-muted-foreground tabular-nums">
                    ({overview?.catalog_seo.products_with_seo ?? 0}/{overview?.catalog_seo.total_products ?? 0} items)
                  </span>
                </div>
                <div className="w-full bg-secondary h-2 rounded-full overflow-hidden">
                  <div
                    className="bg-amber-500 h-full rounded-full transition-all duration-500"
                    style={{ width: `${overview?.catalog_seo.product_seo_percentage ?? 0}%` }}
                  />
                </div>
              </div>

              {/* Card 2: Category SEO */}
              <div className="p-4 rounded-2xl bg-card border border-border shadow-2xs space-y-2">
                <div className="flex items-center justify-between text-muted-foreground">
                  <span className="text-xs font-bold uppercase tracking-wider">Category SEO</span>
                  <Layers size={16} />
                </div>
                <div className="flex items-baseline gap-2">
                  <span className="text-2xl font-black tabular-nums text-foreground">
                    {overview?.catalog_seo.category_seo_percentage ?? 0}%
                  </span>
                  <span className="text-xs text-muted-foreground tabular-nums">
                    ({overview?.catalog_seo.categories_with_seo ?? 0}/{overview?.catalog_seo.total_categories ?? 0} items)
                  </span>
                </div>
                <div className="w-full bg-secondary h-2 rounded-full overflow-hidden">
                  <div
                    className="bg-blue-500 h-full rounded-full transition-all duration-500"
                    style={{ width: `${overview?.catalog_seo.category_seo_percentage ?? 0}%` }}
                  />
                </div>
              </div>

              {/* Card 3: Search Engine Indexing */}
              <div className="p-4 rounded-2xl bg-card border border-border shadow-2xs space-y-2">
                <div className="flex items-center justify-between text-muted-foreground">
                  <span className="text-xs font-bold uppercase tracking-wider">Search Indexing</span>
                  <Globe size={16} />
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-sm font-bold text-foreground">
                    {overview?.indexing.robots_index ? "Public Indexing Active" : "NoIndex Active"}
                  </span>
                  {overview?.indexing.robots_index ? (
                    <CheckCircle2 size={16} className="text-emerald-500" />
                  ) : (
                    <AlertCircle size={16} className="text-amber-500" />
                  )}
                </div>
                <p className="text-[11px] text-muted-foreground truncate">
                  Domain: {overview?.indexing.canonical_domain || canonicalDomain}
                </p>
              </div>

              {/* Card 4: Production Sitemap */}
              <div className="p-4 rounded-2xl bg-card border border-border shadow-2xs space-y-2">
                <div className="flex items-center justify-between text-muted-foreground">
                  <span className="text-xs font-bold uppercase tracking-wider">Production Sitemap</span>
                  <FileCode size={16} />
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-sm font-bold text-foreground">
                    Ready for Crawling
                  </span>
                  <CheckCircle2 size={16} className="text-emerald-500" />
                </div>
                <div className="flex items-center justify-between pt-1">
                  <span className="text-[11px] font-mono text-muted-foreground truncate">
                    /sitemap.xml
                  </span>
                  <a
                    href={`${canonicalDomain}/sitemap.xml`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-[11px] text-amber-500 hover:underline font-semibold"
                  >
                    <span>View</span>
                    <ExternalLink size={11} />
                  </a>
                </div>
              </div>

              {/* Card 5: Google Search Console */}
              <div className="p-4 rounded-2xl bg-card border border-border shadow-2xs space-y-2">
                <div className="flex items-center justify-between text-muted-foreground">
                  <span className="text-xs font-bold uppercase tracking-wider">Search Console</span>
                  <Search size={16} />
                </div>
                <div className="flex items-center gap-2">
                  {overview?.indexing.google_verification_configured || seoSettings?.google_search_console_verification ? (
                    <>
                      <span className="text-sm font-bold text-emerald-600 dark:text-emerald-400">
                        Configured
                      </span>
                      <CheckCircle2 size={16} className="text-emerald-500" />
                    </>
                  ) : (
                    <>
                      <span className="text-sm font-bold text-amber-600 dark:text-amber-400">
                        Not Configured
                      </span>
                      <AlertCircle size={16} className="text-amber-500" />
                    </>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => setActiveTab("gsc")}
                  className="text-[11px] text-amber-500 hover:underline font-semibold pt-1 text-left cursor-pointer"
                >
                  Manage Verification Token &rarr;
                </button>
              </div>

              {/* Card 6: Google Tags & Tracking */}
              <div className="p-4 rounded-2xl bg-card border border-border shadow-2xs space-y-2">
                <div className="flex items-center justify-between text-muted-foreground">
                  <span className="text-xs font-bold uppercase tracking-wider">Tracking Tags</span>
                  <Code2 size={16} />
                </div>
                <div className="flex flex-wrap items-center gap-1.5 text-xs font-medium">
                  <span className={`px-2 py-0.5 rounded-full text-2xs ${overview?.indexing.google_tag_head_configured || seoSettings?.google_tag_head_code ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 font-semibold" : "bg-muted text-muted-foreground"}`}>
                    Head: {overview?.indexing.google_tag_head_configured || seoSettings?.google_tag_head_code ? "Active" : "Empty"}
                  </span>
                  <span className={`px-2 py-0.5 rounded-full text-2xs ${overview?.indexing.google_tag_body_configured || seoSettings?.google_tag_body_code ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 font-semibold" : "bg-muted text-muted-foreground"}`}>
                    Body: {overview?.indexing.google_tag_body_configured || seoSettings?.google_tag_body_code ? "Active" : "Empty"}
                  </span>
                  <span className={`px-2 py-0.5 rounded-full text-2xs ${overview?.indexing.google_tag_body_end_configured || seoSettings?.google_tag_body_end_code ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 font-semibold" : "bg-muted text-muted-foreground"}`}>
                    Footer: {overview?.indexing.google_tag_body_end_configured || seoSettings?.google_tag_body_end_code ? "Active" : "Empty"}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveTab("tracking")}
                  className="text-[11px] text-amber-500 hover:underline font-semibold pt-1 text-left cursor-pointer"
                >
                  Configure GTM &amp; Analytics &rarr;
                </button>
              </div>
            </div>

            {/* Sitemap & Crawling Technical Details */}
            <div className="p-6 rounded-2xl bg-card border border-border space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-sm font-bold uppercase tracking-wider text-foreground">
                    Sitemap XML &amp; Crawling Directives
                  </h2>
                  <p className="text-xs text-muted-foreground">
                    Authoritative technical SEO endpoints dynamically generated for web search crawlers.
                  </p>
                </div>
                <a
                  href={`${canonicalDomain}/sitemap.xml`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-border bg-secondary/50 hover:bg-secondary text-xs font-bold text-foreground transition-colors"
                >
                  <span>Open sitemap.xml</span>
                  <ExternalLink size={13} />
                </a>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-2">
                <div className="p-4 rounded-xl bg-secondary/30 border border-border">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground block mb-1">
                    Canonical Sitemap URL
                  </span>
                  <code className="text-xs font-mono text-foreground font-semibold break-all">
                    {canonicalDomain}/sitemap.xml
                  </code>
                </div>

                <div className="p-4 rounded-xl bg-secondary/30 border border-border">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground block mb-1">
                    Canonical Robots.txt URL
                  </span>
                  <code className="text-xs font-mono text-foreground font-semibold break-all">
                    {canonicalDomain}/robots.txt
                  </code>
                </div>

                <div className="p-4 rounded-xl bg-secondary/30 border border-border">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground block mb-1">
                    Cache Revalidation
                  </span>
                  <span className="text-xs font-bold text-foreground">
                    3600s (ISR 1 Hour)
                  </span>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* TAB 2: GLOBAL SEO SETTINGS */}
        {activeTab === "global_seo" && (
          <form onSubmit={handleSaveSeo} className="p-6 rounded-2xl bg-card border border-border space-y-6" data-testid="marketing-global-seo-pane">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-bold uppercase tracking-wider text-foreground mb-1">
                  Storefront Global SEO Configuration
                </h2>
                <p className="text-xs text-muted-foreground">
                  Authoritative meta title, description, and Open Graph sharing data for search engines and social platforms.
                </p>
              </div>
              {!canManage && (
                <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-500/10 border border-amber-500/20 text-amber-500 text-xs font-medium">
                  <AlertCircle size={14} className="shrink-0" />
                  <span>Read-Only Mode</span>
                </div>
              )}
            </div>

            {!canManage && (
              <div className="flex items-center gap-2.5 p-3.5 rounded-xl bg-muted/60 border border-border text-muted-foreground text-xs">
                <ShieldCheck size={16} className="text-amber-500 shrink-0" />
                <span>You have read-only access to marketing configurations. Modifying global SEO parameters requires administrative <code className="font-mono text-foreground font-semibold">marketing.manage</code> permission.</span>
              </div>
            )}

            {/* DEFAULT OPEN GRAPH IMAGE UPLOADER */}
            <OgImageUploader
              imageUrl={ogImage || "/og-image.jpg"}
              filename={seoSettings?.seo_og_image_filename}
              dimensions={seoSettings?.seo_og_image_dimensions}
              filesize={seoSettings?.seo_og_image_size}
              isDefault={!seoSettings?.seo_og_image || ogImage === "/og-image.jpg" || seoSettings?.seo_og_image_is_default}
              sourceBadgeText={(!seoSettings?.seo_og_image || ogImage === "/og-image.jpg") ? "Application Default" : "Custom Global Image"}
              sourceBadgeType={(!seoSettings?.seo_og_image || ogImage === "/og-image.jpg") ? "default" : "custom"}
              title="DEFAULT OPEN GRAPH IMAGE"
              subtitle="Website-wide default Open Graph image. Automatically inherited by the Homepage and other storefront pages unless a page-specific image is configured."
              onUpload={handleUploadGlobalOg}
              onRemove={handleRemoveGlobalOg}
              disabled={!canManage || saving || loading}
              removeButtonLabel="Restore Default Image"
              testIdPrefix="global-og-image"
              showToast={addToast}
            />

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {/* Meta Title */}
              <div className="space-y-1.5 md:col-span-2">
                <div className="flex items-center justify-between">
                  <label htmlFor="seo-meta-title" className="text-xs font-bold uppercase tracking-wider text-foreground">
                    Default Meta Title <span className="text-destructive">*</span>
                  </label>
                  <span className="text-[11px] text-muted-foreground tabular-nums">
                    {metaTitle.length} / 70 recommended
                  </span>
                </div>
                <input
                  id="seo-meta-title"
                  type="text"
                  value={metaTitle}
                  disabled={!canManage || saving}
                  onChange={(e) => setMetaTitle(e.target.value)}
                  required
                  placeholder="e.g. Ayaan Clothing | Garment Manufacturer & Exporter in Bangladesh"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-border bg-background text-foreground text-xs focus:ring-2 focus:ring-amber-500 outline-none disabled:opacity-60 disabled:cursor-not-allowed"
                />
              </div>

              {/* Meta Description */}
              <div className="space-y-1.5 md:col-span-2">
                <div className="flex items-center justify-between">
                  <label htmlFor="seo-meta-description" className="text-xs font-bold uppercase tracking-wider text-foreground">
                    Default Meta Description <span className="text-destructive">*</span>
                  </label>
                  <span className="text-[11px] text-muted-foreground tabular-nums">
                    {metaDescription.length} / 160 recommended
                  </span>
                </div>
                <textarea
                  id="seo-meta-description"
                  rows={3}
                  value={metaDescription}
                  disabled={!canManage || saving}
                  onChange={(e) => setMetaDescription(e.target.value)}
                  required
                  placeholder="Provide a compelling 140-160 character description of Ayaan Clothing for Google search snippets."
                  className="w-full px-3.5 py-2.5 rounded-xl border border-border bg-background text-foreground text-xs focus:ring-2 focus:ring-amber-500 outline-none disabled:opacity-60 disabled:cursor-not-allowed"
                />
              </div>

              {/* Open Graph Title */}
              <div className="space-y-1.5">
                <label htmlFor="seo-og-title" className="text-xs font-bold uppercase tracking-wider text-foreground">
                  Open Graph Title
                </label>
                <input
                  id="seo-og-title"
                  type="text"
                  value={ogTitle}
                  disabled={!canManage || saving}
                  onChange={(e) => setOgTitle(e.target.value)}
                  placeholder="Leave empty to fallback to Meta Title"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-border bg-background text-foreground text-xs focus:ring-2 focus:ring-amber-500 outline-none disabled:opacity-60 disabled:cursor-not-allowed"
                />
              </div>

              {/* Open Graph Image Reference */}
              <div className="space-y-1.5">
                <label htmlFor="seo-og-image" className="text-xs font-bold uppercase tracking-wider text-foreground">
                  Active OG Image Reference
                </label>
                <input
                  id="seo-og-image"
                  type="text"
                  readOnly
                  value={ogImage}
                  disabled={!canManage || saving}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-border bg-secondary/40 text-muted-foreground font-mono text-xs cursor-default outline-none select-all"
                  title="Managed via Open Graph Image Uploader above"
                />
              </div>

              {/* Open Graph Description */}
              <div className="space-y-1.5 md:col-span-2">
                <label htmlFor="seo-og-description" className="text-xs font-bold uppercase tracking-wider text-foreground">
                  Open Graph Description
                </label>
                <textarea
                  id="seo-og-description"
                  rows={2}
                  value={ogDescription}
                  disabled={!canManage || saving}
                  onChange={(e) => setOgDescription(e.target.value)}
                  placeholder="Leave empty to fallback to Meta Description"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-border bg-background text-foreground text-xs focus:ring-2 focus:ring-amber-500 outline-none disabled:opacity-60 disabled:cursor-not-allowed"
                />
              </div>

              {/* Canonical Production Domain */}
              <div className="space-y-1.5">
                <label htmlFor="seo-canonical-domain" className="text-xs font-bold uppercase tracking-wider text-foreground">
                  Canonical Production Domain <span className="text-destructive">*</span>
                </label>
                <input
                  id="seo-canonical-domain"
                  type="url"
                  value={canonicalDomain}
                  disabled={!canManage || saving}
                  onChange={(e) => setCanonicalDomain(e.target.value)}
                  required
                  placeholder="https://ayaanclothing.com"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-border bg-background text-foreground text-xs focus:ring-2 focus:ring-amber-500 outline-none disabled:opacity-60 disabled:cursor-not-allowed"
                />
              </div>

              {/* Search Engine Robots Indexing Toggle */}
              <div className="space-y-1.5 flex flex-col justify-center">
                <label className="text-xs font-bold uppercase tracking-wider text-foreground block">
                  Search Engine Indexing
                </label>
                <div className="flex items-center gap-3 pt-1">
                  <input
                    id="robots-index-toggle"
                    type="checkbox"
                    checked={robotsIndex}
                    disabled={!canManage || saving}
                    onChange={(e) => setRobotsIndex(e.target.checked)}
                    className="w-4 h-4 rounded text-amber-500 focus:ring-amber-500 border-border disabled:opacity-60 disabled:cursor-not-allowed"
                  />
                  <label htmlFor="robots-index-toggle" className="text-xs text-foreground font-medium cursor-pointer">
                    Allow search engines to index storefront pages (index, follow)
                  </label>
                </div>
              </div>
            </div>

            {/* Live Search and Social Preview */}
            <SeoPreviewCards
              title={metaTitle}
              description={metaDescription}
              ogTitle={ogTitle}
              ogDescription={ogDescription}
              ogImageUrl={ogImage || "/og-image.jpg"}
              canonicalDomain={canonicalDomain}
              routePath="/"
              badgeLabel="Global Default"
            />

            {/* Actions */}
            <div className="flex items-center justify-end gap-3 pt-4 border-t border-border">
              <PermissionGate permission={ADMIN_PERMISSIONS.MARKETING_MANAGE}>
                <button
                  type="submit"
                  disabled={saving || !canManage}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold text-xs uppercase tracking-wider transition-colors cursor-pointer disabled:opacity-50"
                >
                  <Save size={15} />
                  <span>{saving ? "Saving Changes..." : "Save SEO Settings"}</span>
                </button>
              </PermissionGate>
            </div>
          </form>
        )}

        {/* TAB 3: HOMEPAGE SEO */}
        {activeTab === "homepage_seo" && (
          <HomepageSeoTab onDataChanged={loadData} showToast={addToast} />
        )}

        {/* TAB 4: GOOGLE SEARCH CONSOLE */}
        {activeTab === "gsc" && (
          <div className="space-y-4" data-testid="marketing-gsc-pane">
            <HomepageSeoManager
              initialVerificationCode={seoSettings?.google_search_console_verification || ""}
              onSaveSuccess={() => {
                loadData();
              }}
              showToast={(message, type) => addToast(type, message)}
              disabled={!canManage}
            />
          </div>
        )}

        {/* TAB 4: GOOGLE TAGS & TRACKING */}
        {activeTab === "tracking" && (
          <div className="space-y-4" data-testid="marketing-google-tags-pane">
            {!canEditTags && (
              <div className="flex items-center gap-2.5 p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/20 text-amber-600 dark:text-amber-400 text-xs">
                <ShieldCheck size={16} className="shrink-0" />
                <span>Modifying tracking scripts requires administrative <code className="font-mono font-semibold">settings.edit</code> permission. Tracking tags are displayed in read-only mode.</span>
              </div>
            )}
            <GoogleTagsManager
              initialHeadCode={seoSettings?.google_tag_head_code}
              initialBodyCode={seoSettings?.google_tag_body_code}
              initialBodyEndCode={seoSettings?.google_tag_body_end_code}
              onSaveSuccess={() => {
                loadData();
              }}
              showToast={(message, type) => addToast(type, message)}
              disabled={!canEditTags}
            />
          </div>
        )}

        <ProductToast toasts={toasts} onDismiss={dismissToast} />
      </div>
    </AdminPageGate>
  );
}
