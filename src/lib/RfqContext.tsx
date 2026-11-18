"use client";

import React, { createContext, useContext, useState, useEffect } from "react";
import { RfqItem, B2BProductInput, RfqReferenceImage } from "@/types/b2b";
import { Product } from "@/types";
import { mockStore } from "@/lib/mock-data/mock-store";

interface RfqContextType {
  rfqItems: RfqItem[];
  addToRfq: (
    product: Product | B2BProductInput,
    quantity: number,
    options?: {
      color?: string;
      size?: string;
      assortedSizesNotes?: string;
      assortedColorsNotes?: string;
      buyerNotes?: string;
      targetPrice?: number;
      initialReferenceImages?: RfqReferenceImage[];
    }
  ) => void;
  removeFromRfq: (itemId: string) => void;
  updateRfqItemQuantity: (itemId: string, quantity: number) => void;
  updateRfqItemNotes: (itemId: string, notes: string) => void;
  updateRfqItemImage: (itemId: string, customImage: string | null) => void;
  addRfqItemReferenceImages: (itemId: string, images: RfqReferenceImage[]) => void;
  removeRfqItemReferenceImage: (itemId: string, index: number) => void;
  replaceRfqItemReferenceImage: (itemId: string, index: number, image: RfqReferenceImage) => void;
  setRfqItemReferenceImages: (itemId: string, images: RfqReferenceImage[]) => void;
  restoreRfqItems: (items: RfqItem[]) => void;
  clearRfq: () => void;
  totalRfqCount: number;
}

const RfqContext = createContext<RfqContextType | undefined>(undefined);

const RFQ_CART_STORAGE = "ayaan_b2b_rfq_cart";

