"use client";

import { useState, useEffect, useCallback, useMemo, useRef } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useAuth } from "@/lib/AuthContext";
import { X, Minus, Plus, ShoppingCart, Check, FileText, AlertCircle } from "lucide-react";
import { useProductModal } from "@/lib/ProductModalContext";
import { useCart } from "@/lib/CartContext";
import { useRfq } from "@/lib/RfqContext";
import { InsufficientStockError } from "@/services/cart.service";
import ProductGallery from "@/components/product/ProductGallery";
import ProductBrandLogoOverlay from "@/components/common/ProductBrandLogoOverlay";
import ProductPromotionBadges from "@/components/common/ProductPromotionBadges";
import { Product } from "@/types";
import {
  calculateApplicableUnitPrice,
  getApplicableTierLabel,
  getDefaultEligibleMoqUnitPrice,
  getLowestValidCustomerUnitPrice,
} from "@/lib/product-pricing";

type ExtendedProduct = Product & {
  stock?: number;
  colorName?: string;
  colors?: string[];
  brand_logo?: string;
  color_name?: string;
  size?: string;
  max_complete_packages?: number;
  maxCompletePackages?: number;
  complete_package_stock?: number;
  completePackageStock?: number;
  package_allocations?: Array<{
    id?: number | string;
    package_name?: string;
    product_variant_id?: number | string;
    color?: string;
    size?: string;
    quantity: number;
  }>;
  packageAllocations?: Array<{
    id?: number | string;
    package_name?: string;
    product_variant_id?: number | string;
    color?: string;
    size?: string;
    quantity: number;
  }>;
  variants?: Array<{
    id: number | string;
    size?: string;
    color?: string;
    stock?: number;
    sku?: string;
  }>;
};

