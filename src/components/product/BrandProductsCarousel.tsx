"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { B2BProductInput } from "@/types/b2b";
import { toStorefrontProduct } from "@/services/product.service";
import ProductCard from "./ProductCard";

export interface BrandProductsCarouselProps {
  brandName?: string | null;
  products: B2BProductInput[];
  currentProductId?: string | number;
  currentProductSlug?: string;
}

/**
 * Horizontal swipeable "More from [Brand Name]" product carousel.
 * Renders authentic same-brand storefront cards using ProductCard and self-hides
 * cleanly when the product lacks a brand or zero eligible products exist.
 */
export default function BrandProductsCarousel({
  brandName,
  products,
  currentProductId,
  currentProductSlug,
}: BrandProductsCarouselProps) {
  const cleanBrand = String(brandName || "").trim();

  const visibleProducts = useMemo(() => {
    if (!cleanBrand || !Array.isArray(products) || products.length === 0) {
      return [];
    }

    const seenIds = new Set<string>();
    const excludeId = currentProductId !== undefined ? String(currentProductId) : "";
    const excludeSlug = currentProductSlug ? String(currentProductSlug).toLowerCase() : "";

    return products.filter((item) => {
      const idStr = String(item?.id ?? "").trim();
      if (!idStr || seenIds.has(idStr)) return false;
      if (excludeId && idStr === excludeId) return false;
      if (excludeSlug && String(item?.slug || "").toLowerCase() === excludeSlug) {
        return false;
      }
      if (item.status && item.status !== "published") return false;
      if (
        item.isHiddenFromStorefront ||
        (item as { is_hidden_from_storefront?: boolean }).is_hidden_from_storefront
      ) {
        return false;
      }
      seenIds.add(idStr);
      return true;
    });
  }, [cleanBrand, products, currentProductId, currentProductSlug]);

  const trackRef = useRef<HTMLDivElement>(null);
  const [canScrollPrev, setCanScrollPrev] = useState(false);
  const [canScrollNext, setCanScrollNext] = useState(false);

  const updateScrollState = useCallback(() => {
    const el = trackRef.current;
    if (!el) {
      setCanScrollPrev(false);
      setCanScrollNext(false);
      return;
    }

    const maxScrollLeft = el.scrollWidth - el.clientWidth;
    setCanScrollPrev(el.scrollLeft > 4);
    setCanScrollNext(maxScrollLeft > 4 && el.scrollLeft < maxScrollLeft - 4);
  }, []);

  useEffect(() => {
    updateScrollState();
    const el = trackRef.current;
    if (!el) return;

    const handleScroll = () => updateScrollState();
    el.addEventListener("scroll", handleScroll, { passive: true });

    let observer: ResizeObserver | null = null;
    if (typeof ResizeObserver !== "undefined") {
      observer = new ResizeObserver(() => updateScrollState());
      observer.observe(el);
    } else {
      window.addEventListener("resize", updateScrollState);
    }

    return () => {
      el.removeEventListener("scroll", handleScroll);
      if (observer) {
        observer.disconnect();
      } else {
        window.removeEventListener("resize", updateScrollState);
      }
    };
  }, [updateScrollState, visibleProducts.length]);

  const scrollByDirection = useCallback((direction: -1 | 1) => {
    const el = trackRef.current;
    if (!el) return;

    const firstSlide = el.querySelector<HTMLElement>(".pdp-brand-slide");
    const slideStep = firstSlide ? firstSlide.offsetWidth + 16 : el.clientWidth * 0.75;
    const distance = Math.max(slideStep, el.clientWidth * 0.72) * direction;
    const prefersReducedMotion =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    el.scrollBy({
      left: distance,
      behavior: prefersReducedMotion ? "auto" : "smooth",
    });
  }, []);

  const handleTrackKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLDivElement>) => {
      if (e.key === "ArrowLeft") {
        e.preventDefault();
        scrollByDirection(-1);
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        scrollByDirection(1);
      }
    },
    [scrollByDirection]
  );

  if (!cleanBrand || visibleProducts.length === 0) {
    return null;
  }

  return (
    <section
      className="pdp-brand-carousel-section"
      aria-labelledby="more-from-brand-heading"
    >
      <div className="pdp-brand-carousel-head">
        <div className="pdp-brand-carousel-titles">
          <h2 id="more-from-brand-heading" className="pdp-brand-carousel-heading">
            More from {cleanBrand}
          </h2>
          <p className="pdp-brand-carousel-subtitle">
            Published wholesale styles available from {cleanBrand}
          </p>
        </div>

        {(canScrollPrev || canScrollNext) && (
          <div className="pdp-brand-carousel-nav" role="group" aria-label="Carousel navigation">
            <button
              type="button"
              className="pdp-brand-nav-btn"
              aria-label="Previous brand products"
              disabled={!canScrollPrev}
              onClick={() => scrollByDirection(-1)}
            >
              <ChevronLeft size={18} aria-hidden="true" />
            </button>
            <button
              type="button"
              className="pdp-brand-nav-btn"
              aria-label="Next brand products"
              disabled={!canScrollNext}
              onClick={() => scrollByDirection(1)}
            >
              <ChevronRight size={18} aria-hidden="true" />
            </button>
          </div>
        )}
      </div>

      <div
        ref={trackRef}
        role="region"
        aria-roledescription="carousel"
        aria-label={`More products from ${cleanBrand}`}
        tabIndex={0}
        onKeyDown={handleTrackKeyDown}
        className="pdp-brand-track"
      >
        {visibleProducts.map((item) => (
          <div key={String(item.id)} className="pdp-brand-slide">
            <ProductCard product={toStorefrontProduct(item)} />
          </div>
        ))}
      </div>
    </section>
  );
}
