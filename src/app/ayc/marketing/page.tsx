"use client";

import React, { useState, useEffect, useCallback } from "react";
import Link from "next/link";
import {
  Megaphone,
  Globe,
  Search,
  FileCode,
  ShieldCheck,
  CheckCircle2,
  AlertCircle,
  ExternalLink,
  Save,
  RotateCcw,
  Sparkles,
  Percent,
  Layers,
  Package,
  TrendingUp,
  Flame,
} from "lucide-react";
import { AdminPageGate } from "@/components/admin/auth/AdminPageGate";
import { PermissionGate } from "@/components/admin/auth/PermissionGate";
import { useAdminAuth } from "@/lib/AdminAuthContext";
import { ADMIN_PERMISSIONS } from "@/lib/permissions";
import ProductToast, { ToastMessage } from "@/components/admin/products/ProductToast";
import {
  marketingService,
  MarketingOverviewData,
  GlobalSeoData,
} from "@/services/marketing.service";

export default function AdminMarketingPage() {
  const { can, isSuperAdmin } = useAdminAuth();
  const canManage = isSuperAdmin || can(ADMIN_PERMISSIONS.MARKETING_MANAGE);

  const [activeTab, setActiveTab] = useState<"overview" | "seo" | "indexing">("overview");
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
  const [googleVerification, setGoogleVerification] = useState("");
  const [googleTagHead, setGoogleTagHead] = useState("");
  const [googleTagBody, setGoogleTagBody] = useState("");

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
      setGoogleVerification(seoData.google_search_console_verification || "");
      setGoogleTagHead(seoData.google_tag_head_code || "");
      setGoogleTagBody(seoData.google_tag_body_code || "");
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Failed to load marketing settings.";
      setError(msg);
      addToast("error", msg);
    } finally {
      setLoading(false);
    }
  }, [addToast]);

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
        google_search_console_verification: googleVerification.trim(),
        google_tag_head_code: googleTagHead.trim(),
        google_tag_body_code: googleTagBody.trim(),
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
                <Megaphone size={22} />
              </div>
              <div>
                <h1 className="text-xl sm:text-2xl font-black tracking-tight text-foreground uppercase font-display">
                  Marketing &amp; SEO Management
                </h1>
                <p className="text-xs text-muted-foreground">
                  Centralized controls for metadata, search visibility, indexing, and storefront promotion.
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
        <div className="flex border-b border-border gap-2">
          <button
            type="button"
            onClick={() => setActiveTab("overview")}
            className={`px-4 py-2.5 text-xs font-bold uppercase tracking-wider border-b-2 transition-all cursor-pointer ${
              activeTab === "overview"
                ? "border-amber-500 text-amber-500"
                : "border-transparent text-muted-foreground hover:text-foreground"
            }`}
          >
            Marketing Overview
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("seo")}
            className={`px-4 py-2.5 text-xs font-bold uppercase tracking-wider border-b-2 transition-all cursor-pointer ${
              activeTab === "seo"
                ? "border-amber-500 text-amber-500"
                : "border-transparent text-muted-foreground hover:text-foreground"
            }`}
          >
            Global SEO &amp; Social
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("indexing")}
            className={`px-4 py-2.5 text-xs font-bold uppercase tracking-wider border-b-2 transition-all cursor-pointer ${
              activeTab === "indexing"
                ? "border-amber-500 text-amber-500"
                : "border-transparent text-muted-foreground hover:text-foreground"
            }`}
          >
            Sitemap &amp; Indexing
          </button>
        </div>

        {error && (
          <div className="p-4 rounded-xl bg-destructive/10 border border-destructive/20 text-destructive text-xs font-semibold flex items-center gap-2">
            <AlertCircle size={16} className="shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {/* TAB 1: OVERVIEW */}
        {activeTab === "overview" && (
          <div className="space-y-6">
            {/* Top Stat Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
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
                  Domain: {overview?.indexing.canonical_domain}
                </p>
              </div>

              {/* Card 4: Active Promotions */}
              <div className="p-4 rounded-2xl bg-card border border-border shadow-2xs space-y-2">
                <div className="flex items-center justify-between text-muted-foreground">
                  <span className="text-xs font-bold uppercase tracking-wider">Active Coupons</span>
                  <Percent size={16} />
                </div>
                <div className="flex items-baseline gap-2">
                  <span className="text-2xl font-black tabular-nums text-foreground">
                    {overview?.catalog_seo.active_coupons ?? 0}
                  </span>
                  <span className="text-xs text-muted-foreground">active codes</span>
                </div>
                <p className="text-[11px] text-muted-foreground">
                  Coupons enabled for commercial checkouts
                </p>
              </div>
            </div>

            {/* Quick Launchpad to Existing Marketing Features */}
            <div className="p-6 rounded-2xl bg-card border border-border space-y-4">
              <h2 className="text-sm font-bold uppercase tracking-wider text-foreground">
                Storefront Promotional Channels &amp; Campaigns
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <Link
                  href="/ayc/coupons"
                  className="p-4 rounded-xl border border-border bg-secondary/30 hover:bg-secondary transition-all group flex flex-col justify-between"
                >
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-xs font-bold uppercase tracking-wider text-foreground">Coupons</span>
                    <Percent size={16} className="text-amber-500 group-hover:scale-110 transition-transform" />
                  </div>
                  <p className="text-xs text-muted-foreground mb-3">
                    Manage buyer discount codes, manager commissions, and minimum spend rules.
                  </p>
                  <span className="text-xs font-semibold text-amber-500 flex items-center gap-1">
                    Manage Coupons &rarr;
                  </span>
                </Link>

                <Link
                  href="/ayc/homepage"
                  className="p-4 rounded-xl border border-border bg-secondary/30 hover:bg-secondary transition-all group flex flex-col justify-between"
                >
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-xs font-bold uppercase tracking-wider text-foreground">Featured Products</span>
                    <Sparkles size={16} className="text-blue-500 group-hover:scale-110 transition-transform" />
                  </div>
                  <p className="text-xs text-muted-foreground mb-3">
                    Curate homepage featured catalog selections, manual ordering, and product pin ranks.
                  </p>
                  <span className="text-xs font-semibold text-blue-500 flex items-center gap-1">
                    Manage Featured &rarr;
                  </span>
                </Link>

                <Link
                  href="/ayc/homepage"
                  className="p-4 rounded-xl border border-border bg-secondary/30 hover:bg-secondary transition-all group flex flex-col justify-between"
                >
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-xs font-bold uppercase tracking-wider text-foreground">Hot Sale Section</span>
                    <Flame size={16} className="text-rose-500 group-hover:scale-110 transition-transform" />
                  </div>
                  <p className="text-xs text-muted-foreground mb-3">
                    12 randomized eligible products displayed in 2 desktop rows of 6 above Featured Products.
                  </p>
                  <span className="text-xs font-semibold text-rose-500 flex items-center gap-1">
                    Configure Hot Sale &rarr;
                  </span>
                </Link>

                <Link
                  href="/ayc/coupon-sales"
                  className="p-4 rounded-xl border border-border bg-secondary/30 hover:bg-secondary transition-all group flex flex-col justify-between"
                >
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-xs font-bold uppercase tracking-wider text-foreground">Coupon Sales</span>
                    <TrendingUp size={16} className="text-emerald-500 group-hover:scale-110 transition-transform" />
                  </div>
                  <p className="text-xs text-muted-foreground mb-3">
                    Audit manager commissions, piece breakdowns, and completed coupon-attributed orders.
                  </p>
                  <span className="text-xs font-semibold text-emerald-500 flex items-center gap-1">
                    View Sales Reports &rarr;
                  </span>
                </Link>
              </div>
            </div>
          </div>
        )}

        {/* TAB 2: GLOBAL SEO SETTINGS */}
        {activeTab === "seo" && (
          <form onSubmit={handleSaveSeo} className="p-6 rounded-2xl bg-card border border-border space-y-6">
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

              {/* Open Graph Image URL */}
              <div className="space-y-1.5">
                <label htmlFor="seo-og-image" className="text-xs font-bold uppercase tracking-wider text-foreground">
                  Open Graph Image Path or URL
                </label>
                <input
                  id="seo-og-image"
                  type="text"
                  value={ogImage}
                  disabled={!canManage || saving}
                  onChange={(e) => setOgImage(e.target.value)}
                  placeholder="/og-image.jpg or https://..."
                  className="w-full px-3.5 py-2.5 rounded-xl border border-border bg-background text-foreground text-xs focus:ring-2 focus:ring-amber-500 outline-none disabled:opacity-60 disabled:cursor-not-allowed"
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

              {/* Google Search Console Verification */}
              <div className="space-y-1.5 md:col-span-2">
                <label htmlFor="google-verification" className="text-xs font-bold uppercase tracking-wider text-foreground">
                  Google Search Console Verification Token
                </label>
                <input
                  id="google-verification"
                  type="text"
                  value={googleVerification}
                  disabled={!canManage || saving}
                  onChange={(e) => setGoogleVerification(e.target.value)}
                  placeholder="e.g. google-site-verification token or code"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-border bg-background text-foreground text-xs font-mono focus:ring-2 focus:ring-amber-500 outline-none disabled:opacity-60 disabled:cursor-not-allowed"
                />
              </div>
            </div>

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

        {/* TAB 3: SITEMAP & INDEXING */}
        {activeTab === "indexing" && (
          <div className="space-y-6">
            <div className="p-6 rounded-2xl bg-card border border-border space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-sm font-bold uppercase tracking-wider text-foreground">
                    Sitemap XML &amp; Crawling Configuration
                  </h2>
                  <p className="text-xs text-muted-foreground">
                    The sitemap is dynamically generated by Next.js using Incremental Static Regeneration (1-hour revalidation).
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
                    Cache Policy
                  </span>
                  <span className="text-xs font-bold text-foreground">
                    3600s (ISR 1 Hour)
                  </span>
                </div>
              </div>
            </div>

            <div className="p-6 rounded-2xl bg-card border border-border space-y-3">
              <h2 className="text-sm font-bold uppercase tracking-wider text-foreground">
                Authoritative Robots.txt Rules
              </h2>
              <p className="text-xs text-muted-foreground">
                Administrative interfaces, private profiles, checkout, and internal API routes are protected from web search crawler indexing.
              </p>
              <div className="p-4 rounded-xl bg-secondary/40 font-mono text-xs text-foreground/90 space-y-1">
                <div>User-agent: *</div>
                <div className="text-emerald-500">Allow: /</div>
                <div className="text-emerald-500">Allow: /sitemap.xml</div>
                <div className="text-emerald-500">Allow: /search</div>
                <div className="text-emerald-500">Allow: /products/</div>
                <div className="text-destructive">Disallow: /ayc/*</div>
                <div className="text-destructive">Disallow: /admin/*</div>
                <div className="text-destructive">Disallow: /dashboard/*</div>
                <div className="text-destructive">Disallow: /cart</div>
                <div className="text-destructive">Disallow: /checkout</div>
                <div className="text-destructive">Disallow: /api/*</div>
                <div className="text-muted-foreground pt-2">Sitemap: {canonicalDomain}/sitemap.xml</div>
              </div>
            </div>
          </div>
        )}

        <ProductToast toasts={toasts} onDismiss={dismissToast} />
      </div>
    </AdminPageGate>
  );
}
