"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Download, ImageIcon, Play, X, ZoomIn } from "lucide-react";
import ProductPromotionBadges from "@/components/common/ProductPromotionBadges";
import ProductBrandLogoOverlay from "@/components/common/ProductBrandLogoOverlay";
import type { B2BProductInput } from "@/types/b2b";

export interface ProductReferenceGalleryProps {
  mediaItems: string[];
  productName: string;
  product?: Partial<B2BProductInput> & { brandData?: { logo_url?: string | null; logo?: string | null } | null };
  brandLogo?: string | null;
  activeIndex?: number;
  onIndexChange?: (index: number) => void;
  leftNote: string;
}

const ALLOWED_IFRAME_HOSTS = [
  "www.youtube.com",
  "youtube.com",
  "www.youtube-nocookie.com",
  "www.facebook.com",
  "facebook.com",
  "web.facebook.com",
  "player.vimeo.com",
  "vimeo.com",
];

function isSafeDomain(url: string): boolean {
  try {
    const parsed = new URL(url);
    return (
      parsed.protocol === "https:" &&
      ALLOWED_IFRAME_HOSTS.some(
        (host) => parsed.hostname === host || parsed.hostname.endsWith(`.${host}`)
      )
    );
  } catch {
    return false;
  }
}

function getSafeEmbedUrl(url: string | null | undefined): { type: "iframe" | "video"; src: string } | null {
  if (!url || typeof url !== "string") return null;
  const trimmed = url.trim();
  if (!trimmed) return null;

  if (/\.(mp4|webm|ogg|mov)(\?|$)/i.test(trimmed) || trimmed.startsWith("/storage/")) {
    return { type: "video", src: trimmed };
  }

  try {
    const parsed = new URL(trimmed);
    const host = parsed.hostname.replace(/^www\./i, "").toLowerCase();

    let embedUrl: string | null = null;
    if (host === "youtube.com" || host === "m.youtube.com") {
      const videoId = parsed.searchParams.get("v");
      if (videoId) {
        embedUrl = `https://www.youtube.com/embed/${encodeURIComponent(videoId)}?autoplay=1&rel=0`;
      } else if (parsed.pathname.startsWith("/embed/") || parsed.pathname.startsWith("/shorts/")) {
        const cleanId = parsed.pathname.split("/").filter(Boolean).pop();
        if (cleanId) {
          embedUrl = `https://www.youtube.com/embed/${encodeURIComponent(cleanId)}?autoplay=1&rel=0`;
        }
      }
    } else if (host === "youtu.be") {
      const cleanId = parsed.pathname.split("/").filter(Boolean)[0];
      if (cleanId) {
        embedUrl = `https://www.youtube.com/embed/${encodeURIComponent(cleanId)}?autoplay=1&rel=0`;
      }
    } else if (host === "vimeo.com" || host === "player.vimeo.com") {
      const cleanId = parsed.pathname.split("/").filter(Boolean).pop();
      if (cleanId) {
        embedUrl = `https://player.vimeo.com/video/${encodeURIComponent(cleanId)}?autoplay=1`;
      }
    } else if (host === "facebook.com" || host === "web.facebook.com" || host === "fb.watch") {
      embedUrl = `https://www.facebook.com/plugins/video.php?href=${encodeURIComponent(trimmed)}&show_text=false&autoplay=1`;
    }

    if (embedUrl && isSafeDomain(embedUrl)) {
      return { type: "iframe", src: embedUrl };
    }
  } catch {
    return null;
  }

  return null;
}

/**
 * ProductReferenceGallery
 *
 * Reproduces the sticky gallery column from the reference HTML:
 * .gallery -> .photo (stage) + .thumbs (58x58px slots + '+ N' overflow tile) + .left-note
 * while keeping full AYC real imagery, video playback, badge/brand overlays, and lightbox zoom.
 */
