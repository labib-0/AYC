"use client";

import React from "react";
import { Globe, Share2, Search, ExternalLink } from "lucide-react";

interface SeoPreviewCardsProps {
  title: string;
  description: string;
  ogTitle?: string;
  ogDescription?: string;
  ogImageUrl: string;
  canonicalDomain?: string;
  routePath?: string;
  badgeLabel?: string;
}

export function SeoPreviewCards({
  title,
  description,
  ogTitle,
  ogDescription,
  ogImageUrl,
  canonicalDomain = "https://ayaanclothing.com",
  routePath = "/",
  badgeLabel,
}: SeoPreviewCardsProps) {
  const cleanDomain = canonicalDomain.replace(/^https?:\/\//, "").replace(/\/$/, "");
  const fullUrl = `${canonicalDomain.replace(/\/$/, "")}${routePath.startsWith("/") ? "" : "/"}${routePath}`;
  const displayTitle = title.trim() || "Ayaan Clothing | Garment Manufacturer & Exporter in Bangladesh";
  const displayDesc = description.trim() || "Bangladesh garment manufacturer and exporter supplying wholesale apparel, original-branded stock lots, factory surplus, and custom OEM production to international buyers.";
  const displayOgTitle = (ogTitle && ogTitle.trim()) || displayTitle;
  const displayOgDesc = (ogDescription && ogDescription.trim()) || displayDesc;

  return (
    <div className="space-y-4 pt-4 border-t border-border">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Search size={16} className="text-amber-500" />
          <h3 className="text-xs font-bold uppercase tracking-wider text-foreground">
            LIVE SEARCH &amp; SOCIAL PREVIEW
          </h3>
          {badgeLabel && (
            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold tracking-wide uppercase bg-secondary text-foreground border border-border">
              {badgeLabel}
            </span>
          )}
        </div>
        <span className="text-[11px] text-muted-foreground font-medium">
          Accurate representation of search engine &amp; crawler display
        </span>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Google Search Result Snippet */}
        <div
          className="p-5 rounded-2xl bg-card border border-border space-y-2.5 shadow-xs"
          data-testid="seo-preview-google-snippet"
        >
          <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-wider text-muted-foreground pb-1 border-b border-border/60">
            <Globe size={13} className="text-blue-500" />
            <span>Google Search Result Snippet</span>
          </div>

          <div className="space-y-1 pt-1 font-sans">
            {/* Breadcrumbs / URL */}
            <div className="flex items-center gap-1.5 text-xs text-muted-foreground truncate">
              <span className="font-semibold text-foreground/80">{cleanDomain}</span>
              {routePath !== "/" && (
                <>
                  <span className="text-muted-foreground/60">&rsaquo;</span>
                  <span className="truncate">{routePath.replace(/^\//, "")}</span>
                </>
              )}
            </div>

            {/* Blue Title Link */}
            <h4
              className="text-base sm:text-lg font-medium text-blue-600 dark:text-blue-400 hover:underline cursor-pointer line-clamp-1 leading-snug"
              title={displayTitle}
              data-testid="seo-preview-google-title"
            >
              {displayTitle}
            </h4>

            {/* Description */}
            <p
              className="text-xs text-muted-foreground line-clamp-2 leading-relaxed"
              data-testid="seo-preview-google-desc"
            >
              {displayDesc}
            </p>
          </div>
        </div>

        {/* Social Sharing Card (Facebook, LinkedIn, WhatsApp) */}
        <div
          className="p-5 rounded-2xl bg-card border border-border space-y-2.5 shadow-xs"
          data-testid="seo-preview-social-card"
        >
          <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-wider text-muted-foreground pb-1 border-b border-border/60">
            <Share2 size={13} className="text-amber-500" />
            <span>Social Sharing Card (Facebook, LinkedIn, WhatsApp)</span>
          </div>

          <div className="rounded-xl overflow-hidden border border-border bg-secondary/30 pt-0">
            {/* 1200x630 OG Image Preview */}
            <div className="relative w-full aspect-[1200/630] bg-slate-950 flex items-center justify-center overflow-hidden">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={ogImageUrl}
                alt={displayOgTitle}
                className="w-full h-full object-cover"
                data-testid="seo-preview-social-img"
              />
            </div>

            {/* OG Metadata Box */}
            <div className="p-3.5 space-y-1 bg-card/80 border-t border-border">
              <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-muted-foreground block truncate">
                {cleanDomain.toUpperCase()}
              </span>
              <h5
                className="text-xs sm:text-sm font-bold text-foreground line-clamp-1 leading-snug"
                data-testid="seo-preview-social-title"
              >
                {displayOgTitle}
              </h5>
              <p
                className="text-[11px] text-muted-foreground line-clamp-2 leading-relaxed"
                data-testid="seo-preview-social-desc"
              >
                {displayOgDesc}
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
