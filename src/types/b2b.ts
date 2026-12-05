export type ProductStatus = "draft" | "active" | "archived" | "published" | "unpublished";

export interface SupplierModel {
  id: number;
  code: string;
  name: string;
  is_active?: boolean;
  contact_person?: string | null;
  email?: string | null;
  phone?: string | null;
  notes?: string | null;
}

export interface B2BProductVariant {
  id?: string;
  sku?: string;
  title: string;
  optionSummary?: string;
  color?: string;
  size?: string;
  priceCents?: number;
  wholesalePrice?: number;
  stock: number;
  moq?: number;
  isActive?: boolean;
}

export interface B2BProductInput {
  id: string;
  productId?: string;
  product_id?: string;
  name: string;
  slug: string;
  previousSlugs?: string[];
  previous_slugs?: string[];
  sku: string;
  brand: string;
  brandLogo?: string;
  brand_id?: string;
  brandData?: {
    id?: string | number;
    name?: string;
    slug?: string;
    logo?: string | null;
    logo_url?: string | null;
  } | null;
  brand_data?: {
    id?: string | number;
    name?: string;
    slug?: string;
    logo?: string | null;
    logo_url?: string | null;
  } | null;
  supplierId?: number | string | null;
  supplier_id?: number | string | null;
  supplier_name?: string | null;
  supplierName?: string | null;
  supplier?: { id: number; code: string; name: string; is_active?: boolean } | string | null;
  categoryId?: string;
  categoryName?: string;
  categories?: (number | string)[];
  audience: "MEN" | "WOMEN" | "BOYS" | "GIRLS" | "UNISEX";
  designType?: "ORIGINAL" | "MASTER COPY";
  productType?: string;
  shortDescription?: string;
  description?: string;
  material?: string;
  materialConfigured?: boolean;
  color?: string;
  colorName?: string;
  colorHex?: string;
  videoUrl?: string;
  video_url?: string;
  videoPoster?: string | null;
  video_poster?: string | null;
  videoThumbnail?: string | null;
  video_thumbnail?: string | null;
  youtubeVideoId?: string;
  youtubeEmbedUrl?: string;
  facebookVideoUrl?: string;
  facebook_video_url?: string;
  facebookEmbedUrl?: string;
  facebook_embed_url?: string;
  videoEmbedUrl?: string;
  video_embed_url?: string;
  videoProvider?: string | null;
  vimeoVideoId?: string | null;
  images: string[];
  costPrice?: number;
  cost_price?: number;
  purchasePriceUpdated?: boolean | null;
  purchasePriceUpdatedAt?: string | null;
  price?: number;
  has_valid_price?: boolean;
  hasValidPrice?: boolean;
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
  isFullStockEligible?: boolean;
  fullStockTotal?: number;
  moq: number;
  stock: number;
  warehouseId?: number | string;
  warehouse_id?: number | string;
  initialStock?: number;
  initial_stock?: number;
  initial_inventory?: {
    warehouse_id: number;
    quantity: number;
  };
  onHandStock?: number;
  on_hand_stock?: number;
  availableStock?: number;
  available_stock?: number;
  availableMoqs?: number;
  available_moqs?: number;
  maxCompletePackages?: number;
  max_complete_packages?: number;
  completePackageStock?: number;
  complete_package_stock?: number;
  warehouseBreakdown?: Array<{
    warehouse_id: number;
    warehouse_name: string;
    warehouse_code: string;
    on_hand_quantity: number;
    available_quantity: number;
  }>;
  status: "published" | "draft" | "unpublished";
  /** Inclusive calendar date in Asia/Dhaka; null disables automatic deletion. */
  scheduledDeletionDate?: string | null;
  scheduled_deletion_date?: string | null;
  /** Read-only UTC cutoff, derived by the backend from the selected date. */
  scheduledDeletionAt?: string | null;
  scheduled_deletion_at?: string | null;
  sizeDescription?: string;
  size_description?: string;
  colourDescription?: string;
  colour_description?: string;
  packageAssortmentVisible?: boolean;
  package_assortment_visible?: boolean;
  packageAssortmentMessage?: string;
  package_assortment_message?: string;
  isHiddenFromStorefront?: boolean;
  is_hidden_from_storefront?: boolean;
  isPinned?: boolean;
  is_pinned?: boolean;
  isPinnedConfigured?: boolean;
  pinnedOrder?: number;
  pinned_order?: number;
  isFeatured?: boolean;
  is_featured?: boolean;
  isFeaturedConfigured?: boolean;
  featured?: boolean;
  featuredSortOrder?: number;
  featured_sort_order?: number;
  featuredUntil?: string | null;
  featured_until?: string | null;
  slugManuallyEdited?: boolean;
  slug_manually_edited?: boolean;
  isNew?: boolean;
  newUntil?: string | null;
  new_until?: string | null;
  isHot?: boolean;
  hotUntil?: string | null;
  hot_until?: string | null;
  isLimitedDeal?: boolean;
  isBestDeal?: boolean;
  isPreorder?: boolean;
  is_preorder?: boolean;
  isSoldOut?: boolean;
  is_sold_out?: boolean;
  estimatedDeliveryDate?: string | null;
  estimated_delivery_date?: string | null;
  sizes?: string[];
  colors?: string[];
  variants?: B2BProductVariant[];
  pricingTiers?: import("./index").PricingTier[];
  packageAllocations?: import("./index").PackageAllocation[];
  package_allocations?: import("./index").PackageAllocation[];
  shippingPackageProfiles?: import("./index").ShippingPackageProfile[];
  shipping_package_profiles?: import("./index").ShippingPackageProfile[];
  shippingDoorToDoorDefaultUsd?: number | null;
  shipping_door_to_door_default_usd?: number | null;
  shippingSeaCargoDefaultUsd?: number | null;
  shipping_sea_cargo_default_usd?: number | null;
  shippingFobDefaultUsd?: number | null;
  shipping_fob_default_usd?: number | null;
  shippingCountryRates?: import("./index").ProductShippingCountryRate[];
  shipping_country_rates?: import("./index").ProductShippingCountryRate[];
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
  isPackagingComplete?: boolean;
  is_packaging_complete?: boolean;
  packagingMissingFields?: string[];
  packaging_missing_fields?: string[];
  packagingSummary?: {
    has_weight?: boolean;
    has_carton_count?: boolean;
    has_dimensions?: boolean;
    has_shipping_pricing?: boolean;
    has_door_to_door_default?: boolean;
    has_fob_default?: boolean;
    carton_count?: number | null;
    unit_weight_kg?: number | null;
    shipping_door_to_door_default_usd?: number | null;
    shipping_fob_default_usd?: number | null;
  } | null;
  packaging_summary?: {
    has_weight?: boolean;
    has_carton_count?: boolean;
    has_dimensions?: boolean;
    has_shipping_pricing?: boolean;
    has_door_to_door_default?: boolean;
    has_fob_default?: boolean;
    carton_count?: number | null;
    unit_weight_kg?: number | null;
    shipping_door_to_door_default_usd?: number | null;
    shipping_fob_default_usd?: number | null;
  } | null;
  isPackageAssortment?: boolean;
  fullStockQuantity?: number;
  seoTitle?: string;
  seo_title?: string;
  seoDescription?: string;
  seo_description?: string;
  keywords?: string[];
  seo_keywords?: string[];
  sort_order?: number;
  sortOrder?: number;
  catalogPosition?: number;
  catalog_position?: number;
  position?: number;
  createdAt?: string | null;
  created_at?: string | null;
  updatedAt?: string | null;
  updated_at?: string | null;
}

