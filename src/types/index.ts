export interface Product {
  id: string;
  productId?: string;
  product_id?: string;
  /** Read-only UTC cutoff supplied by the public API. */
  scheduledDeletionAt?: string | null;
  scheduled_deletion_at?: string | null;
  name: string;
  slug: string;
  previousSlugs?: string[];
  previous_slugs?: string[];
  price?: number;
  has_valid_price?: boolean;
  hasValidPrice?: boolean;
  defaultEligibleMoqUnitPrice?: number | null;
  default_eligible_moq_unit_price?: number | null;
  moqUnitPrice?: number | null;
  moq_unit_price?: number | null;
  effectiveCustomerUnitPrice?: number | null;
  effective_customer_unit_price?: number | null;
  lowestCustomerUnitPrice?: number | null;
  lowest_customer_unit_price?: number | null;
  oldPrice?: number;
  wholesalePrice?: number;
  wholesale_price?: number;
  standardPrice?: number;
  standard_price?: number;
  bulkPricingEnabled?: boolean;
  bulk_pricing_enabled?: boolean;
  bulkThreshold?: number | null;
  bulk_threshold?: number | null;
  bulkPrice?: number | null;
  bulk_price?: number | null;
  bulkMinimumQuantity?: number | null;
  bulk_minimum_quantity?: number | null;
  bulkUnitPrice?: number | null;
  bulk_unit_price?: number | null;
  fullStockPrice?: number;
  full_stock_price?: number;
  configuredFullStockPrice?: number;
  configured_full_stock_price?: number;
  isFullStockEligible?: boolean;
  is_full_stock_eligible?: boolean;
  fullStockQuantity?: number;
  full_stock_quantity?: number;
  fullStockTotal?: number;
  full_stock_total?: number;
  variants?: any[];
  categoryId: string;
  categoryName?: string;
  audience?: "MEN" | "WOMEN" | "BOYS" | "GIRLS" | "UNISEX" | string;
  designType?: "ORIGINAL" | "MASTER COPY";
  images: string[];
  isNew?: boolean;
  newUntil?: string | null;
  isHot?: boolean;
  hotUntil?: string | null;
  isFeatured?: boolean;
  featuredUntil?: string | null;
  isLimitedTimeOffer?: boolean;
  isPreorder?: boolean;
  is_preorder?: boolean;
  isSoldOut?: boolean;
  is_sold_out?: boolean;
  inStock?: boolean;
  in_stock?: boolean;
  estimatedDeliveryDate?: string | null;
  estimated_delivery_date?: string | null;
  promotionType?: "limited-time" | "featured" | "clearance" | string;
  sizes: string[];
  sku?: string;
  moq?: number;
  quantityStep?: number;
  availableStock?: number;
  stock?: number;
  initialStock?: number;
  initial_stock?: number;
  availableMoqs?: number;
  maxCompletePackages?: number;
  max_complete_packages?: number;
  completePackageStock?: number;
  complete_package_stock?: number;
  onHandStock?: number;
  brand?: string;
  brandLogo?: string;
  brand_logo?: string;
  colours?: number;
  color?: string;
  colorName?: string;
  material?: string;
  sizeDescription?: string;
  size_description?: string;
  colourDescription?: string;
  colour_description?: string;
  packageAssortmentVisible?: boolean;
  package_assortment_visible?: boolean;
  packageAssortmentMessage?: string;
  package_assortment_message?: string;
  shortDescription?: string;
  status?: string;
  isDraft?: boolean;
  isHiddenFromStorefront?: boolean;
  is_hidden_from_storefront?: boolean;
  description?: string;
  createdAt?: string;
  created_at?: string;
  updatedAt?: string;
  updated_at?: string;
  addedAt?: string;
  publishedAt?: string;
  pricingTiers?: PricingTier[];
  packageAllocations?: PackageAllocation[];
  shippingPackageProfiles?: ShippingPackageProfile[];
  shipping_package_profiles?: ShippingPackageProfile[];
  shippingDoorToDoorDefaultUsd?: number | null;
  shipping_door_to_door_default_usd?: number | null;
  shippingSeaCargoDefaultUsd?: number | null;
  shipping_sea_cargo_default_usd?: number | null;
  shippingFobDefaultUsd?: number | null;
  shipping_fob_default_usd?: number | null;
  shippingCountryRates?: ProductShippingCountryRate[];
  shipping_country_rates?: ProductShippingCountryRate[];
  isPackagingComplete?: boolean;
  is_packaging_complete?: boolean;
  shippingPricingComplete?: boolean;
  shipping_pricing_complete?: boolean;
  hasDoorToDoorPricing?: boolean;
  has_door_to_door_pricing?: boolean;
  hasSeaCargoPricing?: boolean;
  has_sea_cargo_pricing?: boolean;
  publishReadiness?: {
    valid: boolean;
    is_ready_to_publish?: boolean;
    packaging_valid?: boolean;
    is_below_moq?: boolean;
    stock_meets_moq?: boolean;
    available_stock?: number;
    moq?: number;
    missing_fields: string[];
    blockers?: Array<{ code: string; severity: string; label: string; message: string }>;
    primary_blocker?: { code: string; severity: string; label: string; message: string } | null;
    message: string;
    summary?: Record<string, any>;
  } | null;
  publish_readiness?: {
    valid: boolean;
    is_ready_to_publish?: boolean;
    packaging_valid?: boolean;
    is_below_moq?: boolean;
    stock_meets_moq?: boolean;
    available_stock?: number;
    moq?: number;
    missing_fields: string[];
    blockers?: Array<{ code: string; severity: string; label: string; message: string }>;
    primary_blocker?: { code: string; severity: string; label: string; message: string } | null;
    message: string;
    summary?: Record<string, any>;
  } | null;
  isBelowMoq?: boolean;
  is_below_moq?: boolean;
  isReadyToPublish?: boolean;
  is_ready_to_publish?: boolean;
  unitWeightKg?: number | null;
  unit_weight_kg?: number | null;
  weightGrams?: number | null;
  weight_grams?: number | null;
  effectiveUnitWeightKg?: number | null;
  effective_unit_weight_kg?: number | null;
  isPackageAssortment?: boolean;
  videoUrl?: string;
  videoPoster?: string;
  video_poster?: string;
  youtubeVideoId?: string;
  youtubeEmbedUrl?: string;
  facebookVideoUrl?: string;
  facebookEmbedUrl?: string;
  videoEmbedUrl?: string;
  videoProvider?: string | null;
  vimeoVideoId?: string | null;
  seoTitle?: string;
  seo_title?: string;
  seoDescription?: string;
  seo_description?: string;
  keywords?: string[];
  seo_keywords?: string[];
}

