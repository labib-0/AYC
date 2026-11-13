import { apiClient } from "@/services/api-client";

export interface ExporterSettings {
  company_name: string;
  company_tagline: string;
  office_address: string;
  country_of_origin: string;
  contact_email: string;
  whatsapp_display: string;
  whatsapp_number?: string;
  reg_number: string;
  tin_number?: string;
  bin_number?: string;
  erc_number?: string;
}

export interface BankSettings {
  bank_name: string;
  account_title: string;
  account_number: string; // Stored strictly as string to preserve leading zeros & hyphens
  swift_code: string;
  branch_name: string;
  routing_number: string;
  bank_address: string;
  currency: string;
}

export interface TaxSettings {
  tax_rate_percent: number;
  tax_display_name: string;
  tax_is_enabled: boolean;
  default_rate?: number;
}

export interface PresentationSettings {
  pi_validity_days: number;
  pi_shipping_terms: string;
  pi_payment_terms: string;
  ci_customs_declaration: string;
}

export interface DocumentSettingsData {
  exporter: ExporterSettings;
  bank: BankSettings;
  tax: TaxSettings;
  presentation: PresentationSettings;
}

export interface TaxCalculationPreviewRequest {
  subtotal?: number;
  discount?: number;
  tax_rate?: number;
  tax_is_enabled?: boolean;
  shipping_cost?: number;
}

export interface TaxCalculationPreviewResponse {
  subtotal: number;
  discount: number;
  net_merchandise_value: number;
  tax_rate_percent: number;
  tax_label: string;
  formatted_tax_label: string;
  tax_amount: number;
  shipping_cost: number;
  total_payable: number;
}

export const documentSettingsService = {
  /**
   * Fetch current document settings (Exporter, Bank, Tax, Presentation).
   */
  async getSettings(): Promise<DocumentSettingsData> {
    const res = await apiClient.get<{ status: string; data: DocumentSettingsData }>("/admin/document-settings");
    return res.data;
  },

  /**
   * Save updated document settings atomically.
   */
  async updateSettings(payload: Partial<DocumentSettingsData>): Promise<DocumentSettingsData> {
    const res = await apiClient.put<{ status: string; data: DocumentSettingsData }>("/admin/document-settings", payload);
    return res.data;
  },

  /**
   * Calculate live preview of financial document ledger given sample amounts.
   */
  async previewCalculation(params: TaxCalculationPreviewRequest): Promise<TaxCalculationPreviewResponse> {
    const res = await apiClient.post<{ status: string; data: TaxCalculationPreviewResponse }>(
      "/admin/document-settings/preview",
      params
    );
    return res.data;
  },
};