export type RfqStatus = 
  | "SUBMITTED" 
  | "RFQ_RECEIVED"
  | "UNDER_REVIEW" 
  | "APPROVED"
  | "QUOTATION_GENERATED"
  | "QUOTATION_APPROVED"
  | "PAID"
  | "NEED_INFORMATION" 
  | "QUOTATION_PREPARED" 
  | "SENT_TO_BUYER" 
  | "NEGOTIATION" 
  | "ACCEPTED" 
  | "REJECTED" 
  | "EXPIRED" 
  | "CONVERTED_TO_ORDER" 
  | "CANCELLED";

export interface RfqReferenceImage {
  id?: string;
  url: string;
  path?: string;
  filename?: string;
  originalFilename?: string;
  original_filename?: string;
  mimeType?: string;
  mime_type?: string;
  size?: number;
  displayOrder?: number;
  display_order?: number;
  altText?: string;
  createdAt?: string;
  rawFile?: File | Blob;
  file?: File | Blob;
}

export interface RfqItem {
  id: string;
  productId: string;
  productName: string;
  productSlug: string;
  brand: string;
  sku: string;
  image: string;
  customImage?: string;
  originalImage?: string;
  catalogImage?: string;
  catalog_image?: string;
  referenceImages?: RfqReferenceImage[];
  reference_images?: RfqReferenceImage[];
  hasCustomImages?: boolean;
  category?: string;
  audience?: string;
  selectedColor?: string;
  selectedSize?: string;
  assortedSizesNotes?: string;
  assortedColorsNotes?: string;
  quantity: number;
  moq: number;
  unitPrice?: number;
  targetPrice?: number;
  buyerNotes?: string;
  package_breakdown?: any;
  packageBreakdown?: any;
}

