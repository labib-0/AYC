import { mockStore } from "@/lib/mock-data/mock-store";
import { apiClient } from "./api-client";
import { isFrontendOnly } from "@/lib/frontend-mode";
import { homepageService } from "./homepage.service";

export interface BrandModel {
  id: string | number;
  name: string;
  slug: string;
  logo?: string;
  logo_url?: string;
  website?: string | null;
  sort_order?: number;
  is_active?: boolean;
  is_featured_on_landing?: boolean;
  landing_sort_order?: number;
  products_count?: number;
  created_at?: string;
  updated_at?: string;
}

export interface BrandQueryParams {
  all?: boolean;
  isAdmin?: boolean;
  landing?: boolean;
  search?: string;
  is_active?: boolean;
  forceFresh?: boolean;
}

export class BrandService {
  private cachedBrands: { data: BrandModel[]; timestamp: number } | null = null;
  private inFlightPromise: Promise<BrandModel[]> | null = null;
  private cachedLandingBrands: { data: BrandModel[]; timestamp: number } | null = null;
  private inFlightLandingPromise: Promise<BrandModel[]> | null = null;

  invalidateCache(): void {
    this.cachedBrands = null;
    this.inFlightPromise = null;
    this.cachedLandingBrands = null;
    this.inFlightLandingPromise = null;
  }

  /**
   * Fetch brands with in-flight request deduplication
   */
  async getBrands(options?: BrandQueryParams): Promise<BrandModel[]> {
    if (options?.forceFresh) {
      this.invalidateCache();
      mockStore.invalidateCache("ayaan_mock_brands_v2");
    }

    const isDefaultQuery = !options?.forceFresh && !options?.search && !options?.isAdmin && (options?.all || options === undefined);
    if (isDefaultQuery && this.cachedBrands && Date.now() - this.cachedBrands.timestamp < 30000) {
      return this.cachedBrands.data;
    }
    if (isDefaultQuery && this.inFlightPromise) {
      return this.inFlightPromise;
    }

    const fetchPromise = (async () => {
      if (!isFrontendOnly()) {
        try {
          const res = await apiClient.get<any>("/brands", { params: options as any });
          const items = Array.isArray(res) ? res : res?.data;
          if (Array.isArray(items)) {
            if (isDefaultQuery) {
              this.cachedBrands = { data: items, timestamp: Date.now() };
            }
            return items;
          }
        } catch (err: unknown) {
          if (options?.forceFresh) {
            throw err;
          }
          // Fall through
        }
      }

    let list = mockStore.getBrands();

    // Dynamically calculate accurate product count from live product dataset
    const products = mockStore.getProducts();
    const countMap = new Map<string, number>();
    for (const p of products) {
      if (p.brand_id) {
        const idKey = String(p.brand_id).toLowerCase().trim();
        countMap.set(idKey, (countMap.get(idKey) || 0) + 1);
      }
      if (p.brand) {
        const nameKey = p.brand.toLowerCase().trim();
        countMap.set(nameKey, (countMap.get(nameKey) || 0) + 1);
      }
    }

    list = list.map((b) => {
      const idKey = String(b.id).toLowerCase().trim();
      const nameKey = (b.name || "").toLowerCase().trim();
      const slugKey = (b.slug || "").toLowerCase().trim();

      let count = countMap.get(idKey) || 0;
      if (count === 0 && nameKey) {
        count = countMap.get(nameKey) || 0;
      }
      if (count === 0 && slugKey) {
        count = countMap.get(slugKey) || 0;
      }
      if (count === 0 && (nameKey.includes("north face") || slugKey.includes("north-face"))) {
        count = (countMap.get("the north face") || 0) + (countMap.get("north face") || 0);
      }

      return {
        ...b,
        products_count: count,
      };
    });

    if (!options?.isAdmin && !options?.all) {
      list = list.filter((b) => b.is_active !== false);
    }
    if (options?.search) {
      const q = options.search.toLowerCase();
      list = list.filter((b) => b.name.toLowerCase().includes(q) || b.slug.toLowerCase().includes(q));
    }
    if (isDefaultQuery) {
      this.cachedBrands = { data: list, timestamp: Date.now() };
    }
    return list;
  })();

  if (isDefaultQuery) {
    this.inFlightPromise = fetchPromise;
    fetchPromise.finally(() => {
      this.inFlightPromise = null;
    });
  }

  return fetchPromise;
  }

  /**
   * Fetch landing page brands with deduplication
   */
  async getLandingBrands(): Promise<BrandModel[]> {
    if (this.cachedLandingBrands && Date.now() - this.cachedLandingBrands.timestamp < 30000) {
      return this.cachedLandingBrands.data;
    }
    if (this.inFlightLandingPromise) {
      return this.inFlightLandingPromise;
    }

    const fetchPromise = (async () => {
      if (!isFrontendOnly()) {
        try {
          const res = await apiClient.get<any>("/brands/landing");
          const items = Array.isArray(res) ? res : res?.data;
          if (Array.isArray(items)) {
            this.cachedLandingBrands = { data: items, timestamp: Date.now() };
            return items;
          }
        } catch {
          // Fall through
        }
        return [];
      }
      const featured = mockStore.getBrands().filter((b) => b.is_featured_on_landing && b.is_active !== false);
      const list = featured.length > 0 ? featured : mockStore.getBrands().filter((b) => b.is_active !== false);
      this.cachedLandingBrands = { data: list, timestamp: Date.now() };
      return list;
    })();

    this.inFlightLandingPromise = fetchPromise;
    fetchPromise.finally(() => {
      this.inFlightLandingPromise = null;
    });

    return fetchPromise;
  }

