"use client";

import { useState, useEffect, useMemo, useCallback, useRef } from "react";
import { useRouter, usePathname } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, Save, Globe, AlertCircle, CheckCircle2, ChevronDown, ChevronUp, Check, Eye, EyeOff } from "lucide-react";
import { B2BProductInput, B2BProductVariant, SupplierModel } from "@/types/b2b";
import { ShippingPackageProfile, PackageAllocation } from "@/types";
import { brandService } from "@/services/brand.service";
import { categoryService } from "@/services/category.service";
import { generateProductSku, createProduct, updateProduct, checkIdentifierUniqueness } from "@/lib/services/products";
import { validateShippingPackageProfiles } from "@/lib/services/shipping-package";
import { productDraftService } from "@/lib/services/product-draft.service";
import AdminAuthModal from "@/components/admin/auth/AdminAuthModal";
import { ApiError } from "@/services/api-client";
import { adminRoute, isAdminRoutePath } from "@/config/site-urls";
import { useAdminAuth } from "@/lib/AdminAuthContext";
import { useSiteSettings } from "@/lib/SiteSettingsContext";
import { shippingService } from "@/services/shipping.service";
import { notify } from "@/lib/flash-toast";
import { normalizeImageUrl, isValidImageUrl } from "@/lib/media";
import { generateDeterministicProductSeo } from "@/lib/seo";
import { sortBrandsAlphabetically } from "@/lib/brand-sort";
import { adminInventoryService, type Warehouse } from "@/services/admin/inventory.service";

import ProductBasicInfoSection from "./ProductBasicInfoSection";
import ProductBasicSpecificationsSection from "./ProductBasicSpecificationsSection";
import ProductImagesSection from "./ProductImagesSection";
import ProductPricingSection from "./ProductPricingSection";
import ProductPackageBreakdownSection, { DEFAULT_PACKAGE_ASSORTMENT_MESSAGE } from "./ProductPackageBreakdownSection";
import ProductShippingSection from "./ProductShippingSection";
import ProductShippingPricingSection from "./ProductShippingPricingSection";
import ProductSeoSection from "./ProductSeoSection";
import { ProductShippingCountryRate } from "@/types";
import {
  parseExplicitShippingRate,
  parsePositiveShippingRate,
} from "@/lib/shipping-calculator";
import {
  buildProductDescriptionTemplate,
  syncProductDescription,
  regenerateProductDescriptionTemplate,
  formatTemplateQuantity,
  isProductDescriptionTemplate,
  ProductDescriptionTemplateData,
} from "@/lib/product-description-template";

function normalizeFormShippingProfiles(
  raw: unknown,
  fallbackMoq: number
): ShippingPackageProfile[] {
  if (!Array.isArray(raw) || raw.length === 0) return [];
  return raw.map((p: any, idx: number) => ({
    ...p,
    package_quantity: Number(p?.package_quantity || (idx === 0 ? fallbackMoq : 0) || 0),
    quantity_max:
      p?.quantity_max !== undefined && p?.quantity_max !== null && String(p.quantity_max) !== ""
        ? Number(p.quantity_max)
        : null,
    carton_count:
      p?.carton_count !== undefined && p?.carton_count !== null && String(p.carton_count) !== ""
        ? Number(p.carton_count)
        : undefined,
    carton_length:
      p?.carton_length !== undefined && p?.carton_length !== null && String(p.carton_length) !== ""
        ? Number(p.carton_length)
        : undefined,
    carton_width:
      p?.carton_width !== undefined && p?.carton_width !== null && String(p.carton_width) !== ""
        ? Number(p.carton_width)
        : undefined,
    carton_height:
      p?.carton_height !== undefined && p?.carton_height !== null && String(p.carton_height) !== ""
        ? Number(p.carton_height)
        : undefined,
    dimension_unit: (p?.dimension_unit || "cm") as "cm" | "in" | "m",
    gross_weight:
      p?.gross_weight !== undefined && p?.gross_weight !== null && String(p.gross_weight) !== ""
        ? Number(p.gross_weight)
        : undefined,
    net_weight:
      p?.net_weight !== undefined && p?.net_weight !== null && String(p.net_weight) !== ""
        ? Number(p.net_weight)
        : undefined,
    weight_unit: (p?.weight_unit || "kg") as "kg" | "lbs" | "g",
    is_active: p?.is_active !== false,
  }));
}

interface ProductFormProps {
  initialData?: Partial<B2BProductInput>;
  mode: "create" | "edit";
  isDuplicate?: boolean;
  resumeDraft?: boolean;
  backHref?: string;
  onSubmit: (data: B2BProductInput) => Promise<B2BProductInput | null | void>;
}