export interface RfqMessage {
  id: string;
  rfqId: string;
  senderRole: "buyer" | "admin" | "sales";
  senderName: string;
  message: string;
  createdAt: string;
}

export interface RfqHistoryEvent {
  id: string;
  rfqId: string;
  status: RfqStatus;
  actorName: string;
  note?: string;
  createdAt: string;
}

export interface RfqRecord {
  id: string;
  rfqNumber: string;
  userId?: string;
  buyerName: string;
  buyerEmail: string;
  buyerPhone?: string;
  companyName: string;
  businessType?: string;
  website?: string;
  taxNumber?: string;
  destinationCountry: string;
  destinationCity: string;
  shippingPort?: string;
  targetDeliveryDate?: string;
  requestTitle?: string;
  generalNotes?: string;
  status: RfqStatus;
  items: RfqItem[];
  messages?: RfqMessage[];
  history?: RfqHistoryEvent[];
  assignedTo?: string;
  createdAt: string;
  updatedAt: string;
  quotationId?: string;
  approvalNote?: string;
  approvedBy?: string;
  approvedAt?: string;
  deletedAt?: string | null;
  deleted_at?: string | null;
  is_deleted?: boolean;
}

export type QuotationStatus = 
  | "DRAFT" 
  | "READY" 
  | "SENT" 
  | "VIEWED" 
  | "NEGOTIATION" 
  | "ACCEPTED" 
  | "REJECTED" 
  | "EXPIRED" 
  | "CONVERTED_TO_ORDER" 
  | "CANCELLED";

export interface QuotationItem {
  id: string;
  productId: string;
  productName: string;
  sku: string;
  variantTitle?: string;
  quantity: number;
  unitPrice: number;
  discountAmount?: number;
  lineTotal: number;
  package_breakdown?: any;
  packageBreakdown?: any;
}

export interface QuotationRecord {
  id: string;
  quotationNumber: string; // e.g. QT-2026-000101
  revisionNumber: number; // 1, 2, ...
  rfqId: string;
  rfqNumber: string;
  userId?: string;
  buyerName: string;
  buyerEmail: string;
  buyerPhone?: string;
  companyName: string;
  destinationCountry: string;
  destinationCity: string;
  currency: "USD" | "EUR" | "GBP" | "BDT";
  currencySymbol: string;
  items: QuotationItem[];
  subtotal: number;
  discountTotal: number;
  shippingFee: number;
  taxAmount: number;
  grandTotal: number;
  paymentTerms: string; // e.g. "30% T/T Advance, 70% against B/L"
  shippingTerms: string; // e.g. "FOB Chittagong"
  incoterm?: "FOB" | "CIF" | "EXW" | "DDP" | "CFR";
  deliveryEstimate?: string;
  validUntil: string;
  adminNotes?: string;
  status: QuotationStatus;
  rejectionReason?: string;
  createdAt: string;
  updatedAt: string;
  proformaInvoiceId?: string;
}

export type CanonicalCommercialDocType = "OFFER_SHEET" | "PROFORMA_INVOICE" | "COMMERCIAL_INVOICE";

export type CommercialDocType =
  | CanonicalCommercialDocType
  | "OFFER_SHEET"
  | "PROFORMA_INVOICE"
  | "COMMERCIAL_INVOICE"
  | "INVOICE"
  | "QUOTATION"
  | "ORDER_SHEET"
  | "PACKING_LIST"
  | "CHALAN";