  /**
   * Fetch single brand by slug or id
   */
  async getBrandBySlug(slugOrId: string): Promise<BrandModel | null> {
    if (!isFrontendOnly()) {
      try {
        const res = await apiClient.get<any>(`/brands/${slugOrId}`);
        const item = res?.data || res;
        if (item && item.id) return item;
        return null;
      } catch (err: any) {
        if (err?.status === 404 || err?.statusCode === 404) return null;
        throw err;
      }
    }
    return mockStore.getBrandBySlug(slugOrId);
  }

  /**
   * Create brand
   */
  async createBrand(data: {
    name: string;
    slug?: string;
    logo?: string;
    logo_url?: string;
    website?: string | null;
    sort_order?: number;
    is_active?: boolean;
    is_featured_on_landing?: boolean;
    landing_sort_order?: number;
  }): Promise<BrandModel> {
    if (!isFrontendOnly()) {
      const res = await apiClient.post<any>("/brands", data);
      const item = res?.data || res;
      return item;
    }
    return mockStore.saveBrand(data);
  }

  /**
   * Update brand
   */
  async updateBrand(id: string | number, updates: Partial<BrandModel>): Promise<BrandModel> {
    if (!isFrontendOnly()) {
      const res = await apiClient.put<any>(`/brands/${id}`, updates);
      const item = res?.data || res;
      return item;
    }
    return mockStore.saveBrand({ ...updates, id: String(id) });
  }

  /**
   * Get actual product count associated with a brand
   */
  async getProductCount(brand: BrandModel): Promise<number> {
    if (brand.products_count !== undefined) {
      return Number(brand.products_count);
    }
    const products = mockStore.getProducts();
    const idKey = String(brand.id).toLowerCase().trim();
    const nameKey = (brand.name || "").toLowerCase().trim();
    const slugKey = (brand.slug || "").toLowerCase().trim();

    return products.filter((p) => {
      const pBrand = (p.brand || "").toLowerCase().trim();
      const pBrandId = p.brand_id ? String(p.brand_id).toLowerCase().trim() : "";
      if (pBrandId && pBrandId === idKey) return true;
      if (pBrand && pBrand === nameKey) return true;
      if (pBrand && pBrand === slugKey) return true;
      if (
        (nameKey.includes("north face") || slugKey.includes("north-face")) &&
        (pBrand === "north face" || pBrand === "the north face")
      ) {
        return true;
      }
      return false;
    }).length;
  }

  /**
   * Delete brand
   */
  async deleteBrand(id: string | number): Promise<boolean> {
    if (!isFrontendOnly()) {
      await apiClient.delete(`/brands/${id}`);
      this.invalidateCache();
      return true;
    }
    return mockStore.deleteBrand(id);
  }

  /**
   * Persistent bulk reordering of brands
   */
  async reorderBrands(
    orders: Array<{ id: string | number; sort_order: number }> | (string | number)[]
  ): Promise<BrandModel[]> {
    if (!isFrontendOnly()) {
      const payload =
        Array.isArray(orders) && orders.length > 0 && typeof orders[0] === "object"
          ? { orders }
          : { ids: orders };
      const res = await apiClient.put<any>("/brands/reorder", payload);
      this.invalidateCache();
      const items = Array.isArray(res) ? res : res?.data;
      if (Array.isArray(items)) {
        return items;
      }
      return this.getBrands({ all: true, isAdmin: true });
    }

    const normalizedOrders =
      Array.isArray(orders) && orders.length > 0 && typeof orders[0] === "object"
        ? (orders as Array<{ id: string | number; sort_order: number }>)
        : (orders as (string | number)[]).map((id, idx) => ({ id, sort_order: idx }));

    mockStore.reorderBrands(normalizedOrders);
    this.invalidateCache();
    return this.getBrands({ all: true, isAdmin: true });
  }

  /**
   * Move a brand to an exact position in the complete manual brand order.
   * All brands between its previous and new positions automatically shift by one.
   */
  async moveBrandToPosition(
    id: string | number,
    targetPosition: number
  ): Promise<BrandModel[]> {
    if (!isFrontendOnly()) {
      await apiClient.put(`/brands/${id}/position`, { position: targetPosition });
      this.invalidateCache();
      if (typeof window !== "undefined") {
        homepageService.invalidateStorefrontCache();
        window.dispatchEvent(new CustomEvent("ayaan:homepage-updated"));
      }
      return this.getBrands({ all: true, isAdmin: true });
    }

    mockStore.moveBrandToPosition(id, targetPosition);
    this.invalidateCache();
    if (typeof window !== "undefined") {
      homepageService.invalidateStorefrontCache();
      window.dispatchEvent(new CustomEvent("ayaan:homepage-updated"));
    }
    return this.getBrands({ all: true, isAdmin: true });
  }
}

export const brandService = new BrandService();
export const moveBrandToPosition = (id: string | number, targetPosition: number) =>
  brandService.moveBrandToPosition(id, targetPosition);
