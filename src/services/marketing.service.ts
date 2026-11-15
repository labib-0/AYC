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
}

export interface GlobalSeoData {
  seo_meta_title: string;
  seo_meta_description: string;
  seo_og_title: string;
  seo_og_description: string;
  seo_og_image: string;
  seo_canonical_domain: string;
  seo_robots_index: boolean;
  google_search_console_verification?: string;
  google_tag_head_code?: string;
  google_tag_body_code?: string;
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
    return {
      head_code: data?.head_code ?? null,
      body_code: data?.body_code ?? null,
      google_tag_head_code: data?.head_code ?? null,
      google_tag_body_code: data?.body_code ?? null,
      is_head_configured: Boolean(data?.head_code && data.head_code.trim().length > 0),
      is_body_configured: Boolean(data?.body_code && data.body_code.trim().length > 0),
    };
  },

  async updateGoogleTags(payload: GoogleTagsPayload): Promise<GoogleTagsResponse> {
    const res = await apiClient.put<any>("/admin/marketing/google-tags", payload);
    const data = res?.data || res;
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
      google_tag_head_code: data?.head_code ?? null,
      google_tag_body_code: data?.body_code ?? null,
      is_head_configured: Boolean(data?.head_code && data.head_code.trim().length > 0),
      is_body_configured: Boolean(data?.body_code && data.body_code.trim().length > 0),
    };
  },
};
