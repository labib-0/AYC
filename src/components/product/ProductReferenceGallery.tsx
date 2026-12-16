"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import ProductPhotoActions from "./ProductPhotoActions";
import { ChevronLeft, ChevronRight, Download, ImageIcon, Play, X, ZoomIn } from "lucide-react";
import ProductPromotionBadges from "@/components/common/ProductPromotionBadges";
import ProductBrandLogoOverlay from "@/components/common/ProductBrandLogoOverlay";
import { isValidImageUrl, normalizeImageUrl } from "@/lib/media";
import { ADMIN_STORAGE_BASE_PATH } from "@/config/site-urls";
import type { B2BProductInput } from "@/types/b2b";

export type ProductGalleryMedia =
  | {
      type: "image";
      id: string;
      src: string;
      alt: string;
      imageIndex: number;
    }
  | {
      type: "video";
      id: string;
      src: string;
      videoType: "video" | "iframe";
      poster?: string;
    };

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
  "m.youtube.com",
  "www.youtube-nocookie.com",
  "youtube-nocookie.com",
  "www.facebook.com",
  "facebook.com",
  "web.facebook.com",
  "player.vimeo.com",
  "vimeo.com",
];

const SWIPE_THRESHOLD_PX = 44;
const QUICK_FLICK_THRESHOLD_PX = 24;
const QUICK_FLICK_WINDOW_MS = 240;
const DRAG_INTENT_PX = 8;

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

function disableAutoplayParams(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.searchParams.has("autoplay")) {
      const host = parsed.hostname.toLowerCase();
      if (host.includes("facebook.com")) {
        parsed.searchParams.set("autoplay", "false");
      } else {
        parsed.searchParams.set("autoplay", "0");
      }
    }
    return parsed.toString();
  } catch {
    return rawUrl;
  }
}

