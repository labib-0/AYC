import { apiClient } from "./api-client";
import { GoogleTagsPayload, GoogleTagsResponse } from "@/types/settings";

export interface CatalogSeoStats {
  total_products: number;
  products_with_seo: number;
  product_seo_percentage: number;
  total_categories: number;
  categories_with_seo: number;
  category_seo_percentage: number;
  total_brands: number;
  trashed_products: number;
  active_coupons?: number;
}

export interface IndexingStats {
  canonical_domain: string;
  sitemap_url: string;
  robots_txt_url: string;
  robots_index: boolean;
  google_verification_configured: boolean;
  google_tags_configured?: boolean;
  google_tag_head_configured?: boolean;
  google_tag_body_configured?: boolean;
  google_tag_body_end_configured?: boolean;
}

export interface GlobalSeoData {
  seo_meta_title: string;
  seo_meta_description: string;
  seo_og_title: string;
  seo_og_description: string;
  seo_og_image: string;
  seo_og_image_filename?: string | null;
  seo_og_image_dimensions?: { width: number; height: number } | null;
  seo_og_image_size?: number | null;
  seo_og_image_is_default?: boolean;
  seo_canonical_domain: string;
  seo_robots_index: boolean;
  google_search_console_verification?: string;
  google_tag_head_code?: string;
  google_tag_body_code?: string;
  google_tag_body_end_code?: string;
}

