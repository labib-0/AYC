import { calculateMockShippingQuote } from "@/lib/mock-data/mock-shipping";
import { isFrontendOnly } from "@/lib/frontend-mode";
import { apiClient } from "@/services/api-client";

export interface PackagingDefaults {
  default_carton_length_cm: number;
  default_carton_width_cm: number;
  default_carton_height_cm: number;
  default_carton_dimension_unit: "cm" | "in" | string;
  carton_length?: number;
  carton_width?: number;
  carton_height?: number;
  dimension_unit?: string;
}

export interface ShippingSettings {
  shipping_pricing_model?: "per_piece_product" | string;
  weight_shipping_deprecated?: boolean;
  aramex_enabled: boolean;
  is_aramex_enabled?: boolean;
  aramex_status?: string;
  shipping_rate_per_kg_usd: number;
  weight_shipping_enabled: boolean;
  default_carton_length_cm?: number;
  default_carton_width_cm?: number;
  default_carton_height_cm?: number;
  default_carton_dimension_unit?: string;
  packaging_defaults?: PackagingDefaults;
  currency?: string;
  unit?: string;
}

export interface WeightBasedQuoteItem {
  product_id: string | number;
  product_name: string;
  sku: string;
  quantity: number;
  unit_weight_kg: number | null;
  line_weight_kg: number | null;
  weight_source: string;
  weight_available: boolean;
  error?: string | null;
}

export interface WeightBasedModeOption {
  available: boolean;
  delivery_mode: "door_to_door" | "fob" | "discuss_directly" | string;
  label: string;
  shipping_cost: number | null;
  total_payable: number | null;
  shipping_per_piece?: number | null;
  effective_unit_price_with_shipping?: number | null;
  total_weight_kg: number | null;
  rate_per_kg_usd?: number | null;
  shipping_included_in_payable: boolean;
  error_message?: string | null;
  description?: string;
  missing_weight_products?: Array<{
    product_id: string | number;
    product_name: string;
    sku: string;
    reason?: string;
  }>;
}

export interface WeightBasedQuoteSummary {
  enabled: boolean;
  rate_per_kg_usd: number;
  currency: string;
  total_quantity: number;
  total_weight_kg: number | null;
  goods_value: number;
  net_merchandise_value: number;
  tax_amount: number;
  missing_weight_products: Array<{
    product_id: string | number;
    product_name: string;
    sku: string;
    reason?: string;
  }>;
  has_missing_weights: boolean;
  items: WeightBasedQuoteItem[];
  modes: {
    door_to_door: WeightBasedModeOption;
    fob?: WeightBasedModeOption;
    discuss_directly?: WeightBasedModeOption;
  };
}

export interface ShippingRatePreviewRequest {
  weight_kg: number;
  rate_per_kg_usd?: number;
  quantity?: number;
  goods_value?: number;
}

export interface ShippingRatePreviewResponse {
  weight_kg: number;
  rate_per_kg_usd: number;
  shipping_cost: number;
  quantity: number;
  shipping_per_piece: number | null;
  goods_value: number;
  total_payable: number;
  effective_unit_price_with_shipping: number | null;
  currency: string;
}

export interface ShippingQuoteItem {
  product_id: string | number;
  quantity: number;
  pricing_mode?: string;
}

export interface ShipmentSpecs {
  package_quantity: number;
  carton_count: number;
  carton_dimensions: {
    length: number;
    width: number;
    height: number;
    unit: "cm" | "in" | "m";
  };
  gross_weight: number;
  net_weight?: number;
  weight_unit: "kg" | "lbs" | "g" | string;
  cbm: number;
  total_cbm: number;
}

export interface ShippingQuoteOption {
  quote_id: string;
  provider?: "aramex" | "akij" | string;
  carrier: string;
  service_name: string;
  division?: string;
  mode: "air" | "sea" | string;
  amount: number | null;
  currency: string;
  estimated_days?: string;
  gross_weight?: number;
  net_weight?: number;
  chargeable_weight?: number;
  weight_unit?: string;
  carton_count?: number;
  cbm?: number;
  billable_cbm?: number;
  rate_per_cbm?: number;
  port_of_loading?: string;
  is_available: boolean;
  is_provisional?: boolean;
  requires_quote?: boolean;
  error_message?: string;
  notes?: string;
  quoted_at: string;
  expires_at: string;
}

export interface ShippingQuoteRequest {
  items: ShippingQuoteItem[];
  country_code?: string | null;
  city?: string;
  postal_code?: string;
  address1?: string;
  shipping_mode?: "all" | "air" | "sea" | "door_to_door" | "sea_cargo" | "fob";
  delivery_mode?: string;
  discount_amount?: number;
}

