"use client";

import React, { useMemo } from "react";
import Link from "next/link";
import Image from "next/image";
import { ArrowRight, ExternalLink } from "lucide-react";
import { HeroBannerData } from "@/types/cms";
import { containsHtmlTags, sanitizeHeroHtml } from "@/lib/cms/sanitize-hero-html";

interface HeroBannerSectionProps {
  data: HeroBannerData;
  isPrimary?: boolean;
}

export default function HeroBannerSection({ data, isPrimary = true }: HeroBannerSectionProps) {
  const safeData = data || {};
  const title = (safeData.title ?? (safeData as any).headline ?? (safeData as any).heading ?? "").trim();
  const subtitle = (safeData.subtitle ?? (safeData as any).subheadline ?? (safeData as any).description ?? (safeData as any).content ?? "").trim();
  const badge = safeData.badge ?? (safeData as any).eyebrow;
  const imageUrl = safeData.imageUrl ?? (safeData as any).image_url;
  const mobileImageUrl = safeData.mobileImageUrl ?? (safeData as any).mobile_image_url;
  const alignment = safeData.alignment ?? "center";
  const ctaText = safeData.ctaText ?? (safeData as any).cta_primary_label ?? (safeData as any).cta_text;
  const ctaUrl = safeData.ctaUrl ?? (safeData as any).cta_primary_url ?? (safeData as any).cta_url;
  const ctaVariant = safeData.ctaVariant ?? "primary";
  const secondaryCtaText = safeData.secondaryCtaText ?? (safeData as any).cta_secondary_label ?? (safeData as any).secondary_cta_text;
  const secondaryCtaUrl = safeData.secondaryCtaUrl ?? (safeData as any).cta_secondary_url ?? (safeData as any).secondary_cta_url;
  const overlayOpacity = safeData.overlayOpacity ?? (safeData as any).overlay_opacity ?? 60;

  const explicitTag = safeData.headingLevel || (safeData as any).headingTag || (safeData as any).heading_level || (safeData as any).heading_tag;
  const defaultFallbackTag = isPrimary ? "h1" : "h2";
  const rawTag = (explicitTag || defaultFallbackTag).toLowerCase();
  const validHeadingTags = ["h1", "h2", "h3", "h4", "h5", "h6"] as const;
  const HeadingTag = (validHeadingTags.includes(rawTag as any) ? rawTag : defaultFallbackTag) as "h1" | "h2" | "h3" | "h4" | "h5" | "h6";

  const isRichContent = useMemo(() => containsHtmlTags(subtitle || ""), [subtitle]);
  const sanitizedSubtitle = useMemo(() => {
    if (!subtitle) return "";
    return isRichContent ? sanitizeHeroHtml(subtitle) : "";
  }, [subtitle, isRichContent]);

  const alignClasses = {
    left: "text-left items-start",
    center: "text-center items-center mx-auto",
    right: "text-right items-end ml-auto",
  }[alignment];

  const opacityValue = Math.min(Math.max(overlayOpacity, 0), 100) / 100;

  return (
    <section className="relative w-full overflow-hidden bg-[#0b1329] text-white py-16 sm:py-24 lg:py-32">
      {/* Background Image & Overlay */}
      {(imageUrl || mobileImageUrl) && (
        <div className="absolute inset-0 z-0">
          {imageUrl && (
            <Image
              src={imageUrl}
              alt={title || "Banner background"}
              fill
              className={`object-cover object-center ${mobileImageUrl ? "hidden sm:block" : ""}`}
              priority
              unoptimized
            />
          )}
          {mobileImageUrl && (
            <Image
              src={mobileImageUrl}
              alt={title || "Banner background (Mobile)"}
              fill
              className={`object-cover object-center ${imageUrl ? "block sm:hidden" : ""}`}
              priority
              unoptimized
            />
          )}
          <div
            className="absolute inset-0 bg-black"
            style={{ opacity: opacityValue }}
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#0b1329] via-transparent to-black/30" />
        </div>
      )}

      {/* Hero Content */}
      <div className="relative z-10 mx-auto max-w-5xl px-4 sm:px-6 lg:px-8">
        <div className={`flex flex-col max-w-3xl ${alignClasses}`}>
          {badge && (
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold uppercase tracking-widest bg-amber-500/20 text-amber-300 border border-amber-500/30 mb-4 backdrop-blur-xs">
              {badge}
            </span>
          )}

          {title && (
            <HeadingTag className="text-3xl sm:text-4xl md:text-5xl lg:text-6xl font-black tracking-tight text-white leading-tight mb-4">
              {title}
            </HeadingTag>
          )}

          {subtitle && (
            isRichContent ? (
              <div
                className="hero-banner-description text-base sm:text-lg md:text-xl text-white/80 leading-relaxed font-normal mb-8 max-w-2xl text-inherit [&_strong]:text-white [&_strong]:font-bold [&_b]:text-white [&_b]:font-bold [&_em]:italic [&_i]:italic [&_u]:underline [&_u]:decoration-white/60 [&_s]:line-through [&_s]:opacity-80 [&_a]:text-amber-300 [&_a]:underline [&_a]:underline-offset-2 [&_a:hover]:text-amber-200 [&_a]:transition-colors [&_ul]:list-disc [&_ul]:pl-5 [&_ul]:my-2.5 [&_ul]:space-y-1.5 [&_ol]:list-decimal [&_ol]:pl-5 [&_ol]:my-2.5 [&_ol]:space-y-1.5 [&_li]:leading-relaxed [&_p]:mb-2.5 [&_p:last-child]:mb-0 [&_h1]:text-2xl sm:[&_h1]:text-3xl md:[&_h1]:text-4xl [&_h1]:font-extrabold [&_h1]:tracking-tight [&_h1]:text-white [&_h1]:leading-tight [&_h1]:my-3.5 [&_h1:first-child]:mt-0 [&_h1:last-child]:mb-0 [&_h2]:text-xl sm:[&_h2]:text-2xl md:[&_h2]:text-3xl [&_h2]:font-bold [&_h2]:tracking-tight [&_h2]:text-white [&_h2]:leading-snug [&_h2]:my-3 [&_h2:first-child]:mt-0 [&_h2:last-child]:mb-0 [&_h3]:text-lg sm:[&_h3]:text-xl md:[&_h3]:text-2xl [&_h3]:font-bold [&_h3]:text-white/95 [&_h3]:leading-snug [&_h3]:my-2.5 [&_h3:first-child]:mt-0 [&_h3:last-child]:mb-0 [&_h4]:text-base sm:[&_h4]:text-lg md:[&_h4]:text-xl [&_h4]:font-semibold [&_h4]:text-white/90 [&_h4]:leading-normal [&_h4]:my-2 [&_h4:first-child]:mt-0 [&_h4:last-child]:mb-0 [&_h5]:text-sm sm:[&_h5]:text-base md:[&_h5]:text-lg [&_h5]:font-semibold [&_h5]:text-white/85 [&_h5]:leading-normal [&_h5]:my-1.5 [&_h5:first-child]:mt-0 [&_h5:last-child]:mb-0 [&_h6]:text-xs sm:[&_h6]:text-sm md:[&_h6]:text-base [&_h6]:font-semibold [&_h6]:text-white/80 [&_h6]:uppercase [&_h6]:tracking-wider [&_h6]:leading-normal [&_h6]:my-1 [&_h6:first-child]:mt-0 [&_h6:last-child]:mb-0"
                dangerouslySetInnerHTML={{ __html: sanitizedSubtitle }}
              />
            ) : (
              <p className="text-base sm:text-lg md:text-xl text-white/80 leading-relaxed font-normal mb-8 max-w-2xl whitespace-pre-line">
                {subtitle}
              </p>
            )
          )}

          {/* Buttons */}
          {(ctaText || secondaryCtaText) && (
            <div className="flex flex-wrap items-center gap-3.5 pt-2">
              {ctaText && ctaUrl && (
                <Link
                  href={ctaUrl}
                  className={`inline-flex items-center justify-center gap-2 px-6 py-3 rounded-xl font-bold text-sm transition-all duration-200 shadow-lg min-h-[44px] ${
                    ctaVariant === "outline"
                      ? "border border-white/40 text-white hover:bg-white/10"
                      : ctaVariant === "secondary"
                      ? "bg-white text-slate-900 hover:bg-white/90"
                      : "bg-amber-500 hover:bg-amber-400 text-slate-950 hover:shadow-amber-500/20"
                  }`}
                >
                  <span>{ctaText}</span>
                  <ArrowRight size={16} />
                </Link>
              )}

              {secondaryCtaText && secondaryCtaUrl && (
                <Link
                  href={secondaryCtaUrl}
                  className="inline-flex items-center justify-center gap-2 px-6 py-3 rounded-xl font-semibold text-sm border border-white/20 text-white/90 hover:text-white hover:bg-white/10 transition-colors min-h-[44px]"
                >
                  <span>{secondaryCtaText}</span>
                </Link>
              )}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

