import { apiClient } from "./api-client";

export interface CatalogSeoStats {
  total_products: number;
  products_with_seo: number;
  product_seo_percentage: number;
  total_categories: number;
  categories_with_seo: number;
  category_seo_percentage: number;
  total_brands: number;
  trashed_products: number;
  active_coupons: number;
}

export interface IndexingStats {
  canonical_domain: string;
  sitemap_url: string;
  robots_txt_url: string;
  robots_index: boolean;
  google_verification_configured: boolean;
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
};