export function RfqProvider({ children }: { children: React.ReactNode }) {
  const [rfqItems, setRfqItems] = useState<RfqItem[]>([]);
  const [isInitialized, setIsInitialized] = useState(false);

  // Load from localStorage on mount and synchronize with canonical product record
  useEffect(() => {
    try {
      const saved = localStorage.getItem(RFQ_CART_STORAGE);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) {
          const synchronized = parsed.map((item: RfqItem) => {
            const canonical = item.productId ? mockStore.getProductByIdOrSlug(item.productId) : null;
            if (canonical) {
              return {
                ...item,
                productName: canonical.name || item.productName,
                productSlug: canonical.slug || item.productSlug,
              };
            }
            return item;
          });
          setRfqItems(synchronized);
        }
      }
    } catch {
      // Ignore
    }
    setIsInitialized(true);
  }, []);

  // Sync to localStorage
  useEffect(() => {
    if (!isInitialized) return;
    try {
      localStorage.setItem(RFQ_CART_STORAGE, JSON.stringify(rfqItems));
    } catch {
      // Ignore
    }
  }, [rfqItems, isInitialized]);

  const addToRfq = (
    product: Product | B2BProductInput,
    quantity: number,
    options?: {
      color?: string;
      size?: string;
      assortedSizesNotes?: string;
      assortedColorsNotes?: string;
      buyerNotes?: string;
      targetPrice?: number;
      initialReferenceImages?: RfqReferenceImage[];
    }
  ) => {
    const images = (product as any).images || [(product as any).image_url || "/placeholder.jpg"];
    const moq = (product as any).moq || 50;
    const initialQty = Math.max(quantity, moq);

    const canonical = product.id ? mockStore.getProductByIdOrSlug(product.id) : null;
    const resolvedName = canonical?.name || product.name;
    const resolvedSlug = canonical?.slug || product.slug;

    const initialRefImages = options?.initialReferenceImages || [];
    // For custom garments with reference images, don't set a fake catalog image
    const isCustomGarment = typeof product.id === "string" && product.id.startsWith("custom_");
    const catalogImgRaw = images[0];
    const catalogImg = isCustomGarment
      ? (catalogImgRaw && catalogImgRaw !== "/placeholder.jpg" ? catalogImgRaw : "")
      : (catalogImgRaw || "/placeholder.jpg");

    const newItem: RfqItem = {
      id: `item_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
      productId: product.id || `prod_${Date.now()}`,
      productName: resolvedName,
      productSlug: resolvedSlug,
      brand: product.brand || "Ayaan",
      sku: product.sku || `SKU-${Date.now().toString(36).toUpperCase()}`,
      image: initialRefImages[0]?.url || catalogImg,
      catalogImage: catalogImg,
      catalog_image: catalogImg,
      referenceImages: initialRefImages,
      reference_images: initialRefImages,
      hasCustomImages: initialRefImages.length > 0,
      originalImage: catalogImg,
      category: (product as any).categoryName || (product as any).categoryId,
      audience: (product as any).audience,
      selectedColor: options?.color || (product as any).colorName || "Standard",
      selectedSize: options?.size || "Assorted",
      assortedSizesNotes: options?.assortedSizesNotes,
      assortedColorsNotes: options?.assortedColorsNotes,
      quantity: initialQty,
      moq: moq,
      unitPrice: (product as any).wholesalePrice || (product as any).price || 0,
      targetPrice: options?.targetPrice,
      buyerNotes: options?.buyerNotes,
    };

    setRfqItems((prev) => {
      // Check if same product with same options exists
      const existingIdx = prev.findIndex(
        (item) =>
          item.productId === product.id &&
          item.selectedColor === newItem.selectedColor &&
          item.selectedSize === newItem.selectedSize
      );

      if (existingIdx > -1) {
        const updated = [...prev];
        updated[existingIdx].quantity += quantity;
        return updated;
      }
      return [newItem, ...prev];
    });
  };

  const removeFromRfq = (itemId: string) => {
    setRfqItems((prev) => prev.filter((item) => item.id !== itemId));
  };

  const updateRfqItemQuantity = (itemId: string, quantity: number) => {
    setRfqItems((prev) =>
      prev.map((item) => (item.id === itemId ? { ...item, quantity } : item))
    );
  };

  const updateRfqItemNotes = (itemId: string, notes: string) => {
    setRfqItems((prev) =>
      prev.map((item) => (item.id === itemId ? { ...item, buyerNotes: notes } : item))
    );
  };

  const addRfqItemReferenceImages = (itemId: string, newImages: RfqReferenceImage[]) => {
    setRfqItems((prev) =>
      prev.map((item) => {
        if (item.id !== itemId) return item;
        const existing = item.referenceImages || [];
        const merged = [...existing, ...newImages].slice(0, 8); // Bounded to max 8 reference images
        return {
          ...item,
          referenceImages: merged,
          reference_images: merged,
          hasCustomImages: merged.length > 0,
          customImage: merged[0]?.url,
          image: merged[0]?.url || item.catalogImage || item.originalImage || item.image,
        };
      })
    );
  };

  const removeRfqItemReferenceImage = (itemId: string, index: number) => {
    setRfqItems((prev) =>
      prev.map((item) => {
        if (item.id !== itemId) return item;
        const existing = item.referenceImages || [];
        const filtered = existing.filter((_, idx) => idx !== index);
        return {
          ...item,
          referenceImages: filtered,
          reference_images: filtered,
          hasCustomImages: filtered.length > 0,
          customImage: filtered[0]?.url,
          image: filtered[0]?.url || item.catalogImage || item.originalImage || item.image,
        };
      })
    );
  };

  const replaceRfqItemReferenceImage = (itemId: string, index: number, image: RfqReferenceImage) => {
    setRfqItems((prev) =>
      prev.map((item) => {
        if (item.id !== itemId) return item;
        const existing = [...(item.referenceImages || [])];
        if (index >= 0 && index < existing.length) {
          existing[index] = image;
        } else {
          existing.push(image);
        }
        return {
          ...item,
          referenceImages: existing,
          reference_images: existing,
          hasCustomImages: existing.length > 0,
          customImage: existing[0]?.url,
          image: existing[0]?.url || item.catalogImage || item.originalImage || item.image,
        };
      })
    );
  };

  const setRfqItemReferenceImages = (itemId: string, images: RfqReferenceImage[]) => {
    setRfqItems((prev) =>
      prev.map((item) => {
        if (item.id !== itemId) return item;
        const bounded = images.slice(0, 8);
        return {
          ...item,
          referenceImages: bounded,
          reference_images: bounded,
          hasCustomImages: bounded.length > 0,
          customImage: bounded[0]?.url,
          image: bounded[0]?.url || item.catalogImage || item.originalImage || item.image,
        };
      })
    );
  };

  const updateRfqItemImage = (itemId: string, customImage: string | null) => {
    setRfqItems((prev) =>
      prev.map((item) => {
        if (item.id !== itemId) return item;
        const original = item.catalogImage || item.originalImage || item.image;
        if (customImage === null) {
          return {
            ...item,
            customImage: undefined,
            referenceImages: [],
            reference_images: [],
            hasCustomImages: false,
            image: original,
          };
        }
        const refObj: RfqReferenceImage = {
          id: `img_${Date.now()}`,
          url: customImage,
          filename: customImage.split("/").pop() || "reference_image",
          displayOrder: 0,
        };
        return {
          ...item,
          originalImage: original,
          customImage: customImage,
          referenceImages: [refObj],
          reference_images: [refObj],
          hasCustomImages: true,
          image: customImage,
        };
      })
    );
  };

  const restoreRfqItems = (items: RfqItem[]) => {
    setRfqItems(items);
  };

  const clearRfq = () => {
    setRfqItems([]);
  };

  // Prompt 7: Semantic RFQ count represents distinct items in the RFQ inquiry cart (not piece sum 1550)
  const totalRfqCount = rfqItems.length;

  return (
    <RfqContext.Provider
      value={{
        rfqItems,
        addToRfq,
        removeFromRfq,
        updateRfqItemQuantity,
        updateRfqItemNotes,
        updateRfqItemImage,
        addRfqItemReferenceImages,
        removeRfqItemReferenceImage,
        replaceRfqItemReferenceImage,
        setRfqItemReferenceImages,
        restoreRfqItems,
        clearRfq,
        totalRfqCount,
      }}
    >
      {children}
    </RfqContext.Provider>
  );
}

export function useRfq() {
  const context = useContext(RfqContext);
  if (!context) {
    throw new Error("useRfq must be used within an RfqProvider");
  }
  return context;
}