function getSafeEmbedUrl(url: string | null | undefined): { type: "iframe" | "video"; src: string } | null {
  if (!url || typeof url !== "string") return null;
  const trimmed = url.trim();
  if (!trimmed) return null;

  // Direct HTML5 video paths (allow relative storage paths and HTTPS URLs only)
  if (
    /\.(mp4|webm|ogg|mov)(\?|$)/i.test(trimmed) ||
    trimmed.startsWith("/storage/") ||
    trimmed.startsWith(`${ADMIN_STORAGE_BASE_PATH}/`) ||
    trimmed.startsWith("/ayc/storage/")
  ) {
    const isSafeDirect =
      trimmed.startsWith("/storage/") ||
      trimmed.startsWith(`${ADMIN_STORAGE_BASE_PATH}/`) ||
      trimmed.startsWith("/ayc/storage/") ||
      /^https:\/\//i.test(trimmed);
    return isSafeDirect ? { type: "video", src: trimmed } : null;
  }

  try {
    const parsed = new URL(trimmed);
    const host = parsed.hostname.replace(/^www\./i, "").toLowerCase();

    let embedUrl: string | null = null;
    if (host === "youtube.com" || host === "m.youtube.com") {
      const videoId = parsed.searchParams.get("v");
      if (videoId && /^[a-zA-Z0-9_-]{11}$/.test(videoId)) {
        embedUrl = `https://www.youtube.com/embed/${encodeURIComponent(videoId)}?autoplay=0&rel=0`;
      } else if (parsed.pathname.startsWith("/embed/") || parsed.pathname.startsWith("/shorts/")) {
        const cleanId = parsed.pathname.split("/").filter(Boolean).pop();
        if (cleanId) {
          embedUrl = `https://www.youtube.com/embed/${encodeURIComponent(cleanId)}?autoplay=0&rel=0`;
        }
      }
    } else if (host === "youtu.be") {
      const cleanId = parsed.pathname.split("/").filter(Boolean)[0];
      if (cleanId) {
        embedUrl = `https://www.youtube.com/embed/${encodeURIComponent(cleanId)}?autoplay=0&rel=0`;
      }
    } else if (host === "vimeo.com" || host === "player.vimeo.com") {
      const cleanId = parsed.pathname.split("/").filter(Boolean).pop();
      if (cleanId) {
        embedUrl = `https://player.vimeo.com/video/${encodeURIComponent(cleanId)}?autoplay=0`;
      }
    } else if (host === "facebook.com" || host === "web.facebook.com" || host === "fb.watch") {
      embedUrl = `https://www.facebook.com/plugins/video.php?href=${encodeURIComponent(trimmed)}&show_text=false&autoplay=false`;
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
 * Swipeable full-width PDP media carousel + single-row horizontally scrollable thumbnail strip
 * rendering every valid product image followed by the product video as the final media item.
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
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const [loadedMainUrls, setLoadedMainUrls] = useState<Record<string, boolean>>({});
  const [mainErrorUrls, setMainErrorUrls] = useState<Record<string, boolean>>({});
  const [thumbErrorUrls, setThumbErrorUrls] = useState<Record<string, boolean>>({});
  const [fallbackOverrides, setFallbackOverrides] = useState<Record<string, string>>({});
  const [retryNonces, setRetryNonces] = useState<Record<string, number>>({});
  const [lightboxFailedKey, setLightboxFailedKey] = useState<string | null>(null);
  const [failedPoster, setFailedPoster] = useState(false);
  const [failedVideoPreview, setFailedVideoPreview] = useState(false);
  const [dragOffsetPx, setDragOffsetPx] = useState(0);
  const [isDraggingStage, setIsDraggingStage] = useState(false);
  const [isDraggingThumbs, setIsDraggingThumbs] = useState(false);
  const [canScrollThumbPrev, setCanScrollThumbPrev] = useState(false);
  const [canScrollThumbNext, setCanScrollThumbNext] = useState(false);
  const [hasHydrated, setHasHydrated] = useState(false);
  const isMountedRef = useRef(true);

  useEffect(() => {
    isMountedRef.current = true;
    setHasHydrated(true);
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  const stageRef = useRef<HTMLDivElement>(null);
  const viewportRef = useRef<HTMLDivElement>(null);
  const thumbsRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const slideImgRefs = useRef<Record<number, HTMLImageElement | null>>({});
  const thumbImgRefs = useRef<Record<number, HTMLImageElement | null>>({});
  const thumbBtnRefs = useRef<Record<number, HTMLButtonElement | null>>({});

  const pointerGestureRef = useRef<{
    pointerId: number;
    pointerType: string;
    startX: number;
    startY: number;
    startIndex: number;
    startTime: number;
    lockedAxis: "x" | "y" | null;
    captured: boolean;
  } | null>(null);
  const suppressStageClickRef = useRef(false);
  const suppressTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const wheelCooldownUntilRef = useRef(0);
  const lightboxTouchRef = useRef<{ x: number; y: number } | null>(null);
  const [lastImageIndex, setLastImageIndex] = useState(0);

  const thumbDragRef = useRef<{
    isDown: boolean;
    pointerId: number;
    startX: number;
    scrollLeft: number;
    moved: boolean;
    captured: boolean;
  }>({
    isDown: false,
    pointerId: -1,
    startX: 0,
    scrollLeft: 0,
    moved: false,
    captured: false,
  });
  const suppressThumbClickRef = useRef(false);

  const [imageBounds, setImageBounds] = useState<{
    top: number;
    left: number;
    width: number;
    height: number;
  } | null>(null);

  const productIdentity = product?.id !== undefined ? String(product.id) : productName;
  const prevIdentityRef = useRef(productIdentity);
  useEffect(() => {
    if (prevIdentityRef.current !== productIdentity) {
      prevIdentityRef.current = productIdentity;
      setInternalIndex(0);
      setLastImageIndex(0);
      setLoadedMainUrls({});
      setMainErrorUrls({});
      setThumbErrorUrls({});
      setFallbackOverrides({});
      setRetryNonces({});
      setLightboxFailedKey(null);
      setFailedPoster(false);
      setFailedVideoPreview(false);
      setLightboxOpen(false);
      setDragOffsetPx(0);
    }
  }, [productIdentity]);

  const validImages = useMemo(
    () =>
      Array.isArray(mediaItems)
        ? mediaItems.filter((url) => Boolean(url && isValidImageUrl(url)))
        : [],
    [mediaItems]
  );

  const resolveDisplaySrc = useCallback(
    (canonicalUrl: string, allowRetryNonce = false): string => {
      const base = fallbackOverrides[canonicalUrl] || canonicalUrl;
      const nonce = allowRetryNonce ? retryNonces[canonicalUrl] || 0 : 0;
      if (!nonce) return base;
      const joiner = base.includes("?") ? "&" : "?";
      return `${base}${joiner}retry=${nonce}`;
    },
    [fallbackOverrides, retryNonces]
  );

  const handleMainImageError = useCallback(
    (canonicalUrl: string) => {
      if (!isMountedRef.current) return;
      // Bounded single fallback attempt if an alternate admin storage prefix path exists -> /storage
      if (
        !fallbackOverrides[canonicalUrl] &&
        (canonicalUrl.startsWith(`${ADMIN_STORAGE_BASE_PATH}/`) || canonicalUrl.startsWith("/ayc/storage/"))
      ) {
        const alt = canonicalUrl.replace(/^\/(?:efg27|ayc)(?=\/storage\/)/i, "");
        setFallbackOverrides((prev) => ({ ...prev, [canonicalUrl]: alt }));
        return;
      }
      setMainErrorUrls((prev) => ({ ...prev, [canonicalUrl]: true }));
      setLoadedMainUrls((prev) => ({ ...prev, [canonicalUrl]: false }));
    },
    [fallbackOverrides]
  );

  const handleThumbImageError = useCallback(
    (canonicalUrl: string) => {
      if (!isMountedRef.current) return;
      if (
        !fallbackOverrides[canonicalUrl] &&
        (canonicalUrl.startsWith(`${ADMIN_STORAGE_BASE_PATH}/`) || canonicalUrl.startsWith("/ayc/storage/"))
      ) {
        const alt = canonicalUrl.replace(/^\/(?:efg27|ayc)(?=\/storage\/)/i, "");
        setFallbackOverrides((prev) => ({ ...prev, [canonicalUrl]: alt }));
        return;
      }
      setThumbErrorUrls((prev) => (prev[canonicalUrl] ? prev : { ...prev, [canonicalUrl]: true }));
    },
    [fallbackOverrides]
  );

  const handleRetryMainImage = useCallback((canonicalUrl: string) => {
    setMainErrorUrls((prev) => {
      const next = { ...prev };
      delete next[canonicalUrl];
      return next;
    });
    setLoadedMainUrls((prev) => ({ ...prev, [canonicalUrl]: false }));
    setRetryNonces((prev) => ({ ...prev, [canonicalUrl]: (prev[canonicalUrl] || 0) + 1 }));
  }, []);

  const safeVideo = useMemo(() => {
    const directEmbed =
      product?.videoEmbedUrl ||
      product?.video_embed_url ||
      product?.youtubeEmbedUrl ||
      product?.facebookEmbedUrl ||
      null;
    if (directEmbed && typeof directEmbed === "string" && isSafeDomain(directEmbed)) {
      return { type: "iframe" as const, src: disableAutoplayParams(directEmbed) };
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

  const configuredVideoPoster = useMemo(() => {
    if (failedPoster) return undefined;
    const rawPoster =
      (product as { videoPoster?: string | null; video_poster?: string | null; videoThumbnail?: string | null; video_thumbnail?: string | null })
        ?.videoPoster ||
      (product as { video_poster?: string | null })?.video_poster ||
      (product as { videoThumbnail?: string | null })?.videoThumbnail ||
      (product as { video_thumbnail?: string | null })?.video_thumbnail ||
      null;
    if (!rawPoster || !isValidImageUrl(rawPoster)) return undefined;
    const normalized = normalizeImageUrl(rawPoster);
    return normalized || undefined;
  }, [product, failedPoster]);

  // Normalized sequence: all product images first, then product video (if configured and valid) as final item
  const mediaSequence = useMemo<ProductGalleryMedia[]>(() => {
    const items: ProductGalleryMedia[] = validImages.map((url, idx) => ({
      type: "image",
      id: `img-${idx}-${url}`,
      src: url,
      alt: `${productName} - view ${idx + 1}`,
      imageIndex: idx,
    }));

    if (safeVideo) {
      items.push({
        type: "video",
        id: `video-${safeVideo.src}`,
        src: safeVideo.src,
        videoType: safeVideo.type,
        poster: configuredVideoPoster,
      });
    }

    return items;
  }, [validImages, productName, safeVideo, configuredVideoPoster]);

  const totalItems = mediaSequence.length;
  const rawIndex = externalIndex !== undefined ? externalIndex : internalIndex;
  const activeIndex = totalItems > 0 ? Math.min(Math.max(0, rawIndex), totalItems - 1) : 0;
  const activeMedia = mediaSequence[activeIndex] || null;

  useEffect(() => {
    if (activeMedia?.type !== "video" && videoRef.current && !videoRef.current.paused) {
      videoRef.current.pause();
    }
  }, [activeMedia?.type]);

  const setActiveIndex = useCallback(
    (nextIndex: number) => {
      if (totalItems === 0) return;
      const bounded = ((nextIndex % totalItems) + totalItems) % totalItems;
      const targetItem = mediaSequence[bounded];
      if (targetItem?.type === "image") {
        setLastImageIndex(targetItem.imageIndex);
      }
      if (targetItem?.type !== "video" && videoRef.current && !videoRef.current.paused) {
        videoRef.current.pause();
      }
      if (onIndexChange) onIndexChange(bounded);
      setInternalIndex(bounded);
    },
    [totalItems, mediaSequence, onIndexChange]
  );

  // Measure visible image box inside stage for badges & brand watermark
  const measureImageBounds = useCallback(() => {
    const stage = stageRef.current;
    if (!stage || !activeMedia || activeMedia.type !== "image") {
      setImageBounds(null);
      return;
    }
    const img = slideImgRefs.current[activeIndex];
    if (!img || !img.naturalWidth || !img.naturalHeight) {
      setImageBounds(null);
      return;
    }

    const stageRect = stage.getBoundingClientRect();
    const cs = typeof window !== "undefined" ? window.getComputedStyle(stage) : null;
    const padLeft = cs ? parseFloat(cs.paddingLeft) || 0 : 0;
    const padRight = cs ? parseFloat(cs.paddingRight) || 0 : 0;
    const padTop = cs ? parseFloat(cs.paddingTop) || 0 : 0;
    const padBottom = cs ? parseFloat(cs.paddingBottom) || 0 : 0;
    const availW = Math.max(0, stageRect.width - padLeft - padRight);
    const availH = Math.max(0, stageRect.height - padTop - padBottom);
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
      left: padLeft + (availW - renderedW) / 2,
      top: padTop + (availH - renderedH) / 2,
      width: renderedW,
      height: renderedH,
    });
  }, [activeIndex, activeMedia]);

  useEffect(() => {
    measureImageBounds();
    // Catch any SSR-rendered or fast-cached slide/thumbnail image that completed/failed prior to hydration
    mediaSequence.forEach((media, idx) => {
      if (media.type !== "image") return;
      const slideImg = slideImgRefs.current[idx];
      if (slideImg && slideImg.complete) {
        if (slideImg.naturalWidth > 0) {
          setLoadedMainUrls((prev) => (prev[media.src] ? prev : { ...prev, [media.src]: true }));
        } else {
          handleMainImageError(media.src);
        }
      }
      const thumbImg = thumbImgRefs.current[idx];
      if (thumbImg && thumbImg.complete && thumbImg.naturalWidth === 0) {
        handleThumbImageError(media.src);
      }
    });
    const stage = stageRef.current;
    if (!stage || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => measureImageBounds());
    observer.observe(stage);
    return () => observer.disconnect();
  }, [measureImageBounds, totalItems, activeIndex, mediaSequence, handleMainImageError, handleThumbImageError]);

  // Keep active thumbnail smoothly scrolled into horizontal view without affecting vertical window scroll
  const updateThumbScrollButtons = useCallback(() => {
    const el = thumbsRef.current;
    if (!el) {
      setCanScrollThumbPrev(false);
      setCanScrollThumbNext(false);
      return;
    }
    const maxScrollLeft = el.scrollWidth - el.clientWidth;
    setCanScrollThumbPrev(el.scrollLeft > 4);
    setCanScrollThumbNext(maxScrollLeft > 4 && el.scrollLeft < maxScrollLeft - 4);
  }, []);

  useEffect(() => {
    const container = thumbsRef.current;
    const btn = thumbBtnRefs.current[activeIndex];
    if (!container || !btn) {
      updateThumbScrollButtons();
      return;
    }

    const prefersReducedMotion =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    const targetLeft = btn.offsetLeft - (container.clientWidth - btn.clientWidth) / 2;
    const clampedLeft = Math.max(0, Math.min(targetLeft, container.scrollWidth - container.clientWidth));
    if (Math.abs(container.scrollLeft - clampedLeft) > 2) {
      container.scrollTo({
        left: clampedLeft,
        behavior: prefersReducedMotion ? "auto" : "smooth",
      });
    }
    updateThumbScrollButtons();
  }, [activeIndex, totalItems, updateThumbScrollButtons]);

  useEffect(() => {
    const el = thumbsRef.current;
    if (!el) return;
    updateThumbScrollButtons();
    const onScroll = () => updateThumbScrollButtons();
    el.addEventListener("scroll", onScroll, { passive: true });
    let observer: ResizeObserver | null = null;
    if (typeof ResizeObserver !== "undefined") {
      observer = new ResizeObserver(() => updateThumbScrollButtons());
      observer.observe(el);
    } else {
      window.addEventListener("resize", updateThumbScrollButtons);
    }
    return () => {
      el.removeEventListener("scroll", onScroll);
      if (observer) observer.disconnect();
      else window.removeEventListener("resize", updateThumbScrollButtons);
    };
  }, [updateThumbScrollButtons, totalItems]);

  // Lightbox navigation operates across all valid product images
  const activeLightboxImageIndex =
    activeMedia?.type === "image"
      ? activeMedia.imageIndex
      : Math.min(lastImageIndex, Math.max(0, validImages.length - 1));
  const lightboxUrl = validImages[activeLightboxImageIndex] || null;

  useEffect(() => {
    if (!lightboxOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setLightboxOpen(false);
      } else if (e.key === "ArrowLeft" && validImages.length > 1) {
        const nextImgIdx =
          ((activeLightboxImageIndex - 1) % validImages.length + validImages.length) %
          validImages.length;
        setActiveIndex(nextImgIdx);
      } else if (e.key === "ArrowRight" && validImages.length > 1) {
        const nextImgIdx = (activeLightboxImageIndex + 1) % validImages.length;
        setActiveIndex(nextImgIdx);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [lightboxOpen, activeLightboxImageIndex, validImages.length, setActiveIndex]);

  // Main gallery keyboard navigation (ArrowLeft / ArrowRight / Home / End)
  const handleGalleryKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLElement>) => {
      if (lightboxOpen || totalItems <= 1) return;
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === "VIDEO" || target.tagName === "IFRAME" || target.tagName === "INPUT")) {
        return;
      }
      if (e.key === "ArrowLeft") {
        e.preventDefault();
        setActiveIndex(activeIndex - 1);
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        setActiveIndex(activeIndex + 1);
      } else if (e.key === "Home") {
        e.preventDefault();
        setActiveIndex(0);
      } else if (e.key === "End") {
        e.preventDefault();
        setActiveIndex(totalItems - 1);
      }
    },
    [lightboxOpen, totalItems, activeIndex, setActiveIndex]
  );

  // Clean up pending click-suppression timeout on unmount
  useEffect(() => {
    return () => {
      if (suppressTimerRef.current) {
        clearTimeout(suppressTimerRef.current);
        suppressTimerRef.current = null;
      }
    };
  }, []);

  // Pointer swipe / drag handlers on main stage viewport
  const cancelActiveStageGesture = useCallback((pointerId?: number) => {
    const gesture = pointerGestureRef.current;
    if (!gesture) return;
    if (pointerId !== undefined && gesture.pointerId !== pointerId) return;

    const wasCaptured = gesture.captured;
    const activePointerId = gesture.pointerId;
    pointerGestureRef.current = null;
    setIsDraggingStage(false);
    setDragOffsetPx(0);

    if (wasCaptured && viewportRef.current) {
      try {
        viewportRef.current.releasePointerCapture(activePointerId);
      } catch {
        // Ignore release failures when capture was already lost
      }
    }
  }, []);

  const handleStagePointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (e.button !== 0 || totalItems <= 1) return;
      if (e.pointerType !== "touch" && e.buttons !== 0 && (e.buttons & 1) === 0) return;
      const target = e.target as HTMLElement | null;
      if (target?.closest(".photo-nav, .photo-zoom-btn, .photo-back-btn, video, iframe")) {
        return;
      }
      if (activeMedia?.type === "video") return;

      if (suppressTimerRef.current) {
        clearTimeout(suppressTimerRef.current);
        suppressTimerRef.current = null;
      }

      pointerGestureRef.current = {
        pointerId: e.pointerId,
        pointerType: e.pointerType || "mouse",
        startX: e.clientX,
        startY: e.clientY,
        startIndex: activeIndex,
        startTime: Date.now(),
        lockedAxis: null,
        captured: false,
      };
      suppressStageClickRef.current = false;
    },
    [totalItems, activeMedia?.type, activeIndex]
  );

  const handleStagePointerMove = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      const gesture = pointerGestureRef.current;
      if (!gesture || gesture.pointerId !== e.pointerId) return;

      // Never treat hovering mouse movement without primary button held as an active drag
      if (gesture.pointerType !== "touch" && (e.buttons & 1) === 0) {
        cancelActiveStageGesture(e.pointerId);
        return;
      }

      const dx = e.clientX - gesture.startX;
      const dy = e.clientY - gesture.startY;
      const absDx = Math.abs(dx);
      const absDy = Math.abs(dy);

      if (gesture.lockedAxis === null) {
        if (absDy > absDx * 1.15 && absDy > DRAG_INTENT_PX) {
          gesture.lockedAxis = "y";
          pointerGestureRef.current = null;
          setIsDraggingStage(false);
          setDragOffsetPx(0);
          return;
        }
        if (absDx > DRAG_INTENT_PX && absDx > absDy) {
          gesture.lockedAxis = "x";
          suppressStageClickRef.current = true;
          setIsDraggingStage(true);
          if (gesture.pointerType !== "touch" && !gesture.captured && viewportRef.current) {
            try {
              viewportRef.current.setPointerCapture(e.pointerId);
              gesture.captured = true;
            } catch {
              // Ignore environments where pointer capture is unavailable
            }
          }
        }
      }

      if (gesture.lockedAxis === "x") {
        const maxPull = viewportRef.current ? viewportRef.current.clientWidth * 0.85 : 320;
        const clampedDx = Math.max(-maxPull, Math.min(maxPull, dx));
        setDragOffsetPx(clampedDx);
      }
    },
    [cancelActiveStageGesture]
  );

  const finishStageGesture = useCallback(
    (e: React.PointerEvent<HTMLDivElement>, cancelled: boolean) => {
      const gesture = pointerGestureRef.current;
      if (!gesture || gesture.pointerId !== e.pointerId) return;

      const wasHorizontalDrag = gesture.lockedAxis === "x";
      const dx = e.clientX - gesture.startX;
      const dy = e.clientY - gesture.startY;
      const absDx = Math.abs(dx);
      const absDy = Math.abs(dy);
      const elapsed = Date.now() - gesture.startTime;

      const triggeredSwipe =
        (!cancelled || (wasHorizontalDrag && absDx >= SWIPE_THRESHOLD_PX)) &&
        totalItems > 1 &&
        absDx > absDy * 1.1 &&
        (absDx >= SWIPE_THRESHOLD_PX ||
          (absDx >= QUICK_FLICK_THRESHOLD_PX && elapsed <= QUICK_FLICK_WINDOW_MS));

      const targetIndex = dx < 0 ? gesture.startIndex + 1 : gesture.startIndex - 1;
      cancelActiveStageGesture(e.pointerId);

      if (triggeredSwipe) {
        suppressStageClickRef.current = true;
        setActiveIndex(targetIndex);
      }

      if (wasHorizontalDrag || triggeredSwipe) {
        suppressStageClickRef.current = true;
        if (suppressTimerRef.current) {
          clearTimeout(suppressTimerRef.current);
        }
        suppressTimerRef.current = setTimeout(() => {
          suppressStageClickRef.current = false;
          suppressTimerRef.current = null;
        }, 120);
      }
    },
    [totalItems, cancelActiveStageGesture, setActiveIndex]
  );

  const handleStageLostPointerCapture = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      const gesture = pointerGestureRef.current;
      if (!gesture || gesture.pointerId !== e.pointerId) return;
      gesture.captured = false;
      // Only finalize/reset if primary button is actually released; if still held, keep dragging
      if (gesture.pointerType !== "touch" && (e.buttons & 1) === 0) {
        finishStageGesture(e, false);
      }
    },
    [finishStageGesture]
  );

  // Horizontal trackpad wheel swipe on main gallery stage
  const handleStageWheel = useCallback(
    (e: React.WheelEvent<HTMLDivElement>) => {
      if (totalItems <= 1 || lightboxOpen || activeMedia?.type === "video") return;
      const absX = Math.abs(e.deltaX);
      const absY = Math.abs(e.deltaY);
      if (absX < 20 || absX <= absY * 1.3) return;

      const now = Date.now();
      if (now < wheelCooldownUntilRef.current) return;
      wheelCooldownUntilRef.current = now + 350;
      setActiveIndex(e.deltaX > 0 ? activeIndex + 1 : activeIndex - 1);
    },
    [totalItems, lightboxOpen, activeMedia?.type, activeIndex, setActiveIndex]
  );

  // Mouse drag-to-scroll on thumbnail strip (without breaking button clicks or mobile touch scroll)
  const handleThumbsPointerDown = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 || e.pointerType === "touch") return;
    const el = thumbsRef.current;
    if (!el || el.scrollWidth <= el.clientWidth) return;
    thumbDragRef.current = {
      isDown: true,
      pointerId: e.pointerId,
      startX: e.clientX,
      scrollLeft: el.scrollLeft,
      moved: false,
      captured: false,
    };
    suppressThumbClickRef.current = false;
  }, []);

  const handleThumbsPointerMove = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    const state = thumbDragRef.current;
    const el = thumbsRef.current;
    if (!state.isDown || !el || state.pointerId !== e.pointerId) return;
    const dx = e.clientX - state.startX;
    if (!state.moved && Math.abs(dx) > 6) {
      state.moved = true;
      suppressThumbClickRef.current = true;
      setIsDraggingThumbs(true);
      if (!state.captured) {
        try {
          el.setPointerCapture(e.pointerId);
          state.captured = true;
        } catch {
          // Ignore pointer capture issues
        }
      }
    }
    if (state.moved) {
      el.scrollLeft = state.scrollLeft - dx * 1.35;
    }
  }, []);

  const handleThumbsPointerEnd = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    const state = thumbDragRef.current;
    if (!state.isDown || state.pointerId !== e.pointerId) return;
    const el = thumbsRef.current;
    if (state.captured && el) {
      try {
        el.releasePointerCapture(e.pointerId);
      } catch {
        // Ignore
      }
    }
    const hadMoved = state.moved;
    state.isDown = false;
    state.moved = false;
    state.captured = false;
    setIsDraggingThumbs(false);
    if (hadMoved) {
      setTimeout(() => {
        suppressThumbClickRef.current = false;
      }, 90);
    }
  }, []);

  const scrollThumbStrip = useCallback((direction: -1 | 1) => {
    const el = thumbsRef.current;
    if (!el) return;
    const prefersReducedMotion =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const step = Math.max(160, Math.round(el.clientWidth * 0.65)) * direction;
    el.scrollBy({
      left: step,
      behavior: prefersReducedMotion ? "auto" : "smooth",
    });
  }, []);

  return (
    <section
      className="gallery"
      role="region"
      aria-roledescription="carousel"
      aria-label={`${productName} media gallery`}
      tabIndex={0}
      onKeyDown={handleGalleryKeyDown}
    >
      <div ref={stageRef} className="photo">
        {totalItems > 0 ? (
          <>
            <div
              ref={viewportRef}
              className={`photo-carousel-viewport ${isDraggingStage ? "is-dragging" : ""}`.trim()}
              onPointerDown={handleStagePointerDown}
              onPointerMove={handleStagePointerMove}
              onPointerUp={(e) => finishStageGesture(e, false)}
              onPointerCancel={(e) => finishStageGesture(e, true)}
              onLostPointerCapture={handleStageLostPointerCapture}
              onDragStart={(e) => e.preventDefault()}
              onClickCapture={(e) => {
                if (suppressStageClickRef.current) {
                  e.preventDefault();
                  e.stopPropagation();
                }
              }}
              onWheel={handleStageWheel}
            >
              <div
                className={`photo-carousel-track ${isDraggingStage ? "is-dragging" : ""}`.trim()}
                style={{
                  transform: `translate3d(calc(${-activeIndex * 100}% + ${dragOffsetPx}px), 0, 0)`,
                }}
              >
                {mediaSequence.map((item, idx) => {
                  const isActiveSlide = idx === activeIndex;

                  if (item.type === "video") {
                    return (
                      <div key={item.id} className="photo-slide" aria-hidden={!isActiveSlide}>
                        {isActiveSlide ? (
                          <div className="photo-video-wrap">
                            <button
                              type="button"
                              className="photo-back-btn"
                              onClick={() => setActiveIndex(Math.max(0, Math.min(lastImageIndex, validImages.length - 1)))}
                            >
                              ← Back to Photos
                            </button>
                            {item.videoType === "video" ? (
                              <video
                                ref={videoRef}
                                src={item.src}
                                poster={item.poster}
                                controls
                                playsInline
                                preload="metadata"
                                className="photo-video-player"
                              />
                            ) : (
                              <iframe
                                src={item.src}
                                title={`${productName} product video`}
                                className="photo-video-iframe"
                                allow="fullscreen; picture-in-picture"
                                allowFullScreen
                              />
                            )}
                          </div>
                        ) : (
                          <div className="photo-card">
                            <span className="text-xs font-semibold text-muted-foreground">Product Video</span>
                          </div>
                        )}
                      </div>
                    );
                  }

                  const isMainError = Boolean(mainErrorUrls[item.src]);
                  const isMainLoaded = Boolean(loadedMainUrls[item.src]);
                  const shouldMountSlideImage =
                    Math.abs(idx - activeIndex) <= 4 || isMainLoaded || isMainError;
                  const resolvedSlideSrc = resolveDisplaySrc(item.src, true);

                  return (
                    <div key={item.id} className="photo-slide" aria-hidden={!isActiveSlide}>
                      {isMainError ? (
                        <div className="photo-slide-error" role="status" aria-live="polite">
                          <ImageIcon size={24} className="text-[#61716a]" aria-hidden="true" />
                          <strong>{productName}</strong>
                          <small>Image unavailable. Check your connection and retry.</small>
                          <button
                            type="button"
                            className="photo-slide-retry-btn"
                            tabIndex={isActiveSlide ? 0 : -1}
                            onClick={(e) => {
                              e.stopPropagation();
                              handleRetryMainImage(item.src);
                            }}
                          >
                            Retry image
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          className="photo-media-btn"
                          aria-label={`Zoom ${productName} photo ${item.imageIndex + 1}`}
                          tabIndex={isActiveSlide ? 0 : -1}
                          onClick={() => {
                            if (suppressStageClickRef.current) return;
                            setLightboxFailedKey(null);
                            setLightboxOpen(true);
                          }}
                        >
                          {hasHydrated && isActiveSlide && !isMainLoaded && (
                            <div className="photo-slide-loading" aria-hidden="true">
                              <span className="photo-slide-spinner" />
                            </div>
                          )}
                          {shouldMountSlideImage ? (
                            <img
                              ref={(el) => {
                                slideImgRefs.current[idx] = el;
                              }}
                              src={resolvedSlideSrc}
                              alt={item.alt}
                              className="photo-img"
                              loading="eager"
                              decoding="async"
                              fetchPriority={isActiveSlide ? "high" : "auto"}
                              draggable={false}
                              onLoad={(e) => {
                                if (!isMountedRef.current) return;
                                const el = e.currentTarget;
                                if (el.naturalWidth === 0) {
                                  handleMainImageError(item.src);
                                  return;
                                }
                                setLoadedMainUrls((prev) =>
                                  prev[item.src] ? prev : { ...prev, [item.src]: true }
                                );
                                if (isActiveSlide) measureImageBounds();
                              }}
                              onError={() => handleMainImageError(item.src)}
                            />
                          ) : null}
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            {activeMedia?.type === "image" && !mainErrorUrls[activeMedia.src] && imageBounds && product && (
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

            {totalItems > 1 && (
              <span className="photo-counter" aria-live="polite">
                {activeIndex + 1} / {totalItems}
              </span>
            )}

            {activeMedia?.type === "image" && !mainErrorUrls[activeMedia.src] && (
              <button
                type="button"
                className="photo-zoom-btn"
                onClick={() => {
                  setLightboxFailedKey(null);
                  setLightboxOpen(true);
                }}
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
            )}

            {totalItems > 1 && (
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

      {totalItems > 0 && (
        <div className="thumbs-shell">
          {canScrollThumbPrev && (
            <button
              type="button"
              className="thumbs-scroll-btn prev"
              aria-label="Scroll thumbnails left"
              onClick={() => scrollThumbStrip(-1)}
            >
              <ChevronLeft size={15} aria-hidden="true" />
            </button>
          )}

          <div
            ref={thumbsRef}
            className={`thumbs ${isDraggingThumbs ? "is-dragging" : ""}`.trim()}
            aria-label="Product media thumbnails"
            onPointerDown={handleThumbsPointerDown}
            onPointerMove={handleThumbsPointerMove}
            onPointerUp={handleThumbsPointerEnd}
            onPointerCancel={handleThumbsPointerEnd}
          >
            {mediaSequence.map((item, idx) => {
              const isActive = activeIndex === idx;
              if (item.type === "video") {
                const showPosterImg = Boolean(item.poster);
                const showVideoFramePreview =
                  !showPosterImg && item.videoType === "video" && !failedVideoPreview;
                const hasVisualPreview = showPosterImg || showVideoFramePreview;
                const videoFrameSrc = item.src.includes("#") ? item.src : `${item.src}#t=0.1`;

                return (
                  <button
                    key={item.id}
                    ref={(el) => {
                      thumbBtnRefs.current[idx] = el;
                    }}
                    type="button"
                    className={`thumb thumb-video ${hasVisualPreview ? "has-preview" : "is-fallback"} ${isActive ? "active" : ""}`.trim()}
                    aria-label="Play product video"
                    aria-pressed={isActive}
                    onClick={() => {
                      if (suppressThumbClickRef.current) return;
                      setActiveIndex(idx);
                    }}
                  >
                    {showPosterImg ? (
                      <img
                        src={item.poster}
                        alt={`${productName} video thumbnail`}
                        className="thumb-video-poster"
                        loading="lazy"
                        draggable={false}
                        onError={() => setFailedPoster(true)}
                      />
                    ) : showVideoFramePreview ? (
                      <video
                        src={videoFrameSrc}
                        preload="metadata"
                        muted
                        playsInline
                        tabIndex={-1}
                        aria-hidden="true"
                        className="thumb-video-poster"
                        onError={() => setFailedVideoPreview(true)}
                      />
                    ) : null}
                    <span className={`thumb-video-badge ${hasVisualPreview ? "is-overlay" : ""}`.trim()}>
                      <span className="thumb-video-play-circle" aria-hidden="true">
                        <Play size={11} className="fill-current translate-x-[0.5px]" />
                      </span>
                      Video
                    </span>
                  </button>
                );
              }

              const hasThumbError = Boolean(thumbErrorUrls[item.src]);
              const thumbSrc = resolveDisplaySrc(item.src);

              return (
                <button
                  key={item.id}
                  ref={(el) => {
                    thumbBtnRefs.current[idx] = el;
                  }}
                  type="button"
                  className={`thumb ${isActive ? "active" : ""}`.trim()}
                  aria-label={`Show photo ${item.imageIndex + 1}`}
                  aria-pressed={isActive}
                  onClick={() => {
                    if (suppressThumbClickRef.current) return;
                    setActiveIndex(idx);
                  }}
                >
                  {hasThumbError ? (
                    <div className="thumb-fallback" aria-hidden="true">
                      <ImageIcon size={16} />
                    </div>
                  ) : (
                    <img
                      ref={(el) => {
                        thumbImgRefs.current[idx] = el;
                      }}
                      src={thumbSrc}
                      alt={`${productName} thumbnail ${item.imageIndex + 1}`}
                      loading={idx < 8 ? "eager" : "lazy"}
                      decoding="async"
                      draggable={false}
                      onError={() => handleThumbImageError(item.src)}
                    />
                  )}
                </button>
              );
            })}
          </div>

          {canScrollThumbNext && (
            <button
              type="button"
              className="thumbs-scroll-btn next"
              aria-label="Scroll thumbnails right"
              onClick={() => scrollThumbStrip(1)}
            >
              <ChevronRight size={15} aria-hidden="true" />
            </button>
          )}
        </div>
      )}

      {validImages.length > 0 && (
        <ProductPhotoActions
          key={JSON.stringify([productIdentity, validImages])}
          images={validImages}
          currentImage={activeLightboxImageIndex}
          productName={productName}
        />
      )}
      <p className="left-note">{leftNote}</p>

      {lightboxOpen && lightboxUrl && hasHydrated && typeof document !== "undefined" && (() => {
        const lightboxDisplayUrl = resolveDisplaySrc(lightboxUrl, true);
        const isLightboxFailed = lightboxFailedKey === lightboxDisplayUrl;

        return createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-label={`${productName} image lightbox`}
            className="fixed inset-0 z-[200] h-[100dvh] w-full overflow-hidden overscroll-contain bg-black/92 backdrop-blur-xs flex flex-col items-center justify-between p-3 sm:p-5"
            onClick={() => setLightboxOpen(false)}
          >
            <div
              className="flex items-center justify-between gap-2 w-full max-w-5xl shrink-0 text-white"
              onClick={(e) => e.stopPropagation()}
            >
              <span className="min-w-0 truncate text-xs sm:text-sm font-semibold tracking-wide">
                {productName} ({activeLightboxImageIndex + 1} / {validImages.length})
              </span>
              <div className="flex items-center gap-2 shrink-0">
                <a
                  href={lightboxDisplayUrl}
                  download={`${productName.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-${activeLightboxImageIndex + 1}.jpg`}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-white/25 bg-white/10 px-2.5 sm:px-3 py-1.5 text-xs font-semibold text-white hover:bg-white/20"
                >
                  <Download size={14} />
                  <span>Download</span>
                </a>
                <button
                  type="button"
                  onClick={() => setLightboxOpen(false)}
                  aria-label="Close lightbox"
                  className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-white/25 bg-white/10 text-white hover:bg-white/20 cursor-pointer"
                >
                  <X size={16} />
                </button>
              </div>
            </div>

            <div className="contents" onClick={(event) => event.stopPropagation()}>
              <ProductPhotoActions
                images={validImages}
                currentImage={activeLightboxImageIndex}
                productName={productName}
                inLightbox
              />
            </div>

            <div
              className="relative flex-1 min-h-0 w-full max-w-5xl flex items-center justify-center my-2 select-none"
              style={{ touchAction: "pan-y pinch-zoom" }}
              onClick={(e) => e.stopPropagation()}
              onPointerDown={(e) => {
                if (validImages.length <= 1 || e.button !== 0) return;
                lightboxTouchRef.current = { x: e.clientX, y: e.clientY };
              }}
              onPointerUp={(e) => {
                const start = lightboxTouchRef.current;
                lightboxTouchRef.current = null;
                if (!start || validImages.length <= 1) return;
                const dx = e.clientX - start.x;
                const dy = e.clientY - start.y;
                if (Math.abs(dx) >= 40 && Math.abs(dx) > Math.abs(dy) * 1.1) {
                  setLightboxFailedKey(null);
                  if (dx < 0) {
                    setActiveIndex((activeLightboxImageIndex + 1) % validImages.length);
                  } else {
                    const prevIdx =
                      ((activeLightboxImageIndex - 1) % validImages.length + validImages.length) %
                      validImages.length;
                    setActiveIndex(prevIdx);
                  }
                }
              }}
              onPointerCancel={() => {
                lightboxTouchRef.current = null;
              }}
            >
              {validImages.length > 1 && (
                <button
                  type="button"
                  onClick={() => {
                    setLightboxFailedKey(null);
                    const nextIdx =
                      ((activeLightboxImageIndex - 1) % validImages.length + validImages.length) %
                      validImages.length;
                    setActiveIndex(nextIdx);
                  }}
                  aria-label="Previous image"
                  className="absolute left-2 sm:left-3 top-1/2 -translate-y-1/2 z-10 inline-flex h-10 w-10 items-center justify-center rounded-full border border-white/25 bg-black/60 backdrop-blur-xs text-white hover:bg-black/80 cursor-pointer"
                >
                  <ChevronLeft size={20} />
                </button>
              )}

              {isLightboxFailed ? (
                <div className="photo-slide-error min-w-[260px] max-w-full bg-white/95 rounded-lg">
                  <ImageIcon size={28} strokeWidth={1.6} aria-hidden="true" />
                  <span>Unable to display full-size photo</span>
                  <button
                    type="button"
                    className="photo-slide-retry-btn"
                    onClick={() => {
                      setLightboxFailedKey(null);
                      handleRetryMainImage(lightboxUrl);
                    }}
                  >
                    Retry image
                  </button>
                </div>
              ) : (
                <img
                  src={lightboxDisplayUrl}
                  alt={`${productName} zoom ${activeLightboxImageIndex + 1}`}
                  decoding="async"
                  draggable={false}
                  className="min-w-0 max-h-full max-w-full w-auto h-auto object-contain rounded-lg bg-white/5 pointer-events-none select-none"
                  onError={() => setLightboxFailedKey(lightboxDisplayUrl)}
                />
              )}

              {validImages.length > 1 && (
                <button
                  type="button"
                  onClick={() => {
                    setLightboxFailedKey(null);
                    setActiveIndex((activeLightboxImageIndex + 1) % validImages.length);
                  }}
                  aria-label="Next image"
                  className="absolute right-2 sm:right-3 top-1/2 -translate-y-1/2 z-10 inline-flex h-10 w-10 items-center justify-center rounded-full border border-white/25 bg-black/60 backdrop-blur-xs text-white hover:bg-black/80 cursor-pointer"
                >
                  <ChevronRight size={20} />
                </button>
              )}
            </div>

            {validImages.length > 1 && (
              <div
                className="flex items-center justify-center gap-1.5 flex-wrap max-w-full shrink-0 py-1 pb-[env(safe-area-inset-bottom)]"
                onClick={(e) => e.stopPropagation()}
              >
                {validImages.length <= 12 ? (
                  validImages.map((_, dotIdx) => (
                    <button
                      key={dotIdx}
                      type="button"
                      aria-label={`View image ${dotIdx + 1}`}
                      onClick={() => {
                        setLightboxFailedKey(null);
                        setActiveIndex(dotIdx);
                      }}
                      className={`h-2 rounded-full transition-all cursor-pointer ${
                        dotIdx === activeLightboxImageIndex ? "w-5 bg-white" : "w-2 bg-white/40 hover:bg-white/65"
                      }`}
                    />
                  ))
                ) : (
                  <span className="text-[11px] font-medium text-white/75 tracking-wide">
                    {activeLightboxImageIndex + 1} / {validImages.length}
                  </span>
                )}
              </div>
            )}
          </div>,
          document.body
        );
      })()}
    </section>
  );
}