export interface ShippingQuoteResponse {
  success: boolean;
  shipping_pricing_model?: "per_piece_product" | string;
  origin: {
    name: string;
    company: string;
    city: string;
    country_code: string;
  };
  destination: {
    country_code: string | null;
    city: string;
    postal_code: string;
    line1?: string;
  };
  goods_value: number;
  currency: string;
  shipment_specs: ShipmentSpecs;
  quotes: ShippingQuoteOption[];
  door_to_door?: any;
  sea_cargo?: any;
  fob?: any;
  per_piece_pricing?: any;
  weight_based?: WeightBasedQuoteSummary | null;
  items?: Array<{
    product_id: string | number;
    name: string;
    sku: string;
    quantity: number;
    unit_price: number;
    line_total: number;
    door_to_door_rate_usd?: number | null;
    door_to_door_source?: string | null;
    door_to_door_available?: boolean;
    sea_cargo_rate_usd?: number | null;
    sea_cargo_source?: string | null;
    sea_cargo_available?: boolean;
    fob_rate_usd?: number | null;
    fob_source?: string | null;
    fob_available?: boolean;
    unit_weight_kg?: number | null;
    line_weight_kg?: number | null;
    weight_source?: string;
    weight_available?: boolean;
    weight_error?: string | null;
  }>;
  message?: string;
}

const DEFAULT_SHIPPING_SETTINGS: ShippingSettings = {
  shipping_pricing_model: "per_piece_product",
  weight_shipping_deprecated: true,
  aramex_enabled: false,
  is_aramex_enabled: false,
  aramex_status: "Coming Soon",
  shipping_rate_per_kg_usd: 12.0,
  weight_shipping_enabled: false,
  default_carton_length_cm: 60,
  default_carton_width_cm: 40,
  default_carton_height_cm: 30,
  default_carton_dimension_unit: "cm",
  packaging_defaults: {
    default_carton_length_cm: 60,
    default_carton_width_cm: 40,
    default_carton_height_cm: 30,
    default_carton_dimension_unit: "cm",
    carton_length: 60,
    carton_width: 40,
    carton_height: 30,
    dimension_unit: "cm",
  },
  currency: "USD",
  unit: "piece",
};

class ShippingService {
  /**
   * Fetch current shipping settings (weight-based USD/kg rate, enable flag, Aramex status)
   */
  async getSettings(): Promise<ShippingSettings> {
    if (!isFrontendOnly()) {
      try {
        const res = await apiClient.get<any>("/shipping/settings");
        const data = res?.data;
        if (data && typeof data === "object") {
          return {
            ...DEFAULT_SHIPPING_SETTINGS,
            ...data,
            aramex_enabled: Boolean(data.aramex_enabled ?? data.is_aramex_enabled),
            shipping_rate_per_kg_usd: Number(data.shipping_rate_per_kg_usd ?? 12.0),
            weight_shipping_enabled: data.weight_shipping_enabled !== false,
          };
        }
      } catch {
        return { ...DEFAULT_SHIPPING_SETTINGS };
      }
    }
    return { ...DEFAULT_SHIPPING_SETTINGS };
  }

  /**
   * Fetch admin shipping settings (RBAC guarded)
   */
  async getAdminSettings(): Promise<ShippingSettings> {
    if (!isFrontendOnly()) {
      const res = await apiClient.get<any>("/admin/settings/shipping");
      const data = res?.data;
      if (data && typeof data === "object") {
        return {
          ...DEFAULT_SHIPPING_SETTINGS,
          ...data,
          aramex_enabled: Boolean(data.aramex_enabled ?? data.is_aramex_enabled),
          shipping_rate_per_kg_usd: Number(data.shipping_rate_per_kg_usd ?? 12.0),
          weight_shipping_enabled: data.weight_shipping_enabled !== false,
        };
      }
    }
    return { ...DEFAULT_SHIPPING_SETTINGS };
  }

  /**
   * Update admin shipping settings
   */
  async updateAdminSettings(settings: Partial<ShippingSettings>): Promise<ShippingSettings> {
    if (!isFrontendOnly()) {
      const res = await apiClient.patch<any>("/admin/settings/shipping", settings);
      const data = res?.data;
      return {
        ...DEFAULT_SHIPPING_SETTINGS,
        ...settings,
        ...(data || {}),
      };
    }
    return { ...DEFAULT_SHIPPING_SETTINGS, ...settings };
  }

  /**
   * Preview shipping cost in the admin calculator sandbox using authoritative backend rounding.
   */
  async previewShippingRate(payload: ShippingRatePreviewRequest): Promise<ShippingRatePreviewResponse> {
    const res = await apiClient.post<any>("/admin/settings/shipping/preview", payload);
    return (res?.data || res) as ShippingRatePreviewResponse;
  }

  /**
   * Request authoritative backend weight-based & courier shipping quotes.
   * Never fabricates fallback weight-based quotes in connected full-stack mode.
   */
  async getShippingQuotes(request: ShippingQuoteRequest): Promise<ShippingQuoteResponse> {
    if (!isFrontendOnly()) {
      const res = await apiClient.post<ShippingQuoteResponse>("/shipping/quote", request);
      return res;
    }
    return calculateMockShippingQuote(request);
  }
}

export const shippingService = new ShippingService();