export interface HomepageSeoData {
  homepage_seo_meta_title: string;
  homepage_seo_meta_description: string;
  homepage_seo_og_title: string;
  homepage_seo_og_description: string;
  homepage_seo_og_image: string | null;
  homepage_seo_og_image_filename?: string | null;
  homepage_seo_og_image_dimensions?: { width: number; height: number } | null;
  homepage_seo_og_image_size?: number | null;
  homepage_seo_canonical_url: string;
  homepage_seo_robots_index: boolean;
  resolved: {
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
  global_defaults: {
    meta_title: string;
    meta_description: string;
    og_title: string;
    og_description: string;
    og_image: string;
    og_image_filename?: string;
    og_image_dimensions?: { width: number; height: number } | null;
    canonical_domain: string;
    robots_index: boolean;
  };
}

export interface OgImageUploadResult {
  url: string;
  filename: string;
  width?: number;
  height?: number;
  size?: number;
  mime?: string;
  is_default?: boolean;
  is_overridden?: boolean;
}

export interface MarketingOverviewData {
  catalog_seo: CatalogSeoStats;
  indexing: IndexingStats;
  global_seo: {
    meta_title: string;
    meta_description: string;
    og_image: string;
  };
}

export const marketingService = {
  async getOverview(): Promise<MarketingOverviewData> {
    const res = await apiClient.get<any>("/admin/marketing/overview");
    return res?.data || res;
  },

  async getSeoSettings(): Promise<GlobalSeoData> {
    const res = await apiClient.get<any>("/admin/marketing/seo");
    return res?.data || res;
  },

  async updateSeoSettings(data: Partial<GlobalSeoData>): Promise<GlobalSeoData> {
    const res = await apiClient.put<any>("/admin/marketing/seo", data);
    return res?.data || res;
  },

  async getGoogleVerification(): Promise<{ google_search_console_verification: string | null; is_configured: boolean }> {
    const res = await apiClient.get<any>("/admin/marketing/google-verification");
    const data = res?.data || res;
    return {
      google_search_console_verification: data?.google_search_console_verification ?? null,
      is_configured: Boolean(data?.is_configured),
    };
  },

  async updateGoogleVerification(token: string | null): Promise<string | null> {
    const res = await apiClient.put<any>("/admin/marketing/google-verification", {
      google_search_console_verification: token,
    });
    const savedToken = res?.data?.google_search_console_verification ?? null;
    if (typeof window !== "undefined") {
      window.dispatchEvent(
        new CustomEvent("ayaan:homepage-updated", {
          detail: { type: "seo", verification: savedToken },
        })
      );
      window.dispatchEvent(
        new CustomEvent("ayaan:data-updated", {
          detail: { entity: "homepage" },
        })
      );
    }
    return savedToken;
  },

  async getGoogleTags(): Promise<GoogleTagsResponse> {
    const res = await apiClient.get<any>("/admin/marketing/google-tags");
    const data = res?.data || res;
    const bodyEndCode = data?.body_end_code ?? data?.custom_body_end_script ?? null;
    return {
      head_code: data?.head_code ?? null,
      body_code: data?.body_code ?? null,
      body_end_code: bodyEndCode,
      google_tag_head_code: data?.head_code ?? null,
      google_tag_body_code: data?.body_code ?? null,
      custom_body_end_script: bodyEndCode,
      is_head_configured: Boolean(data?.head_code && data.head_code.trim().length > 0),
      is_body_configured: Boolean(data?.body_code && data.body_code.trim().length > 0),
      is_body_end_configured: Boolean(bodyEndCode && String(bodyEndCode).trim().length > 0),
    };
  },

  async updateGoogleTags(payload: GoogleTagsPayload): Promise<GoogleTagsResponse> {
    const res = await apiClient.put<any>("/admin/marketing/google-tags", payload);
    const data = res?.data || res;
    const bodyEndCode = data?.body_end_code ?? data?.custom_body_end_script ?? null;
    if (typeof window !== "undefined") {
      window.dispatchEvent(
        new CustomEvent("ayaan:homepage-updated", {
          detail: { type: "google_tags", data },
        })
      );
      window.dispatchEvent(new CustomEvent("ayaan:data-updated", { detail: { entity: "settings" } }));
      window.dispatchEvent(new StorageEvent("storage", { key: "ayaan_homepage_updated" }));
    }
    return {
      head_code: data?.head_code ?? null,
      body_code: data?.body_code ?? null,
      body_end_code: bodyEndCode,
      google_tag_head_code: data?.head_code ?? null,
      google_tag_body_code: data?.body_code ?? null,
      custom_body_end_script: bodyEndCode,
      is_head_configured: Boolean(data?.head_code && data.head_code.trim().length > 0),
      is_body_configured: Boolean(data?.body_code && data.body_code.trim().length > 0),
      is_body_end_configured: Boolean(bodyEndCode && String(bodyEndCode).trim().length > 0),
    };
  },

  async uploadGlobalOgImage(file: File): Promise<OgImageUploadResult> {
    const formData = new FormData();
    formData.append("image", file);
    const res = await apiClient.post<any>("/admin/marketing/seo/og-image", formData);
    return res?.data || res;
  },

  async removeGlobalOgImage(): Promise<{ url: string; filename: string; width: number; height: number; is_default: boolean }> {
    const res = await apiClient.delete<any>("/admin/marketing/seo/og-image");
    return res?.data || res;
  },

  async getHomepageSeoSettings(): Promise<HomepageSeoData> {
    const res = await apiClient.get<any>("/admin/marketing/homepage-seo");
    return res?.data || res;
  },

  async updateHomepageSeoSettings(data: Partial<HomepageSeoData>): Promise<HomepageSeoData> {
    const res = await apiClient.put<any>("/admin/marketing/homepage-seo", data);
    return res?.data || res;
  },

  async uploadHomepageOgImage(file: File): Promise<OgImageUploadResult> {
    const formData = new FormData();
    formData.append("image", file);
    const res = await apiClient.post<any>("/admin/marketing/homepage-seo/og-image", formData);
    return res?.data || res;
  },

  async removeHomepageOgImage(): Promise<{ url: string; is_overridden: boolean; inherited_og_image: string }> {
    const res = await apiClient.delete<any>("/admin/marketing/homepage-seo/og-image");
    return res?.data || res;
  },
};