export default function ProductReferenceGallery({
  mediaItems,
  productName,
  product,
  brandLogo,
  activeIndex: externalIndex,
  onIndexChange,
  leftNote,
}: ProductReferenceGalleryProps) {
  const [internalIndex, setInternalIndex] = useState(0);
  const [showVideo, setShowVideo] = useState(false);
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});
  const stageRef = useRef<HTMLDivElement>(null);
  const imgRef = useRef<HTMLImageElement>(null);
  const pointerStartX = useRef<number | null>(null);
  const [imageBounds, setImageBounds] = useState<{
    top: number;
    left: number;
    width: number;
    height: number;
  } | null>(null);

  const validImages = useMemo(
    () => (Array.isArray(mediaItems) ? mediaItems.filter((url) => Boolean(url && !failedImages[url])) : []),
    [mediaItems, failedImages]
  );

  const rawIndex = externalIndex !== undefined ? externalIndex : internalIndex;
  const activeIndex = validImages.length > 0 ? Math.min(Math.max(0, rawIndex), validImages.length - 1) : 0;

  const setActiveIndex = useCallback(
    (nextIndex: number) => {
      if (validImages.length === 0) return;
      const bounded = ((nextIndex % validImages.length) + validImages.length) % validImages.length;
      if (onIndexChange) onIndexChange(bounded);
      setInternalIndex(bounded);
      setShowVideo(false);
    },
    [validImages.length, onIndexChange]
  );

  const safeVideo = useMemo(() => {
    const directEmbed = product?.videoEmbedUrl || product?.video_embed_url || product?.youtubeEmbedUrl || product?.facebookEmbedUrl || null;
    if (directEmbed && typeof directEmbed === "string" && isSafeDomain(directEmbed)) {
      return { type: "iframe" as const, src: directEmbed };
    }
    const candidates = [
      product?.videoUrl,
      product?.video_url,
      product?.facebookVideoUrl,
      product?.facebook_video_url,
      product?.youtubeVideoId ? `https://www.youtube.com/watch?v=${product.youtubeVideoId}` : null,
      product?.vimeoVideoId ? `https://vimeo.com/${product.vimeoVideoId}` : null,
    ];
    for (const candidate of candidates) {
      const resolved = getSafeEmbedUrl(candidate);
      if (resolved) return resolved;
    }
    return null;
  }, [product]);

  const measureImageBounds = useCallback(() => {
    const stage = stageRef.current;
    const img = imgRef.current;
    if (!stage || !img || !img.naturalWidth || !img.naturalHeight) {
      setImageBounds(null);
      return;
    }

    const stageRect = stage.getBoundingClientRect();
    const padX = 16;
    const padY = 16;
    const availW = Math.max(0, stageRect.width - padX * 2);
    const availH = Math.max(0, stageRect.height - padY * 2);
    if (availW <= 0 || availH <= 0) return;

    const naturalRatio = img.naturalWidth / img.naturalHeight;
    const availRatio = availW / availH;

    let renderedW = availW;
    let renderedH = availH;
    if (naturalRatio > availRatio) {
      renderedH = availW / naturalRatio;
    } else {
      renderedW = availH * naturalRatio;
    }

    setImageBounds({
      left: (stageRect.width - renderedW) / 2,
      top: (stageRect.height - renderedH) / 2,
      width: renderedW,
      height: renderedH,
    });
  }, []);

  useEffect(() => {
    measureImageBounds();
    const stage = stageRef.current;
    if (!stage || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => measureImageBounds());
    observer.observe(stage);
    return () => observer.disconnect();
  }, [measureImageBounds, activeIndex, validImages.length, showVideo]);

  useEffect(() => {
    if (!lightboxOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setLightboxOpen(false);
      } else if (e.key === "ArrowLeft" && validImages.length > 1) {
        setActiveIndex(activeIndex - 1);
      } else if (e.key === "ArrowRight" && validImages.length > 1) {
        setActiveIndex(activeIndex + 1);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [lightboxOpen, activeIndex, validImages.length, setActiveIndex]);

  const currentUrl = validImages[activeIndex] || null;
  // Show up to 4 slots like reference HTML: when > 4 photos exist, show 3 thumbs + '+ N' tile
  const hasOverflowThumbs = validImages.length > 4;
  const visibleThumbs = hasOverflowThumbs ? validImages.slice(0, 3) : validImages;
  const hiddenCount = hasOverflowThumbs ? validImages.length - 3 : 0;

  return (
    <section className="gallery" aria-label="Product gallery">
      <div
        ref={stageRef}
        className="photo"
        onPointerDown={(e) => {
          pointerStartX.current = e.clientX;
        }}
        onPointerUp={(e) => {
          if (pointerStartX.current === null || showVideo || validImages.length <= 1) return;
          const deltaX = e.clientX - pointerStartX.current;
          pointerStartX.current = null;
          if (Math.abs(deltaX) > 48) {
            setActiveIndex(deltaX < 0 ? activeIndex + 1 : activeIndex - 1);
          }
        }}
      >
        {showVideo && safeVideo ? (
          <div className="photo-video-wrap">
            <button
              type="button"
              className="photo-back-btn"
              onClick={() => setShowVideo(false)}
            >
              ← Back to Photos
            </button>
            {safeVideo.type === "video" ? (
              <video
                src={safeVideo.src}
                controls
                autoPlay
                playsInline
                className="w-full h-full object-contain"
              />
            ) : (
              <iframe
                src={safeVideo.src}
                title={`${productName} product video`}
                className="w-full h-full border-0"
                allow="autoplay; fullscreen; picture-in-picture"
                allowFullScreen
              />
            )}
          </div>
        ) : currentUrl ? (
          <>
            <button
              type="button"
              className="photo-media-btn"
              aria-label={`Zoom ${productName} photo ${activeIndex + 1}`}
              onClick={() => setLightboxOpen(true)}
            >
              <img
                ref={imgRef}
                src={currentUrl}
                alt={`${productName} - view ${activeIndex + 1}`}
                className="photo-img"
                onLoad={measureImageBounds}
                onError={() => setFailedImages((prev) => ({ ...prev, [currentUrl]: true }))}
              />
            </button>

            {imageBounds && product && (
              <div
                aria-hidden="true"
                style={{
                  position: "absolute",
                  top: imageBounds.top,
                  left: imageBounds.left,
                  width: imageBounds.width,
                  height: imageBounds.height,
                  pointerEvents: "none",
                  zIndex: 2,
                }}
              >
                <ProductPromotionBadges product={product} variant="detail" />
                <ProductBrandLogoOverlay
                  brandName={product?.brand}
                  brandLogo={brandLogo || product?.brandLogo}
                  brandData={product?.brandData}
                  size="detail"
                />
              </div>
            )}

            <button
              type="button"
              onClick={() => setLightboxOpen(true)}
              aria-label="Open full-screen photo zoom"
              style={{
                position: "absolute",
                right: 12,
                bottom: 12,
                zIndex: 4,
                width: 34,
                height: 34,
                borderRadius: 999,
                border: "1px solid var(--pdp-line)",
                background: "rgba(255,255,255,0.92)",
                display: "grid",
                placeItems: "center",
                color: "var(--pdp-ink)",
              }}
            >
              <ZoomIn size={15} />
            </button>

            {validImages.length > 1 && (
              <>
                <button
                  type="button"
                  className="photo-nav prev"
                  aria-label="Previous photo"
                  onClick={() => setActiveIndex(activeIndex - 1)}
                >
                  <ChevronLeft size={16} />
                </button>
                <button
                  type="button"
                  className="photo-nav next"
                  aria-label="Next photo"
                  onClick={() => setActiveIndex(activeIndex + 1)}
                >
                  <ChevronRight size={16} />
                </button>
              </>
            )}
          </>
        ) : (
          <div className="photo-card">
            <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-full border border-[#d6ddd8] bg-white/80 text-[#61716a]">
              <ImageIcon size={24} />
            </div>
            <strong>{productName}</strong>
            <small>Product photography unavailable for this listing.</small>
          </div>
        )}
      </div>

      {(validImages.length > 0 || safeVideo) && (
        <div className="thumbs" aria-label="Product photos">
          {visibleThumbs.map((url, idx) => (
            <button
              key={`${url}-${idx}`}
              type="button"
              className={`thumb ${!showVideo && activeIndex === idx ? "active" : ""}`.trim()}
              aria-label={`Show photo ${idx + 1}`}
              aria-pressed={!showVideo && activeIndex === idx}
              onClick={() => setActiveIndex(idx)}
            >
              <img
                src={url}
                alt={`${productName} thumbnail ${idx + 1}`}
                onError={() => setFailedImages((prev) => ({ ...prev, [url]: true }))}
              />
            </button>
          ))}

          {hiddenCount > 0 && (
            <button
              type="button"
              className={`thumb ${!showVideo && activeIndex >= 3 ? "active" : ""}`.trim()}
              aria-label={`View remaining ${hiddenCount} photos`}
              onClick={() => {
                setActiveIndex(3);
                setLightboxOpen(true);
              }}
            >
              + {hiddenCount}
            </button>
          )}

          {safeVideo && (
            <button
              type="button"
              className={`thumb ${showVideo ? "active" : ""}`.trim()}
              aria-label="Play product video"
              aria-pressed={showVideo}
              onClick={() => setShowVideo(true)}
            >
              <span className="thumb-video-badge">
                <Play size={14} />
                Video
              </span>
            </button>
          )}
        </div>
      )}

      <p className="left-note">{leftNote}</p>

      {lightboxOpen && currentUrl && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`${productName} image lightbox`}
          className="fixed inset-0 z-[120] bg-black/90 flex items-center justify-center p-4"
          onClick={() => setLightboxOpen(false)}
        >
          <div
            className="relative w-full max-w-5xl max-h-[90vh] flex flex-col items-center justify-center"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between w-full mb-3 text-white">
              <span className="text-xs font-semibold tracking-wide">
                {productName} ({activeIndex + 1} / {validImages.length})
              </span>
              <div className="flex items-center gap-2">
                <a
                  href={currentUrl}
                  download={`${productName.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-${activeIndex + 1}.jpg`}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-white/25 bg-white/10 px-3 py-1.5 text-xs font-semibold text-white hover:bg-white/20"
                >
                  <Download size={14} />
                  Download
                </a>
                <button
                  type="button"
                  onClick={() => setLightboxOpen(false)}
                  aria-label="Close lightbox"
                  className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-white/25 bg-white/10 text-white hover:bg-white/20"
                >
                  <X size={16} />
                </button>
              </div>
            </div>

            <div className="relative w-full flex items-center justify-center">
              {validImages.length > 1 && (
                <button
                  type="button"
                  onClick={() => setActiveIndex(activeIndex - 1)}
                  aria-label="Previous image"
                  className="mr-3 inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-white/25 bg-white/10 text-white hover:bg-white/20"
                >
                  <ChevronLeft size={20} />
                </button>
              )}

              <img
                src={currentUrl}
                alt={`${productName} zoom ${activeIndex + 1}`}
                className="max-h-[78vh] w-auto max-w-full object-contain rounded-lg bg-white/5"
              />

              {validImages.length > 1 && (
                <button
                  type="button"
                  onClick={() => setActiveIndex(activeIndex + 1)}
                  aria-label="Next image"
                  className="ml-3 inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-white/25 bg-white/10 text-white hover:bg-white/20"
                >
                  <ChevronRight size={20} />
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
