/**
 * Storefront Settings, Branding, Social Links & Legal Pages Type Definitions
 */

export type KnownSocialProvider =
  | "facebook"
  | "instagram"
  | "youtube"
  | "x"
  | "twitter"
  | "linkedin"
  | "tiktok"
  | "pinterest"
  | "telegram"
  | "whatsapp"
  | "website";

export interface SocialLink {
  id: string;
  provider: string;
  name: string;
  url: string;
  icon?: string;
  is_active: boolean;
  sort_order: number;
}

export interface PublicLegalPageSummary {
  type: string;
  title: string;
  url: string;
  updated_at?: string;
}

export interface PublicSiteSettings {
  site_title: string;
  company_name?: string;
  public_email?: string;
  public_phone?: string;
  public_address?: string;
  site_logo: string | null;
  whatsapp: {
    display: string;
    number: string;
    url: string;
    floating_button_enabled?: boolean;
  };
  whatsapp_floating_button_enabled?: boolean;
  social_links: SocialLink[];
  legal_pages: PublicLegalPageSummary[];
  google_search_console_verification?: string | null;
  google_tag_head_code?: string | null;
  google_tag_body_code?: string | null;
  body_end_script?: string | null;
  seo?: {
    meta_title: string;
    meta_description: string;
    og_title: string;
    og_description: string;
    og_image: string;
    canonical_domain: string;
    robots_index: boolean;
  };
  homepage_seo?: {
    meta_title?: string | null;
    meta_description?: string | null;
    og_title?: string | null;
    og_description?: string | null;
    og_image?: string | null;
    canonical_url?: string | null;
    robots_index?: boolean;
    resolved?: {
      title: string;
      description: string;
      og_title: string;
      og_description: string;
      og_image: string;
      canonical_url: string;
      robots_index: boolean;
      is_og_image_overridden: boolean;
      inherited_og_image: string;
      global_robots_index: boolean;
    };
  };
  shipping?: {
    rate_per_kg_usd: number;
    weight_shipping_enabled: boolean;
    aramex_enabled: boolean;
    currency: string;
    unit: string;
    default_carton_length_cm?: number;
    default_carton_width_cm?: number;
    default_carton_height_cm?: number;
    default_carton_dimension_unit?: "cm" | "in";
    packaging_defaults?: {
      default_carton_length_cm: number;
      default_carton_width_cm: number;
      default_carton_height_cm: number;
      default_carton_dimension_unit: "cm" | "in";
    };
  };
  packaging_defaults?: {
    default_carton_length_cm: number;
    default_carton_width_cm: number;
    default_carton_height_cm: number;
    default_carton_dimension_unit: "cm" | "in";
  };
}

export interface GoogleTagsPayload {
  head_code?: string | null;
  body_code?: string | null;
  body_end_code?: string | null;
}

export interface GoogleTagsResponse {
  head_code: string | null;
  body_code: string | null;
  body_end_code?: string | null;
  google_tag_head_code?: string | null;
  google_tag_body_code?: string | null;
  custom_body_end_script?: string | null;
  is_head_configured: boolean;
  is_body_configured: boolean;
  is_body_end_configured?: boolean;
}

export interface LegalPage {
  id: number | null;
  type: string;
  title: string;
  content: string;
  is_active: boolean;
  updated_at?: string | null;
}

export interface AdminSiteSettings {
  site_title: string;
  site_logo: string | null;
  whatsapp_display: string;
  whatsapp_number: string;
  whatsapp_url: string;
  whatsapp_floating_button_enabled?: boolean;
  social_links: SocialLink[];
  footer_description?: string;
  office_address?: string;
  contact_email?: string;
  contact_phone?: string;
  public_address?: string;
  public_email?: string;
  public_phone?: string;
  faqs?: any[];
  google_search_console_verification?: string | null;
}

export interface UpdateSettingsPayload {
  site_title?: string;
  whatsapp_display?: string;
  whatsapp_floating_button_enabled?: boolean;
  social_links?: SocialLink[];
  footer_description?: string;
  office_address?: string;
  contact_email?: string;
  contact_phone?: string;
  public_address?: string;
  public_email?: string;
  public_phone?: string;
  faqs?: any[];
}

export interface UpdateLegalPagePayload {
  title: string;
  content: string;
  is_active: boolean;
}

export interface BankProfile {
  id: string;
  name: string;
  currency: string;
  bank_name: string;
  account_title: string;
  account_name?: string;
  account_number: string;
  account_no?: string;
  swift_code?: string;
  branch?: string;
  branch_name?: string;
  bank_address?: string;
  routing_number?: string;
  notes?: string;
  is_active: boolean;
  is_default: boolean;
}

export interface BusinessSettingsPayload {
  company: {
    name: string;
    legal_name?: string;
    tagline?: string;
    website?: string;
    logo_url?: string;
  };
  contact: {
    office_address: string;
    city?: string;
    country?: string;
    phone?: string;
    email: string;
    whatsapp: string;
    whatsapp_canonical?: string;
    whatsapp_url?: string;
  };
  legal: {
    trade_license?: string;
    tin_number?: string;
    bin_vat?: string;
    erc_number?: string;
    irc_number?: string;
    bgmea_reg?: string;
    incorporation_number?: string;
  };
  banking: {
    bank_name: string;
    branch_name?: string;
    account_name: string;
    account_number: string;
    swift_code?: string;
    routing_number?: string;
    currency?: string;
    profiles?: BankProfile[];
  };
  bank_profiles?: BankProfile[];
  supported_currencies?: string[];
  document_defaults: {
    port_of_loading?: string;
    country_of_origin?: string;
    payment_terms_default?: string;
    incoterm_default?: string;
    declaration_text?: string;
    authorized_signatory_name?: string;
    authorized_signatory_title?: string;
  };
}

