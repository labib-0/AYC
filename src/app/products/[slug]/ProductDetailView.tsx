"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useCart } from "@/lib/CartContext";
import { useWishlist } from "@/lib/WishlistContext";
import { useSiteSettings } from "@/lib/SiteSettingsContext";
import { B2BProductInput, B2BProductVariant } from "@/types/b2b";
import { PackageAllocation, PackageBreakdown } from "@/types";
import {
  productService,
  normalizeToB2BProduct,
  toStorefrontProduct,
} from "@/services/product.service";
import { getBrandProducts } from "@/lib/services/products";
import { formatPrice } from "@/lib/formatters";
import {
  calculateApplicableUnitPrice,
  resolveStorefrontPricingTiers,
} from "@/lib/product-pricing";
import {
  calculateProductPackagingSummary,
  CustomerPerPieceShippingMethod,
} from "@/lib/shipping-calculator";
import { getProductWhatsAppUrl } from "@/config/business-profile";
import { getCanonicalProductUrl } from "@/lib/seo/product";
import { copyTextToClipboard } from "@/lib/clipboard";
import { DEFAULT_PACKAGE_ASSORTMENT_MESSAGE } from "@/lib/mock-data/mock-products";
import { deduplicateMediaUrls, resolveProductThumbnail } from "@/lib/media";
import { trackMetaViewContent } from "@/lib/analytics/meta-pixel";
import ProductBreadcrumbs from "@/components/product/ProductBreadcrumbs";
import ProductReferenceGallery from "@/components/product/ProductReferenceGallery";
import ProductDescriptionSection from "@/components/product/ProductDescriptionSection";
import BrandProductsCarousel from "@/components/product/BrandProductsCarousel";
import ProductShippingEstimator, {
  ProductShippingEstimatorSelection,
} from "@/components/product/ProductShippingEstimator";
import PackageAssortmentMatrix, {
  PackageAssortmentMatrixData,
} from "@/components/product/PackageAssortmentMatrix";
import "./pdp-reference.css";
import { useProductDeletionExpiry } from "@/lib/use-product-deletion-expiry";
import {
  getProductStorefrontBlockReason,
  isProductDeletionExpired,
  isProductPubliclyAccessible,
} from "@/lib/product-lifecycle";
import { apiClient } from "@/services/api-client";
import { adminRoute } from "@/config/site-urls";

interface ProductDetailViewProps {
  initialProduct?: B2BProductInput | null;
  initialBrandProducts?: B2BProductInput[];
  slug: string;
}

type OrderSelectionTier = "standard" | "bulk" | "full_stock";

function sanitizeArrayRecords<T extends object>(items: unknown): T[] {
  if (!Array.isArray(items)) return [];
  return items.filter(
    (item): item is T =>
      Boolean(item) &&
      typeof item === "object" &&
      !("__PHP_Incomplete_Class_Name" in (item as Record<string, unknown>))
  );
}

function formatWeightMetric(kg: number): string {
  const rounded = Math.round(kg * 1000) / 1000;
  return rounded.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 3,
  });
}

function formatCbmMetric(cbm: number): string {
  const rounded = Math.round(cbm * 1000) / 1000;
  return rounded.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 3,
  });
}