export interface CanonicalCommercialDocDefinition {
  key: CanonicalCommercialDocType;
  slug: "offer_sheet" | "proforma_invoice" | "commercial_invoice";
  label: string;
  badge: string;
  description: string;
  requiresPayment: boolean;
}

export const CANONICAL_COMMERCIAL_DOC_TYPES: readonly CanonicalCommercialDocDefinition[] = [
  {
    key: "OFFER_SHEET",
    slug: "offer_sheet",
    label: "Offer Sheet",
    badge: "OFFER",
    description: "Product specifications and commercial offer",
    requiresPayment: false,
  },
  {
    key: "PROFORMA_INVOICE",
    slug: "proforma_invoice",
    label: "Proforma Invoice (PI)",
    badge: "PI",
    description: "Provisional commercial terms and payment instructions",
    requiresPayment: false,
  },
  {
    key: "COMMERCIAL_INVOICE",
    slug: "commercial_invoice",
    label: "Commercial Invoice (CI)",
    badge: "CI",
    description: "Applicable final commercial and export declaration details",
    requiresPayment: true,
  },
] as const;

export interface OrderShippingSnapshot {
  provider?: "aramex" | "akij" | string;
  mode?: "air" | "sea" | string;
  delivery_mode?: string | null;
  shipping_method?: string;
  carrier?: string;
  rate_per_kg_usd?: number | null;
  shipping_weight_kg?: number | null;
  shipping_included_in_payable?: boolean;
  mode_title?: string;
  tracking_number?: string;
  quoted_shipping_charge?: number | null;
  currency?: string;
  destination?: {
    name?: string;
    company_name?: string;
    phone?: string;
    email?: string;
    address1?: string;
    address2?: string;
    city?: string;
    region?: string;
    postal_code?: string;
    country_code?: string;
  };
  service_type?: string;
  destination_port?: string;
  special_instructions?: string;
  third_party_notify?: {
    name?: string;
    address?: string;
  };
  package_quantity?: number;
  carton_count?: number;
  carton_dimensions?: {
    length: number;
    width: number;
    height: number;
    unit: "cm" | "in" | "m";
  };
  gross_weight?: number;
  net_weight?: number | null;
  weight_unit?: "kg" | "lbs" | "g";
  cbm?: number;
  total_cbm?: number;
  chargeable_weight?: number;
  port_of_loading?: string;
  quote_reference_id?: string | null;
  quoted_at?: string;
  is_provisional?: boolean;
  notes?: string | null;
}