export default function ProductQuickAddModal() {
  const router = useRouter();
  const { user } = useAuth();
  const { selectedProduct: rawProduct, closeProductModal } = useProductModal();
  const product = rawProduct as ExtendedProduct | null;
  const { addToCart, updateQuantity, setIsCartOpen, items: cartItems } = useCart();
  const { addToRfq } = useRfq();

  const [packageCount, setPackageCount] = useState<number>(1);
  const [quantityInput, setQuantityInput] = useState<string>("1");
  const [addedSuccess, setAddedSuccess] = useState(false);
  const [stockError, setStockError] = useState<string | null>(null);
  const [addedRfqSuccess, setAddedRfqSuccess] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const activeRequestIdRef = useRef<number>(0);

  const moq = Math.max(1, product?.moq ?? 1);

  // Predefined Package Assortment Allocations
  const packageAllocations = useMemo(() => {
    if (!product) return [];
    const list = product.package_allocations || product.packageAllocations || [];
    return Array.isArray(list) ? list : [];
  }, [product]);

  // Authoritative package size in pieces (sum of variant allocations in one package, or moq)
  const packageSize = useMemo<number>(() => {
    if (packageAllocations.length > 0) {
      const sum = packageAllocations.reduce((acc, a) => acc + (Number(a.quantity) || 0), 0);
      if (sum > 0) return sum;
    }
    return moq;
  }, [packageAllocations, moq]);

  // Minimum complete packages required to satisfy product MOQ
  const minPackages = useMemo<number>(() => {
    if (moq <= 0 || packageSize <= 0) return 1;
    return Math.max(1, Math.ceil(moq / packageSize));
  }, [moq, packageSize]);

  const variantsList = useMemo<any[]>(() => {
    if (!product?.variants) return [];
    return Array.isArray(product.variants)
      ? (product.variants as any[])
      : (typeof product.variants === "object" ? (Object.values(product.variants) as any[]) : []);
  }, [product]);

  const isPreorder = Boolean(product?.isPreorder || (product as any)?.is_preorder);
  const isSoldOut = Boolean(product?.isSoldOut || (product as any)?.is_sold_out);
  const estimatedDelivery = product?.estimatedDeliveryDate || (product as any)?.estimated_delivery_date;

  // Authoritative Maximum Complete Packages Supported by Live Variant Inventory
  const maxCompletePackages = useMemo<number>(() => {
    if (!product) return 0;
    if (isSoldOut) return 0;
    if (isPreorder) return 9999;
    if (typeof product.max_complete_packages === "number") {
      return product.max_complete_packages;
    }
    if (typeof product.maxCompletePackages === "number") {
      return product.maxCompletePackages;
    }
    if (packageAllocations.length === 0) {
      const rawStock = Number(product.availableStock ?? product.stock ?? 0);
      return Math.floor(rawStock / packageSize);
    }

    let minPkgs: number | null = null;
    for (const alloc of packageAllocations) {
      const allocQty = Number(alloc.quantity) || 0;
      if (allocQty <= 0) continue;

      const vMatch = variantsList.find(
        (v: any) =>
          (alloc.product_variant_id && String(v.id) === String(alloc.product_variant_id)) ||
          (v.color?.toLowerCase() === alloc.color?.toLowerCase() && v.size?.toLowerCase() === alloc.size?.toLowerCase())
      );
      const vStock = Number(vMatch?.stock ?? 0);
      const supported = Math.floor(vStock / allocQty);
      if (minPkgs === null || supported < minPkgs) {
        minPkgs = supported;
      }
    }
    return Math.max(0, minPkgs ?? 0);
  }, [product, packageSize, packageAllocations, variantsList, isPreorder, isSoldOut]);

  // Authoritative Complete Package Stock (in total pcs)
  const completePackageStock = useMemo(() => {
    if (isSoldOut) return 0;
    if (isPreorder) return 999999;
    if (typeof product?.complete_package_stock === "number") {
      return product.complete_package_stock;
    }
    if (typeof product?.completePackageStock === "number") {
      return product.completePackageStock;
    }
    return maxCompletePackages * packageSize;
  }, [product, maxCompletePackages, packageSize, isPreorder, isSoldOut]);

  // Total pieces strictly calculated as packages * pieces per package
  const totalQuantity = packageCount * packageSize;

  // Authoritative quantity-based tier price resolution
  const applicableUnitPrice = useMemo(() => {
    if (!product || totalQuantity <= 0) return null;
    return calculateApplicableUnitPrice(product, totalQuantity);
  }, [product, totalQuantity]);

  const applicableTierLabel = useMemo(() => {
    if (!product || totalQuantity <= 0) return "Standard Tier";
    return getApplicableTierLabel(product, totalQuantity);
  }, [product, totalQuantity]);

  const applicableLineTotal = useMemo(() => {
    if (applicableUnitPrice === null || totalQuantity <= 0) return 0;
    return Math.round(applicableUnitPrice * totalQuantity * 100) / 100;
  }, [applicableUnitPrice, totalQuantity]);

  // Group allocations by color for informational breakdown presentation
  const groupedBreakdown = useMemo(() => {
    if (packageAllocations.length === 0) return [];
    const groups: Record<string, Array<{ size: string; quantity: number }>> = {};

    packageAllocations.forEach((alloc) => {
      const color = alloc.color || "Standard";
      const size = alloc.size || "M";
      const qty = Number(alloc.quantity) || 0;
      if (!groups[color]) groups[color] = [];
      groups[color].push({ size, quantity: qty });
    });

    return Object.entries(groups).map(([color, sizes]) => ({
      color,
      sizes,
      subtotal: sizes.reduce((sum, s) => sum + s.quantity, 0),
    }));
  }, [packageAllocations]);

  // Scaled breakdown for current package count
  const currentOrderBreakdown = useMemo(() => {
    return packageAllocations.map((a) => ({
      product_variant_id: a.product_variant_id ? Number(a.product_variant_id) : null,
      color: a.color || "Standard",
      size: a.size || "M",
      quantity: (Number(a.quantity) || 0) * packageCount,
    }));
  }, [packageAllocations, packageCount]);

  // Derive Brand information
  const brandName = useMemo(() => {
    if (!product) return "";
    return typeof product.brand === "string" ? product.brand : "";
  }, [product]);

  const brandLogo = useMemo(() => {
    if (!product) return undefined;
    return product.brandLogo || product.brand_logo || (product as any).brand_data?.logo_url || (product as any).brand_data?.logo;
  }, [product]);

  // Matching cart line for this product (prefers assorted or existing line)
  const matchingCartItem = useMemo(() => {
    if (!product || !cartItems || !Array.isArray(cartItems)) return undefined;
    const lines = cartItems.filter((item) => String(item.product?.id) === String(product.id));
    if (lines.length === 0) return undefined;
    const assortedLine = lines.find(
      (item) =>
        item.size === "Assorted" ||
        item.size === "Standard Assorted" ||
        !item.size ||
        item.size === (product.size || "Assorted")
    );
    return assortedLine || lines[0];
  }, [product, cartItems]);

  const isCartUpdate = Boolean(matchingCartItem);

  // In-cart quantity for the current product across OTHER cart lines (excluding the matching line being edited)
  const otherLinesQty = useMemo(() => {
    if (!product || !cartItems || !Array.isArray(cartItems)) return 0;
    return cartItems
      .filter((item) => String(item.product?.id) === String(product.id) && item.id !== matchingCartItem?.id)
      .reduce((sum, item) => sum + (Number(item.quantity) || 0), 0);
  }, [cartItems, product, matchingCartItem]);

  // Total in-cart quantity for the current product across all relevant cart lines
  const existingCartQty = useMemo(() => {
    if (!product || !cartItems || !Array.isArray(cartItems)) return 0;
    return cartItems
      .filter((item) => String(item.product?.id) === String(product.id))
      .reduce((sum, item) => sum + (Number(item.quantity) || 0), 0);
  }, [cartItems, product]);

  // Remaining sellable stock available to add or update: Complete stock - other lines in cart
  const remainingStock = useMemo<number>(() => {
    if (isSoldOut) return 0;
    if (isPreorder) return 999999;
    return Math.max(0, completePackageStock - otherLinesQty);
  }, [isSoldOut, isPreorder, completePackageStock, otherLinesQty]);

  // Maximum complete packages permitted by remaining available stock
  const maxAllowedPackages = useMemo<number>(() => {
    if (isSoldOut) return 0;
    if (isPreorder) return 9999;
    if (packageSize <= 0) return 0;
    return Math.max(0, Math.floor(remainingStock / packageSize));
  }, [isSoldOut, isPreorder, remainingStock, packageSize]);

  const maxAllowedQuantity = useMemo<number>(() => {
    return maxAllowedPackages * packageSize;
  }, [maxAllowedPackages, packageSize]);

  // Can the customer increase or decrease the quantity?
  const canIncreasePackages = useMemo<boolean>(() => {
    if (isSoldOut) return false;
    if (isPreorder) return true;
    if (maxAllowedPackages <= 0) return false;
    return packageCount < maxAllowedPackages;
  }, [isSoldOut, isPreorder, maxAllowedPackages, packageCount]);

  const canDecreasePackages = useMemo<boolean>(() => {
    if (isSoldOut || maxAllowedPackages <= 0) return false;
    return packageCount > minPackages;
  }, [isSoldOut, maxAllowedPackages, packageCount, minPackages]);

  // Authoritative client-side quantity validation against live stock and cart
  const validateQuantity = useCallback(
    (qty: number, packages: number): string | null => {
      if (!product) return null;
      if (isSoldOut) {
        return "This product is sold out and cannot be purchased.";
      }
      const unitPrice = applicableUnitPrice ?? getDefaultEligibleMoqUnitPrice(product) ?? getLowestValidCustomerUnitPrice(product);
      const hasValidPrice = unitPrice !== null && unitPrice > 0;
      if (!hasValidPrice) {
        return "This product does not have a configured customer selling price. Please request a quote.";
      }
      if (!isPreorder && maxAllowedPackages <= 0) {
        return null;
      }
      const minQty = minPackages * packageSize;
      if (packages < minPackages || qty < minQty) {
        return `Order quantity must be at least the minimum order quantity (${moq.toLocaleString()} pcs).`;
      }
      if (qty % packageSize !== 0) {
        return `Order quantity must be an exact multiple of the package size (${packageSize.toLocaleString()} pcs).`;
      }
      return null;
    },
    [product, isSoldOut, isPreorder, minPackages, packageSize, moq, maxAllowedPackages]
  );

  const prevProductIdRef = useRef<any>(null);

  // Reset state or clamp quantity when product opens or cart/stock changes
  useEffect(() => {
    if (product) {
      const isNewProduct = prevProductIdRef.current !== product.id;
      prevProductIdRef.current = product.id;

      if (isNewProduct) {
        activeRequestIdRef.current++;
        setAddedSuccess(false);
        setAddedRfqSuccess(false);
        setIsSubmitting(false);
        setStockError(null);
      }

      if (maxAllowedPackages <= 0) {
        setPackageCount(0);
        setQuantityInput("0");
      } else if (isNewProduct) {
        // If product is already in cart, load current line quantity into package selector
        if (matchingCartItem && matchingCartItem.quantity > 0) {
          const loadedPkgs = Math.max(minPackages, Math.round(matchingCartItem.quantity / packageSize));
          const clampedPkgs = isPreorder ? loadedPkgs : Math.min(maxAllowedPackages, loadedPkgs);
          setPackageCount(clampedPkgs);
          setQuantityInput(String(clampedPkgs * packageSize));
        } else {
          setPackageCount(minPackages);
          setQuantityInput(String(minPackages * packageSize));
        }
      } else {
        setPackageCount((prev) => {
          if (prev < minPackages) return minPackages;
          if (prev > maxAllowedPackages) return maxAllowedPackages;
          return prev;
        });
        setQuantityInput((prev) => {
          const parsed = parseInt(prev, 10);
          const minQty = minPackages * packageSize;
          if (isNaN(parsed) || parsed < minQty) return String(minQty);
          const currentPkgs = Math.max(minPackages, Math.round(parsed / packageSize));
          const clampedPkgs = Math.min(maxAllowedPackages, currentPkgs);
          return String(clampedPkgs * packageSize);
        });
      }
    }
  }, [product, maxAllowedPackages, minPackages, packageSize, matchingCartItem, isPreorder]);

  // Escape key closes modal
  useEffect(() => {
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === "Escape") closeProductModal();
    };
    if (product) {
      window.addEventListener("keydown", handleEscape);
      return () => window.removeEventListener("keydown", handleEscape);
    }
  }, [product, closeProductModal]);

  const decreasePackages = useCallback(() => {
    if (!canDecreasePackages) return;
    activeRequestIdRef.current++;
    setAddedSuccess(false);
    const nextPackages = Math.max(minPackages, packageCount - 1);
    const nextQty = nextPackages * packageSize;
    setPackageCount(nextPackages);
    setQuantityInput(String(nextQty));
    setStockError(null);
  }, [canDecreasePackages, packageCount, minPackages, packageSize]);

  const increasePackages = useCallback(() => {
    if (!canIncreasePackages) return;
    activeRequestIdRef.current++;
    setAddedSuccess(false);
    const nextPackages = packageCount + 1;
    const nextQty = nextPackages * packageSize;
    setPackageCount(nextPackages);
    setQuantityInput(String(nextQty));
    setStockError(null);
  }, [canIncreasePackages, packageCount, packageSize]);

  const handleQuantityInputChange = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      activeRequestIdRef.current++;
      setAddedSuccess(false);
      const val = e.target.value;
      setQuantityInput(val);

      if (maxAllowedPackages <= 0) {
        setPackageCount(0);
        return;
      }

      const parsed = parseInt(val, 10);
      if (isNaN(parsed) || parsed <= 0) {
        return;
      }

      const calculatedPackages = Math.max(minPackages, Math.round(parsed / packageSize));
      const clampedPackages = isPreorder
        ? calculatedPackages
        : Math.min(maxAllowedPackages, calculatedPackages);

      setPackageCount(clampedPackages);
    },
    [minPackages, packageSize, isPreorder, maxAllowedPackages]
  );

  const handleQuantityInputBlur = useCallback(() => {
    activeRequestIdRef.current++;
    setAddedSuccess(false);
    if (maxAllowedPackages <= 0) {
      setPackageCount(0);
      setQuantityInput("0");
      return;
    }

    const minQty = minPackages * packageSize;
    const parsed = parseInt(quantityInput, 10);
    if (isNaN(parsed) || parsed < minQty) {
      setPackageCount(minPackages);
      setQuantityInput(String(minQty));
      return;
    }

    const calculatedPackages = Math.max(minPackages, Math.round(parsed / packageSize));
    const clampedPackages = isPreorder
      ? calculatedPackages
      : Math.min(maxAllowedPackages, calculatedPackages);
    const normalizedQty = clampedPackages * packageSize;

    setPackageCount(clampedPackages);
    setQuantityInput(String(normalizedQty));
  }, [quantityInput, minPackages, packageSize, isPreorder, maxAllowedPackages]);

  const handleAddToCartOrUpdate = useCallback(async () => {
    if (!product || isSubmitting) return;

    if (!isPreorder && (maxAllowedPackages <= 0 || packageCount <= 0 || totalQuantity > remainingStock)) {
      return;
    }

    // Run authoritative client-side pre-validation
    const clientError = validateQuantity(totalQuantity, packageCount);
    if (clientError) {
      setStockError(clientError);
      return;
    }

    const currentRequestId = ++activeRequestIdRef.current;
    setIsSubmitting(true);
    setStockError(null);

    try {
      const pricingMode = applicableTierLabel === "Full Stock Tier"
        ? "full_stock"
        : applicableTierLabel === "Bulk Tier"
        ? "bulk"
        : "standard";

      if (isCartUpdate && matchingCartItem) {
        // In-place replacement: updates existing cart line quantity directly
        await updateQuantity(
          String(product.id),
          matchingCartItem.size || "Assorted",
          totalQuantity,
          matchingCartItem.id
        );
      } else {
        await addToCart(product, "Assorted", totalQuantity, undefined, currentOrderBreakdown, pricingMode);
      }

      // Check for race condition / stale request completion
      if (activeRequestIdRef.current !== currentRequestId) {
        return;
      }

      setIsSubmitting(false);
      setAddedSuccess(true);
      setTimeout(() => {
        closeProductModal();
        setIsCartOpen(true);
      }, 800);
    } catch (err: any) {
      // Check for race condition / stale request completion
      if (activeRequestIdRef.current !== currentRequestId) {
        return;
      }
      setIsSubmitting(false);

      if (err instanceof InsufficientStockError || err?.data?.error_code === "INSUFFICIENT_STOCK") {
        const errorData = err?.data?.data || err?.data || (err as any)?.details;
        const avail = Number(errorData?.available_quantity ?? (err as any)?.availableQuantity ?? completePackageStock);
        const newlyAllowedPackages = Math.max(0, Math.floor((avail - otherLinesQty) / packageSize));

        if (newlyAllowedPackages >= minPackages) {
          setPackageCount(newlyAllowedPackages);
          setQuantityInput(String(newlyAllowedPackages * packageSize));
          setStockError(`Available stock changed. Quantity adjusted to ${newlyAllowedPackages * packageSize} pcs.`);
        } else {
          setPackageCount(0);
          setQuantityInput("0");
          setStockError("Available stock recently changed. No additional units can be added to your cart.");
        }
      } else {
        setStockError(err?.message || (isCartUpdate ? "Failed to update product in cart." : "Failed to add product to cart."));
      }
    }
  }, [
    product,
    isSubmitting,
    isPreorder,
    maxAllowedPackages,
    packageCount,
    totalQuantity,
    remainingStock,
    validateQuantity,
    isCartUpdate,
    matchingCartItem,
    updateQuantity,
    addToCart,
    currentOrderBreakdown,
    closeProductModal,
    setIsCartOpen,
    completePackageStock,
    otherLinesQty,
    packageSize,
    minPackages,
    moq,
  ]);

  const handleAddToRfq = useCallback(() => {
    if (!product) return;
    if (isSoldOut) {
      setStockError("This product is sold out and cannot be quoted.");
      return;
    }
    if (packageCount < 1 || totalQuantity < moq) {
      setStockError(`Minimum order quantity for RFQ is ${moq.toLocaleString()} pcs.`);
      return;
    }
    if (totalQuantity % moq !== 0) {
      setStockError(`RFQ quantity must be an exact multiple of the MOQ (${moq.toLocaleString()} pcs).`);
      return;
    }

    setStockError(null);
    addToRfq(product, totalQuantity, {
      size: "Assorted",
      color: "Standard",
      buyerNotes: `Quantity: ${totalQuantity.toLocaleString()} pcs (${packageCount.toLocaleString()} packages)`,
    });
    closeProductModal();
    if (!user) {
      if (typeof window !== "undefined") {
        sessionStorage.setItem("ayaan_intended_destination", "/rfq");
        sessionStorage.setItem("ayaan_login_notice", "Please log in to submit an RFQ.");
      }
      router.push(`/login?returnUrl=${encodeURIComponent("/rfq")}&notice=${encodeURIComponent("Please log in to submit an RFQ.")}`);
      return;
    }
    setAddedRfqSuccess(true);
    setTimeout(() => {
      setAddedRfqSuccess(false);
    }, 800);
  }, [product, isSoldOut, packageCount, totalQuantity, moq, addToRfq, closeProductModal, user, router]);

  if (!product) return null;

  const isVisible = !!product;

  return (
    <>
      {/* Backdrop */}
      <div
        className={`fixed inset-0 bg-ink/60 backdrop-blur-xs z-[200] transition-opacity duration-300 ${
          isVisible ? "opacity-100" : "opacity-0 pointer-events-none"
        }`}
        onClick={closeProductModal}
        aria-hidden="true"
      />

      {/* Modal Dialog */}
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Quick View: ${product.name}`}
        className={`fixed inset-0 z-[201] flex items-center justify-center p-3 sm:p-4 pointer-events-none overflow-y-auto ${
          isVisible ? "opacity-100" : "opacity-0"
        }`}
      >
        <div
          className={`relative w-full max-w-3xl bg-card border border-border/80 rounded-2xl sm:rounded-3xl shadow-2xl overflow-hidden pointer-events-auto transition-all duration-300 transform font-sans ${
            isVisible ? "scale-100 translate-y-0" : "scale-95 translate-y-4"
          }`}
          onClick={(e) => e.stopPropagation()}
        >
          {/* Close Button */}
          <button
            onClick={closeProductModal}
            aria-label="Close modal"
            className="absolute top-3.5 right-3.5 sm:top-4 sm:right-4 z-20 w-8 h-8 rounded-full bg-background/80 hover:bg-background border border-border/80 flex items-center justify-center text-muted-foreground hover:text-foreground transition-all backdrop-blur-xs cursor-pointer shadow-xs"
          >
            <X size={16} strokeWidth={2} />
          </button>

          {/* Modal Header */}
          <div className="px-5 sm:px-6 pt-4 sm:pt-5 pb-3 border-b border-border/70 flex items-baseline justify-between gap-3">
            <div className="min-w-0 pr-8">
              <span className="text-[11px] font-sans font-bold uppercase tracking-wider text-primary block truncate">
                {brandName || "Ayaan Export"} • Universal Package Wholesale
              </span>
              <h2 className="text-base sm:text-lg font-display font-extrabold uppercase tracking-tight text-foreground truncate mt-0.5">
                {product.name}
              </h2>
            </div>
            <div className="shrink-0 text-right">
              {(() => {
                const displayPrice = applicableUnitPrice ?? getDefaultEligibleMoqUnitPrice(product) ?? getLowestValidCustomerUnitPrice(product);
                return displayPrice !== null && displayPrice > 0 ? (
                  <>
                    <div className="text-lg sm:text-xl font-display font-extrabold text-foreground tabular-nums flex items-baseline justify-end gap-1">
                      <span>${displayPrice.toFixed(2)}</span>
                      <span className="text-xs font-sans font-normal text-muted-foreground">/ pc</span>
                    </div>
                    <div className="flex items-center justify-end gap-1.5 mt-0.5">
                      <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[9.5px] font-sans font-bold uppercase tracking-wider bg-primary/10 text-primary border border-primary/20">
                        {applicableTierLabel}
                      </span>
                      <span className="text-[10.5px] font-sans font-semibold text-muted-foreground">
                        MOQ: {moq} pcs
                      </span>
                    </div>
                  </>
                ) : (
                  <>
                    <div className="text-sm sm:text-base font-sans font-bold text-muted-foreground">
                      Price on Request
                    </div>
                    <span className="text-[10.5px] font-sans font-semibold text-muted-foreground block">
                      MOQ: {moq} pcs
                    </span>
                  </>
                );
              })()}
            </div>
          </div>

          {/* Modal Body */}
          <div className="p-4 sm:p-5 max-h-[calc(85vh-120px)] overflow-y-auto">
            <div className="flex flex-col md:flex-row gap-5">
              
              {/* ═══ LEFT: Media Experience (Gallery) ═══ */}
              <div className="md:w-[44%] shrink-0">
                <ProductGallery
                  images={product.images && product.images.length > 0 ? product.images : ["/placeholder.jpg"]}
                  productName={product.name}
                  productSlug={product.slug}
                  product={product}
                  videoUrl={product.videoUrl || (product as any).video_url}
                  youtubeVideoId={(product as any).youtubeVideoId}
                  youtubeEmbedUrl={(product as any).youtubeEmbedUrl}
                  facebookVideoUrl={(product as any).facebookVideoUrl || (product as any).facebook_video_url}
                  facebookEmbedUrl={(product as any).facebookEmbedUrl || (product as any).facebook_embed_url}
                  videoEmbedUrl={(product as any).videoEmbedUrl || (product as any).video_embed_url}
                  variant="modal"
                  overlayContent={
                    <>
                      <ProductPromotionBadges product={product} variant="modal" />
                      <ProductBrandLogoOverlay
                        brandName={brandName}
                        brandLogo={brandLogo}
                        brandData={(product as any)?.brand_data}
                        size="modal"
                        className="top-2.5 right-2.5"
                      />
                    </>
                  }
                />
              </div>

              {/* ═══ RIGHT: Information + Quantity Controls ═══ */}
              <div className="md:w-[56%] flex flex-col justify-between gap-4">
                
                {/* Product Information Module */}
                <div>
                  <h3 className="text-[11px] font-sans font-semibold uppercase tracking-wider text-muted-foreground mb-2">
                    Product Specifications
                  </h3>
                  <div className="grid grid-cols-2 gap-x-4 gap-y-2 p-3 bg-secondary/30 rounded-xl border border-border/50 text-xs font-sans">
                    <InfoItem label="Brand" value={brandName || "—"} />
                    <InfoItem label="SKU" value={product.sku || "—"} />
                    <InfoItem
                      label="Design Type"
                      value={
                        (product.designType || "").toUpperCase() === "MASTER COPY"
                          ? "MASTER COPY"
                          : "ORIGINAL"
                      }
                    />
                    <InfoItem
                      label="Available Stock"
                      value={
                        isSoldOut
                          ? "Sold Out"
                          : isPreorder
                          ? "Pre-Order"
                          : completePackageStock > 0
                          ? `${completePackageStock.toLocaleString()} PCS`
                          : "Out of Stock"
                      }
                    />
                    <InfoItem label="MOQ" value={`${moq} pcs`} />
                  </div>
                </div>

                {/* Pre-order Delivery Date Information */}
                {isPreorder && (
                  <div className="p-2.5 rounded-xl bg-indigo-50/80 dark:bg-indigo-950/40 border border-indigo-200 dark:border-indigo-800/60 text-xs text-foreground flex items-center gap-2">
                    <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[9px] font-sans font-semibold uppercase tracking-wider bg-indigo-600 text-white leading-none shrink-0">
                      PRE-ORDER
                    </span>
                    <span>
                      {estimatedDelivery ? (
                        <>Expected delivery: <strong className="text-indigo-700 dark:text-indigo-300 font-semibold">{new Date(estimatedDelivery).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}</strong></>
                      ) : (
                        "Pre-Order item. Delivery timeframe will be confirmed upon order."
                      )}
                    </span>
                  </div>
                )}

                {/* Sold Out Banner */}
                {isSoldOut && (
                  <div className="p-2.5 rounded-xl bg-slate-100 dark:bg-slate-800/80 border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200 text-xs font-semibold flex items-center gap-2">
                    <AlertCircle size={15} className="shrink-0 text-slate-600 dark:text-slate-400" />
                    <span>This product is marked as Sold Out and cannot be purchased.</span>
                  </div>
                )}

                {/* ═══ ORDER QUANTITY (PCS) ═══ */}
                <div className="space-y-3 pt-1">
                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <label className="text-[11px] font-sans font-semibold uppercase tracking-wider text-muted-foreground block">
                        Order Quantity
                      </label>
                      <span className="text-[11px] font-bold text-foreground tabular-nums">
                        <span className="text-primary">{totalQuantity.toLocaleString()} PCS</span>
                      </span>
                    </div>

                    <div className="flex items-center gap-3">
                      <div className="inline-flex items-center border border-border rounded-xl h-11 bg-card shadow-2xs">
                        <button
                          type="button"
                          onClick={decreasePackages}
                          disabled={!canDecreasePackages}
                          className="w-10 sm:w-11 h-full flex items-center justify-center hover:bg-secondary rounded-l-xl transition-colors disabled:opacity-30 disabled:hover:bg-transparent disabled:cursor-not-allowed cursor-pointer"
                          aria-label="Decrease quantity"
                        >
                          <Minus size={15} strokeWidth={2} />
                        </button>
                        <input
                          id="quick-view-quantity-input"
                          type="number"
                          min={maxAllowedPackages > 0 ? minPackages * packageSize : 0}
                          step={packageSize}
                          max={isPreorder ? undefined : maxAllowedQuantity}
                          value={quantityInput}
                          onChange={handleQuantityInputChange}
                          onBlur={handleQuantityInputBlur}
                          disabled={isSoldOut || maxAllowedPackages <= 0}
                          className="w-20 sm:w-24 px-2 text-center text-sm sm:text-base font-bold tabular-nums font-sans border-x border-border/50 bg-transparent text-foreground focus:outline-hidden focus:ring-1 focus:ring-primary/40 [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none disabled:opacity-40 disabled:cursor-not-allowed"
                          aria-label="Order Quantity in Pieces"
                        />
                        <button
                          type="button"
                          onClick={increasePackages}
                          disabled={!canIncreasePackages}
                          className="w-10 sm:w-11 h-full flex items-center justify-center hover:bg-secondary rounded-r-xl transition-colors disabled:opacity-30 disabled:hover:bg-transparent disabled:cursor-not-allowed cursor-pointer"
                          aria-label="Increase quantity"
                        >
                          <Plus size={15} strokeWidth={2} />
                        </button>
                      </div>
                      <span className="text-xs sm:text-sm font-semibold text-muted-foreground font-sans">
                        PCS ({packageCount} {packageCount === 1 ? "pkg" : "pkgs"})
                      </span>
                    </div>

                    <p className="text-[11px] text-muted-foreground mt-1.5 font-sans">
                      <strong className="text-foreground">{totalQuantity.toLocaleString()} pcs</strong> · MOQ: {moq.toLocaleString()} pcs · {
                        isSoldOut
                          ? "Sold Out"
                          : isPreorder
                          ? "Pre-Order"
                          : `Available: ${completePackageStock.toLocaleString()} pcs`
                      }
                      {existingCartQty > 0 && (
                        <span className="text-primary font-semibold ml-1.5">
                          · In Cart: {existingCartQty.toLocaleString()} pcs
                          {!isPreorder && remainingStock < completePackageStock && (
                            <span className="text-muted-foreground font-normal">
                              {" "}
                              ({remainingStock.toLocaleString()} pcs remaining)
                            </span>
                          )}
                        </span>
                      )}
                    </p>

                    {/* Real-time Commercial Tier & Subtotal Summary */}
                    {applicableUnitPrice !== null && applicableUnitPrice > 0 && (
                      <div className="mt-2.5 p-3 rounded-xl bg-secondary/40 border border-border/70 flex items-center justify-between gap-3 text-xs font-sans">
                        <div className="space-y-0.5">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="font-bold text-foreground">
                              ${applicableUnitPrice.toFixed(2)} USD
                            </span>
                            <span className="text-muted-foreground">/ pc</span>
                            <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[9.5px] font-bold uppercase tracking-wider bg-primary/15 text-primary border border-primary/25">
                              {applicableTierLabel}
                            </span>
                          </div>
                          <p className="text-[10.5px] text-muted-foreground">
                            {applicableTierLabel === "Full Stock Tier"
                              ? "Complete inventory volume rate applied"
                              : applicableTierLabel === "Bulk Tier"
                              ? "Wholesale bulk volume tier applied"
                              : "Standard wholesale MOQ tier applied"}
                          </p>
                        </div>
                        <div className="text-right shrink-0">
                          <span className="text-[10px] font-sans font-semibold uppercase tracking-wider text-muted-foreground block">
                            Calculated Subtotal
                          </span>
                          <span className="text-sm sm:text-base font-extrabold font-mono text-foreground tabular-nums">
                            ${applicableLineTotal.toFixed(2)} USD
                          </span>
                        </div>
                      </div>
                    )}
                  </div>

                  {stockError && (
                    <div className="p-2.5 rounded-xl bg-destructive/10 border border-destructive/20 text-destructive text-xs font-semibold flex items-center gap-2 animate-in fade-in">
                      <AlertCircle size={15} className="shrink-0" />
                      <span>{stockError}</span>
                    </div>
                  )}

                  {/* Actions: Add/Update Cart & RFQ */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <button
                      type="button"
                      id="quick-add-to-cart-button"
                      onClick={handleAddToCartOrUpdate}
                      disabled={
                        isSoldOut ||
                        isSubmitting ||
                        !(applicableUnitPrice !== null && applicableUnitPrice > 0) ||
                        addedSuccess ||
                        (!isPreorder && maxAllowedPackages <= 0) ||
                        packageCount <= 0 ||
                        (!isPreorder && totalQuantity > remainingStock)
                      }
                      className={`w-full h-11 sm:h-12 rounded-xl text-xs sm:text-sm font-sans font-semibold uppercase tracking-wider flex items-center justify-center gap-2 transition-all shadow-xs cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                        addedSuccess
                          ? "bg-emerald-600 text-white cursor-default"
                          : isSoldOut || (!isPreorder && maxAllowedPackages <= 0)
                          ? "bg-secondary text-muted-foreground cursor-not-allowed border border-border"
                          : "bg-primary text-primary-foreground hover:bg-primary/90 active:scale-[0.99]"
                      }`}
                    >
                      {isSoldOut ? (
                        <span>Sold Out</span>
                      ) : addedSuccess ? (
                        <>
                          <Check size={16} strokeWidth={2.5} />
                          <span>{isCartUpdate ? "Updated" : "Added to Cart"}</span>
                        </>
                      ) : !(applicableUnitPrice !== null && applicableUnitPrice > 0) ? (
                        <span>Quote Only</span>
                      ) : isSubmitting ? (
                        <span>{isCartUpdate ? "Updating..." : "Adding..."}</span>
                      ) : !isPreorder && maxAllowedPackages <= 0 ? (
                        <span>Out of Stock</span>
                      ) : (
                        <>
                          <ShoppingCart size={16} strokeWidth={2} />
                          <span>{isCartUpdate ? "Update Cart" : "Add to Cart"}</span>
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={handleAddToRfq}
                      disabled={addedRfqSuccess}
                      className={`w-full h-11 sm:h-12 rounded-xl text-xs sm:text-sm font-sans font-semibold uppercase tracking-wider flex items-center justify-center gap-2 transition-all shadow-xs border cursor-pointer ${
                        addedRfqSuccess
                          ? "bg-emerald-600 text-white border-emerald-600 cursor-default"
                          : "bg-card text-foreground border-border hover:bg-secondary/70 active:scale-[0.99]"
                      }`}
                    >
                      {addedRfqSuccess ? (
                        <>
                          <Check size={16} strokeWidth={2.5} />
                          <span>Added to RFQ</span>
                        </>
                      ) : (
                        <>
                          <FileText size={16} strokeWidth={2} className="text-amber-500" />
                          <span>Add to RFQ</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Modal Footer */}
          <div className="px-5 sm:px-6 py-2.5 sm:py-3 bg-secondary/30 border-t border-border/50 flex items-center justify-center">
            <Link
              href={`/products/${product.slug}`}
              onClick={closeProductModal}
              className="inline-flex items-center justify-center gap-1.5 py-1 px-3 text-xs font-sans font-medium text-muted-foreground hover:text-foreground transition-colors"
            >
              <span>View Full Product Specifications &amp; Pricing Tiers</span>
              <span aria-hidden="true">→</span>
            </Link>
          </div>
        </div>
      </div>
    </>
  );
}

function InfoItem({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-[10px] text-muted-foreground uppercase tracking-wider font-sans font-medium">
        {label}
      </dt>
      <dd className="text-xs sm:text-sm font-sans font-semibold text-foreground mt-0.5 truncate" title={value}>
        {value}
      </dd>
    </div>
  );
}