function formatDeliveryEstimate(raw?: string | null): string {
  if (!raw || typeof raw !== "string") return "To be confirmed";
  const parsed = new Date(raw);
  if (Number.isNaN(parsed.getTime())) return raw;
  return parsed.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

export default function ProductDetailView({
  initialProduct,
  initialBrandProducts,
  slug,
}: ProductDetailViewProps) {
  const hasPublicInitialProduct = Boolean(
    initialProduct && isProductPubliclyAccessible(initialProduct)
  );
  const [product, setProduct] = useState<B2BProductInput | null>(
    hasPublicInitialProduct ? initialProduct! : null
  );
  const [brandProducts, setBrandProducts] = useState<B2BProductInput[]>(
    initialBrandProducts || []
  );
  const [loading, setLoading] = useState<boolean>(!hasPublicInitialProduct);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isAdminPreview, setIsAdminPreview] = useState<boolean>(false);
  const deletionExpired = useProductDeletionExpiry(product);

  const { items: cartItems, addToCart, updateQuantity, updateItemShipping, setIsCartOpen } = useCart();
  const { isInWishlist, toggleWishlist, isProcessing: isWishlistProcessing } = useWishlist();
  const { settings } = useSiteSettings();

  // Client hydration refresh only when SSR did not supply initialProduct
  useEffect(() => {
    if (initialProduct && isProductPubliclyAccessible(initialProduct)) {
      setProduct(initialProduct);
      setIsAdminPreview(false);
      setLoadError(null);
      setLoading(false);
      return;
    }

    let cancelled = false;
    setLoading(true);

    async function loadProduct() {
      try {
        const publicProduct = await productService.getProductBySlugOrId(slug);
        if (cancelled) return;
        if (publicProduct && isProductPubliclyAccessible(publicProduct)) {
          setProduct(normalizeToB2BProduct(publicProduct));
          setIsAdminPreview(false);
          setLoadError(null);
          return;
        }

        const adminToken = apiClient.getAdminToken();
        if (adminToken) {
          try {
            const adminProduct = await productService.getProductBySlugOrId(slug, {
              adminPreviewToken: adminToken,
            });
            if (cancelled) return;
            if (adminProduct) {
              const normalized = normalizeToB2BProduct(adminProduct);
              setProduct(normalized);
              setIsAdminPreview(!isProductPubliclyAccessible(normalized));
              setLoadError(null);
              return;
            }
          } catch {
            // Invalid/expired/unauthorized admin token falls through to 404 Not Found
          }
        }

        setProduct(null);
        setIsAdminPreview(false);
        setLoadError("Product not found.");
      } catch {
        if (!cancelled) {
          setLoadError("Unable to load product details right now.");
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    void loadProduct();

    return () => {
      cancelled = true;
    };
  }, [initialProduct, slug]);

  // Normalized pricing & stock state
  const b2bProduct = useMemo(
    () => (product ? normalizeToB2BProduct(product) : null),
    [product]
  );

  // Sync SSR brand products when provided, or fetch client-side if unavailable
  const fetchedBrandForIdRef = useRef<string | null>(
    initialProduct && initialBrandProducts !== undefined
      ? String(initialProduct.id)
      : null
  );

  useEffect(() => {
    if (!b2bProduct || !b2bProduct.brand) {
      setBrandProducts([]);
      return;
    }

    const currentId = String(b2bProduct.id);
    if (fetchedBrandForIdRef.current === currentId) {
      return;
    }

    let cancelled = false;
    getBrandProducts(b2bProduct, 8)
      .then((items) => {
        if (!cancelled) {
          fetchedBrandForIdRef.current = currentId;
          setBrandProducts(items);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setBrandProducts([]);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [b2bProduct]);

  const tiers = useMemo(
    () => (b2bProduct ? resolveStorefrontPricingTiers(b2bProduct) : null),
    [b2bProduct]
  );

  const rawMoq = Math.max(1, Number(tiers?.moq || b2bProduct?.moq || 1));
  const isPreorder = Boolean(b2bProduct?.isPreorder ?? b2bProduct?.is_preorder);
  const isExplicitSoldOut = Boolean(b2bProduct?.isSoldOut ?? b2bProduct?.is_sold_out);
  const rawStock = Number(
    b2bProduct?.availableStock ?? b2bProduct?.available_stock ?? b2bProduct?.stock ?? 0
  );
  const availableInventory = Number.isFinite(rawStock) ? Math.max(0, Math.floor(rawStock)) : 0;
  const isOutOfStock = !isPreorder && (isExplicitSoldOut || availableInventory <= 0);
  const effectiveMinQty =
    !isPreorder && availableInventory > 0 && availableInventory < rawMoq
      ? availableInventory
      : rawMoq;

  const hasBulkTier = Boolean(
    tiers?.bulkVisible &&
      tiers?.bulkThreshold &&
      typeof tiers?.bulkPrice === "number" &&
      tiers.bulkPrice > 0
  );
  const bulkThresholdQty = tiers?.bulkThreshold || rawMoq;
  const validBulkMinQty = useMemo(() => {
    if (!hasBulkTier) return rawMoq;
    return Math.ceil(bulkThresholdQty / rawMoq) * rawMoq;
  }, [hasBulkTier, bulkThresholdQty, rawMoq]);

  const isBulkFulfillable = !hasBulkTier
    ? false
    : isPreorder || availableInventory >= validBulkMinQty;

  const hasFullStockTier = Boolean(
    !isPreorder &&
      tiers?.fullStockVisible &&
      typeof tiers?.fullStockPrice === "number" &&
      tiers.fullStockPrice > 0 &&
      availableInventory > 0
  );

  // Preserve AYC's authoritative MOQ-step increment rule (quantity must be a multiple of MOQ)
  const stepAmount = rawMoq;

  const maxStandardQty = useMemo(() => {
    if (isPreorder) {
      return hasBulkTier && bulkThresholdQty > effectiveMinQty
        ? bulkThresholdQty - 1
        : Number.MAX_SAFE_INTEGER;
    }
    if (availableInventory <= 0) return effectiveMinQty;
    if (hasBulkTier && bulkThresholdQty > effectiveMinQty) {
      return Math.min(availableInventory, bulkThresholdQty - 1);
    }
    if (hasFullStockTier && availableInventory > effectiveMinQty) {
      return availableInventory - 1;
    }
    return availableInventory;
  }, [isPreorder, availableInventory, hasBulkTier, bulkThresholdQty, effectiveMinQty, hasFullStockTier]);

  const maxBulkQty = useMemo(() => {
    if (isPreorder) return Number.MAX_SAFE_INTEGER;
    if (hasFullStockTier && availableInventory > validBulkMinQty) {
      return availableInventory - 1;
    }
    return Math.max(validBulkMinQty, availableInventory);
  }, [isPreorder, hasFullStockTier, availableInventory, validBulkMinQty]);

  const [selectedOrderTier, setSelectedOrderTier] = useState<OrderSelectionTier>("standard");
  const [moqQty, setMoqQty] = useState<number>(effectiveMinQty);
  const [moqInputText, setMoqInputText] = useState<string>(String(effectiveMinQty));
  const [bulkQty, setBulkQty] = useState<number>(validBulkMinQty);
  const [bulkInputText, setBulkInputText] = useState<string>(String(validBulkMinQty));
  const [submittingCart, setSubmittingCart] = useState<boolean>(false);
  const [shippingSelection, setShippingSelection] = useState<ProductShippingEstimatorSelection | null>(
    null
  );
  const [copiedLink, setCopiedLink] = useState<boolean>(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Sync default quantities whenever product changes
  useEffect(() => {
    setSelectedOrderTier("standard");
    setMoqQty(effectiveMinQty);
    setMoqInputText(String(effectiveMinQty));
    setBulkQty(validBulkMinQty);
    setBulkInputText(String(validBulkMinQty));
  }, [b2bProduct?.id, effectiveMinQty, validBulkMinQty]);

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToastMessage(null), 3200);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    };
  }, []);

  // Active order quantity based on selected card
  const activeQuantity = useMemo(() => {
    if (selectedOrderTier === "full_stock" && hasFullStockTier) {
      return availableInventory;
    }
    if (selectedOrderTier === "bulk" && hasBulkTier && isBulkFulfillable) {
      return Math.max(validBulkMinQty, bulkQty);
    }
    return Math.max(effectiveMinQty, moqQty);
  }, [
    selectedOrderTier,
    hasFullStockTier,
    availableInventory,
    hasBulkTier,
    isBulkFulfillable,
    validBulkMinQty,
    bulkQty,
    effectiveMinQty,
    moqQty,
  ]);

  // Tier selection handlers
  const handleSelectStandard = useCallback(() => {
    setSelectedOrderTier("standard");
    const bounded = Math.min(Math.max(effectiveMinQty, moqQty), Math.max(effectiveMinQty, maxStandardQty));
    setMoqQty(bounded);
    setMoqInputText(String(bounded));
  }, [effectiveMinQty, moqQty, maxStandardQty]);

  const handleSelectBulk = useCallback(() => {
    if (!hasBulkTier || !isBulkFulfillable) return;
    setSelectedOrderTier("bulk");
    const bounded = Math.min(Math.max(validBulkMinQty, bulkQty), Math.max(validBulkMinQty, maxBulkQty));
    setBulkQty(bounded);
    setBulkInputText(String(bounded));
  }, [hasBulkTier, isBulkFulfillable, validBulkMinQty, bulkQty, maxBulkQty]);

  const handleSelectFullStock = useCallback(() => {
    if (!hasFullStockTier) return;
    setSelectedOrderTier("full_stock");
  }, [hasFullStockTier]);

  const handleMoqDecrement = useCallback(() => {
    setSelectedOrderTier("standard");
    setMoqQty((prev) => {
      const next = Math.max(effectiveMinQty, prev - stepAmount);
      setMoqInputText(String(next));
      return next;
    });
  }, [effectiveMinQty, stepAmount]);

  const handleMoqIncrement = useCallback(() => {
    const candidate = moqQty + stepAmount;
    if (!isPreorder && hasFullStockTier && candidate >= availableInventory) {
      handleSelectFullStock();
      return;
    }
    if (hasBulkTier && isBulkFulfillable && candidate >= bulkThresholdQty) {
      const nextBulk = isPreorder ? Math.max(validBulkMinQty, candidate) : Math.min(Math.max(validBulkMinQty, candidate), maxBulkQty);
      setSelectedOrderTier("bulk");
      setBulkQty(nextBulk);
      setBulkInputText(String(nextBulk));
      return;
    }
    const capped = isPreorder ? candidate : Math.min(candidate, availableInventory || candidate);
    setSelectedOrderTier("standard");
    setMoqQty(capped);
    setMoqInputText(String(capped));
  }, [
    moqQty,
    stepAmount,
    isPreorder,
    hasFullStockTier,
    availableInventory,
    hasBulkTier,
    isBulkFulfillable,
    bulkThresholdQty,
    validBulkMinQty,
    maxBulkQty,
    handleSelectFullStock,
  ]);

  const handleMoqInputChange = useCallback(
    (rawVal: string) => {
      const digitsOnly = rawVal.replace(/[^0-9]/g, "");
      setMoqInputText(digitsOnly);
      const parsed = Number.parseInt(digitsOnly, 10);
      if (!Number.isFinite(parsed) || parsed < effectiveMinQty) return;

      if (!isPreorder && hasFullStockTier && parsed >= availableInventory) {
        handleSelectFullStock();
        return;
      }
      if (hasBulkTier && isBulkFulfillable && parsed >= bulkThresholdQty) {
        const nextBulk = isPreorder ? parsed : Math.min(parsed, maxBulkQty);
        setSelectedOrderTier("bulk");
        setBulkQty(nextBulk);
        setBulkInputText(String(nextBulk));
        return;
      }
      const capped = isPreorder ? parsed : Math.min(parsed, availableInventory || parsed);
      setSelectedOrderTier("standard");
      setMoqQty(capped);
    },
    [
      effectiveMinQty,
      isPreorder,
      hasFullStockTier,
      availableInventory,
      hasBulkTier,
      isBulkFulfillable,
      bulkThresholdQty,
      maxBulkQty,
      handleSelectFullStock,
    ]
  );

  const handleMoqInputBlur = useCallback(() => {
    const parsed = Number.parseInt(moqInputText, 10);
    if (!Number.isFinite(parsed) || parsed < effectiveMinQty) {
      setMoqQty(effectiveMinQty);
      setMoqInputText(String(effectiveMinQty));
      return;
    }
    const capped = Math.min(parsed, Math.max(effectiveMinQty, maxStandardQty));
    const aligned = capped % rawMoq === 0 ? capped : Math.max(effectiveMinQty, Math.round(capped / rawMoq) * rawMoq);
    const finalQty = Math.min(aligned, Math.max(effectiveMinQty, maxStandardQty));
    setMoqQty(finalQty);
    setMoqInputText(String(finalQty));
  }, [moqInputText, effectiveMinQty, maxStandardQty, rawMoq]);

  const handleBulkDecrement = useCallback(() => {
    if (!hasBulkTier) return;
    const candidate = bulkQty - stepAmount;
    if (candidate < validBulkMinQty) {
      const nextMoq = Math.max(effectiveMinQty, Math.min(candidate, maxStandardQty));
      setSelectedOrderTier("standard");
      setMoqQty(nextMoq);
      setMoqInputText(String(nextMoq));
      return;
    }
    setSelectedOrderTier("bulk");
    setBulkQty(candidate);
    setBulkInputText(String(candidate));
  }, [hasBulkTier, bulkQty, stepAmount, validBulkMinQty, effectiveMinQty, maxStandardQty]);

  const handleBulkIncrement = useCallback(() => {
    if (!hasBulkTier || !isBulkFulfillable) return;
    const candidate = bulkQty + stepAmount;
    if (!isPreorder && hasFullStockTier && candidate >= availableInventory) {
      handleSelectFullStock();
      return;
    }
    const capped = isPreorder ? candidate : Math.min(candidate, maxBulkQty);
    setSelectedOrderTier("bulk");
    setBulkQty(capped);
    setBulkInputText(String(capped));
  }, [
    hasBulkTier,
    isBulkFulfillable,
    bulkQty,
    stepAmount,
    isPreorder,
    hasFullStockTier,
    availableInventory,
    maxBulkQty,
    handleSelectFullStock,
  ]);

  const handleBulkInputChange = useCallback(
    (rawVal: string) => {
      const digitsOnly = rawVal.replace(/[^0-9]/g, "");
      setBulkInputText(digitsOnly);
      const parsed = Number.parseInt(digitsOnly, 10);
      if (!Number.isFinite(parsed) || parsed < effectiveMinQty) return;

      if (!isPreorder && hasFullStockTier && parsed >= availableInventory) {
        handleSelectFullStock();
        return;
      }
      if (parsed < validBulkMinQty) {
        setSelectedOrderTier("standard");
        setMoqQty(parsed);
        setMoqInputText(String(parsed));
        return;
      }
      const capped = isPreorder ? parsed : Math.min(parsed, maxBulkQty);
      setSelectedOrderTier("bulk");
      setBulkQty(capped);
    },
    [
      effectiveMinQty,
      isPreorder,
      hasFullStockTier,
      availableInventory,
      validBulkMinQty,
      maxBulkQty,
      handleSelectFullStock,
    ]
  );

  const handleBulkInputBlur = useCallback(() => {
    const parsed = Number.parseInt(bulkInputText, 10);
    if (!Number.isFinite(parsed) || parsed < validBulkMinQty) {
      setBulkQty(validBulkMinQty);
      setBulkInputText(String(validBulkMinQty));
      return;
    }
    const capped = Math.min(parsed, Math.max(validBulkMinQty, maxBulkQty));
    const aligned = capped % rawMoq === 0 ? capped : Math.max(validBulkMinQty, Math.round(capped / rawMoq) * rawMoq);
    const finalQty = Math.min(aligned, Math.max(validBulkMinQty, maxBulkQty));
    setBulkQty(finalQty);
    setBulkInputText(String(finalQty));
  }, [bulkInputText, validBulkMinQty, maxBulkQty, rawMoq]);

  // Unit prices & subtotals
  const standardUnitPrice = Number(tiers?.standardPrice ?? 0);
  const bulkUnitPrice = hasBulkTier ? Number(tiers?.bulkPrice ?? 0) : 0;
  const fullStockUnitPrice =
    tiers?.fullStockPrice !== null && tiers?.fullStockPrice !== undefined
      ? Number(tiers.fullStockPrice)
      : 0;

  const pricingEvaluation = useMemo(() => {
    if (!b2bProduct) return { unitPrice: 0, tierApplied: "standard" as const };
    const requestedPricingMode =
      selectedOrderTier === "full_stock"
        ? "full_stock"
        : selectedOrderTier === "bulk"
          ? "bulk"
          : "standard";
    const resolvedPrice = calculateApplicableUnitPrice(
      b2bProduct,
      activeQuantity,
      requestedPricingMode
    );
    const numericPrice = resolvedPrice !== null ? Number(resolvedPrice) : 0;
    return {
      unitPrice: Number.isFinite(numericPrice) ? numericPrice : 0,
      tierApplied: selectedOrderTier,
    };
  }, [b2bProduct, activeQuantity, selectedOrderTier]);

  const activeUnitPrice: number = pricingEvaluation.unitPrice;
  const merchandiseSubtotal = Math.round(activeQuantity * activeUnitPrice * 1e8) / 1e8;

  // Live packaging estimates for every card
  const moqPackaging = useMemo(
    () =>
      b2bProduct
        ? calculateProductPackagingSummary(b2bProduct, moqQty)
        : { isConfigured: false, cartonCount: 0, totalCbm: null, grossWeightKg: null, weightUnit: "KG" as const },
    [b2bProduct, moqQty]
  );

  const bulkPackaging = useMemo(
    () =>
      b2bProduct
        ? calculateProductPackagingSummary(b2bProduct, bulkQty)
        : { isConfigured: false, cartonCount: 0, totalCbm: null, grossWeightKg: null, weightUnit: "KG" as const },
    [b2bProduct, bulkQty]
  );

  const fullStockPackaging = useMemo(
    () =>
      b2bProduct
        ? calculateProductPackagingSummary(b2bProduct, Math.max(availableInventory, 1))
        : { isConfigured: false, cartonCount: 0, totalCbm: null, grossWeightKg: null, weightUnit: "KG" as const },
    [b2bProduct, availableInventory]
  );

  // Gallery photos deduplicated cleanly
  const galleryMedia = useMemo(() => {
    if (!b2bProduct) return [];
    const primary = resolveProductThumbnail(b2bProduct);
    const list: Array<string | null | undefined> = [primary];
    if (Array.isArray(b2bProduct.images)) {
      b2bProduct.images.forEach((img: unknown) => {
        if (typeof img === "string") list.push(img);
        else if (img && typeof img === "object") {
          const rec = img as Record<string, unknown>;
          list.push(
            (rec.image_url as string) || (rec.url as string) || (rec.src as string) || null
          );
        }
      });
    }
    return deduplicateMediaUrls(list);
  }, [b2bProduct]);

  // Variants and Package Assortment Matrix
  const safeVariants = useMemo(
    () => sanitizeArrayRecords<B2BProductVariant>(b2bProduct?.variants),
    [b2bProduct?.variants]
  );

  const safeAllocations = useMemo(
    () =>
      sanitizeArrayRecords<PackageAllocation>(
        b2bProduct?.packageAllocations ?? b2bProduct?.package_allocations
      ),
    [b2bProduct?.packageAllocations, b2bProduct?.package_allocations]
  );

  const matrixData = useMemo<PackageAssortmentMatrixData | null>(() => {
    if (safeAllocations.length === 0) return null;
    const colorSet = new Set<string>();
    const sizeSet = new Set<string>();
    const cellMap: Record<string, Record<string, number>> = {};
    const rowTotals: Record<string, number> = {};
    const colTotals: Record<string, number> = {};
    let grandTotal = 0;

    for (const alloc of safeAllocations) {
      const qtyVal = Number(alloc.quantity ?? 0);
      if (!Number.isFinite(qtyVal) || qtyVal <= 0) continue;
      const color = (alloc.color || "Standard").trim();
      const size = (alloc.size || "Free Size").trim();
      colorSet.add(color);
      sizeSet.add(size);
      if (!cellMap[color]) cellMap[color] = {};
      cellMap[color][size] = (cellMap[color][size] || 0) + qtyVal;
      rowTotals[color] = (rowTotals[color] || 0) + qtyVal;
      colTotals[size] = (colTotals[size] || 0) + qtyVal;
      grandTotal += qtyVal;
    }

    if (grandTotal <= 0) return null;
    return {
      colors: Array.from(colorSet),
      sizes: Array.from(sizeSet),
      cellMap,
      rowTotals,
      colTotals,
      grandTotal,
    };
  }, [safeAllocations]);

  const hasPackageAssortmentMatrix = Boolean(matrixData && matrixData.grandTotal > 0);
  const isAssortmentVisible = Boolean(
    b2bProduct?.packageAssortmentVisible ?? b2bProduct?.package_assortment_visible ?? true
  );
  const rawAssortmentMsg =
    b2bProduct?.packageAssortmentMessage ?? b2bProduct?.package_assortment_message;
  const resolvedAssortmentMessage =
    typeof rawAssortmentMsg === "string" && rawAssortmentMsg.trim().length > 0
      ? rawAssortmentMsg.trim()
      : DEFAULT_PACKAGE_ASSORTMENT_MESSAGE;

  // Analytics ViewContent dispatch for published products
  useEffect(() => {
    if (!b2bProduct || !isProductPubliclyAccessible(b2bProduct) || deletionExpired) return;
    trackMetaViewContent({
      id: b2bProduct.id,
      name: b2bProduct.name,
      price: standardUnitPrice > 0 ? standardUnitPrice : 0,
      currency: "USD",
      category: b2bProduct.categoryName || undefined,
    });
  }, [b2bProduct, standardUnitPrice, deletionExpired]);

  // Cart matching check
  const sizesList = useMemo(
    () => (Array.isArray(b2bProduct?.sizes) ? b2bProduct.sizes.filter(Boolean) : []),
    [b2bProduct]
  );
  const resolvedSize = useMemo(
    () => (sizesList.length > 0 ? (sizesList.length === 1 ? sizesList[0] : "Assorted") : ""),
    [sizesList]
  );
  const matchingCartItem = useMemo(() => {
    if (!b2bProduct) return null;
    return (
      cartItems.find(
        (item) =>
          String(item.product?.id ?? "") === String(b2bProduct.id) &&
          String(item.size || "") === String(resolvedSize || "")
      ) || null
    );
  }, [cartItems, b2bProduct, resolvedSize]);
  const otherLinesQty = useMemo(() => {
    if (!b2bProduct) return 0;
    return cartItems
      .filter(
        (item) =>
          String(item.product?.id ?? "") === String(b2bProduct.id) &&
          (!matchingCartItem || item.id !== matchingCartItem.id)
      )
      .reduce((acc, item) => acc + (Number(item.quantity) || 0), 0);
  }, [cartItems, b2bProduct, matchingCartItem]);

  // Shipping totals derived synchronously from active quantity + active shipping rate
  const selectedShippingMethod: CustomerPerPieceShippingMethod =
    shippingSelection?.shippingMethod || "fob";
  const isPricedShippingSelected =
    (selectedShippingMethod === "door_to_door" || selectedShippingMethod === "sea_cargo") &&
    Boolean(shippingSelection?.shippingAvailable) &&
    typeof shippingSelection?.rateUsd === "number";
  const isSeaSelected = isPricedShippingSelected && selectedShippingMethod === "sea_cargo";
  const activeShippingTotal =
    isPricedShippingSelected && typeof shippingSelection?.rateUsd === "number"
      ? Math.round(activeQuantity * shippingSelection.rateUsd * 1e8) / 1e8
      : 0;
  const effectiveGrandTotal = Math.round((merchandiseSubtotal + activeShippingTotal) * 1e8) / 1e8;

  const handleShippingSelectionChange = useCallback(
    (next: ProductShippingEstimatorSelection) => {
      setShippingSelection(next);
    },
    []
  );

  // Add to cart / Update cart action
  const isPriceMissing = activeUnitPrice <= 0;
  const isCartActionDisabled =
    submittingCart || isOutOfStock || isPriceMissing || deletionExpired || isAdminPreview;

  const handleAddToCart = async () => {
    if (!b2bProduct || isCartActionDisabled || isProductDeletionExpired(b2bProduct)) return;

    const effectiveStock = isPreorder
      ? Number.MAX_SAFE_INTEGER
      : matchingCartItem
        ? Math.max(0, availableInventory - otherLinesQty)
        : availableInventory;

    if (selectedOrderTier !== "full_stock") {
      if (activeQuantity < effectiveMinQty) {
        showToast(`Order quantity must be at least ${effectiveMinQty.toLocaleString("en-US")} pcs.`);
        return;
      }
      if (activeQuantity % rawMoq !== 0) {
        showToast(`Order quantity must be an exact multiple of the MOQ (${rawMoq.toLocaleString("en-US")} pcs).`);
        return;
      }
    }
    if (!isPreorder && effectiveStock > 0 && activeQuantity > effectiveStock) {
      showToast(`Requested quantity (${activeQuantity.toLocaleString("en-US")} pcs) exceeds available stock.`);
      return;
    }

    setSubmittingCart(true);
    try {
      const storefrontProduct = {
        ...toStorefrontProduct(b2bProduct),
        price: activeUnitPrice,
        isPreorder,
        is_preorder: isPreorder,
        isSoldOut: isOutOfStock,
        is_sold_out: isOutOfStock,
        estimatedDeliveryDate: b2bProduct.estimatedDeliveryDate ?? b2bProduct.estimated_delivery_date,
        estimated_delivery_date: b2bProduct.estimatedDeliveryDate ?? b2bProduct.estimated_delivery_date,
        moq: rawMoq,
      };
      const breakdown: PackageBreakdown[] = [];
      if (matrixData) {
        matrixData.colors.forEach((c) => {
          matrixData.sizes.forEach((s) => {
            const qtyVal = matrixData.cellMap[c]?.[s] || 0;
            if (qtyVal > 0) {
              const matchedVariant = safeVariants.find(
                (v) => (v.color === c || !v.color) && (v.size === s || !v.size)
              );
              breakdown.push({
                product_variant_id: matchedVariant?.id ? Number(matchedVariant.id) : null,
                color: c,
                size: s,
                quantity: qtyVal,
              });
            }
          });
        });
      }

      const pricingMode =
        selectedOrderTier === "full_stock"
          ? "full_stock"
          : selectedOrderTier === "bulk"
            ? "bulk"
            : "standard";

      const shippingChoice = {
        shippingMethod: selectedShippingMethod,
        countryCode: shippingSelection?.countryCode || null,
      };

      if (matchingCartItem && matchingCartItem.quantity !== activeQuantity) {
        await updateQuantity(
          String(storefrontProduct.id),
          matchingCartItem.size || resolvedSize,
          activeQuantity,
          matchingCartItem.id
        );
        if (matchingCartItem.id) {
          await updateItemShipping(
            String(matchingCartItem.id),
            shippingChoice.shippingMethod,
            shippingChoice.countryCode
          );
        }
        showToast(`Cart updated to ${activeQuantity.toLocaleString("en-US")} pcs.`);
      } else {
        await addToCart(
          storefrontProduct,
          resolvedSize,
          activeQuantity,
          undefined,
          breakdown.length > 0 ? breakdown : undefined,
          pricingMode,
          shippingChoice
        );
        showToast(`${activeQuantity.toLocaleString("en-US")} pcs added to cart.`);
      }
      setIsCartOpen(true);
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : "Could not update cart. Please try again.");
    } finally {
      setSubmittingCart(false);
    }
  };

  // Secondary Actions (Wishlist, Copy Link, Share)
  const wishlisted = b2bProduct ? isInWishlist(String(b2bProduct.id)) : false;
  const handleToggleWishlist = async () => {
    if (!b2bProduct) return;
    try {
      const sfProduct = toStorefrontProduct(b2bProduct);
      await toggleWishlist(sfProduct);
      showToast(wishlisted ? "Removed from wishlist." : "Saved to wishlist.");
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : "Sign in to save products to your wishlist.");
    }
  };

  const handleCopyLink = async () => {
    if (!b2bProduct) return;
    const url = getCanonicalProductUrl(b2bProduct);
    const ok = await copyTextToClipboard(url);
    if (ok) {
      setCopiedLink(true);
      showToast("Product link copied.");
      setTimeout(() => setCopiedLink(false), 2000);
    } else {
      showToast("Unable to copy link from browser clipboard.");
    }
  };

  const handleShare = async () => {
    if (!b2bProduct) return;
    const url = getCanonicalProductUrl(b2bProduct);
    if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
      try {
        await navigator.share({ url });
        return;
      } catch (err: unknown) {
        if (err instanceof Error && err.name === "AbortError") return;
      }
    }
    const ok = await copyTextToClipboard(url);
    showToast(ok ? "Product link copied." : "Unable to share link.");
  };

  if (loading) {
    return (
      <div className="pdp-ref">
        <main className="wrap mx-auto max-w-[1728px] 2xl:max-w-[1760px] px-4 sm:px-6 lg:px-8 xl:px-8">
          <div className="layout">
            <div className="photo animate-pulse" />
            <div className="space-y-4">
              <div className="h-6 w-40 rounded bg-[#e5eae6] animate-pulse" />
              <div className="h-9 w-3/4 rounded bg-[#e5eae6] animate-pulse" />
              <div className="h-44 rounded-xl bg-[#e5eae6] animate-pulse" />
              <div className="h-44 rounded-xl bg-[#e5eae6] animate-pulse" />
            </div>
          </div>
        </main>
      </div>
    );
  }

  if (!b2bProduct || loadError || (deletionExpired && !isAdminPreview)) {
    return (
      <div className="pdp-ref">
        <main className="wrap mx-auto max-w-[1728px] 2xl:max-w-[1760px] px-4 sm:px-6 lg:px-8 xl:px-8">
          <div className="totalbox" style={{ maxWidth: 560, margin: "40px auto", textAlign: "center", padding: "32px 24px" }}>
            <h1 className="product-title" style={{ fontSize: 22 }}>
              {loadError || "Product unavailable"}
            </h1>
            <p style={{ color: "var(--pdp-muted)", fontSize: 13 }}>
              This wholesale product listing could not be found or is currently unavailable.
            </p>
            <div style={{ marginTop: 18 }}>
              <Link href="/search" className="secondary">
                Browse Catalog
              </Link>
            </div>
          </div>
        </main>
      </div>
    );
  }

  // Identity & product specification labels from genuine backend data
  const designType = b2bProduct.designType === "MASTER COPY" ? "MASTER COPY" : "ORIGINAL";
  const leftNoteText =
    designType === "MASTER COPY"
      ? "Master copy export stock · Photos shown are from this product listing"
      : "Original branded surplus stock · Photos shown are from this product listing";

  const sizeList =
    Array.isArray(b2bProduct.sizes) && b2bProduct.sizes.length > 0
      ? b2bProduct.sizes.filter(Boolean).join(", ")
      : matrixData && matrixData.sizes.length > 0
        ? matrixData.sizes.join(", ")
        : "";
  const colourList =
    Array.isArray(b2bProduct.colors) && b2bProduct.colors.length > 0
      ? b2bProduct.colors.filter(Boolean).join(", ")
      : matrixData && matrixData.colors.length > 0
        ? matrixData.colors.join(", ")
        : "";

  const sizeDetailLabel =
    b2bProduct.sizeDescription?.trim() ||
    b2bProduct.size_description?.trim() ||
    sizeList ||
    "";
  const colourDetailLabel =
    b2bProduct.colourDescription?.trim() ||
    b2bProduct.colour_description?.trim() ||
    b2bProduct.colorName?.trim() ||
    b2bProduct.color?.trim() ||
    colourList ||
    "";
  const stockDetailLabel = isPreorder
    ? `Pre-order (Min ${effectiveMinQty.toLocaleString("en-US")} pcs)`
    : `${availableInventory.toLocaleString("en-US")} pcs`;
  const assortmentShort =
    colourList && sizeList
      ? "Mixed colours and sizes"
      : "Wholesale assorted pack";
  const assortmentDetailLabel = hasPackageAssortmentMatrix
    ? `${matrixData!.colors.length} colours · ${matrixData!.sizes.length} sizes (${matrixData!.grandTotal.toLocaleString("en-US")} pcs matrix)`
    : "All listed sizes and colours, subject to stock mix";

  const rawFullStockQty = Number(
    (tiers as { fullStockQuantity?: number | null } | null)?.fullStockQuantity ??
      b2bProduct.fullStockQuantity ??
      (b2bProduct as { full_stock_quantity?: number | null }).full_stock_quantity ??
      availableInventory
  );
  const fullStockQtyDisplay = Number.isFinite(rawFullStockQty)
    ? Math.max(0, Math.floor(rawFullStockQty))
    : availableInventory;

  const moqSubtotal = Math.round(moqQty * standardUnitPrice * 1e8) / 1e8;
  const bulkSubtotal = Math.round(bulkQty * bulkUnitPrice * 1e8) / 1e8;
  const fullStockSubtotal =
    tiers?.fullStockTotal !== null && tiers?.fullStockTotal !== undefined
      ? tiers.fullStockTotal
      : Math.round(availableInventory * fullStockUnitPrice * 1e8) / 1e8;

  const summaryTierName =
    selectedOrderTier === "full_stock"
      ? "Full stock order"
      : selectedOrderTier === "bulk"
        ? "Bulk order"
        : "MOQ order";

  const whatsappEnquiryUrl = getProductWhatsAppUrl(
    b2bProduct,
    activeQuantity,
    settings.whatsapp?.number
  );

  const adminPreviewReason = isAdminPreview
    ? getProductStorefrontBlockReason(b2bProduct) || "Restricted"
    : null;

  const primaryCtaLabel = isAdminPreview
    ? `Admin Preview (${adminPreviewReason})`
    : isOutOfStock
      ? "Out of stock"
      : isPriceMissing
        ? "Price on request"
        : submittingCart
          ? "Adding to cart..."
          : matchingCartItem && matchingCartItem.quantity !== activeQuantity
            ? "Update cart"
            : "Add selected order to cart";

  return (
    <div className="pdp-ref">
      <main className="wrap mx-auto max-w-[1728px] 2xl:max-w-[1760px] px-4 sm:px-6 lg:px-8 xl:px-8">
        {isAdminPreview && (
          <div
            data-testid="admin-preview-banner"
            style={{
              marginBottom: 16,
              padding: "12px 16px",
              borderRadius: 12,
              backgroundColor: "#fef3c7",
              border: "1px solid #f59e0b",
              color: "#78350f",
              display: "flex",
              flexWrap: "wrap",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 12,
              fontSize: 13,
              fontWeight: 600,
            }}
          >
            <span>
              Admin Preview Only — Status: {adminPreviewReason}. This product is blocked (HTTP 404) for public visitors and search engines.
            </span>
            <Link
              href={adminRoute(`/products/${b2bProduct.id}/edit`)}
              style={{
                padding: "6px 12px",
                borderRadius: 8,
                backgroundColor: "#78350f",
                color: "#fffbeb",
                fontSize: 12,
                textDecoration: "none",
              }}
            >
              Edit in Admin
            </Link>
          </div>
        )}
        <ProductBreadcrumbs product={b2bProduct} variant="reference" />

        <div className="layout">
          {/* Left Column: Sticky Gallery + Structured Product Description Directly Below */}
          <div className="pdp-left-col">
            <div className="pdp-gallery-track">
              <ProductReferenceGallery
                mediaItems={galleryMedia}
                productName={b2bProduct.name}
                product={b2bProduct}
                brandLogo={b2bProduct.brandLogo}
                leftNote={leftNoteText}
              />
            </div>

            <ProductDescriptionSection
              product={b2bProduct}
              fullStockQuantity={fullStockQtyDisplay}
              moqQuantity={rawMoq}
              sizeDetailLabel={sizeDetailLabel}
              colourDetailLabel={colourDetailLabel}
              stockDetailLabel={stockDetailLabel}
              assortmentDetailLabel={assortmentDetailLabel}
              assortmentNote={
                !hasPackageAssortmentMatrix || !isAssortmentVisible
                  ? resolvedAssortmentMessage
                  : null
              }
              wishlisted={wishlisted}
              wishlistProcessing={isWishlistProcessing(String(b2bProduct.id))}
              copiedLink={copiedLink}
              onToggleWishlist={handleToggleWishlist}
              onCopyLink={handleCopyLink}
              onShare={handleShare}
            />
          </div>

          {/* Right Purchase Column */}
          <section className="order" aria-label="Product purchase options">
            {/* Section 1: Brand / Design Type / SKU Row */}
            <div className="brand-row">
              {b2bProduct.brand && (
                <span className="tag dark">{b2bProduct.brand}</span>
              )}
              <span className="tag">{designType}</span>
              <span className="sku">SKU: {b2bProduct.sku}</span>
            </div>

            {/* Section 2: Product Title & Availability Line */}
            <h1 className="product-title">{b2bProduct.name}</h1>

            <div className="availability">
              <span
                className={`dot ${
                  isOutOfStock ? "red" : isPreorder ? "amber" : ""
                }`.trim()}
              />
              {isOutOfStock ? (
                <>
                  Out of stock: <b>0 pcs</b>
                </>
              ) : isPreorder ? (
                <>
                  Pre-order: <b>Min {effectiveMinQty.toLocaleString("en-US")} pcs</b>
                  <span>·</span>
                  Est. delivery {formatDeliveryEstimate(b2bProduct.estimatedDeliveryDate ?? b2bProduct.estimated_delivery_date)}
                </>
              ) : (
                <>
                  In stock: <b>{availableInventory.toLocaleString("en-US")} pcs</b>
                  <span>·</span>
                  {assortmentShort}
                </>
              )}
            </div>

            {/* Section 3 & 4 & 5: Order Tier Selection Cards (MOQ, Bulk, Full stock) */}
            <section className="section" aria-labelledby="order-type-title">
              <div className="section-head">
                <h2 id="order-type-title">Select your order</h2>
              </div>

              {/* Card 1: MOQ Order (Standard tier) */}
              <label
                id="moqCard"
                data-testid="pdp-order-card-moq"
                className={`choice ${selectedOrderTier === "standard" ? "selected" : ""}`.trim()}
              >
                <input
                  type="radio"
                  name="orderType"
                  value="moq"
                  checked={selectedOrderTier === "standard"}
                  onChange={handleSelectStandard}
                />
                <div>
                  <div className="choice-heading">
                    <div className="choice-title">
                      MOQ order <span className="pill">Minimum order</span>
                    </div>
                    <div className="price">
                      <strong>
                        {standardUnitPrice > 0
                          ? `${formatPrice(standardUnitPrice)} / pc`
                          : "Price on request"}
                      </strong>
                    </div>
                  </div>
                  <div className="choice-sub">
                    Minimum order: {effectiveMinQty.toLocaleString("en-US")} pcs · Standard stock assortment
                  </div>
                  <div className="qtybar">
                    <div className="stepper">
                      <button
                        type="button"
                        id="moq-minus"
                        aria-label="Decrease MOQ quantity"
                        disabled={moqQty <= effectiveMinQty || isOutOfStock}
                        onClick={(e) => {
                          e.preventDefault();
                          handleMoqDecrement();
                        }}
                      >
                        −
                      </button>
                      <input
                        id="qty"
                        inputMode="numeric"
                        aria-label="MOQ order quantity"
                        value={moqInputText}
                        disabled={isOutOfStock}
                        onChange={(e) => handleMoqInputChange(e.target.value)}
                        onBlur={handleMoqInputBlur}
                      />
                      <button
                        type="button"
                        id="moq-plus"
                        aria-label="Increase MOQ quantity"
                        disabled={isOutOfStock || (!isPreorder && availableInventory > 0 && moqQty >= availableInventory)}
                        onClick={(e) => {
                          e.preventDefault();
                          handleMoqIncrement();
                        }}
                      >
                        +
                      </button>
                    </div>
                    <span className="unit">PCS</span>
                  </div>
                  <div className="order-value">
                    <span>Total order value</span>
                    <strong id="moqTotal">
                      {standardUnitPrice > 0 ? formatPrice(moqSubtotal) : "Price on request"}
                    </strong>
                  </div>
                  <div className="pack-estimate">
                    <div className="pack-estimate-title">Order packaging estimate · MOQ</div>
                    <div className="pack-line weight-line">
                      <span>Estimated gross weight</span>
                      <strong>
                        {moqPackaging.grossWeightKg !== null
                          ? `${formatWeightMetric(moqPackaging.grossWeightKg)} kg`
                          : "Not configured"}
                      </strong>
                    </div>
                    <div className="pack-line cbm-line">
                      <span>Estimated CBM</span>
                      <strong>
                        {moqPackaging.totalCbm !== null
                          ? `${formatCbmMetric(moqPackaging.totalCbm)} CBM`
                          : "Not configured"}
                      </strong>
                    </div>
                  </div>
                </div>
              </label>

              {/* Card 2: Bulk Order (Explicitly requested third order card between MOQ & Full stock) */}
              {hasBulkTier && (
                <label
                  id="bulkCard"
                  data-testid="pdp-order-card-bulk"
                  className={`choice ${selectedOrderTier === "bulk" ? "selected" : ""}`.trim()}
                  style={!isBulkFulfillable ? { opacity: 0.72, cursor: "not-allowed" } : undefined}
                >
                  <input
                    type="radio"
                    name="orderType"
                    value="bulk"
                    checked={selectedOrderTier === "bulk"}
                    disabled={!isBulkFulfillable}
                    onChange={handleSelectBulk}
                  />
                  <div>
                    <div className="choice-heading">
                      <div className="choice-title">
                        Bulk order <span className="pill">Bulk pricing</span>
                      </div>
                      <div className="price">
                        <strong>{formatPrice(bulkUnitPrice)} / pc</strong>
                      </div>
                    </div>
                    <div className="choice-sub">
                      {isBulkFulfillable
                        ? `Minimum order: ${validBulkMinQty.toLocaleString("en-US")} pcs · Wholesale bulk tier`
                        : `Requires ${validBulkMinQty.toLocaleString("en-US")} pcs (${availableInventory.toLocaleString("en-US")} pcs available)`}
                    </div>
                    <div className="qtybar">
                      <div className="stepper">
                        <button
                          type="button"
                          id="bulk-minus"
                          aria-label="Decrease bulk quantity"
                          disabled={!isBulkFulfillable || isOutOfStock}
                          onClick={(e) => {
                            e.preventDefault();
                            handleBulkDecrement();
                          }}
                        >
                          −
                        </button>
                        <input
                          id="bulkQty"
                          inputMode="numeric"
                          aria-label="Bulk order quantity"
                          value={bulkInputText}
                          disabled={!isBulkFulfillable || isOutOfStock}
                          onChange={(e) => handleBulkInputChange(e.target.value)}
                          onBlur={handleBulkInputBlur}
                        />
                        <button
                          type="button"
                          id="bulk-plus"
                          aria-label="Increase bulk quantity"
                          disabled={
                            !isBulkFulfillable ||
                            isOutOfStock ||
                            (!isPreorder && availableInventory > 0 && bulkQty >= availableInventory)
                          }
                          onClick={(e) => {
                            e.preventDefault();
                            handleBulkIncrement();
                          }}
                        >
                          +
                        </button>
                      </div>
                      <span className="unit">PCS</span>
                    </div>
                    <div className="order-value">
                      <span>Total order value</span>
                      <strong id="bulkTotal">{formatPrice(bulkSubtotal)}</strong>
                    </div>
                    <div className="pack-estimate">
                      <div className="pack-estimate-title">Order packaging estimate · Bulk</div>
                      <div className="pack-line weight-line">
                        <span>Estimated gross weight</span>
                        <strong>
                          {bulkPackaging.grossWeightKg !== null
                            ? `${formatWeightMetric(bulkPackaging.grossWeightKg)} kg`
                            : "Not configured"}
                        </strong>
                      </div>
                      <div className="pack-line cbm-line">
                        <span>Estimated CBM</span>
                        <strong>
                          {bulkPackaging.totalCbm !== null
                            ? `${formatCbmMetric(bulkPackaging.totalCbm)} CBM`
                            : "Not configured"}
                        </strong>
                      </div>
                    </div>
                  </div>
                </label>
              )}

              {/* Card 3: Full Stock Order */}
              {hasFullStockTier && (
                <label
                  id="fullCard"
                  data-testid="pdp-order-card-full-stock"
                  className={`choice ${selectedOrderTier === "full_stock" ? "selected" : ""}`.trim()}
                >
                  <input
                    type="radio"
                    name="orderType"
                    value="full"
                    checked={selectedOrderTier === "full_stock"}
                    onChange={handleSelectFullStock}
                  />
                  <div>
                    <div className="choice-heading">
                      <div className="choice-title">
                        Full stock order <span className="pill">Best unit price</span>
                      </div>
                      <div className="price">
                        <strong>
                          {fullStockUnitPrice > 0
                            ? `${formatPrice(fullStockUnitPrice)} / pc`
                            : "Price on request"}
                        </strong>
                      </div>
                    </div>
                    <div className="choice-sub">Take all available stock</div>
                    <div className="stock-quantity">
                      {availableInventory.toLocaleString("en-US")} <span>pcs</span>
                    </div>
                    <div className="order-value">
                      <span>Total order value</span>
                      <strong>
                        {fullStockUnitPrice > 0
                          ? formatPrice(fullStockSubtotal)
                          : "Price on request"}
                      </strong>
                    </div>
                    <div className="pack-estimate">
                      <div className="pack-estimate-title">Order packaging estimate · Full stock</div>
                      <div className="pack-line weight-line">
                        <span>Estimated gross weight</span>
                        <strong>
                          {fullStockPackaging.grossWeightKg !== null
                            ? `${formatWeightMetric(fullStockPackaging.grossWeightKg)} kg`
                            : "Not configured"}
                        </strong>
                      </div>
                      <div className="pack-line cbm-line">
                        <span>Estimated CBM</span>
                        <strong>
                          {fullStockPackaging.totalCbm !== null
                            ? `${formatCbmMetric(fullStockPackaging.totalCbm)} CBM`
                            : "Not configured"}
                        </strong>
                      </div>
                    </div>
                  </div>
                </label>
              )}
            </section>

            {/* Section 6 & 7: Destination Country & Three Shipping Methods (Courier, Sea Cargo, FOB) */}
            <ProductShippingEstimator
              product={b2bProduct}
              quantity={activeQuantity}
              unitPrice={activeUnitPrice}
              merchandiseSubtotal={merchandiseSubtotal}
              onSelectionChange={handleShippingSelectionChange}
            />

            {/* Section 8 & 9: Price Summary Box & Actions */}
            <section className="section" aria-labelledby="summary-title">
              <div className="section-head">
                <h2 id="summary-title">Your price summary</h2>
                <p id="summaryTier">
                  {summaryTierName} · {activeQuantity.toLocaleString("en-US")} pcs
                </p>
              </div>

              <div className="totalbox">
                <div className="line">
                  <span>Unit price</span>
                  <strong id="unitPrice" data-testid="pdp-estimated-price-per-piece">
                    {activeUnitPrice > 0 ? `${formatPrice(activeUnitPrice)} / pc` : "Price on request"}
                  </strong>
                </div>
                <div className="line">
                  <span>Total order value</span>
                  <strong id="productTotal" data-testid="pdp-product-subtotal">
                    {activeUnitPrice > 0 ? formatPrice(merchandiseSubtotal) : "Price on request"}
                  </strong>
                </div>
                <div className="line">
                  <span id="shippingLabel">
                    {isSeaSelected
                      ? "Door-to-door sea cargo cost"
                      : isPricedShippingSelected
                      ? "Door-to-door shipping cost"
                      : "International shipping / freight"}
                  </span>
                  <strong id="shippingPrice">
                    {isPricedShippingSelected ? formatPrice(activeShippingTotal) : "Arranged by buyer"}
                  </strong>
                </div>
                <div className="line">
                  <span>Import duty and destination charges</span>
                  <strong>Not included</strong>
                </div>
                <div className="line grand">
                  <span id="grandLabel">
                    {isPricedShippingSelected
                      ? "Order total · product + shipping"
                      : "Total order value · shipping excluded"}
                  </span>
                  <strong
                    id="grandTotal"
                    data-testid={
                      isPricedShippingSelected
                        ? "pdp-estimated-total-with-shipping"
                        : "pdp-estimated-fob-total"
                    }
                  >
                    {activeUnitPrice > 0 ? formatPrice(effectiveGrandTotal) : "Price on request"}
                  </strong>
                </div>
                <div className="footnote" id="summaryNote">
                  {isSeaSelected
                    ? "The displayed total includes product value and estimated door-to-door sea cargo shipping. Import duty and destination charges are not included; final shipping cost is confirmed separately."
                    : isPricedShippingSelected
                    ? "The displayed total includes product value and estimated door-to-door shipping. Import duty and destination charges are not included; final shipping cost is confirmed separately."
                    : "International shipping / freight, insurance, import duty and destination charges are not included. Final proforma invoice confirms applicable origin charges and terms."}
                </div>
              </div>

              {isPriceMissing && (
                <p style={{ marginTop: 10, fontSize: 12, color: "var(--pdp-amber)" }}>
                  This product does not have a configured customer selling price. Please contact our sales team.
                </p>
              )}

              <div className="action">
                <button
                  type="button"
                  id="add-to-cart-button"
                  className="primary"
                  disabled={isCartActionDisabled}
                  onClick={handleAddToCart}
                >
                  {primaryCtaLabel}
                </button>
                <a
                  id="ask-a-question-button"
                  className="secondary"
                  href={whatsappEnquiryUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  Ask a question
                </a>
              </div>

              <div className="secure">
                No payment is taken at this step. Review your order and shipping quote before confirming.
              </div>
            </section>

          </section>
        </div>

        {/* Supplementary product assortment matrix rendered cleanly below main two-column layout */}
        {matrixData && hasPackageAssortmentMatrix && isAssortmentVisible && (
          <div className="pdp-below-sections">
            <PackageAssortmentMatrix
              matrixData={matrixData}
              title={`Package Assortment (${matrixData.grandTotal.toLocaleString("en-US")} PCS TOTAL)`}
            />
          </div>
        )}

        {/* Horizontally Swipeable "More from [Brand Name]" Product Carousel */}
        {brandProducts.length > 0 && (
          <BrandProductsCarousel
            brandName={b2bProduct.brand}
            products={brandProducts}
            currentProductId={b2bProduct.id}
            currentProductSlug={b2bProduct.slug}
          />
        )}
      </main>

      <div
        className={`toast ${toastMessage ? "show" : ""}`.trim()}
        id="toast"
        role="status"
        aria-live="polite"
      >
        {toastMessage}
      </div>
    </div>
  );
}