export interface ProductShippingCountryRate {
  id?: string | number;
  country_code: string;
  country_name?: string;
  door_to_door_price_usd?: number | null;
  doorToDoorPriceUsd?: number | null;
  sea_cargo_price_usd?: number | null;
  seaCargoPriceUsd?: number | null;
  fob_price_usd?: number | null;
  fobPriceUsd?: number | null;
  currency?: string;
  is_active?: boolean;
}

export interface ShippingPackageProfile {
  id?: string | number;
  product_id?: string | number;
  package_quantity: number;
  quantity_max?: number | null;
  carton_count?: number;
  carton_length?: number;
  carton_width?: number;
  carton_height?: number;
  dimension_unit: "cm" | "in" | "m";
  gross_weight?: number;        // per carton
  total_gross_weight?: number; // gross_weight × carton_count (derived)
  net_weight?: number | null;
  weight_unit: "kg" | "lbs" | "g";
  notes?: string | null;
  is_active?: boolean;
  total_cbm?: number;          // derived packaging volume
}

export interface PricingTier {
  min_quantity: number;
  max_quantity: number | null;
  unit_price: number;
}

export interface PackageAllocation {
  id?: number | string;
  package_name?: string;
  product_variant_id?: number | null;
  quantity: number;
  color: string | null;
  size: string | null;
}

export interface PackageBreakdown {
  product_variant_id: number | null;
  quantity: number;
  size?: string;
  color?: string;
}

export interface Category {
  id: string;
  name: string;
  slug: string;
  image?: string;
  description: string;
}
export * from "./api";