export default function ProductForm({
  initialData,
  mode,
  isDuplicate = false,
  resumeDraft = false,
  backHref: propBackHref,
  onSubmit,
}: ProductFormProps) {
  const router = useRouter();
  const pathname = usePathname();
  const isEdit = mode === "edit";

  const { can, isSuperAdmin } = useAdminAuth();
  const { settings: siteSettings } = useSiteSettings();
  const globalPkgDefaults = siteSettings?.packaging_defaults || siteSettings?.shipping?.packaging_defaults;
  const defaultLen = Number(globalPkgDefaults?.default_carton_length_cm ?? siteSettings?.shipping?.default_carton_length_cm ?? 60);
  const defaultWid = Number(globalPkgDefaults?.default_carton_width_cm ?? siteSettings?.shipping?.default_carton_width_cm ?? 40);
  const defaultHgt = Number(globalPkgDefaults?.default_carton_height_cm ?? siteSettings?.shipping?.default_carton_height_cm ?? 30);
  const defaultDimUnit = ((globalPkgDefaults?.default_carton_dimension_unit ?? siteSettings?.shipping?.default_carton_dimension_unit ?? "cm") as "cm" | "in");
  const canPublish = isSuperAdmin || can("product.publish");
  const canSaveDraft = isSuperAdmin || can("product.save_draft");
  const canEdit = isSuperAdmin || can("product.edit");
  const canCreate = isSuperAdmin || can("product.create");
  const canCreateCategory = isSuperAdmin || can("category.create");
  const canCreateBrand = isSuperAdmin || can("brand.create");
  const canAdjustInventory = isSuperAdmin || can("inventory.adjust");

  // Navigation back link context
  const isUnderAdminPath = isAdminRoutePath(pathname);
  const backHref = propBackHref || (isUnderAdminPath ? adminRoute("/products") : "/products");

  // Reference Data State
  const [brands, setBrands] = useState<Array<{ id: string; name: string; logo_url?: string }>>([]);
  const [categories, setCategories] = useState<Array<{ id: string; name: string }>>([]);

  // Form State (Product ID is strictly manually entered; never auto-generated or copied when duplicating)
  const [productId, setProductId] = useState(
    isEdit && !isDuplicate ? (initialData?.productId || (initialData as any)?.product_id || "") : ""
  );
  const [productIdStatus, setProductIdStatus] = useState<"idle" | "checking" | "available" | "duplicate" | "invalid">("idle");
  const latestPidCheckRef = useRef(0);
  const productIdTouchedRef = useRef(false);
  const [name, setName] = useState(initialData?.name || "");
  const [slug, setSlug] = useState(initialData?.slug || "");
  const [slugManuallyEdited, setSlugManuallyEdited] = useState(Boolean(initialData?.slug));
  const [slugNotice, setSlugNotice] = useState<string | null>(null);
  const [suggestedSlug, setSuggestedSlug] = useState<string | null>(null);
  const [sku, setSku] = useState(initialData?.sku || "");
  const [skuManuallyEdited, setSkuManuallyEdited] = useState(Boolean(initialData?.sku));
  const [skuNotice, setSkuNotice] = useState<string | null>(null);
  const [suggestedSku, setSuggestedSku] = useState<string | null>(null);
  const [isHiddenFromStorefront, setIsHiddenFromStorefront] = useState<boolean>(
    Boolean(initialData?.isHiddenFromStorefront || (initialData as any)?.is_hidden_from_storefront)
  );
  const [brand, setBrand] = useState(initialData?.brand || "");
  const [brandId, setBrandId] = useState<string | number | undefined>(initialData?.brand_id);
  const [brandLogo, setBrandLogo] = useState<string | undefined>(initialData?.brandLogo);
  const [supplierName, setSupplierName] = useState<string>(
    initialData?.supplierName ||
    initialData?.supplier_name ||
    (typeof initialData?.supplier === 'string' ? initialData.supplier : initialData?.supplier?.name) ||
    ""
  );
  const [supplierId, setSupplierId] = useState<string | number | undefined>(
    initialData?.supplierId || (initialData as any)?.supplier_id
  );
  const [selectedSupplier, setSelectedSupplier] = useState<SupplierModel | null>(
    (initialData?.supplier as SupplierModel) || null
  );
  const [categoryId, setCategoryId] = useState(initialData?.categoryId || "");
  const [categoryName, setCategoryName] = useState(initialData?.categoryName || "");
  const [audience, setAudience] = useState<"MEN" | "WOMEN" | "BOYS" | "GIRLS" | "UNISEX" | "">(
    (initialData?.audience as any) || ""
  );
  const [designType, setDesignType] = useState<"ORIGINAL" | "MASTER COPY" | "">(() => {
    if (!initialData?.designType && !initialData?.productType) return "";
    const raw = (initialData?.designType || initialData?.productType || "").toUpperCase();
    return raw === "MASTER COPY" || raw === "REPLICA" || raw === "MC" ? "MASTER COPY" : "ORIGINAL";
  });
  const [material, setMaterial] = useState(initialData?.material || "");
  const [sizeDescription, setSizeDescription] = useState<string>(
    () => initialData?.sizeDescription || (initialData as any)?.size_description || ""
  );
  const [colourDescription, setColourDescription] = useState<string>(
    () => initialData?.colourDescription || (initialData as any)?.colour_description || ""
  );
  const [packageAssortmentVisible, setPackageAssortmentVisible] = useState<boolean>(() => {
    if (initialData?.packageAssortmentVisible !== undefined) return Boolean(initialData.packageAssortmentVisible);
    if ((initialData as any)?.package_assortment_visible !== undefined) return Boolean((initialData as any).package_assortment_visible);
    return true;
  });
  const [packageAssortmentMessage, setPackageAssortmentMessage] = useState<string>(() => {
    const raw = initialData?.packageAssortmentMessage ?? (initialData as any)?.package_assortment_message;
    return typeof raw === "string" && raw.trim() !== "" ? raw.trim() : DEFAULT_PACKAGE_ASSORTMENT_MESSAGE;
  });
  const [description, setDescription] = useState<string>(() => {
    if (initialData?.description !== undefined && initialData?.description !== null && initialData?.description !== "") {
      return initialData.description;
    }
    if (!isEdit) {
      const initStock = initialData?.stock !== undefined ? Number(initialData.stock) : undefined;
      return buildProductDescriptionTemplate({
        item: initialData?.name,
        brand: initialData?.brand,
        fabric: initialData?.material,
        colors: initialData?.colourDescription || initialData?.colors,
        sizes: initialData?.sizeDescription || initialData?.sizes,
        quantity: initStock !== undefined && initStock > 0 ? initStock : undefined,
      });
    }
    return "";
  });

  const [isDescriptionManuallyEdited, setIsDescriptionManuallyEdited] = useState<boolean>(() => {
    if (isEdit) return true;
    if (initialData?.description && initialData.description.trim() !== "") {
      return !isProductDescriptionTemplate(initialData.description);
    }
    return false;
  });

  // Media
  const [images, setImages] = useState<string[]>(() => {
    return (initialData?.images || [])
      .map((u) => normalizeImageUrl(u))
      .filter((u) => isValidImageUrl(u));
  });
  const [videoUrl, setVideoUrl] = useState<string>(initialData?.videoUrl || (initialData as any)?.video_url || "");

  // Pricing
  const [wholesalePrice, setWholesalePrice] = useState<number | undefined>(
    initialData?.wholesalePrice !== undefined ? Number(initialData.wholesalePrice) : undefined
  );
  const [bulkPricingEnabled, setBulkPricingEnabled] = useState<boolean>(() => {
    if (initialData?.bulkPricingEnabled !== undefined) return Boolean(initialData.bulkPricingEnabled);
    if ((initialData as any)?.bulk_pricing_enabled !== undefined) return Boolean((initialData as any).bulk_pricing_enabled);
    if (initialData?.bulkThreshold !== undefined && initialData?.bulkThreshold !== null && Number(initialData.bulkThreshold) > 0 &&
        initialData?.bulkPrice !== undefined && initialData?.bulkPrice !== null && Number(initialData.bulkPrice) > 0) {
      return true;
    }
    // Existing products without configured bulk pricing keep disabled (false)
    if (isEdit) return false;
    // New products have Bulk Pricing ENABLED by default (true)
    return true;
  });
  const [bulkThreshold, setBulkThreshold] = useState<number | undefined>(
    initialData?.bulkThreshold !== undefined ? Number(initialData.bulkThreshold) : undefined
  );
  const [bulkPrice, setBulkPrice] = useState<number | undefined>(
    initialData?.bulkPrice !== undefined ? Number(initialData.bulkPrice) : undefined
  );
  const [fullStockPrice, setFullStockPrice] = useState<number | undefined>(
    initialData?.fullStockPrice ?? (initialData as any)?.full_stock_price ?? undefined
  );
  const [costPrice, setCostPrice] = useState<number | undefined>(
    (initialData as any)?.costPrice !== undefined ? Number((initialData as any).costPrice) :
    (initialData as any)?.cost_price !== undefined ? Number((initialData as any).cost_price) : undefined
  );
  const purchasePriceUpdated = isEdit
    ? ((initialData as any)?.purchasePriceUpdated ?? (costPrice !== undefined && costPrice > 0))
    : (costPrice !== undefined && costPrice > 0);

  // Promotion with Independent Scheduling
  const [isNew, setIsNew] = useState(Boolean(initialData?.isNew));
  const [newUntil, setNewUntil] = useState<string | null>(
    (initialData as any)?.newUntil || (initialData as any)?.new_until || null
  );
  const [isHot, setIsHot] = useState(Boolean(initialData?.isHot));
  const [hotUntil, setHotUntil] = useState<string | null>(
    (initialData as any)?.hotUntil || (initialData as any)?.hot_until || null
  );
  const [isFeatured, setIsFeatured] = useState(
    Boolean((initialData as any)?.isFeaturedConfigured ?? (initialData as any)?.is_featured ?? initialData?.isFeatured)
  );
  const featuredModifiedRef = useRef<boolean>(false);
  const [featuredUntil, setFeaturedUntil] = useState<string | null>(
    (initialData as any)?.featuredUntil || (initialData as any)?.featured_until || null
  );
  const [isPreorder, setIsPreorder] = useState(Boolean(initialData?.isPreorder || (initialData as any)?.is_preorder));
  const [isSoldOut, setIsSoldOut] = useState(Boolean(initialData?.isSoldOut || (initialData as any)?.is_sold_out));
  const [estimatedDeliveryDate, setEstimatedDeliveryDate] = useState<string | null>(
    (initialData as any)?.estimatedDeliveryDate || (initialData as any)?.estimated_delivery_date || null
  );

  // Variants & Stock
  const [colors, setColors] = useState<string[]>(
    initialData?.colors && Array.isArray(initialData.colors) ? initialData.colors : []
  );
  const [sizes, setSizes] = useState<string[]>(
    initialData?.sizes && Array.isArray(initialData.sizes) ? initialData.sizes : []
  );
  const [stock, setStock] = useState<number | undefined>(
    initialData?.stock !== undefined ? Number(initialData.stock) : undefined
  );
  const [onHandStockState, setOnHandStockState] = useState<number | undefined>(
    initialData?.onHandStock ?? (initialData as any)?.on_hand_stock
  );
  const [availableStockState, setAvailableStockState] = useState<number | undefined>(
    initialData?.availableStock ?? (initialData as any)?.available_stock ?? initialData?.stock
  );
  const [customMoq, setCustomMoq] = useState<number | undefined>(() => {
    return initialData?.moq && initialData.moq > 0 ? initialData.moq : undefined;
  });

  useEffect(() => {
    if (initialData) {
      if (initialData.stock !== undefined) setStock(Number(initialData.stock));
      setOnHandStockState(initialData.onHandStock ?? (initialData as any)?.on_hand_stock);
      setAvailableStockState(initialData.availableStock ?? (initialData as any)?.available_stock ?? initialData.stock);
    }
  }, [initialData]);

  // Authoritative Form Variants
  const currentVariants: B2BProductVariant[] = useMemo(() => {
    if (initialData?.variants && initialData.variants.length > 0) {
      return initialData.variants;
    }
    const vars: B2BProductVariant[] = [];
    const totalVars = colors.length * sizes.length;
    const effectiveStock = stock !== undefined ? stock : 0;
    const stockPerVar = totalVars > 0 ? Math.floor(effectiveStock / totalVars) : effectiveStock;
    colors.forEach((c) => {
      sizes.forEach((s) => {
        vars.push({
          title: `${c} / ${s}`,
          color: c,
          size: s,
          wholesalePrice: wholesalePrice || 0,
          stock: stockPerVar,
          isActive: true,
        });
      });
    });
    return vars;
  }, [initialData?.variants, colors, sizes, stock, wholesalePrice]);

  // Authoritative Universal Package Assortment
  const [packageAllocations, setPackageAllocations] = useState<PackageAllocation[]>(() => {
    const raw = initialData?.packageAllocations || (initialData as any)?.package_allocations;
    if (Array.isArray(raw) && raw.length > 0) {
      return raw.map((a: any) => ({
        id: a.id,
        package_name: a.package_name || "Universal Package",
        color: a.color || null,
        size: a.size || null,
        quantity: Number(a.quantity ?? 0),
        product_variant_id: a.product_variant_id ?? null,
      }));
    }
    return [];
  });

  // Minimum Order Quantity (MOQ) — Derived from Package Assortment if configured, else custom MOQ
  const packageTotalUnits = useMemo(() => {
    return packageAllocations.reduce((sum, a) => sum + (Number(a.quantity) || 0), 0);
  }, [packageAllocations]);

  const moq = packageTotalUnits > 0 ? packageTotalUnits : (customMoq ?? 0);

  // Explicit per-piece shipping weight (kg) + Single Shipping & Packaging Logistics Profile
  const [unitWeightKg, setUnitWeightKg] = useState<number | null>(() => {
    const rawKg = initialData?.unitWeightKg ?? (initialData as any)?.unit_weight_kg;
    if (rawKg !== undefined && rawKg !== null && Number(rawKg) > 0) {
      return Number(rawKg);
    }
    const rawGrams = initialData?.weightGrams ?? (initialData as any)?.weight_grams;
    if (rawGrams !== undefined && rawGrams !== null && Number(rawGrams) > 0) {
      return Number((Number(rawGrams) / 1000).toFixed(6));
    }
    return null;
  });
  const shippingProfilesModifiedRef = useRef(false);
  const dimensionsModifiedRef = useRef(false);
  const shippingPricingModifiedRef = useRef(false);

  const [shippingDoorToDoorDefaultUsd, setShippingDoorToDoorDefaultUsd] = useState<number | null>(() =>
    parseExplicitShippingRate(
      initialData?.shippingDoorToDoorDefaultUsd ??
        (initialData as any)?.shipping_door_to_door_default_usd
    )
  );
  const [shippingSeaCargoDefaultUsd, setShippingSeaCargoDefaultUsd] = useState<number | null>(() =>
    parsePositiveShippingRate(
      initialData?.shippingSeaCargoDefaultUsd ??
        (initialData as any)?.shipping_sea_cargo_default_usd
    )
  );
  const [shippingCountryRates, setShippingCountryRates] = useState<ProductShippingCountryRate[]>(() => {
    const raw =
      initialData?.shippingCountryRates ??
      (initialData as any)?.shipping_country_rates ??
      [];
    if (!Array.isArray(raw)) return [];
    return raw.filter(
      (r) =>
        parseExplicitShippingRate(r?.door_to_door_price_usd ?? (r as any)?.doorToDoorPriceUsd) !== null ||
        parsePositiveShippingRate(r?.sea_cargo_price_usd ?? (r as any)?.seaCargoPriceUsd) !== null
    );
  });

  const [shippingProfiles, setShippingProfiles] = useState<ShippingPackageProfile[]>(() => {
    const raw = initialData?.shippingPackageProfiles || initialData?.shipping_package_profiles;
    const normalized = normalizeFormShippingProfiles(raw, initialData?.moq || 0);
    if (normalized.length > 0) {
      return normalized;
    }
    return [
      {
        package_quantity: initialData?.moq || 0,
        carton_count: undefined,
        carton_length: isEdit ? undefined : defaultLen,
        carton_width: isEdit ? undefined : defaultWid,
        carton_height: isEdit ? undefined : defaultHgt,
        dimension_unit: defaultDimUnit,
        gross_weight: undefined,
        net_weight: undefined,
        weight_unit: "kg",
        is_active: true,
      },
    ];
  });

  // In create mode, keep newly created product dimensions aligned with latest live Admin packaging defaults
  // until the administrator explicitly overrides them or is editing an existing product.
  useEffect(() => {
    if (isEdit || dimensionsModifiedRef.current) return;
    let active = true;
    shippingService.getSettings().then((s) => {
      if (!active || dimensionsModifiedRef.current) return;
      const len = Number(s.default_carton_length_cm ?? s.packaging_defaults?.default_carton_length_cm ?? 60);
      const wid = Number(s.default_carton_width_cm ?? s.packaging_defaults?.default_carton_width_cm ?? 40);
      const hgt = Number(s.default_carton_height_cm ?? s.packaging_defaults?.default_carton_height_cm ?? 30);
      const unit = (s.default_carton_dimension_unit ?? s.packaging_defaults?.default_carton_dimension_unit ?? "cm") as "cm" | "in";
      if (len > 0 && wid > 0 && hgt > 0) {
        setShippingProfiles((prev) => {
          const cur = prev[0] || { package_quantity: moq > 0 ? moq : 0, weight_unit: "kg", is_active: true };
          return [
            {
              ...cur,
              carton_length: len,
              carton_width: wid,
              carton_height: hgt,
              dimension_unit: unit,
            },
          ];
        });
      }
    }).catch(() => {});
    return () => {
      active = false;
    };
  }, [isEdit]);

  const handleShippingProfilesChange = (next: ShippingPackageProfile[]) => {
    shippingProfilesModifiedRef.current = true;
    const prev0 = shippingProfiles[0];
    const next0 = next[0];
    if (
      prev0 &&
      next0 &&
      (prev0.carton_length !== next0.carton_length ||
        prev0.carton_width !== next0.carton_width ||
        prev0.carton_height !== next0.carton_height ||
        prev0.dimension_unit !== next0.dimension_unit)
    ) {
      dimensionsModifiedRef.current = true;
    }
    setShippingProfiles(next);
    setFailingPackagingProfileNumber(null);
    setErrors((prev) => {
      const copy = { ...prev };
      Object.keys(copy).forEach((k) => {
        if (k.startsWith("packaging_profiles.")) {
          delete copy[k];
        }
      });
      delete copy.carton_count;
      delete copy.carton_length;
      delete copy.carton_width;
      delete copy.carton_height;
      delete copy.shipping_weight;
      delete copy.unit_weight_kg;
      delete copy.net_weight;
      delete copy.gross_weight;
      delete copy.packaging_profiles;
      return copy;
    });
  };

  // Handler for package allocation updates (keeps MOQ & Shipping in sync while preserving additional profiles)
  const handlePackageAllocationsChange = (next: PackageAllocation[]) => {
    setPackageAllocations(next);
    const sum = next.reduce((acc, a) => acc + (Number(a.quantity) || 0), 0);
    if (sum > 0 && bulkPricingEnabled && bulkThreshold && bulkThreshold <= sum) {
      setBulkThreshold(sum + 50);
    }
    setShippingProfiles((prev) => {
      if (prev.length === 0) {
        return [
          {
            carton_count: undefined,
            carton_length: isEdit ? undefined : 60,
            carton_width: isEdit ? undefined : 40,
            carton_height: isEdit ? undefined : 30,
            dimension_unit: "cm",
            gross_weight: undefined,
            net_weight: undefined,
            weight_unit: "kg",
            is_active: true,
            package_quantity: sum > 0 ? sum : 0,
          },
        ];
      }
      return prev.map((profileItem, idx) =>
        idx === 0
          ? {
              ...profileItem,
              package_quantity: sum > 0 ? sum : profileItem.package_quantity || 0,
            }
          : profileItem
      );
    });
  };

  // SEO
  const [seoTitle, setSeoTitle] = useState(
    initialData?.seoTitle || (initialData as any)?.seo_title || ""
  );
  const [seoDescription, setSeoDescription] = useState(
    initialData?.seoDescription || (initialData as any)?.seo_description || ""
  );
  const [keywords, setKeywords] = useState<string[]>(() => {
    const raw = initialData?.keywords || (initialData as any)?.seo_keywords || (initialData as any)?.seoKeywords;
    if (Array.isArray(raw)) {
      return raw.map(String);
    }
    if (typeof raw === "string" && raw.trim()) {
      try {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) return parsed.map(String);
      } catch {
        return raw.split(",").map((s: string) => s.trim()).filter(Boolean);
      }
    }
    return [];
  });
  const seoTitleManuallyEditedRef = useRef(Boolean(initialData?.seoTitle || (initialData as any)?.seo_title));
  const seoDescriptionManuallyEditedRef = useRef(Boolean(initialData?.seoDescription || (initialData as any)?.seo_description));
  const hasUserEditedKeywordsRef = useRef(Boolean(
    (initialData?.keywords && initialData.keywords.length > 0) ||
    ((initialData as any)?.seo_keywords && (initialData as any).seo_keywords.length > 0)
  ));
  const hasUserEditedDescriptionRef = useRef(isDescriptionManuallyEdited);
  const isDescriptionManuallyEditedRef = useRef<boolean>(isDescriptionManuallyEdited);
  useEffect(() => {
    isDescriptionManuallyEditedRef.current = isDescriptionManuallyEdited;
    hasUserEditedDescriptionRef.current = isDescriptionManuallyEdited;
  }, [isDescriptionManuallyEdited]);

  // Authoritative canonical product inventory quantity (distinct from package carton allocation units or MOQ)
  const authoritativeProductQuantity = useMemo(() => {
    if (isEdit) {
      const candidates = [
        availableStockState,
        stock,
        onHandStockState,
        initialData?.stock,
        (initialData as any)?.availableStock,
        (initialData as any)?.available_stock,
        (initialData as any)?.initialStock,
        (initialData as any)?.initial_stock,
        (initialData as any)?.onHandStock,
        (initialData as any)?.on_hand_stock,
      ];
      for (const c of candidates) {
        if (c !== undefined && c !== null) {
          const n = Number(c);
          if (!isNaN(n) && n > 0) return n;
        }
      }
      return undefined;
    }
    // Create mode: Authoritative stock entered by administrator
    return stock !== undefined && stock !== null && Number(stock) > 0 ? Number(stock) : undefined;
  }, [isEdit, availableStockState, stock, onHandStockState, initialData]);

  const previousTemplateFieldsRef = useRef<ProductDescriptionTemplateData>({
    item: initialData?.name || "",
    brand: initialData?.brand || "",
    materials: initialData?.material || "",
    material: initialData?.material || "",
    colors: initialData?.colourDescription || initialData?.colors || "",
    sizes: initialData?.sizeDescription || initialData?.sizes || "",
    quantity: (initialData?.stock !== undefined && Number(initialData.stock) > 0)
      ? Number(initialData.stock)
      : undefined,
  });
  const previousNameRef = useRef<string>(initialData?.name || "");

  const syncDescriptionWithForm = useCallback(
    (overrides?: Partial<ProductDescriptionTemplateData>) => {
      if (isEdit) return;

      const currentMaterial = overrides?.materials !== undefined
        ? overrides.materials
        : (overrides?.material !== undefined ? overrides.material : material);

      const currentData: ProductDescriptionTemplateData = {
        item: overrides?.item !== undefined ? overrides.item : name,
        brand: overrides?.brand !== undefined ? overrides.brand : brand,
        materials: currentMaterial,
        material: currentMaterial,
        colors: overrides?.colors !== undefined ? overrides.colors : (colourDescription || colors),
        sizes: overrides?.sizes !== undefined ? overrides.sizes : (sizeDescription || sizes),
        quantity: overrides?.quantity !== undefined ? overrides.quantity : authoritativeProductQuantity,
      };

      setDescription((prev) => {
        return syncProductDescription(
          prev,
          currentData,
          isDescriptionManuallyEditedRef.current,
          previousTemplateFieldsRef.current
        );
      });

      previousTemplateFieldsRef.current = { ...currentData };
    },
    [isEdit, name, brand, material, colourDescription, colors, sizeDescription, sizes, authoritativeProductQuantity]
  );

  const handleRegenerateTemplate = useCallback(() => {
    const currentData: ProductDescriptionTemplateData = {
      item: name,
      brand: brand,
      materials: material,
      material: material,
      colors: colourDescription || colors,
      sizes: sizeDescription || sizes,
      quantity: authoritativeProductQuantity,
    };
    const merged = regenerateProductDescriptionTemplate(description, currentData);
    hasUserEditedDescriptionRef.current = false;
    setIsDescriptionManuallyEdited(false);
    setDescription(merged);
    previousTemplateFieldsRef.current = { ...currentData };
  }, [
    description,
    name,
    brand,
    material,
    colourDescription,
    colors,
    sizeDescription,
    sizes,
    authoritativeProductQuantity,
  ]);

  const handleDescriptionChange = useCallback((val: string) => {
    hasUserEditedDescriptionRef.current = true;
    setIsDescriptionManuallyEdited(true);
    setDescription(val);
  }, []);

  // Synchronize all fields from initialData when in edit mode and admin hasn't overridden them
  useEffect(() => {
    if (isEdit && initialData) {
      const savedPid = initialData.productId || (initialData as any)?.product_id;
      if (savedPid && !isDuplicate && !productIdTouchedRef.current) {
        setProductId((current: string) => current || savedPid);
      }
      if (initialData.name) {
        setName((current: string) => current || initialData.name || "");
      }
      if (initialData.slug) {
        setSlug((current: string) => current || initialData.slug || "");
      }
      if (initialData.sku) {
        setSku((current: string) => current || initialData.sku || "");
      }
      if (initialData.brand) {
        setBrand((current: string) => current || initialData.brand || "");
      }
      if (initialData.brand_id) {
        setBrandId((current) => current || initialData.brand_id);
      }
      if (initialData.brandLogo) {
        setBrandLogo((current) => current || initialData.brandLogo);
      }
      if (initialData.categoryId || (initialData as any)?.category_id) {
        setCategoryId((current: string) => current || String(initialData.categoryId || (initialData as any)?.category_id));
      }
      if (initialData.categoryName || (initialData as any)?.category_name) {
        setCategoryName((current: string) => current || String(initialData.categoryName || (initialData as any)?.category_name));
      }
      if (initialData.audience) {
        setAudience((current) => current || (initialData.audience as any));
      }
      if (initialData.designType || (initialData as any)?.design_type) {
        setDesignType((current) => current || (initialData.designType as any) || ((initialData as any)?.design_type as any));
      }
      if (initialData.material) {
        setMaterial((current: string) => current || initialData.material || "");
      }
      if (initialData.sizeDescription || (initialData as any)?.size_description) {
        setSizeDescription((current: string) => current || initialData.sizeDescription || (initialData as any)?.size_description || "");
      }
      if (initialData.colourDescription || (initialData as any)?.colour_description) {
        setColourDescription((current: string) => current || initialData.colourDescription || (initialData as any)?.colour_description || "");
      }
      if (!seoTitleManuallyEditedRef.current && (initialData.seoTitle || (initialData as any)?.seo_title)) {
        setSeoTitle(initialData.seoTitle || (initialData as any)?.seo_title || "");
      }
      if (!seoDescriptionManuallyEditedRef.current && (initialData.seoDescription || (initialData as any)?.seo_description)) {
        setSeoDescription(initialData.seoDescription || (initialData as any)?.seo_description || "");
      }
      if (!hasUserEditedKeywordsRef.current) {
        const raw = initialData.keywords || (initialData as any)?.seo_keywords || (initialData as any)?.seoKeywords;
        if (Array.isArray(raw) && raw.length > 0) {
          setKeywords(raw.map(String));
        }
      }
      if (!hasUserEditedDescriptionRef.current && initialData.description) {
        setDescription(initialData.description);
      }
      if (initialData.wholesalePrice !== undefined) {
        setWholesalePrice((current) => current !== undefined ? current : Number(initialData.wholesalePrice));
      }
      if (initialData.bulkPricingEnabled !== undefined || (initialData as any)?.bulk_pricing_enabled !== undefined) {
        setBulkPricingEnabled((current) => current !== undefined ? current : Boolean(initialData.bulkPricingEnabled ?? (initialData as any)?.bulk_pricing_enabled));
      }
      if (initialData.bulkThreshold !== undefined) {
        setBulkThreshold((current) => current !== undefined ? current : Number(initialData.bulkThreshold));
      }
      if (initialData.bulkPrice !== undefined) {
        setBulkPrice((current) => current !== undefined ? current : Number(initialData.bulkPrice));
      }
      if (initialData.fullStockPrice !== undefined || (initialData as any)?.full_stock_price !== undefined) {
        setFullStockPrice((current) => current !== undefined ? current : Number(initialData.fullStockPrice ?? (initialData as any)?.full_stock_price));
      }
      if (initialData.costPrice !== undefined || (initialData as any)?.cost_price !== undefined) {
        setCostPrice((current) => current !== undefined ? current : Number(initialData.costPrice ?? (initialData as any)?.cost_price));
      }
      const rawAllocs = initialData.packageAllocations || (initialData as any)?.package_allocations;
      if (Array.isArray(rawAllocs) && rawAllocs.length > 0) {
        setPackageAllocations((current) => current.length > 0 ? current : rawAllocs);
      }
      const rawProfiles = initialData.shippingPackageProfiles || (initialData as any)?.shipping_package_profiles;
      if (Array.isArray(rawProfiles) && rawProfiles.length > 0 && !shippingProfilesModifiedRef.current) {
        const normalizedProfiles = normalizeFormShippingProfiles(rawProfiles, Number(initialData.moq || 0));
        setShippingProfiles((current) => current.length > 0 ? current : normalizedProfiles);
      }
      const incomingUnitWeight = initialData.unitWeightKg ?? (initialData as any)?.unit_weight_kg;
      if (incomingUnitWeight !== undefined && incomingUnitWeight !== null && Number(incomingUnitWeight) > 0) {
        setUnitWeightKg((current) => current ?? Number(incomingUnitWeight));
      }
      if (!shippingPricingModifiedRef.current) {
        const incD2d = parseExplicitShippingRate(
          initialData.shippingDoorToDoorDefaultUsd ?? (initialData as any)?.shipping_door_to_door_default_usd
        );
        if (incD2d !== null) {
          setShippingDoorToDoorDefaultUsd((curr) => curr ?? incD2d);
        }
        const incSea = parsePositiveShippingRate(
          initialData.shippingSeaCargoDefaultUsd ?? (initialData as any)?.shipping_sea_cargo_default_usd
        );
        if (incSea !== null) {
          setShippingSeaCargoDefaultUsd((curr) => curr ?? incSea);
        }
        const incRates = initialData.shippingCountryRates ?? (initialData as any)?.shipping_country_rates;
        if (Array.isArray(incRates) && incRates.length > 0) {
          const validRates = incRates.filter(
            (r) =>
              parseExplicitShippingRate(r?.door_to_door_price_usd ?? (r as any)?.doorToDoorPriceUsd) !== null ||
              parsePositiveShippingRate(r?.sea_cargo_price_usd ?? (r as any)?.seaCargoPriceUsd) !== null
          );
          if (validRates.length > 0) {
            setShippingCountryRates((curr) => (curr.length > 0 ? curr : validRates));
          }
        }
      }
      if (!featuredModifiedRef.current) {
        const configuredFeatured = Boolean(
          (initialData as any)?.isFeaturedConfigured ?? (initialData as any)?.is_featured ?? initialData?.isFeatured
        );
        setIsFeatured(configuredFeatured);
        const incFeatUntil = (initialData as any)?.featuredUntil ?? (initialData as any)?.featured_until ?? null;
        if (incFeatUntil) {
          setFeaturedUntil(incFeatUntil);
        }
      }
      const incomingSupplierName = initialData.supplierName ?? initialData.supplier_name ?? (typeof initialData.supplier === 'string' ? initialData.supplier : initialData.supplier?.name);
      if (incomingSupplierName !== undefined) {
        setSupplierName(incomingSupplierName || "");
      }
      if (initialData.supplierId !== undefined || (initialData as any)?.supplier_id !== undefined) {
        setSupplierId(initialData.supplierId ?? (initialData as any)?.supplier_id);
      }
      if (initialData.supplier !== undefined) {
        setSelectedSupplier((initialData.supplier as SupplierModel) || null);
      }
      if (initialData.images && Array.isArray(initialData.images)) {
        const clean = initialData.images.map((u) => normalizeImageUrl(u)).filter((u) => isValidImageUrl(u));
        if (clean.length > 0) {
          setImages(clean);
        }
      }
    }
  }, [initialData, isEdit]);

  // Deterministic SEO Auto-generation in Create mode (acts as initial default, never overwrites manual edits)
  const autoPopulateSeoDefaults = useCallback((
    overrideName?: string,
    overrideBrand?: string,
    overrideCatName?: string,
    overrideAudience?: string,
    overrideMaterial?: string
  ) => {
    if (isEdit) return;
    const currentName = overrideName !== undefined ? overrideName : name;
    if (!currentName || currentName.trim().length < 3) return;

    const currentBrand = overrideBrand !== undefined ? overrideBrand : brand;
    const currentCatName = overrideCatName !== undefined ? overrideCatName : (categoryName || categories.find((c) => String(c.id) === String(categoryId))?.name || "");
    const currentAudience = overrideAudience !== undefined ? overrideAudience : audience;
    const currentMaterial = overrideMaterial !== undefined ? overrideMaterial : material;

    const generated = generateDeterministicProductSeo({
      name: currentName,
      brand: currentBrand,
      categoryName: currentCatName,
      audience: currentAudience,
      designType,
      material: currentMaterial,
      colourDescription,
      sizeDescription,
    });

    if (!seoTitleManuallyEditedRef.current) {
      setSeoTitle(generated.seoTitle);
    }
    if (!seoDescriptionManuallyEditedRef.current) {
      setSeoDescription(generated.seoDescription);
    }
    if (!hasUserEditedKeywordsRef.current) {
      setKeywords(generated.keywords);
    }
  }, [isEdit, name, brand, categoryName, categories, categoryId, audience, designType, material, colourDescription, sizeDescription, setSeoTitle, setSeoDescription, setKeywords]);

  // Publish Status: For a new product, status defaults to "draft" until published. For edit mode, respects initialData
  const [status, setStatus] = useState<"published" | "draft">(
    initialData?.status === "published" ? "published" : "draft"
  );

  // Draft Key & Local Recovery State
  const draftKey = isEdit && initialData?.id ? String(initialData.id) : "new";
  const [draftRestored, setDraftRestored] = useState(false);
  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);
  const [pendingAction, setPendingAction] = useState<"published" | "draft" | null>(null);

  // Persisted Backend Draft ID (tracks draft ID to prevent duplicate product records)
  const [persistedDraftId, setPersistedDraftId] = useState<string | null>(
    isEdit && initialData?.id ? String(initialData.id) : null
  );
  const persistedDraftIdRef = useRef<string | null>(null);
  useEffect(() => {
    persistedDraftIdRef.current = persistedDraftId;
  }, [persistedDraftId]);

  // Autosave Status: "idle" | "saving" | "saved" | "unsaved" | "error"
  const [autosaveStatus, setAutosaveStatus] = useState<"idle" | "saving" | "saved" | "unsaved" | "error">("idle");
  const autosaveStatusRef = useRef<"idle" | "saving" | "saved" | "unsaved" | "error">("idle");
  useEffect(() => {
    autosaveStatusRef.current = autosaveStatus;
  }, [autosaveStatus]);

  const [hasUserEdited, setHasUserEdited] = useState<boolean>(false);
  const hasUserEditedRef = useRef<boolean>(false);
  useEffect(() => {
    hasUserEditedRef.current = hasUserEdited;
  }, [hasUserEdited]);
  const isSavingRef = useRef<boolean>(false);
  const pendingSaveRef = useRef<boolean>(false);
  const isMountedRef = useRef<boolean>(false);
  const persistDraftRef = useRef<((opts?: { isAutosave?: boolean }) => Promise<boolean>) | null>(null);


  // Submission & Validation States
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [shippingValidationErrors, setShippingValidationErrors] = useState<Record<string, string>>({});
  const [failingPackagingProfileNumber, setFailingPackagingProfileNumber] = useState<number | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [generalError, setGeneralError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const successTimerRef = useRef<NodeJS.Timeout | null>(null);

  const showSuccessMessage = useCallback((msg: string) => {
    if (successTimerRef.current) {
      clearTimeout(successTimerRef.current);
    }
    setGeneralError(null);
    setSuccessMessage(msg);
    successTimerRef.current = setTimeout(() => {
      setSuccessMessage(null);
    }, 5000);
  }, []);

  useEffect(() => {
    return () => {
      if (successTimerRef.current) {
        clearTimeout(successTimerRef.current);
      }
    };
  }, []);

  // Snapshot constructor for current form state
  const getCurrentDraftData = useCallback((): Partial<B2BProductInput> => {
    const normalizedProductId = productId.trim();
    return {
      productId: normalizedProductId,
      product_id: normalizedProductId,
      name,
      slug,
      sku: sku.trim(),
      isHiddenFromStorefront,
      is_hidden_from_storefront: isHiddenFromStorefront,
      brand,
      brand_id: brandId ? String(brandId) : undefined,
      brandLogo,
      categoryId,
      categoryName,
      audience: (audience || undefined) as any,
      designType: (designType || undefined) as any,
      material,
      sizeDescription: sizeDescription.trim() || undefined,
      size_description: sizeDescription.trim() || undefined,
      colourDescription: colourDescription.trim() || undefined,
      colour_description: colourDescription.trim() || undefined,
      packageAssortmentVisible: packageAssortmentVisible,
      package_assortment_visible: packageAssortmentVisible,
      packageAssortmentMessage: packageAssortmentMessage,
      package_assortment_message: packageAssortmentMessage,
      description,
      seoTitle,
      seo_title: seoTitle,
      seoDescription,
      seo_description: seoDescription,
      keywords,
      seo_keywords: keywords,
      images,
      videoUrl,
      supplierName: supplierName.trim() || undefined,
      supplier_name: supplierName.trim() || undefined,
      supplierId: supplierId || undefined,
      supplier_id: supplierId ? Number(supplierId) : undefined,
      supplier: supplierName.trim() || selectedSupplier || undefined,
      wholesalePrice,
      bulkPricingEnabled,
      bulk_pricing_enabled: bulkPricingEnabled,
      bulkThreshold: bulkPricingEnabled ? bulkThreshold : undefined,
      bulkPrice: bulkPricingEnabled ? bulkPrice : undefined,
      fullStockPrice,
      costPrice,
      stock,
      moq,
      colors,
      sizes,
      packageAllocations,
      shippingPackageProfiles: shippingProfiles,
      unitWeightKg,
      shippingDoorToDoorDefaultUsd,
      shippingSeaCargoDefaultUsd,
      shipping_sea_cargo_default_usd: shippingSeaCargoDefaultUsd,
      shippingCountryRates,
      isNew,
      newUntil,
      isHot,
      hotUntil,
      isFeatured,
      featuredUntil,
      isPreorder,
      estimatedDeliveryDate,
      status: "draft",
    };
  }, [
    productId, name, slug, sku, isHiddenFromStorefront, brand, brandId, brandLogo, supplierName, supplierId, selectedSupplier, categoryId, categoryName,
    audience, designType, material, sizeDescription, colourDescription,
    packageAssortmentVisible, packageAssortmentMessage, description, seoTitle, seoDescription,
    keywords, images, videoUrl, wholesalePrice, bulkPricingEnabled, bulkThreshold, bulkPrice,
    fullStockPrice, costPrice, stock, moq, colors, sizes,
    packageAllocations, shippingProfiles, unitWeightKg, shippingDoorToDoorDefaultUsd, shippingSeaCargoDefaultUsd, shippingCountryRates,
    isNew, newUntil, isHot, hotUntil,
    isFeatured, featuredUntil, isPreorder, estimatedDeliveryDate
  ]);

  // Persist draft to backend and local storage safely
  const persistDraftToBackendAndStorage = useCallback(async (opts?: { isAutosave?: boolean }): Promise<boolean> => {
    const data = getCurrentDraftData();
    // 1. Always safely preserve in local storage
    productDraftService.saveDraft(draftKey, data, isEdit ? "edit" : "create");

    // In Edit mode, do NOT perform destructive background autosaves to the backend.
    // Database products must remain authoritative until admin explicitly clicks Save / Publish.
    if (isEdit) {
      setAutosaveStatus("saved");
      return true;
    }

    // 2. Meaningful changes check
    const hasMeaningful = Boolean(
      (data.name && data.name.trim().length > 0) ||
      (data.productId && data.productId.trim().length > 0) ||
      (data.description && data.description.trim().length > 0) ||
      (data.images && data.images.length > 0) ||
      (data.packageAllocations && data.packageAllocations.length > 0) ||
      (data.wholesalePrice && data.wholesalePrice > 0)
    );

    if (!hasMeaningful) {
      setAutosaveStatus("idle");
      return false;
    }

    // 3. Backend persistence requires Product ID
    const normalizedPid = (data.productId || "").trim();
    if (!normalizedPid) {
      setAutosaveStatus("saved");
      return true;
    }

    // 4. Overlapping save guard
    if (isSavingRef.current) {
      pendingSaveRef.current = true;
      return true;
    }

    isSavingRef.current = true;
    setAutosaveStatus("saving");

    try {
      const activeBrand = brands.find((b) => b.name === brand || String(b.id) === String(brandId));
      const activeCat = categories.find((c) => String(c.id) === String(categoryId));
      const generatedSku =
        initialData?.sku ||
        generateProductSku(brand || "AY", activeCat?.name || "APP", name || "PROD");

      const draftPayload: B2BProductInput = {
        ...(data as B2BProductInput),
        id: persistedDraftIdRef.current || (initialData?.id ? String(initialData.id) : `draft_${Date.now()}`),
        productId: normalizedPid,
        product_id: normalizedPid,
        name: data.name?.trim() || "Untitled Draft",
        slug: data.slug?.trim() || `draft-${normalizedPid.toLowerCase()}-${Date.now().toString(36)}`,
        sku: sku.trim() || generatedSku,
        isHiddenFromStorefront: isHiddenFromStorefront,
        is_hidden_from_storefront: isHiddenFromStorefront,
        brand: data.brand || "General",
        categoryId: data.categoryId || (categories.length > 0 ? categories[0].id : "c_tops"),
        categoryName: activeCat?.name || categoryName || "Apparel",
        status: "draft", // Strictly forced to draft!
        wholesalePrice: wholesalePrice !== undefined ? wholesalePrice : undefined,
        standardPrice: wholesalePrice !== undefined ? wholesalePrice : undefined,
        fullStockPrice: fullStockPrice !== undefined ? fullStockPrice : undefined,
        moq: moq || 1,
        colors: colors,
        sizes: sizes,
        stock: isEdit ? (initialData?.stock ?? 0) : ((stock !== undefined && stock >= 0) ? stock : 0),
        initialStock: isEdit ? undefined : ((stock !== undefined && stock >= 0) ? stock : 0),
        initial_stock: isEdit ? undefined : ((stock !== undefined && stock >= 0) ? stock : 0),
        images: images.length > 0 ? images : ["/placeholder.jpg"],
        packageAllocations: colors.length > 0 && sizes.length > 0 ? packageAllocations : [],
        shippingPackageProfiles: shippingProfiles,
        isPreorder: isPreorder,
        is_preorder: isPreorder,
        isSoldOut: isSoldOut,
        is_sold_out: isSoldOut,
        estimatedDeliveryDate: isPreorder ? estimatedDeliveryDate : null,
      };

      if (persistedDraftIdRef.current) {
        await updateProduct(persistedDraftIdRef.current, draftPayload);
      } else {
        const created = await createProduct(draftPayload);
        if (created?.id) {
          persistedDraftIdRef.current = String(created.id);
          setPersistedDraftId(String(created.id));
        }
      }

      setAutosaveStatus("saved");
      isSavingRef.current = false;

      if (pendingSaveRef.current) {
        pendingSaveRef.current = false;
        void persistDraftRef.current?.(opts);
      }
      return true;
    } catch (err) {
      console.warn("Autosave draft notice:", err);
      setAutosaveStatus("error");
      isSavingRef.current = false;
      return false;
    }
  }, [
    getCurrentDraftData, draftKey, isEdit, brands, brand, brandId, categories, categoryId,
    categoryName, initialData, name, wholesalePrice, fullStockPrice,
    moq, colors, sizes, stock, images, packageAllocations, shippingProfiles,
    isPreorder, estimatedDeliveryDate
  ]);

  useEffect(() => {
    persistDraftRef.current = persistDraftToBackendAndStorage;
  }, [persistDraftToBackendAndStorage]);

  // Restore unsaved draft on mount (ONLY when resumeDraft is explicitly requested)
  useEffect(() => {
    if (!resumeDraft) return;

    const saved = productDraftService.getDraft(draftKey);
    if (saved && saved.data) {
      const d = saved.data;
      if (!isDuplicate && d.productId && d.productId.trim()) {
        setProductId(d.productId);
      } else if (!isDuplicate && isEdit && (initialData?.productId || (initialData as any)?.product_id)) {
        setProductId(initialData?.productId || (initialData as any)?.product_id || "");
      }
      if (d.name) setName(d.name);
      if (d.slug) {
        setSlug(d.slug);
        setSlugManuallyEdited(true);
      }
      if (d.sku) {
        setSku(d.sku);
        setSkuManuallyEdited(true);
      }
      if (d.isHiddenFromStorefront !== undefined || (d as any).is_hidden_from_storefront !== undefined) {
        setIsHiddenFromStorefront(Boolean(d.isHiddenFromStorefront || (d as any).is_hidden_from_storefront));
      }
      if (d.brand) setBrand(d.brand);
      if (d.brand_id) setBrandId(d.brand_id);
      if (d.brandLogo) setBrandLogo(d.brandLogo);
      if (d.categoryId) setCategoryId(d.categoryId);
      if (d.categoryName) setCategoryName(d.categoryName);
      if (d.audience) setAudience(d.audience);
      if (d.designType) setDesignType(d.designType);
      if (d.material) setMaterial(d.material);
      if (d.sizeDescription !== undefined || (d as any).size_description !== undefined) {
        setSizeDescription(d.sizeDescription || (d as any).size_description || "");
      }
      if (d.colourDescription !== undefined || (d as any).colour_description !== undefined) {
        setColourDescription(d.colourDescription || (d as any).colour_description || "");
      }
      if (d.packageAssortmentVisible !== undefined || (d as any).package_assortment_visible !== undefined) {
        setPackageAssortmentVisible(Boolean(d.packageAssortmentVisible ?? (d as any).package_assortment_visible));
      }
      if (d.packageAssortmentMessage !== undefined || (d as any).package_assortment_message !== undefined) {
        const raw = d.packageAssortmentMessage ?? (d as any).package_assortment_message;
        setPackageAssortmentMessage(typeof raw === "string" && raw.trim() !== "" ? raw.trim() : DEFAULT_PACKAGE_ASSORTMENT_MESSAGE);
      }
      if (d.description !== undefined) setDescription(d.description || "");
      if (d.seoTitle) setSeoTitle(d.seoTitle);
      if (d.seoDescription) setSeoDescription(d.seoDescription);
      const draftKeywords = Array.isArray(d.keywords) ? d.keywords : (Array.isArray((d as any).seo_keywords) ? (d as any).seo_keywords : null);
      if (draftKeywords && draftKeywords.length > 0) {
        setKeywords(draftKeywords.map(String));
      } else {
        const initRaw = initialData?.keywords || (initialData as any)?.seo_keywords || (initialData as any)?.seoKeywords;
        if (Array.isArray(initRaw) && initRaw.length > 0) {
          setKeywords(initRaw.map(String));
        }
      }
      if (d.images && Array.isArray(d.images)) {
        const clean = d.images
          .map((u: string) => normalizeImageUrl(u))
          .filter((u: string) => isValidImageUrl(u));
        if (clean.length > 0) setImages(clean);
      }
      if (d.videoUrl !== undefined) setVideoUrl(d.videoUrl);
      if (d.wholesalePrice !== undefined) setWholesalePrice(d.wholesalePrice);
      if (d.bulkPricingEnabled !== undefined) setBulkPricingEnabled(Boolean(d.bulkPricingEnabled));
      else if ((d as any).bulk_pricing_enabled !== undefined) setBulkPricingEnabled(Boolean((d as any).bulk_pricing_enabled));
      if (d.bulkThreshold !== undefined) setBulkThreshold(d.bulkThreshold ?? undefined);
      if (d.bulkPrice !== undefined) setBulkPrice(d.bulkPrice ?? undefined);
      if (d.fullStockPrice !== undefined) setFullStockPrice(d.fullStockPrice);
      if ((d as any).costPrice !== undefined) setCostPrice((d as any).costPrice);
      if (d.stock !== undefined) setStock(d.stock);
      if (d.moq !== undefined && d.moq > 0) setCustomMoq(d.moq);
      if (d.colors && d.colors.length > 0) setColors(d.colors);
      if (d.sizes && d.sizes.length > 0) setSizes(d.sizes);
      if (d.packageAllocations && d.packageAllocations.length > 0) {
        setPackageAllocations(d.packageAllocations);
      }
      if (d.shippingPackageProfiles && d.shippingPackageProfiles.length > 0) {
        setShippingProfiles(normalizeFormShippingProfiles(d.shippingPackageProfiles, Number(d.moq || 0)));
      }
      if (d.unitWeightKg !== undefined) setUnitWeightKg(d.unitWeightKg ?? null);
      if ((d as any).shippingDoorToDoorDefaultUsd !== undefined) {
        setShippingDoorToDoorDefaultUsd(parseExplicitShippingRate((d as any).shippingDoorToDoorDefaultUsd));
      }
      if ((d as any).shippingSeaCargoDefaultUsd !== undefined || (d as any).shipping_sea_cargo_default_usd !== undefined) {
        setShippingSeaCargoDefaultUsd(
          parsePositiveShippingRate((d as any).shippingSeaCargoDefaultUsd ?? (d as any).shipping_sea_cargo_default_usd)
        );
      }
      if (Array.isArray((d as any).shippingCountryRates)) {
        setShippingCountryRates((d as any).shippingCountryRates);
      }
      if (d.isNew !== undefined) setIsNew(d.isNew);
      if (d.newUntil !== undefined) setNewUntil(d.newUntil);
      if (d.isHot !== undefined) setIsHot(d.isHot);
      if (d.hotUntil !== undefined) setHotUntil(d.hotUntil);
      if (d.isFeatured !== undefined) {
        setIsFeatured(d.isFeatured);
        featuredModifiedRef.current = true;
      }
      if (d.featuredUntil !== undefined) {
        setFeaturedUntil(d.featuredUntil);
        featuredModifiedRef.current = true;
      }
      if (d.isPreorder !== undefined) setIsPreorder(d.isPreorder);
      if (d.isSoldOut !== undefined) setIsSoldOut(d.isSoldOut);
      if (d.estimatedDeliveryDate !== undefined) setEstimatedDeliveryDate(d.estimatedDeliveryDate);
      if ((d.status === "draft" || d.status === "published") && initialData?.status !== "published") {
        setStatus(d.status);
      }
      setDraftRestored(true);
    }
  }, [draftKey, initialData?.status, isEdit, resumeDraft]);

  // Track when user starts editing form after initial mount
  useEffect(() => {
    if (!isMountedRef.current) {
      isMountedRef.current = true;
      return;
    }
    setHasUserEdited(true);
    setAutosaveStatus("unsaved");
    setSuccessMessage(null);
  }, [
    productId, name, slug, brand, brandId, categoryId, audience, designType,
    material, description, images, videoUrl, wholesalePrice, bulkPricingEnabled, bulkThreshold,
    bulkPrice, fullStockPrice, costPrice, stock, customMoq,
    colors, sizes, packageAllocations, shippingProfiles, shippingDoorToDoorDefaultUsd, shippingSeaCargoDefaultUsd, shippingCountryRates, isNew, isHot,
    isFeatured, isPreorder, isSoldOut, estimatedDeliveryDate
  ]);

  // Debounced auto-save of current draft
  useEffect(() => {
    if (!hasUserEdited) return;

    const timer = setTimeout(() => {
      persistDraftToBackendAndStorage({ isAutosave: true });
    }, 1500);
    return () => clearTimeout(timer);
  }, [
    persistDraftToBackendAndStorage, hasUserEdited,
    productId, name, slug, brand, categoryId, description, images, wholesalePrice,
    bulkPricingEnabled, bulkThreshold, bulkPrice, fullStockPrice, costPrice, stock, customMoq,
    colors, sizes, packageAllocations, shippingProfiles, shippingDoorToDoorDefaultUsd, shippingSeaCargoDefaultUsd, shippingCountryRates, isPreorder, isSoldOut, estimatedDeliveryDate
  ]);

  // Navigation Guard: auto-save draft before user leaves via link clicks
  useEffect(() => {
    const handleDocumentClick = async (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      const anchor = target?.closest("a") as HTMLAnchorElement | null;
      if (!anchor || !anchor.href) return;

      try {
        const targetUrl = new URL(anchor.href, window.location.href);
        if (targetUrl.pathname === window.location.pathname && targetUrl.search === window.location.search) {
          return;
        }
      } catch {
        return;
      }

      if (autosaveStatusRef.current === "unsaved") {
        e.preventDefault();
        e.stopPropagation();

        await persistDraftToBackendAndStorage({ isAutosave: false });
        autosaveStatusRef.current = "saved";
        setHasUserEdited(false);
        window.location.href = anchor.href;
      }
    };

    document.addEventListener("click", handleDocumentClick, true);
    return () => {
      document.removeEventListener("click", handleDocumentClick, true);
    };
  }, [persistDraftToBackendAndStorage]);

  // Immediate synchronous auto-save before page unload or visibility change
  useEffect(() => {
    const handleImmediateSave = () => {
      if (!hasUserEditedRef.current && !isEdit) return;
      productDraftService.saveDraft(draftKey, getCurrentDraftData(), isEdit ? "edit" : "create");
    };

    window.addEventListener("beforeunload", handleImmediateSave);
    window.addEventListener("visibilitychange", handleImmediateSave);
    return () => {
      window.removeEventListener("beforeunload", handleImmediateSave);
      window.removeEventListener("visibilitychange", handleImmediateSave);
    };
  }, [draftKey, getCurrentDraftData, isEdit]);

  // Load Reference Data — do NOT auto-select brand or category
  useEffect(() => {
    async function loadRefs() {
      try {
        const bList = await brandService.getBrands({ all: true, isAdmin: true });
        setBrands(sortBrandsAlphabetically(bList.map((b) => ({ id: String(b.id), name: b.name, logo_url: b.logo_url || b.logo }))));
      } catch {
        // Fallback
      }

      try {
        const cList = await categoryService.getCategories({ all: true });
        setCategories(cList.map((c) => ({ id: String(c.id), name: c.name })));
      } catch {
        // Fallback
      }
    }
    loadRefs();
  }, []);

  // Auto-generate slug and SKU from name (and keep synchronized when edited)
  const handleNameChange = (val: string) => {
    setName(val);
    syncDescriptionWithForm({ item: val });

    const generated = val
      .toLowerCase()
      .trim()
      .replace(/['’]/g, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "");

    if (!isEdit && !slugManuallyEdited) {
      setSlug(generated);
    } else if (isEdit) {
      // In edit mode: automatically regenerate slug from updated name
      setSlug(generated);

      // Inspect editable description and update references to the old product name safely
      const prevName = previousNameRef.current;
      if (prevName && prevName.trim() !== "" && val.trim() !== prevName.trim()) {
        setDescription((prevDesc) => {
          if (prevDesc && prevDesc.includes(prevName)) {
            return prevDesc.split(prevName).join(val);
          }
          return prevDesc;
        });
        previousNameRef.current = val;
      }
    }

    if (!isEdit && !skuManuallyEdited) {
      const activeCat = categories.find((c) => String(c.id) === String(categoryId));
      setSku(generateProductSku(brand || "AY", activeCat?.name || "APP", val || "PROD"));
    }
    if (errors.name) {
      setErrors((prev) => {
        const next = { ...prev };
        delete next.name;
        return next;
      });
    }
  };

  const resolveIdentifiers = useCallback(async (
    candidateSlug?: string,
    candidateSku?: string,
    isManualSlug?: boolean,
    isManualSku?: boolean
  ) => {
    const targetSlug = candidateSlug !== undefined ? candidateSlug.trim().toLowerCase() : slug.trim().toLowerCase();
    const targetSku = candidateSku !== undefined ? candidateSku.trim() : sku.trim();

    if (!targetSlug && !targetSku) return;

    try {
      const checkRes = await checkIdentifierUniqueness({
        slug: targetSlug || undefined,
        sku: targetSku || undefined,
        excludeId: isEdit ? (initialData?.id || initialData?.productId) : undefined,
      });

      // Handle Slug uniqueness
      if (checkRes?.slug && targetSlug) {
        if (!checkRes.slug.is_available) {
          const suggested = checkRes.slug.suggested;
          const manual = isManualSlug !== undefined ? isManualSlug : slugManuallyEdited;
          if (!manual) {
            setSlug(suggested);
            setSuggestedSlug(null);
            setSlugNotice(`Duplicate detected — using ${suggested} instead.`);
          } else {
            setSuggestedSlug(suggested);
            setSlugNotice(`Duplicate detected — using ${suggested} instead.`);
          }
          setErrors((prev) => {
            if (!prev.slug) return prev;
            const next = { ...prev };
            delete next.slug;
            return next;
          });
        } else {
          setSuggestedSlug(null);
          setSlugNotice(null);
        }
      }

      // Handle SKU uniqueness
      if (checkRes?.sku && targetSku) {
        if (!checkRes.sku.is_available) {
          const suggested = checkRes.sku.suggested;
          const manual = isManualSku !== undefined ? isManualSku : skuManuallyEdited;
          if (!manual) {
            setSku(suggested);
            setSuggestedSku(null);
            setSkuNotice(`Duplicate detected — using ${suggested} instead.`);
          } else {
            setSuggestedSku(suggested);
            setSkuNotice(`Duplicate detected — using ${suggested} instead.`);
          }
          setErrors((prev) => {
            if (!prev.sku) return prev;
            const next = { ...prev };
            delete next.sku;
            return next;
          });
        } else {
          setSuggestedSku(null);
          setSkuNotice(null);
        }
      }
    } catch (err) {
      console.warn("Identifier uniqueness check failed:", err);
    }
  }, [slug, sku, isEdit, initialData, slugManuallyEdited, skuManuallyEdited]);

  useEffect(() => {
    if (isEdit) return;
    if (!name || name.trim().length < 3) return;

    const timer = setTimeout(() => {
      resolveIdentifiers();
    }, 450);

    return () => clearTimeout(timer);
  }, [name, categoryId, brand, resolveIdentifiers, isEdit]);

  const handleNameBlur = () => {
    if (!isEdit && name.trim().length >= 3) {
      autoPopulateSeoDefaults(name);
      resolveIdentifiers();
    }
  };

  const handleSlugChange = (val: string) => {
    setSlugManuallyEdited(true);
    setSlug(
      val
        .toLowerCase()
        .replace(/[^a-z0-9-]/g, "")
    );
    if (errors.slug) {
      setErrors((prev) => {
        const next = { ...prev };
        delete next.slug;
        return next;
      });
    }
  };

  const handleSlugBlur = () => {
    if (slug.trim()) {
      resolveIdentifiers(slug, undefined, true, undefined);
    }
  };

  const handleSkuChange = (val: string) => {
    setSkuManuallyEdited(true);
    setSku(val);
    if (errors.sku) {
      setErrors((prev) => {
        const next = { ...prev };
        delete next.sku;
        return next;
      });
    }
  };

  const handleSkuBlur = () => {
    if (sku.trim()) {
      resolveIdentifiers(undefined, sku, undefined, true);
    }
  };

  const handleApplySuggestedSlug = (suggested: string) => {
    setSlug(suggested);
    setSuggestedSlug(null);
    setSlugNotice(`Duplicate detected — using ${suggested} instead.`);
    setErrors((prev) => {
      if (!prev.slug) return prev;
      const next = { ...prev };
      delete next.slug;
      return next;
    });
  };

  const handleApplySuggestedSku = (suggested: string) => {
    setSku(suggested);
    setSuggestedSku(null);
    setSkuNotice(`Duplicate detected — using ${suggested} instead.`);
    setErrors((prev) => {
      if (!prev.sku) return prev;
      const next = { ...prev };
      delete next.sku;
      return next;
    });
  };

  const scrollToElementAndFocus = useCallback((containerId: string, focusId?: string) => {
    if (typeof document === "undefined") return;
    setTimeout(() => {
      const focusEl = focusId ? document.getElementById(focusId) : null;
      const containerEl = document.getElementById(containerId);
      const target = containerEl || focusEl;
      if (target && typeof target.scrollIntoView === "function") {
        target.scrollIntoView({ behavior: "smooth", block: "center" });
      }
      if (focusEl && typeof (focusEl as HTMLElement).focus === "function") {
        (focusEl as HTMLElement).focus({ preventScroll: true });
      }
    }, 40);
  }, []);

  const checkProductIdLive = useCallback(
    async (rawVal: string) => {
      const trimmed = rawVal.trim();
      if (!trimmed) {
        setProductIdStatus("idle");
        return;
      }
      if (trimmed.length > 255) {
        setProductIdStatus("invalid");
        setErrors((prev) => ({
          ...prev,
          productId: "Product ID must not exceed 255 characters.",
          product_id: "Product ID must not exceed 255 characters.",
        }));
        return;
      }
      if (!/^[A-Za-z0-9\-\/]+$/.test(trimmed)) {
        setProductIdStatus("invalid");
        setErrors((prev) => ({
          ...prev,
          productId: "Product ID may only contain letters, numbers, hyphens (-), and slashes (/).",
          product_id: "Product ID may only contain letters, numbers, hyphens (-), and slashes (/).",
        }));
        return;
      }

      const checkToken = ++latestPidCheckRef.current;
      setProductIdStatus("checking");

      try {
        const res = await checkIdentifierUniqueness({
          productId: trimmed,
          excludeId: isEdit && !isDuplicate ? (initialData?.id ?? undefined) : undefined,
        });
        if (latestPidCheckRef.current !== checkToken) return;

        const pidInfo = (res as any)?.product_id;
        if (!pidInfo) {
          setProductIdStatus("idle");
          return;
        }

        if (!pidInfo.is_available) {
          const msg =
            pidInfo.message ||
            "This Product ID is already assigned to another product.";
          setProductIdStatus(pidInfo.valid_format === false ? "invalid" : "duplicate");
          setErrors((prev) => ({
            ...prev,
            productId: msg,
            product_id: msg,
          }));
        } else {
          setProductIdStatus("available");
          setErrors((prev) => {
            if (!prev.productId && !prev.product_id) return prev;
            const next = { ...prev };
            delete next.productId;
            delete next.product_id;
            return next;
          });
        }
      } catch {
        if (latestPidCheckRef.current === checkToken) {
          setProductIdStatus("idle");
        }
      }
    },
    [isEdit, isDuplicate, initialData?.id]
  );

  const handleProductIdChange = (val: string) => {
    productIdTouchedRef.current = true;
    setProductId(val);
    const trimmed = val.trim();
    if (!trimmed) {
      setProductIdStatus("idle");
      setErrors((prev) => {
        if (!prev.productId && !prev.product_id) return prev;
        const next = { ...prev };
        delete next.productId;
        delete next.product_id;
        return next;
      });
      return;
    }
    if (trimmed.length > 255) {
      setProductIdStatus("invalid");
      setErrors((prev) => ({
        ...prev,
        productId: "Product ID must not exceed 255 characters.",
        product_id: "Product ID must not exceed 255 characters.",
      }));
      return;
    }
    if (!/^[A-Za-z0-9\-\/]+$/.test(trimmed)) {
      setProductIdStatus("invalid");
      setErrors((prev) => ({
        ...prev,
        productId: "Product ID may only contain letters, numbers, hyphens (-), and slashes (/).",
        product_id: "Product ID may only contain letters, numbers, hyphens (-), and slashes (/).",
      }));
      return;
    }
    setProductIdStatus("idle");
    setErrors((prev) => {
      if (!prev.productId && !prev.product_id) return prev;
      const next = { ...prev };
      delete next.productId;
      delete next.product_id;
      return next;
    });
  };

  const handleProductIdBlur = () => {
    if (productId.trim()) {
      checkProductIdLive(productId);
    }
  };

  useEffect(() => {
    if (!productIdTouchedRef.current) return;
    const trimmed = productId.trim();
    if (!trimmed || trimmed.length > 255 || !/^[A-Za-z0-9\-\/]+$/.test(trimmed)) {
      return;
    }
    const timer = setTimeout(() => {
      checkProductIdLive(trimmed);
    }, 320);
    return () => clearTimeout(timer);
  }, [productId, checkProductIdLive]);

  const evaluatePackagingProfiles = (
    profilesToCheck: ShippingPackageProfile[],
    modeTarget: "draft" | "published"
  ): {
    pkgErrs: Record<string, string>;
    firstProfileNum: number | null;
    firstFocusId: string | undefined;
    summaryMessage: string | null;
  } => {
    const pkgErrs: Record<string, string> = {};
    let firstProfileNum: number | null = null;
    let firstFocusId: string | undefined;
    let summaryMessage: string | null = null;

    const recordProfileErr = (idx: number, field: string, msg: string, legacyKey?: string, focusId?: string) => {
      const rowNum = idx + 1;
      const key = `packaging_profiles.${idx}.${field}`;
      if (!pkgErrs[key]) pkgErrs[key] = msg;
      if (idx === 0 && legacyKey && !pkgErrs[legacyKey]) {
        pkgErrs[legacyKey] = msg;
      }
      if (firstProfileNum === null) {
        firstProfileNum = rowNum;
        firstFocusId = focusId;
        summaryMessage = `Package profile #${rowNum}: ${msg}`;
      }
    };

    profilesToCheck.forEach((p, idx) => {
      const rowNum = idx + 1;
      const netRaw = p?.net_weight;
      const grossRaw = p?.gross_weight;
      const netVal =
        netRaw !== undefined && netRaw !== null && String(netRaw).trim() !== ""
          ? Number(netRaw)
          : null;
      const grossVal =
        grossRaw !== undefined && grossRaw !== null && String(grossRaw).trim() !== ""
          ? Number(grossRaw)
          : null;

      if (netVal !== null) {
        if (!Number.isFinite(netVal) || netVal <= 0) {
          recordProfileErr(
            idx,
            "net_weight",
            "Net weight must be greater than 0 if provided.",
            "net_weight",
            `packaging-profile-${rowNum}-net-weight`
          );
        } else if (grossVal === null || !Number.isFinite(grossVal) || grossVal <= 0 || netVal > grossVal) {
          const weightMsg = "Gross weight must be greater than or equal to net weight.";
          recordProfileErr(
            idx,
            "net_weight",
            weightMsg,
            "shipping_weight",
            `packaging-profile-${rowNum}-net-weight`
          );
          pkgErrs[`packaging_profiles.${idx}.gross_weight`] = weightMsg;
          pkgErrs[`packaging_profiles.${idx}.shipping_weight`] = weightMsg;
        }
      }

      if (modeTarget === "published") {
        const cartonCountVal = p?.carton_count;
        if (
          cartonCountVal === undefined ||
          cartonCountVal === null ||
          !Number.isInteger(Number(cartonCountVal)) ||
          Number(cartonCountVal) < 1
        ) {
          recordProfileErr(
            idx,
            "carton_count",
            "Carton count is required and must be a positive whole number (>= 1).",
            "carton_count",
            `packaging-profile-${rowNum}-carton-count`
          );
        }
        const lenVal = Number(p?.carton_length ?? 0);
        const widVal = Number(p?.carton_width ?? 0);
        const hgtVal = Number(p?.carton_height ?? 0);
        if (!Number.isFinite(lenVal) || lenVal <= 0) {
          recordProfileErr(
            idx,
            "carton_length",
            "Carton length must be greater than 0.",
            "carton_length",
            `packaging-profile-${rowNum}-length`
          );
        }
        if (!Number.isFinite(widVal) || widVal <= 0) {
          recordProfileErr(
            idx,
            "carton_width",
            "Carton width must be greater than 0.",
            "carton_width",
            `packaging-profile-${rowNum}-width`
          );
        }
        if (!Number.isFinite(hgtVal) || hgtVal <= 0) {
          recordProfileErr(
            idx,
            "carton_height",
            "Carton height must be greater than 0.",
            "carton_height",
            `packaging-profile-${rowNum}-height`
          );
        }
        const hasProfileWt = grossVal !== null && Number.isFinite(grossVal) && grossVal > 0;
        const hasLegacyUnitWt =
          idx === 0 &&
          unitWeightKg !== null &&
          Number.isFinite(Number(unitWeightKg)) &&
          Number(unitWeightKg) > 0;
        if (!hasProfileWt && !hasLegacyUnitWt) {
          recordProfileErr(
            idx,
            "shipping_weight",
            "Gross Weight per Carton (> 0 kg) is required before publishing.",
            "shipping_weight",
            `packaging-profile-${rowNum}-gross-weight`
          );
        }
      }
    });

    if (modeTarget === "published" && profilesToCheck.length > 1) {
      const rangeCheck = validateShippingPackageProfiles(profilesToCheck);
      if (!rangeCheck.valid && rangeCheck.error) {
        pkgErrs.packaging_profiles = rangeCheck.error;
        if (firstProfileNum === null) {
          const match = rangeCheck.error.match(/Profile\s+#(\d+)/i);
          firstProfileNum = match ? Number(match[1]) : 1;
          firstFocusId = `packaging-profile-${firstProfileNum}-qty-min`;
          summaryMessage = rangeCheck.error;
        }
      }
    }

    return { pkgErrs, firstProfileNum, firstFocusId, summaryMessage };
  };

  // Draft validation — permissive: requires unique manual Product ID and validates weights
  const validateDraft = (): boolean => {
    const errs: Record<string, string> = {};

    const normalizedPid = productId.trim();
    if (!normalizedPid) {
      errs.productId = "Product ID is required.";
      errs.product_id = "Product ID is required.";
    } else if (normalizedPid.length > 255) {
      errs.productId = "Product ID must not exceed 255 characters.";
      errs.product_id = "Product ID must not exceed 255 characters.";
    } else if (!/^[A-Za-z0-9\-\/]+$/.test(normalizedPid)) {
      errs.productId = "Product ID may only contain letters, numbers, hyphens (-), and slashes (/).";
      errs.product_id = "Product ID may only contain letters, numbers, hyphens (-), and slashes (/).";
    } else if (productIdStatus === "duplicate") {
      errs.productId = "This Product ID is already assigned to another product.";
      errs.product_id = "This Product ID is already assigned to another product.";
    }

    // Package breakdown is strictly optional. Only validate if rows exist
    if (packageAllocations.length > 0) {
      for (const a of packageAllocations) {
        if (!Number.isInteger(a.quantity) || a.quantity < 0) {
          errs.package_allocations = "Package allocation quantities must be non-negative whole integers.";
          break;
        }
      }
    }

    Object.entries(shippingValidationErrors).forEach(([k, msg]) => {
      if (msg) errs[k] = msg;
    });

    const { pkgErrs, firstProfileNum, firstFocusId, summaryMessage } = evaluatePackagingProfiles(
      shippingProfiles,
      "draft"
    );
    Object.assign(errs, pkgErrs);
    setFailingPackagingProfileNumber(firstProfileNum);

    setErrors(errs);
    if (Object.keys(errs).length > 0) {
      if (errs.productId) {
        setGeneralError(errs.productId);
        scrollToElementAndFocus("section-basic-information", "product-id-input");
      } else if (firstProfileNum !== null && summaryMessage) {
        setGeneralError(summaryMessage);
        scrollToElementAndFocus(`packaging-profile-${firstProfileNum}`, firstFocusId);
      } else {
        setGeneralError("Please review the highlighted fields before saving draft.");
      }
      return false;
    }
    setGeneralError(null);
    return true;
  };

  // Publish validation — strict, enforces all required fields for a live product
  const validatePublish = (): boolean => {
    const errs: Record<string, string> = {};

    const normalizedPid = productId.trim();
    if (!normalizedPid) {
      errs.productId = "Product ID is required.";
      errs.product_id = "Product ID is required.";
    } else if (normalizedPid.length > 255) {
      errs.productId = "Product ID must not exceed 255 characters.";
      errs.product_id = "Product ID must not exceed 255 characters.";
    } else if (!/^[A-Za-z0-9\-\/]+$/.test(normalizedPid)) {
      errs.productId = "Product ID may only contain letters, numbers, hyphens (-), and slashes (/).";
      errs.product_id = "Product ID may only contain letters, numbers, hyphens (-), and slashes (/).";
    } else if (productIdStatus === "duplicate") {
      errs.productId = "This Product ID is already assigned to another product.";
      errs.product_id = "This Product ID is already assigned to another product.";
    }

    if (!name.trim()) errs.name = "Product name is required.";
    else if (name.trim().length < 3) errs.name = "Product name must be at least 3 characters.";

    if (!slug.trim()) errs.slug = "Slug / URL key is required.";

    if (!brand.trim()) errs.brand = "Brand selection is required.";

    if (!categoryId) errs.category = "Category selection is required.";

    if (!audience) errs.audience = "Audience selection is required.";

    if (!designType) errs.designType = "Design Type selection is required.";

    if (wholesalePrice === undefined || wholesalePrice <= 0) {
      errs.wholesalePrice = "Standard unit price must be greater than $0.00.";
      errs.standardPrice = "Standard unit price must be greater than $0.00.";
    }

    // Package breakdown is optional for publishing unless configured
    if (packageAllocations.length > 0) {
      for (const a of packageAllocations) {
        if (!Number.isInteger(a.quantity) || a.quantity < 0) {
          errs.package_allocations = "Package allocation quantities must be non-negative whole integers.";
          break;
        }
      }
    }

    if (moq <= 0) errs.moq = "Minimum order quantity (MOQ) must be greater than 0.";

    const effectiveAvailStock = isEdit
      ? Number(availableStockState ?? initialData?.availableStock ?? (initialData as any)?.available_stock ?? 0)
      : Number(stock ?? availableStockState ?? 0);

    const enforceMoqStock = !isEdit || initialData?.status !== "published" || (initialData?.moq !== undefined && moq > Number(initialData.moq));
    let belowMoqValidationMsg: string | null = null;
    if (moq > 0 && enforceMoqStock && effectiveAvailStock < moq) {
      belowMoqValidationMsg = `Cannot publish this product: available stock (${effectiveAvailStock} pcs) is below the minimum order quantity (${moq} pcs).`;
      errs.stock = belowMoqValidationMsg;
      if (!errs.moq) errs.moq = belowMoqValidationMsg;
    }

    if (bulkPricingEnabled) {
      if (bulkThreshold === undefined || bulkThreshold <= moq) {
        errs.bulkThreshold = `Bulk threshold (${bulkThreshold || 0}) must be strictly greater than MOQ (${moq}).`;
      }

      if (bulkPrice === undefined || bulkPrice <= 0) {
        errs.bulkPrice = "Bulk tier price must be greater than $0.00.";
      }
    }

    if (fullStockPrice === undefined || fullStockPrice === null || fullStockPrice <= 0) {
      errs.fullStockPrice = "Full Stock Price is required and must be greater than $0.00.";
    }

    if (isPreorder && !estimatedDeliveryDate) {
      errs.estimatedDeliveryDate = "Estimated delivery date is required when publishing a Preorder product.";
    }

    if (isPreorder && isSoldOut) {
      errs.is_sold_out = "A product cannot be marked as both Pre-Order and Sold Out. Please choose either Pre-Order or Sold Out.";
    }

    // Mandatory Packaging & Shipping Weight validation across all package profiles
    const { pkgErrs, firstProfileNum, firstFocusId, summaryMessage } = evaluatePackagingProfiles(
      shippingProfiles,
      "published"
    );
    Object.assign(errs, pkgErrs);
    setFailingPackagingProfileNumber(firstProfileNum);

    Object.entries(shippingValidationErrors).forEach(([k, msg]) => {
      if (msg) errs[k] = msg;
    });

    setErrors(errs);
    if (Object.keys(errs).length > 0) {
      if (errs.productId && Object.keys(errs).every((k) => k === "productId" || k === "product_id")) {
        setGeneralError(errs.productId);
        scrollToElementAndFocus("section-basic-information", "product-id-input");
      } else if (firstProfileNum !== null && summaryMessage && !errs.productId && !errs.name && !belowMoqValidationMsg) {
        setGeneralError(summaryMessage);
        scrollToElementAndFocus(`packaging-profile-${firstProfileNum}`, firstFocusId);
      } else {
        setGeneralError(
          belowMoqValidationMsg && Object.keys(errs).every((k) => k === "stock" || k === "moq")
            ? belowMoqValidationMsg
            : belowMoqValidationMsg
            ? `Please review highlighted fields. ${belowMoqValidationMsg}`
            : summaryMessage
            ? `Please review the highlighted fields before publishing. ${summaryMessage}`
            : "Please review the highlighted fields before publishing."
        );
        if (errs.productId) {
          scrollToElementAndFocus("section-basic-information", "product-id-input");
        } else if (firstProfileNum !== null) {
          scrollToElementAndFocus(`packaging-profile-${firstProfileNum}`, firstFocusId);
        }
      }
      return false;
    }
    setGeneralError(null);
    return true;
  };

  const handleSaveWithStatus = async (targetStatus: "published" | "draft") => {
    setGeneralError(null);
    setSuccessMessage(null);
    const isValid = targetStatus === "draft" ? validateDraft() : validatePublish();
    if (!isValid) return;

    setIsSubmitting(true);

    try {
      const activeBrand = brands.find((b) => b.name === brand || String(b.id) === String(brandId));
      const activeCat = categories.find((c) => String(c.id) === String(categoryId));
      const generatedSku =
        initialData?.sku ||
        generateProductSku(brand || "AY", activeCat?.name || "APP", name || "PROD");

      let finalSeoTitle = seoTitle.trim();
      let finalSeoDescription = seoDescription.trim();
      let finalKeywords = keywords;

      if (!isEdit && name.trim().length >= 3) {
        const generated = generateDeterministicProductSeo({
          name: name.trim(),
          brand: brand.trim(),
          categoryName: activeCat?.name || categoryName,
          audience,
          designType,
          material,
          colourDescription,
          sizeDescription,
        });

        if (!finalSeoTitle && !seoTitleManuallyEditedRef.current) {
          finalSeoTitle = generated.seoTitle;
        }
        if (!finalSeoDescription && !seoDescriptionManuallyEditedRef.current) {
          finalSeoDescription = generated.seoDescription;
        }
        if ((!finalKeywords || finalKeywords.length === 0) && !hasUserEditedKeywordsRef.current) {
          finalKeywords = generated.keywords;
        }
      }

      // Generate variant combinations (no variant SKU)
      const variants: B2BProductVariant[] = currentVariants;

      // Pricing Tiers: only construct tiers if wholesale price is set and greater than 0
      const pricingTiers = (wholesalePrice !== undefined && wholesalePrice > 0)
        ? (bulkPricingEnabled && bulkThreshold && bulkPrice ? [
            {
              min_quantity: moq || 1,
              max_quantity: bulkThreshold - 1,
              unit_price: wholesalePrice,
            },
            {
              min_quantity: bulkThreshold,
              max_quantity: null,
              unit_price: bulkPrice,
            },
          ] : [
            {
              min_quantity: moq || 1,
              max_quantity: null,
              unit_price: wholesalePrice,
            },
          ])
        : [];

      const normalizedPid = productId.trim();
      const isDraftTarget = targetStatus === "draft";

      const isRenamed = isEdit && Boolean(initialData?.name) && name.trim() !== "" && name.trim() !== initialData?.name?.trim();
      const autoSlugCandidate = name.trim().toLowerCase().replace(/['’]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

      const fallbackSlug = (!isEdit && !slugManuallyEdited && name.trim()) || isRenamed
        ? autoSlugCandidate
        : "";
      let resolvedSubmitSlug = isRenamed ? (autoSlugCandidate || slug.trim()) : (slug.trim() || fallbackSlug);
      let resolvedSubmitSku = sku.trim() || (!isEdit && !skuManuallyEdited && name.trim() ? generatedSku : (isEdit ? (initialData?.sku || "") : ""));

      if (normalizedPid || ((!isEdit || isRenamed) && (resolvedSubmitSlug || resolvedSubmitSku))) {
        try {
          const preCheck = await checkIdentifierUniqueness({
            productId: normalizedPid || undefined,
            slug: (!isEdit || isRenamed) ? (resolvedSubmitSlug || undefined) : undefined,
            sku: isEdit ? undefined : (resolvedSubmitSku || undefined),
            excludeId: isEdit && !isDuplicate ? (initialData?.id ?? undefined) : undefined,
          });
          if ((preCheck as any)?.product_id && !(preCheck as any).product_id.is_available) {
            const dupMsg =
              (preCheck as any).product_id.message ||
              "This Product ID is already assigned to another product.";
            setProductIdStatus((preCheck as any).product_id.valid_format === false ? "invalid" : "duplicate");
            setErrors((prev) => ({
              ...prev,
              productId: dupMsg,
              product_id: dupMsg,
            }));
            setGeneralError(dupMsg);
            notify.error(dupMsg);
            scrollToElementAndFocus("section-basic-information", "product-id-input");
            return;
          }
          if (preCheck?.slug && !preCheck.slug.is_available) {
            resolvedSubmitSlug = preCheck.slug.suggested;
            setSlug(resolvedSubmitSlug);
            setSlugNotice(`Duplicate detected — using ${resolvedSubmitSlug} instead.`);
            setErrors((prev) => {
              if (!prev.slug) return prev;
              const next = { ...prev };
              delete next.slug;
              return next;
            });
          }
          if (preCheck?.sku && !preCheck.sku.is_available) {
            resolvedSubmitSku = preCheck.sku.suggested;
            setSku(resolvedSubmitSku);
            setSkuNotice(`Duplicate detected — using ${resolvedSubmitSku} instead.`);
            setErrors((prev) => {
              if (!prev.sku) return prev;
              const next = { ...prev };
              delete next.sku;
              return next;
            });
          }
        } catch {
          // Continue to submit, backend validation also enforces atomically
        }
      }

      const payload: B2BProductInput = {
        id: persistedDraftIdRef.current || initialData?.id || `prod_${Date.now()}`,
        productId: normalizedPid,
        product_id: normalizedPid,
        name: name.trim() || (isEdit ? (initialData?.name || "") : (isDraftTarget ? "" : (undefined as any))),
        slug: resolvedSubmitSlug || (isEdit ? (initialData?.slug || undefined) : (undefined as any)),
        slugManuallyEdited: slugManuallyEdited,
        slug_manually_edited: slugManuallyEdited,
        sku: resolvedSubmitSku || (isEdit ? (initialData?.sku || undefined) : (name.trim() ? generatedSku : (undefined as any))),
        isHiddenFromStorefront: isHiddenFromStorefront,
        is_hidden_from_storefront: isHiddenFromStorefront,
        supplierName: supplierName.trim() || null,
        supplier_name: supplierName.trim() || null,
        supplierId: supplierId || undefined,
        supplier_id: supplierId ? Number(supplierId) : null,
        supplier: supplierName.trim() || selectedSupplier || null,
        brand: brand.trim() || (isEdit ? (initialData?.brand || undefined) : (undefined as any)),
        brandLogo: activeBrand?.logo_url || brandLogo || (isEdit ? (initialData?.brandLogo || undefined) : undefined),
        brand_id: activeBrand?.id ? String(activeBrand.id) : (brandId ? String(brandId) : (isEdit ? (initialData?.brand_id ? String(initialData.brand_id) : undefined) : undefined)),
        categoryId: categoryId || (isEdit ? (initialData?.categoryId || (initialData as any)?.category_id || undefined) : undefined),
        categoryName: activeCat?.name || categoryName || (isEdit ? (initialData?.categoryName || (initialData as any)?.category_name || undefined) : (isDraftTarget ? undefined : "Apparel")),
        audience: (audience || (isEdit ? (initialData?.audience || undefined) : (isDraftTarget ? undefined : "UNISEX"))) as any,
        designType: (designType || (isEdit ? (initialData?.designType || undefined) : undefined)) as any,
        productType: designType || (isEdit ? (initialData?.productType || undefined) : undefined),
        description: description.trim() || (isEdit ? (initialData?.description || undefined) : undefined),
        shortDescription: finalSeoDescription || (description ? description.slice(0, 160).trim() : (isEdit ? (initialData?.shortDescription || undefined) : undefined)),
        seoTitle: finalSeoTitle || (isEdit ? (initialData?.seoTitle || (initialData as any)?.seo_title || undefined) : undefined),
        seo_title: finalSeoTitle || (isEdit ? (initialData?.seoTitle || (initialData as any)?.seo_title || undefined) : undefined),
        seoDescription: finalSeoDescription || (isEdit ? (initialData?.seoDescription || (initialData as any)?.seo_description || undefined) : undefined),
        seo_description: finalSeoDescription || (isEdit ? (initialData?.seoDescription || (initialData as any)?.seo_description || undefined) : undefined),
        keywords: finalKeywords && finalKeywords.length > 0 ? finalKeywords : (isEdit ? (initialData?.keywords || (initialData as any)?.seo_keywords || undefined) : undefined),
        seo_keywords: finalKeywords && finalKeywords.length > 0 ? finalKeywords : (isEdit ? (initialData?.keywords || (initialData as any)?.seo_keywords || undefined) : undefined),
        material: material.trim() || (isEdit ? (initialData?.material || undefined) : undefined),
        sizeDescription: sizeDescription.trim() || (isEdit ? (initialData?.sizeDescription || (initialData as any)?.size_description || undefined) : undefined),
        size_description: sizeDescription.trim() || (isEdit ? (initialData?.sizeDescription || (initialData as any)?.size_description || undefined) : undefined),
        colourDescription: colourDescription.trim() || (isEdit ? (initialData?.colourDescription || (initialData as any)?.colour_description || undefined) : undefined),
        colour_description: colourDescription.trim() || (isEdit ? (initialData?.colourDescription || (initialData as any)?.colour_description || undefined) : undefined),
        packageAssortmentVisible: packageAssortmentVisible !== undefined ? packageAssortmentVisible : (isEdit ? (initialData?.packageAssortmentVisible ?? (initialData as any)?.package_assortment_visible ?? true) : true),
        package_assortment_visible: packageAssortmentVisible !== undefined ? packageAssortmentVisible : (isEdit ? (initialData?.packageAssortmentVisible ?? (initialData as any)?.package_assortment_visible ?? true) : true),
        packageAssortmentMessage: (() => {
          const trimmed = packageAssortmentMessage.trim();
          if (trimmed) return trimmed;
          const initialTrimmed = (initialData?.packageAssortmentMessage ?? (initialData as any)?.package_assortment_message)?.trim();
          return initialTrimmed || DEFAULT_PACKAGE_ASSORTMENT_MESSAGE;
        })(),
        package_assortment_message: (() => {
          const trimmed = packageAssortmentMessage.trim();
          if (trimmed) return trimmed;
          const initialTrimmed = (initialData?.packageAssortmentMessage ?? (initialData as any)?.package_assortment_message)?.trim();
          return initialTrimmed || DEFAULT_PACKAGE_ASSORTMENT_MESSAGE;
        })(),
        images: (() => {
          const clean = images.map((u) => normalizeImageUrl(u)).filter((u) => isValidImageUrl(u));
          if (clean.length > 0) return clean;
          if (isEdit && initialData?.images && initialData.images.length > 0) return initialData.images;
          return isDraftTarget ? [] : ["/placeholder.jpg"];
        })(),
        videoUrl: videoUrl.trim() || (isEdit ? (initialData?.videoUrl || (initialData as any)?.video_url || undefined) : undefined),
        video_url: videoUrl.trim() || (isEdit ? (initialData?.videoUrl || (initialData as any)?.video_url || undefined) : undefined),
        wholesalePrice: wholesalePrice !== undefined ? wholesalePrice : (isEdit ? (initialData?.wholesalePrice ?? initialData?.standardPrice ?? undefined) : undefined),
        standardPrice: wholesalePrice !== undefined ? wholesalePrice : (isEdit ? (initialData?.standardPrice ?? initialData?.wholesalePrice ?? undefined) : undefined),
        wholesale_price: wholesalePrice !== undefined ? wholesalePrice : (isEdit ? (initialData?.wholesalePrice ?? initialData?.standardPrice ?? undefined) : undefined),
        standard_price: wholesalePrice !== undefined ? wholesalePrice : (isEdit ? (initialData?.standardPrice ?? initialData?.wholesalePrice ?? undefined) : undefined),
        bulkPricingEnabled: bulkPricingEnabled,
        bulk_pricing_enabled: bulkPricingEnabled,
        bulkThreshold: bulkPricingEnabled && bulkThreshold ? bulkThreshold : (isEdit && !bulkPricingEnabled ? undefined : (isEdit ? initialData?.bulkThreshold : undefined)),
        bulkPrice: bulkPricingEnabled && bulkPrice ? bulkPrice : (isEdit && !bulkPricingEnabled ? undefined : (isEdit ? initialData?.bulkPrice : undefined)),
        bulk_threshold: bulkPricingEnabled && bulkThreshold ? bulkThreshold : null,
        bulk_price: bulkPricingEnabled && bulkPrice ? bulkPrice : null,
        bulk_minimum_quantity: bulkPricingEnabled && bulkThreshold ? bulkThreshold : null,
        bulk_unit_price: bulkPricingEnabled && bulkPrice ? bulkPrice : null,
        fullStockPrice: fullStockPrice !== undefined ? fullStockPrice : (isEdit ? (initialData?.fullStockPrice ?? undefined) : undefined),
        full_stock_price: fullStockPrice !== undefined ? fullStockPrice : (isEdit ? (initialData?.fullStockPrice ?? undefined) : undefined),
        costPrice: costPrice !== undefined ? costPrice : (isEdit ? ((initialData as any)?.costPrice ?? (initialData as any)?.cost_price ?? undefined) : undefined),
        moq: (moq && moq >= 1) ? moq : (isDraftTarget ? (undefined as any) : 1),
        stock: isEdit ? (initialData?.stock ?? 0) : (stock !== undefined && stock >= 0 ? stock : 0),
        initialStock: isEdit ? undefined : (stock !== undefined && stock >= 0 ? stock : 0),
        initial_stock: isEdit ? undefined : (stock !== undefined && stock >= 0 ? stock : 0),
        status: targetStatus,
        isNew: isNew,
        newUntil: isNew ? newUntil : null,
        new_until: isNew ? newUntil : null,
        isHot: isHot,
        hotUntil: isHot ? hotUntil : null,
        hot_until: isHot ? hotUntil : null,
        ...(!isEdit || featuredModifiedRef.current
          ? {
              isFeatured: isFeatured,
              featuredUntil: isFeatured ? featuredUntil : null,
              featured_until: isFeatured ? featuredUntil : null,
            }
          : {}),
        isPreorder: isPreorder,
        is_preorder: isPreorder,
        isSoldOut: isSoldOut,
        is_sold_out: isSoldOut,
        estimatedDeliveryDate: isPreorder ? estimatedDeliveryDate : null,
        estimated_delivery_date: isPreorder ? estimatedDeliveryDate : null,
        colors: colors.length > 0 ? colors : (isEdit && initialData?.colors ? initialData.colors : []),
        sizes: sizes.length > 0 ? sizes : (isEdit && initialData?.sizes ? initialData.sizes : []),
        variants: variants.length > 0 ? variants : (isEdit && initialData?.variants ? initialData.variants : []),
        pricingTiers: pricingTiers.length > 0 ? pricingTiers : (isEdit && initialData?.pricingTiers ? initialData.pricingTiers : []),
        packageAllocations: packageAllocations.length > 0
          ? packageAllocations
          : (isEdit && (initialData?.packageAllocations || (initialData as any)?.package_allocations)
              ? (initialData?.packageAllocations || (initialData as any)?.package_allocations)
              : []),
        package_allocations: packageAllocations.length > 0
          ? packageAllocations
          : (isEdit && (initialData?.packageAllocations || (initialData as any)?.package_allocations)
              ? (initialData?.packageAllocations || (initialData as any)?.package_allocations)
              : []),
        unitWeightKg: unitWeightKg !== null && unitWeightKg > 0 ? unitWeightKg : null,
        unit_weight_kg: unitWeightKg !== null && unitWeightKg > 0 ? unitWeightKg : null,
        shippingDoorToDoorDefaultUsd: parseExplicitShippingRate(shippingDoorToDoorDefaultUsd),
        shipping_door_to_door_default_usd: parseExplicitShippingRate(shippingDoorToDoorDefaultUsd),
        shippingSeaCargoDefaultUsd: parsePositiveShippingRate(shippingSeaCargoDefaultUsd),
        shipping_sea_cargo_default_usd: parsePositiveShippingRate(shippingSeaCargoDefaultUsd),
        shippingCountryRates: shippingCountryRates
          .map((r) => ({
            ...r,
            country_code: String(r.country_code || "").trim().toUpperCase(),
            door_to_door_price_usd: parseExplicitShippingRate(r.door_to_door_price_usd ?? (r as any).doorToDoorPriceUsd),
            sea_cargo_price_usd: parsePositiveShippingRate(r.sea_cargo_price_usd ?? (r as any).seaCargoPriceUsd),
            fob_price_usd: null,
          }))
          .filter((r) => r.door_to_door_price_usd !== null || r.sea_cargo_price_usd !== null),
        shipping_country_rates: shippingCountryRates
          .map((r) => ({
            ...r,
            country_code: String(r.country_code || "").trim().toUpperCase(),
            door_to_door_price_usd: parseExplicitShippingRate(r.door_to_door_price_usd ?? (r as any).doorToDoorPriceUsd),
            sea_cargo_price_usd: parsePositiveShippingRate(r.sea_cargo_price_usd ?? (r as any).seaCargoPriceUsd),
            fob_price_usd: null,
          }))
          .filter((r) => r.door_to_door_price_usd !== null || r.sea_cargo_price_usd !== null),
        shippingPackageProfiles: (() => {
          const valid = shippingProfiles
            .filter(
              (p) =>
                p &&
                (Number(p.gross_weight) > 0 ||
                  (p.net_weight !== undefined && p.net_weight !== null && String(p.net_weight).trim() !== "") ||
                  Number(p.carton_count) > 0 ||
                  (Number(p.carton_length) > 0 && Number(p.carton_width) > 0 && Number(p.carton_height) > 0))
            )
            .map((p) => ({
              ...p,
              package_quantity: Number(p.package_quantity) > 0 ? Number(p.package_quantity) : moq > 0 ? moq : 1,
              net_weight:
                p.net_weight !== undefined && p.net_weight !== null && String(p.net_weight).trim() !== ""
                  ? Number(p.net_weight)
                  : null,
            }));
          if (valid.length > 0) return valid;
          if (shippingProfilesModifiedRef.current) return [];
          if (isEdit && (initialData?.shippingPackageProfiles || (initialData as any)?.shipping_package_profiles)) {
            return initialData?.shippingPackageProfiles || (initialData as any)?.shipping_package_profiles;
          }
          return [];
        })(),
        shipping_package_profiles: (() => {
          const valid = shippingProfiles
            .filter(
              (p) =>
                p &&
                (Number(p.gross_weight) > 0 ||
                  (p.net_weight !== undefined && p.net_weight !== null && String(p.net_weight).trim() !== "") ||
                  Number(p.carton_count) > 0 ||
                  (Number(p.carton_length) > 0 && Number(p.carton_width) > 0 && Number(p.carton_height) > 0))
            )
            .map((p) => ({
              ...p,
              package_quantity: Number(p.package_quantity) > 0 ? Number(p.package_quantity) : moq > 0 ? moq : 1,
              net_weight:
                p.net_weight !== undefined && p.net_weight !== null && String(p.net_weight).trim() !== ""
                  ? Number(p.net_weight)
                  : null,
            }));
          if (valid.length > 0) return valid;
          if (shippingProfilesModifiedRef.current) return [];
          if (isEdit && (initialData?.shippingPackageProfiles || (initialData as any)?.shipping_package_profiles)) {
            return initialData?.shippingPackageProfiles || (initialData as any)?.shipping_package_profiles;
          }
          return [];
        })(),
      };

      const priorStatus = status || initialData?.status;
      const isExisting = isEdit || Boolean(persistedDraftIdRef.current) || Boolean(initialData?.id);
      const wasDraft = priorStatus === "draft";

      let contextualMsg = "Product updated successfully.";
      if (!isExisting) {
        if (targetStatus === "draft") {
          contextualMsg = "Product draft saved successfully.";
        } else {
          contextualMsg = "Product published successfully.";
        }
      } else if (wasDraft) {
        if (targetStatus === "draft") {
          contextualMsg = "Draft updated successfully.";
        } else {
          contextualMsg = "Product published successfully.";
        }
      } else {
        if (targetStatus === "published") {
          contextualMsg = "Product updated successfully.";
        } else {
          contextualMsg = "Product draft saved successfully.";
        }
      }

      const res = await onSubmit(payload);
      if (!res) {
        throw new Error("Product save failed: No response from server.");
      }

      if ((res as any).id) {
        persistedDraftIdRef.current = String((res as any).id);
        setPersistedDraftId(String((res as any).id));
      }

      // Rehydrate local images and supplier from server response
      if (res.images && Array.isArray(res.images)) {
        const clean = res.images.map((u) => normalizeImageUrl(u)).filter((u) => isValidImageUrl(u));
        if (clean.length > 0) {
          setImages(clean);
        }
      }
      const returnedSupplierName = (res as any).supplier_name ?? (res as any).supplierName ?? (typeof (res as any).supplier === 'string' ? (res as any).supplier : (res as any).supplier?.name);
      if (returnedSupplierName !== undefined) {
        setSupplierName(returnedSupplierName || "");
      }
      if ((res as any).supplier_id !== undefined) {
        setSupplierId((res as any).supplier_id);
      }
      if ((res as any).supplier !== undefined) {
        setSelectedSupplier((res as any).supplier);
      }
      if ((res as any).shippingDoorToDoorDefaultUsd !== undefined || (res as any).shipping_door_to_door_default_usd !== undefined) {
        setShippingDoorToDoorDefaultUsd(
          parseExplicitShippingRate((res as any).shippingDoorToDoorDefaultUsd ?? (res as any).shipping_door_to_door_default_usd)
        );
      }
      if ((res as any).shippingSeaCargoDefaultUsd !== undefined || (res as any).shipping_sea_cargo_default_usd !== undefined) {
        setShippingSeaCargoDefaultUsd(
          parsePositiveShippingRate((res as any).shippingSeaCargoDefaultUsd ?? (res as any).shipping_sea_cargo_default_usd)
        );
      }
      const savedCountryRates = (res as any).shippingCountryRates ?? (res as any).shipping_country_rates;
      if (Array.isArray(savedCountryRates)) {
        setShippingCountryRates(savedCountryRates);
      }
      shippingPricingModifiedRef.current = false;
      featuredModifiedRef.current = false;
      
      // On success: clear draft, update status, notify
      productDraftService.clearDraft(draftKey);
      setStatus(targetStatus);
      showSuccessMessage(contextualMsg);
      notify.success(contextualMsg);
      setDraftRestored(false);
      setHasUserEdited(false);
      hasUserEditedRef.current = false;
      setAutosaveStatus("saved");

      if (!isEdit && targetStatus === "published") {
        setTimeout(() => {
          router.push(backHref);
        }, 1200);
      }
    } catch (err: unknown) {
      setSuccessMessage(null);
      setAutosaveStatus("error");

      // 1. Authentication Failure (401)
      const is401 =
        (err instanceof ApiError && err.status === 401) ||
        (err instanceof Error && err.message.toLowerCase().includes("unauthenticated"));

      if (is401) {
        productDraftService.saveDraft(draftKey, getCurrentDraftData(), isEdit ? "edit" : "create");
        setPendingAction(targetStatus);
        setIsAuthModalOpen(true);
        const authMsg = "Authentication required: Your session has expired. All product draft data has been preserved. Please sign in to continue.";
        setGeneralError(authMsg);
        notify.error(authMsg);
        return;
      }

      // 2. Authorization Failure (403)
      const is403 =
        (err instanceof ApiError && err.status === 403) ||
        (err instanceof Error && (err.message.toLowerCase().includes("unauthorized") || err.message.toLowerCase().includes("forbidden")));

      if (is403) {
        const errorMsg =
          (err instanceof ApiError && err.message) ||
          (err instanceof Error && err.message) ||
          "Permission Denied (403): You do not have permission to perform this product operation.";
        setGeneralError(errorMsg);
        notify.error(errorMsg);
        return;
      }

      // 3. Validation Failure (422)
      if (err instanceof ApiError && err.status === 422) {
        let detectedProfileNum: number | null = null;
        let detectedFocusId: string | undefined;
        let hasPidErr = false;
        if (err.errors) {
          const mapped: Record<string, string> = {};
          Object.entries(err.errors).forEach(([k, msgs]) => {
            const msgStr = Array.isArray(msgs) ? msgs.join(" ") : String(msgs);
            mapped[k] = msgStr;
            if (k === "product_id") {
              mapped["productId"] = msgStr;
              hasPidErr = true;
            }
            if (k === "productId") {
              mapped["product_id"] = msgStr;
              hasPidErr = true;
            }
            const pkgMatch = k.match(/^packaging_profiles\.(\d+)\.(.+)$/);
            if (pkgMatch && detectedProfileNum === null) {
              const pIdx = Number(pkgMatch[1]);
              detectedProfileNum = pIdx + 1;
              const fieldName = pkgMatch[2];
              detectedFocusId =
                fieldName === "net_weight"
                  ? `packaging-profile-${detectedProfileNum}-net-weight`
                  : fieldName === "gross_weight" || fieldName === "shipping_weight"
                  ? `packaging-profile-${detectedProfileNum}-gross-weight`
                  : fieldName === "carton_count"
                  ? `packaging-profile-${detectedProfileNum}-carton-count`
                  : `packaging-profile-${detectedProfileNum}-net-weight`;
            }
          });
          setErrors((prev) => ({ ...prev, ...mapped }));
        }
        const valMsg = err.message || "Please check the highlighted product fields.";
        if (detectedProfileNum === null) {
          const msgProfileMatch = valMsg.match(/Package profile\s+#(\d+)/i);
          if (msgProfileMatch) {
            detectedProfileNum = Number(msgProfileMatch[1]);
            detectedFocusId = `packaging-profile-${detectedProfileNum}-net-weight`;
          }
        }
        setFailingPackagingProfileNumber(detectedProfileNum);
        if (hasPidErr) {
          setProductIdStatus("duplicate");
          scrollToElementAndFocus("section-basic-information", "product-id-input");
        } else if (detectedProfileNum !== null) {
          scrollToElementAndFocus(`packaging-profile-${detectedProfileNum}`, detectedFocusId);
        }
        setGeneralError(valMsg);
        notify.error(valMsg);
        return;
      }

      // 4. General / Server Error
      const generalMsg = err instanceof Error ? err.message : "An error occurred while saving the product.";
      setGeneralError(generalMsg);
      notify.error(generalMsg);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleAuthModalSuccess = async () => {
    setIsAuthModalOpen(false);
    setGeneralError(null);
    setSuccessMessage(null);
    if (pendingAction) {
      await handleSaveWithStatus(pendingAction);
    }
  };

  return (
    <div className="space-y-6 max-w-full pb-16">
      {/* Top Sticky Header & Action Toolbar */}
      <div className="sticky top-14 z-30 bg-background/95 backdrop-blur-md py-3.5 border-b border-border/80 flex items-center justify-between gap-4 flex-wrap">
        <div className="flex items-center gap-3">
          <Link
            href={backHref}
            className="p-2 rounded-xl border border-border text-foreground hover:bg-secondary transition-colors"
            aria-label="Back to Products"
          >
            <ArrowLeft size={16} />
          </Link>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-lg font-bold text-foreground tracking-tight uppercase">
                {isEdit ? "Edit Product" : "New Product"}
              </h1>
              <span
                className={`text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full ${
                  status === "published"
                    ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300"
                    : "bg-amber-100 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300"
                }`}
              >
                {status}
              </span>
              {(() => {
                const effAvail = isEdit
                  ? Number(availableStockState ?? initialData?.availableStock ?? (initialData as any)?.available_stock ?? 0)
                  : Number(stock ?? availableStockState ?? 0);
                if (moq > 0 && effAvail < moq) {
                  return (
                    <span
                      id="badge-header-below-moq"
                      className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300 border border-amber-300 dark:border-amber-800/60"
                      title={`Available stock (${effAvail} pcs) is below MOQ (${moq} pcs)`}
                    >
                      BELOW MOQ
                    </span>
                  );
                }
                return null;
              })()}
            </div>
            <p className="text-xs text-muted-foreground mt-0.5">
              {isEdit
                ? `Editing catalog specifications for ${initialData?.name || "product"}`
                : "Create and publish a new item into the wholesale product catalog."}
            </p>
          </div>
        </div>

        {/* Action Buttons & Autosave Status */}
        <div className="flex flex-wrap items-center gap-2 sm:gap-3">
          {hasUserEdited && (
            <div
              id="autosave-status-indicator"
              className="flex items-center gap-1.5 text-xs font-medium"
              aria-live="polite"
            >
              {autosaveStatus === "saving" && (
                <span className="flex items-center gap-1.5 text-muted-foreground animate-pulse">
                  <span className="w-1.5 h-1.5 rounded-full bg-blue-500 animate-ping" />
                  Saving...
                </span>
              )}
              {autosaveStatus === "saved" && (
                <span className="flex items-center gap-1.5 text-emerald-600 dark:text-emerald-400">
                  <Check size={13} className="shrink-0 stroke-[2.5]" />
                  Saved
                </span>
              )}
              {autosaveStatus === "unsaved" && (
                <span className="flex items-center gap-1.5 text-muted-foreground">
                  <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />
                  Unsaved changes
                </span>
              )}
              {autosaveStatus === "error" && (
                <button
                  type="button"
                  id="autosave-retry-btn"
                  onClick={() => persistDraftToBackendAndStorage({ isAutosave: true })}
                  className="flex items-center gap-1.5 text-red-500 hover:text-red-600 underline font-semibold cursor-pointer"
                  title="Autosave failed. Click to retry."
                >
                  <AlertCircle size={13} className="shrink-0" />
                  Save failed (retry)
                </button>
              )}
            </div>
          )}

          <button
            type="button"
            id="toggle-product-catalog-visibility-btn"
            onClick={() => setIsHiddenFromStorefront(!isHiddenFromStorefront)}
            className={`px-3 py-2 rounded-xl text-xs font-bold uppercase tracking-wider border transition-colors flex items-center gap-1.5 cursor-pointer ${
              isHiddenFromStorefront
                ? "bg-amber-100 text-amber-900 border-amber-300 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800"
                : "border-border text-foreground hover:bg-secondary"
            }`}
            title={
              isHiddenFromStorefront
                ? "Product is hidden from customer storefront search and catalog. Click to make visible."
                : "Product is visible on storefront catalog when published. Click to hide product."
            }
          >
            {isHiddenFromStorefront ? (
              <>
                <EyeOff size={13} className="shrink-0 text-amber-700 dark:text-amber-400" />
                <span>PRODUCT HIDDEN FROM CATALOG</span>
              </>
            ) : (
              <>
                <Eye size={13} className="shrink-0 text-muted-foreground" />
                <span>PRODUCT VISIBLE IN CATALOG</span>
              </>
            )}
          </button>

          {(canSaveDraft || (isEdit && canEdit)) && (
            <button
              type="button"
              id="save-draft-btn"
              onClick={() => handleSaveWithStatus("draft")}
              disabled={isSubmitting}
              className="px-4 py-2 rounded-xl text-xs font-bold uppercase tracking-wider border border-border text-foreground hover:bg-secondary transition-colors disabled:opacity-50 flex items-center gap-1.5 cursor-pointer"
            >
              <Save size={13} />
              Save Draft
            </button>
          )}

          {((isEdit && status === "published" && canEdit) || canPublish) && (() => {
            const effAvail = isEdit
              ? Number(availableStockState ?? initialData?.availableStock ?? (initialData as any)?.available_stock ?? 0)
              : Number(stock ?? availableStockState ?? 0);
            const isBlockedByMoq = (!isEdit || status !== "published") && moq > 0 && effAvail < moq;
            const publishTooltip = isBlockedByMoq
              ? `Cannot publish: available stock (${effAvail} pcs) is below MOQ (${moq} pcs).`
              : undefined;

            return (
              <button
                type="button"
                id="publish-product-btn"
                data-below-moq={isBlockedByMoq ? "true" : undefined}
                onClick={() => handleSaveWithStatus("published")}
                disabled={isSubmitting || isBlockedByMoq}
                title={publishTooltip}
                className={`px-4 py-2 rounded-xl text-xs font-bold uppercase tracking-wider transition-opacity flex items-center gap-1.5 shadow-xs ${
                  isBlockedByMoq
                    ? "bg-muted text-muted-foreground border border-border cursor-not-allowed opacity-70"
                    : "bg-foreground text-background hover:opacity-90 disabled:opacity-50 cursor-pointer"
                }`}
              >
                {isSubmitting ? (
                  <span className="w-3.5 h-3.5 border-2 border-background/30 border-t-background rounded-full animate-spin" />
                ) : (
                  <Globe size={13} />
                )}
                <span>
                  {isEdit
                    ? (status === "published" ? "Save Changes" : (isBlockedByMoq ? "Publish Blocked (Below MOQ)" : "Publish Product"))
                    : (isBlockedByMoq ? "Publish Blocked (Below MOQ)" : "Publish Product")}
                </span>
              </button>
            );
          })()}
        </div>
      </div>

      {/* Draft Restored Banner */}
      {draftRestored && (
        <div className="p-3.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900/50 text-xs text-amber-800 dark:text-amber-200 flex items-center justify-between gap-3 animate-in fade-in">
          <div className="flex items-center gap-2">
            <CheckCircle2 size={16} className="shrink-0 text-amber-600 dark:text-amber-400" />
            <span>Unsaved product draft restored from previous session. All entered configurations are ready to continue.</span>
          </div>
          <button
            type="button"
            onClick={() => {
              productDraftService.clearDraft(draftKey);
              setDraftRestored(false);
            }}
            className="px-2.5 py-1 rounded-lg text-[11px] font-semibold border border-amber-400/40 hover:bg-amber-500/20 transition-colors cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* General Notification / Error Banners */}
      {generalError && (
        <div
          id="product-form-error-banner"
          role="alert"
          className="p-3.5 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/50 text-xs text-red-700 dark:text-red-300 flex flex-wrap items-center justify-between gap-2.5"
        >
          <div className="flex items-center gap-2 min-w-0">
            <AlertCircle size={16} className="shrink-0" />
            <span>{generalError}</span>
          </div>
          {failingPackagingProfileNumber !== null && (
            <button
              type="button"
              id="btn-review-failing-package-profile"
              onClick={() =>
                scrollToElementAndFocus(
                  `packaging-profile-${failingPackagingProfileNumber}`,
                  `packaging-profile-${failingPackagingProfileNumber}-net-weight`
                )
              }
              className="px-2.5 py-1 rounded-lg text-[11px] font-bold bg-red-600 text-white hover:bg-red-700 transition-colors cursor-pointer shrink-0"
            >
              Review package profile #{failingPackagingProfileNumber}
            </button>
          )}
        </div>
      )}

      {successMessage && (
        <div className="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900/50 text-xs text-emerald-800 dark:text-emerald-200 flex items-center justify-between gap-3 animate-in fade-in">
          <div className="flex items-center gap-2">
            <CheckCircle2 size={16} className="shrink-0 text-emerald-600 dark:text-emerald-400" />
            <span>{successMessage}</span>
          </div>
          <button
            type="button"
            onClick={() => setSuccessMessage(null)}
            className="px-2.5 py-1 rounded-lg text-[11px] font-semibold border border-emerald-400/40 hover:bg-emerald-500/20 transition-colors cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Below-MOQ Inventory Readiness Warning & Remediation Guidance */}
      {(() => {
        const effectiveAvailStock = isEdit
          ? Number(availableStockState ?? initialData?.availableStock ?? (initialData as any)?.available_stock ?? 0)
          : Number(stock ?? availableStockState ?? 0);
        const isFormBelowMoq = moq > 0 && effectiveAvailStock < moq;
        if (!isFormBelowMoq) return null;

        const isDraftOrNew = !isEdit || status !== "published";
        const stockUrl = initialData?.id
          ? adminRoute(`/products/stock?search=${encodeURIComponent(sku || productId || String(initialData.id))}`)
          : adminRoute("/products/stock");

        return (
          <div
            id="banner-below-moq-readiness"
            role="status"
            className="p-3.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800/60 text-xs text-amber-900 dark:text-amber-200 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
          >
            <div className="flex items-start gap-2.5">
              <AlertCircle size={16} className="shrink-0 text-amber-600 dark:text-amber-400 mt-0.5" />
              <div className="space-y-0.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[9px] font-bold uppercase tracking-wider bg-amber-200/80 text-amber-950 dark:bg-amber-900/80 dark:text-amber-100 border border-amber-400/50">
                    BELOW MOQ
                  </span>
                  <span className="font-semibold">
                    {isDraftOrNew
                      ? `Cannot publish this product: available stock (${effectiveAvailStock.toLocaleString()} pcs) is below the minimum order quantity (${moq.toLocaleString()} pcs).`
                      : `Available stock (${effectiveAvailStock.toLocaleString()} pcs) is below the minimum order quantity (${moq.toLocaleString()} pcs).`}
                  </span>
                </div>
                <p className="text-[11px] text-amber-800/90 dark:text-amber-300/90">
                  {isDraftOrNew
                    ? "Save changes as Draft, increase available inventory to reach MOQ, or update the MOQ before publishing."
                    : "Storefront buyers cannot fulfill MOQ until inventory is replenished or MOQ is lowered."}
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => {
                  const moqEl = document.getElementById("pricing-standard-moq-input");
                  if (moqEl) {
                    moqEl.scrollIntoView({ behavior: "smooth", block: "center" });
                    moqEl.focus();
                  }
                }}
                className="px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border border-amber-400/60 bg-white/80 dark:bg-amber-950/60 hover:bg-amber-100 dark:hover:bg-amber-900/60 transition-colors cursor-pointer"
              >
                Adjust MOQ
              </button>
              {canAdjustInventory && (
                isEdit ? (
                  <Link
                    href={stockUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-2.5 py-1.5 rounded-lg text-[11px] font-semibold bg-amber-600 text-white hover:bg-amber-700 transition-colors"
                  >
                    Adjust Inventory
                  </Link>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      const stockEl = document.getElementById("pricing-full-stock-initial-stock-input");
                      if (stockEl) {
                        stockEl.scrollIntoView({ behavior: "smooth", block: "center" });
                        stockEl.focus();
                      }
                    }}
                    className="px-2.5 py-1.5 rounded-lg text-[11px] font-semibold bg-amber-600 text-white hover:bg-amber-700 transition-colors cursor-pointer"
                  >
                    Set Initial Stock
                  </button>
                )
              )}
            </div>
          </div>
        );
      })()}

      {/* Main Form 2-Column Responsive Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left Column (Main Specs) - 7 cols on desktop */}
        <div className="lg:col-span-7 space-y-6">
          {/* Section 1: Basic Information */}
          <ProductBasicInfoSection
            productId={productId}
            name={name}
            slug={slug}
            sku={sku}
            brand={brand}
            brandId={brandId}
            categoryId={categoryId}
            categoryName={categoryName}
            supplierName={supplierName}
            onSupplierNameChange={(val) => {
              setSupplierName(val);
              setHasUserEdited(true);
              hasUserEditedRef.current = true;
              if (errors.supplier_name || errors.supplierName) {
                setErrors((prev) => {
                  const next = { ...prev };
                  delete next.supplier_name;
                  delete next.supplierName;
                  return next;
                });
              }
            }}
            supplierId={supplierId}
            selectedSupplier={selectedSupplier}
            onSupplierChange={(sId, sup) => {
              setSupplierId(sId ?? undefined);
              setSelectedSupplier(sup);
              if (sup?.name) {
                setSupplierName(sup.name);
              }
            }}
            audience={audience}
            designType={designType}
            material={material}
            sizeDescription={sizeDescription}
            colourDescription={colourDescription}
            description={description}
            brands={brands}
            categories={categories}
            isEdit={isEdit}
            errors={errors}
            canCreateCategory={canCreateCategory}
            canCreateBrand={canCreateBrand}
            slugNotice={slugNotice}
            skuNotice={skuNotice}
            productIdStatus={productIdStatus}
            suggestedSlug={suggestedSlug}
            suggestedSku={suggestedSku}
            onProductIdChange={handleProductIdChange}
            onProductIdBlur={handleProductIdBlur}
            onNameChange={handleNameChange}
            onNameBlur={handleNameBlur}
            onSlugChange={handleSlugChange}
            onSlugBlur={handleSlugBlur}
            onSkuChange={handleSkuChange}
            onSkuBlur={handleSkuBlur}
            onApplySuggestedSlug={handleApplySuggestedSlug}
            onApplySuggestedSku={handleApplySuggestedSku}
            onBrandChange={(bName, bId, bLogo) => {
              setBrand(bName);
              setBrandId(bId);
              setBrandLogo(bLogo);
              syncDescriptionWithForm({ brand: bName });
              if (errors.brand) {
                setErrors((prev) => {
                  const next = { ...prev };
                  delete next.brand;
                  return next;
                });
              }
              if (!isEdit && !skuManuallyEdited && name) {
                const activeCat = categories.find((c) => String(c.id) === String(categoryId));
                setSku(generateProductSku(bName || "AY", activeCat?.name || "APP", name || "PROD"));
              }
              if (!isEdit) {
                autoPopulateSeoDefaults(name, bName);
              }
            }}
            onCategoryChange={(cId, cName) => {
              setCategoryId(cId);
              if (cName) setCategoryName(cName);
              if (errors.category) {
                setErrors((prev) => {
                  const next = { ...prev };
                  delete next.category;
                  return next;
                });
              }
              if (!isEdit && !skuManuallyEdited && name) {
                setSku(generateProductSku(brand || "AY", cName || "APP", name || "PROD"));
              }
              if (!isEdit) {
                autoPopulateSeoDefaults(name, brand, cName);
              }
            }}
            onAudienceChange={(val) => {
              setAudience(val);
              if (!isEdit) {
                autoPopulateSeoDefaults(name, brand, categoryName, val);
              }
            }}
            onDesignTypeChange={(val) => {
              setDesignType(val);
            }}
            onMaterialChange={(val) => {
              setMaterial(val);
              syncDescriptionWithForm({ materials: val, material: val });
              if (!isEdit) {
                autoPopulateSeoDefaults(name, brand, categoryName, audience, val);
              }
            }}
            onSizeDescriptionChange={(val) => {
              setSizeDescription(val);
              syncDescriptionWithForm({ sizes: val || sizes });
            }}
            onColourDescriptionChange={(val) => {
              setColourDescription(val);
              syncDescriptionWithForm({ colors: val || colors });
            }}
            onDescriptionChange={handleDescriptionChange}
            onRegenerateTemplate={handleRegenerateTemplate}
            isAutoGenerated={!isDescriptionManuallyEdited}
            onBrandCreated={(newB) => {
              setBrands((prev) =>
                sortBrandsAlphabetically([
                  ...prev.filter((b) => String(b.id) !== String(newB.id)),
                  { id: String(newB.id), name: newB.name, logo_url: newB.logo_url || newB.logo },
                ])
              );
            }}
            onCategoryCreated={(newCat) => {
              setCategories((prev) => {
                if (prev.some((c) => String(c.id) === String(newCat.id))) return prev;
                return [...prev, { id: String(newCat.id), name: newCat.name }];
              });
              if (!isEdit) {
                setCategoryId(String(newCat.id));
                setCategoryName(newCat.name);
                if (errors.category) {
                  setErrors((prev) => {
                    const next = { ...prev };
                    delete next.category;
                    return next;
                  });
                }
                if (!skuManuallyEdited && name) {
                  setSku(generateProductSku(brand || "AY", newCat.name || "APP", name || "PROD"));
                }
                autoPopulateSeoDefaults(name, brand, newCat.name);
              }
            }}
          />

          {/* Section 2: Basic Specifications */}
          <ProductBasicSpecificationsSection
            designType={designType}
            material={material}
            sizeDescription={sizeDescription}
            colourDescription={colourDescription}
            description={description}
            errors={errors}
            onDesignTypeChange={(val) => {
              setDesignType(val);
            }}
            onMaterialChange={(val) => {
              setMaterial(val);
              syncDescriptionWithForm({ materials: val, material: val });
              if (!isEdit) {
                autoPopulateSeoDefaults(name, brand, categoryName, audience, val);
              }
            }}
            onSizeDescriptionChange={(val) => {
              setSizeDescription(val);
              syncDescriptionWithForm({ sizes: val || sizes });
            }}
            onColourDescriptionChange={(val) => {
              setColourDescription(val);
              syncDescriptionWithForm({ colors: val || colors });
            }}
            onDescriptionChange={(val) => {
              setDescription(val);
              setHasUserEdited(true);
              hasUserEditedRef.current = true;
            }}
            onRegenerateTemplate={() => {
              const regenerated = regenerateProductDescriptionTemplate(description, {
                brand: brand || undefined,
                materials: material || undefined,
                material: material || undefined,
                colors: colourDescription || (colors.length > 0 ? colors : undefined),
                sizes: sizeDescription || (sizes.length > 0 ? sizes : undefined),
                quantity: stock !== undefined && stock > 0 ? stock : (moq > 0 ? moq : undefined),
              });
              setDescription(regenerated);
            }}
            isAutoGenerated={isProductDescriptionTemplate(description)}
          />

          {/* Section 3: Packaging & Carton Logistics (Physical dimensions & weight only) */}
          <ProductShippingSection
            profiles={shippingProfiles}
            moq={moq}
            onChange={handleShippingProfilesChange}
            errors={errors}
            failingProfileNumber={failingPackagingProfileNumber}
          />

          {/* Section 3B: Per-Piece Product Door-to-Door & Sea Cargo Shipping Pricing (Optional) */}
          <ProductShippingPricingSection
            doorToDoorDefaultUsd={shippingDoorToDoorDefaultUsd}
            seaCargoDefaultUsd={shippingSeaCargoDefaultUsd}
            countryRates={shippingCountryRates}
            onDoorToDoorDefaultChange={(val) => {
              shippingPricingModifiedRef.current = true;
              setShippingDoorToDoorDefaultUsd(val);
              if (errors.shipping_door_to_door_default_usd) {
                setErrors((prev) => {
                  const copy = { ...prev };
                  delete copy.shipping_door_to_door_default_usd;
                  return copy;
                });
              }
            }}
            onSeaCargoDefaultChange={(val) => {
              shippingPricingModifiedRef.current = true;
              setShippingSeaCargoDefaultUsd(val);
              if (errors.shipping_sea_cargo_default_usd) {
                setErrors((prev) => {
                  const copy = { ...prev };
                  delete copy.shipping_sea_cargo_default_usd;
                  return copy;
                });
              }
            }}
              onCountryRatesChange={(rates) => {
              shippingPricingModifiedRef.current = true;
              setShippingCountryRates(rates);
              if (errors.shipping_country_rates || errors.shipping_sea_cargo_country_rates) {
                setErrors((prev) => {
                  const copy = { ...prev };
                  delete copy.shipping_country_rates;
                  delete copy.shipping_sea_cargo_country_rates;
                  return copy;
                });
              }
            }}
            errors={errors}
            saveStatus={hasUserEdited ? autosaveStatus : (successMessage ? "saved" : "idle")}
            isSubmitting={isSubmitting}
            saveError={generalError}
            onShippingValidationChange={setShippingValidationErrors}
          />

          {/* Section 4: Package Assortment (Collapsible, Collapsed by Default) */}
          <ProductPackageBreakdownSection
            packageAssortmentVisible={packageAssortmentVisible}
            onPackageAssortmentVisibleChange={setPackageAssortmentVisible}
            packageAssortmentMessage={packageAssortmentMessage}
            onPackageAssortmentMessageChange={setPackageAssortmentMessage}
            colors={colors}
            sizes={sizes}
            allocations={packageAllocations}
            stock={stock !== undefined ? stock : 0}
            errors={errors}
            onColorsChange={(nextColors) => {
              setColors(nextColors);
              syncDescriptionWithForm({ colors: colourDescription || nextColors });
            }}
            onSizesChange={(nextSizes) => {
              setSizes(nextSizes);
              syncDescriptionWithForm({ sizes: sizeDescription || nextSizes });
            }}
            onAllocationsChange={(nextAllocs) => {
              handlePackageAllocationsChange(nextAllocs);
            }}
          />
        </div>

        {/* Right Column (Publishing, Pricing, Media, SEO) - 5 cols on desktop */}
        <div className="lg:col-span-5 space-y-6">
          {/* Section 4: Pricing & Volume Tiers (Promoted to Top of Right Column, immediately before Product Media & Gallery) */}
          <ProductPricingSection
            isEdit={isEdit}
            stock={stock}
            onStockChange={(val) => {
              setStock(val);
              if (errors.stock || errors.initial_stock || errors.initialStock) {
                setErrors((prev) => {
                  const next = { ...prev };
                  delete next.stock;
                  delete next.initial_stock;
                  delete next.initialStock;
                  return next;
                });
              }
            }}
            canAdjustInventory={canAdjustInventory}
            wholesalePrice={wholesalePrice}
            standardPrice={wholesalePrice}
            moq={moq}
            isMoqDerived={packageTotalUnits > 0}
            availableStock={
              availableStockState ??
              initialData?.availableStock ??
              (initialData as any)?.available_stock ??
              (stock !== undefined && stock > 0 ? stock : undefined)
            }
            bulkPricingEnabled={bulkPricingEnabled}
            onBulkPricingEnabledChange={(enabled) => {
              setBulkPricingEnabled(enabled);
              if (!enabled) {
                setErrors((prev) => {
                  const next = { ...prev };
                  delete next.bulkThreshold;
                  delete next.bulk_threshold;
                  delete next.bulkPrice;
                  delete next.bulk_price;
                  return next;
                });
              }
            }}
            bulkThreshold={bulkPricingEnabled ? bulkThreshold : undefined}
            bulkPrice={bulkPricingEnabled ? bulkPrice : undefined}
            fullStockPrice={fullStockPrice}
            costPrice={costPrice}
            purchasePriceUpdated={purchasePriceUpdated}
            isNew={isNew}
            newUntil={newUntil}
            isHot={isHot}
            hotUntil={hotUntil}
            isFeatured={isFeatured}
            featuredUntil={featuredUntil}
            isPreorder={isPreorder}
            isSoldOut={isSoldOut}
            estimatedDeliveryDate={estimatedDeliveryDate}
            errors={errors}
            onWholesalePriceChange={setWholesalePrice}
            onStandardPriceChange={setWholesalePrice}
            onMoqChange={setCustomMoq}
            onBulkThresholdChange={setBulkThreshold}
            onBulkPriceChange={setBulkPrice}
            onIsPreorderChange={(val, date) => {
              setIsPreorder(val);
              if (val) {
                setIsSoldOut(false);
              }
              setEstimatedDeliveryDate(val ? (date ?? null) : null);
              if (errors.estimatedDeliveryDate) {
                setErrors((prev) => {
                  const next = { ...prev };
                  delete next.estimatedDeliveryDate;
                  delete next.is_sold_out;
                  return next;
                });
              }
            }}
            onIsSoldOutChange={(val) => {
              setIsSoldOut(val);
              if (val) {
                setIsPreorder(false);
                setEstimatedDeliveryDate(null);
              }
              if (errors.is_sold_out) {
                setErrors((prev) => {
                  const next = { ...prev };
                  delete next.is_sold_out;
                  delete next.estimatedDeliveryDate;
                  return next;
                });
              }
            }}
            onFullStockPriceChange={(val) => {
              setFullStockPrice(val);
              if (errors.fullStockPrice) {
                setErrors((prev) => {
                  const next = { ...prev };
                  delete next.fullStockPrice;
                  return next;
                });
              }
            }}
            onCostPriceChange={setCostPrice}
            onIsNewChange={(val, until) => {
              setIsNew(val);
              setNewUntil(val ? (until ?? null) : null);
            }}
            onIsHotChange={(val, until) => {
              setIsHot(val);
              setHotUntil(val ? (until ?? null) : null);
            }}
            onIsFeaturedChange={(val, until) => {
              featuredModifiedRef.current = true;
              setIsFeatured(val);
              setFeaturedUntil(val ? (until ?? null) : null);
              setHasUserEdited(true);
              hasUserEditedRef.current = true;
            }}
          />

          {/* Section 5: Product Images & Media */}
          <ProductImagesSection
            images={images}
            videoUrl={videoUrl}
            onChange={setImages}
            onVideoUrlChange={setVideoUrl}
            error={errors.images}
          />

          {/* Section 7: SEO */}
          <ProductSeoSection
            seoTitle={seoTitle}
            seoDescription={seoDescription}
            keywords={keywords}
            productName={name}
            slug={slug}
            onSeoTitleChange={(val) => {
              seoTitleManuallyEditedRef.current = true;
              setSeoTitle(val);
            }}
            onSeoDescriptionChange={(val) => {
              seoDescriptionManuallyEditedRef.current = true;
              setSeoDescription(val);
            }}
            onKeywordsChange={(newKws) => {
              hasUserEditedKeywordsRef.current = true;
              setKeywords(newKws);
            }}
          />
        </div>
      </div>

      {/* In-Place Admin Authentication Modal */}
      <AdminAuthModal
        isOpen={isAuthModalOpen}
        onClose={() => setIsAuthModalOpen(false)}
        onSuccess={handleAuthModalSuccess}
        title="Sign In Required to Publish"
        message="Your administrator session has expired or requires sign in. All product data has been safely preserved and will publish immediately once authenticated."
      />
    </div>
  );
}