export interface CommercialDocument {
  id: string;
  docNumber: string;
  docType: CommercialDocType;
  title: string;
  date: string;
  quotationNumber?: string;
  rfqNumber?: string;
  orderNumber?: string;
  order_id?: string;
  related_invoice_number?: string;
  pi_number?: string;
  order_sheet_number?: string;
  packing_list_number?: string;
  is_payment_verified?: boolean;
  is_gated?: boolean;
  payment_status?: string;
  payment_details?: {
    proof_status?: string;
    rejection_reason?: string;
    payment_status?: string;
    payment_method?: string;
    transaction_id?: string;
    payer_name?: string;
    bank_name?: string;
    account_number?: string;
    payment_amount?: number;
    currency?: string;
    payment_date?: string;
    notes?: string;
    receipt_url?: string;
    receipt_original_name?: string;
    confirmed_at?: string;
  };
  companyName: string;
  buyerName: string;
  buyerEmail: string;
  buyerPhone?: string;
  buyerAddress?: string;
  buyerCountry: string;
  exporter?: {
    name?: string;
    company_name?: string;
    legal_name?: string;
    brand?: string;
    brand_mark?: string;
    tagline?: string;
    business_type?: string;
    address?: string;
    office_address?: string;
    city?: string;
    postal_code?: string;
    country?: string;
    country_code?: string;
    phone?: string;
    email?: string;
    whatsapp?: string;
    whatsapp_display?: string;
    whatsapp_number?: string;
    whatsapp_url?: string;
    web?: string;
    website?: string;
    logo_url?: string;
    reg_number?: string;
    trade_license?: string;
    tin_number?: string;
    bin_number?: string;
    bin_vat?: string;
    vat_number?: string;
    erc_number?: string;
    irc_number?: string;
    bgmea_reg?: string;
    incorporation_number?: string;
    est_year?: string | number;
    [key: string]: any;
  };
  notify_party?: {
    name: string;
    company_name?: string;
    address: string;
    city?: string;
    country: string;
    contact?: string;
  };
  logistics?: {
    country_of_origin: string;
    place_of_receipt: string;
    port_of_loading: string;
    port_of_discharge: string;
    final_destination: string;
    terms_of_delivery: string;
    mode_of_shipment: string;
    carrier?: string;
    awb_number?: string;
    carrier_status?: string;
  };
  shipping_snapshot?: OrderShippingSnapshot;
  items: Array<{
    id?: string;
    item_no?: number;
    description: string;
    sku: string;
    hs_code?: string;
    marks_and_numbers?: string;
    product_image_url?: string;
    product_images?: string[];
    quantity: number;
    unitPrice: number;
    total: number;
    size?: string;
    color?: string;
    package_breakdown?: any;
    details?: string;
    product_id?: string;
    [key: string]: any;
  }>;
  product_gallery?: string[];
  products?: any[];
  product?: any;
  packing_cartons?: Array<{
    carton_no: string;
    marks_and_numbers: string;
    description: string;
    quantity_pcs: number;
    packaging: string;
    dimensions: string;
    gross_weight: number;
    net_weight: number;
    cbm: number;
  }>;
  totals_summary?: {
    total_quantity: number;
    total_cartons: number;
    total_gross_weight: number;
    total_net_weight: number;
    total_cbm: number;
    weight_unit: string;
  };
  subtotal: number;
  goods_value?: number;
  discount: number;
  shipping: number;
  shipping_fee?: number;
  tax: number;
  tax_amount?: number;
  tax_rate?: number;
  tax_label?: string;
  net_merchandise_value?: number;
  other_charges?: number;
  grandTotal: number;
  total_payable?: number;
  paid_amount?: number;
  balance_due?: number;
  financials?: Record<string, any>;
  amount_in_words?: string;
  currency: string;
  paymentTerms?: string;
  shippingTerms?: string;
  shipping_arrangement?: string;
  shippingArrangement?: string;
  incoterm?: string;
  port_of_loading?: string;
  validUntil?: string;
  notes?: string;
  document_defaults?: {
    default_country_of_origin?: string;
    default_port_of_loading?: string;
    default_incoterm?: string;
    default_payment_terms?: string;
    default_declaration_text?: string;
    signatory_name?: string;
    signatory_title?: string;
    signatory_division?: string;
    [key: string]: any;
  };
  bankDetails?: {
    isConfigured?: boolean;
    beneficiaryName?: string;
    beneficiary_name?: string;
    accountTitle?: string;
    account_title?: string;
    account_name?: string;
    bankName?: string | null;
    bank_name?: string | null;
    accountNumber?: string | null;
    account_number?: string | null;
    accountNo?: string | null;
    account_no?: string | null;
    swiftCode?: string | null;
    swift_code?: string | null;
    bankAddress?: string | null;
    bank_address?: string | null;
    branch?: string | null;
    branch_name?: string | null;
    routing_no?: string | null;
    routingNumber?: string | null;
    routing_number?: string | null;
    [key: string]: any;
  };
  bank_details?: any;
}

export interface OrderDocumentItem {
  id: string;
  doc_type: CommercialDocType;
  type_name: string;
  badge_code: "OFFER" | "PI" | "CI" | "INV" | "OS" | "PL" | "QT" | string;
  reference: string;
  date: string;
  date_formatted?: string;
  amount?: number | null;
  currency: string;
  source_id: string;
  is_gated?: boolean;
}

export interface OrderDocumentGroup {
  order: {
    id: string;
    order_number: string;
    customer_name: string;
    company_name?: string;
    order_date: string;
    order_date_formatted?: string;
    total: number;
    currency: string;
    status: string;
    customer_status?: string;
    payment_status?: string;
    total_documents: number;
    visible_documents?: number;
    is_quote?: boolean;
  };
  documents: OrderDocumentItem[];
}


