import { B2BProductInput } from "@/types/b2b";
import { CategoryModel } from "@/services/category.service";
import { BrandModel } from "@/services/brand.service";
import { User } from "@/types/api";
import { OrderRecord } from "@/services/order.service";
import { RfqRecord, RfqStatus, RfqMessage, QuotationRecord, QuotationStatus } from "@/types/b2b";
import { InventoryRecord, Warehouse, InventoryAdjustmentPayload } from "@/services/admin/inventory.service";
import { CouponRecord } from "@/services/admin/coupon.service";

import { INITIAL_MOCK_PRODUCTS, normalizeProductData, DEFAULT_PACKAGE_ASSORTMENT_MESSAGE } from "./mock-products";
import { INITIAL_MOCK_CATEGORIES } from "./mock-categories";
import { INITIAL_MOCK_BRANDS } from "./mock-brands";
import { INITIAL_MOCK_USERS, MockUserData } from "./mock-users";
import { INITIAL_MOCK_ORDERS } from "./mock-orders";
import { INITIAL_MOCK_RFQS } from "./mock-rfqs";
import { INITIAL_MOCK_QUOTATIONS } from "./mock-quotations";
import { INITIAL_MOCK_INVENTORY, INITIAL_MOCK_WAREHOUSES } from "./mock-inventory";
import { INITIAL_MOCK_COUPONS } from "./mock-coupons";
import BUSINESS_PROFILE, { BusinessProfile } from "@/config/business-profile";
import { isProductDeletionExpired } from "@/lib/product-lifecycle";

export interface SystemPreferences {
  currency: string;
  defaultIncoterm: string;
  defaultCartonSpec: string;
  defaultQualityStandard: string;
  defaultPaginationSize: number;
  updated_at?: string;
}

export const INITIAL_SYSTEM_PREFERENCES: SystemPreferences = {
  currency: "USD",
  defaultIncoterm: "FOB Dhaka",
  defaultCartonSpec: "Standard 5-ply export master carton (60x40x30 cm)",
  defaultQualityStandard: "AQL 2.5 Major",
  defaultPaginationSize: 20,
};

// Storage Keys
export const STORAGE_KEYS = {
  PRODUCTS: "ayaan_mock_products_v3",
  CATEGORIES: "ayaan_mock_categories_v3",
  BRANDS: "ayaan_mock_brands_v2",
  USERS: "ayaan_mock_users_v2",
  ACTIVE_USER: "ayaan_mock_active_user_v2",
  AUTH_TOKEN: "ayaan_auth_token",
  ORDERS: "ayaan_mock_orders_v2",
  RFQS: "ayaan_mock_rfqs_v2",
  QUOTATIONS: "ayaan_mock_quotations_v2",
  INVENTORY: "ayaan_mock_inventory_v2",
  WAREHOUSES: "ayaan_mock_warehouses_v2",
  COUPONS: "ayaan_mock_coupons_v2",
  BUSINESS_PROFILE: "ayaan_mock_business_profile_v2",
  SYSTEM_PREFERENCES: "ayaan_mock_system_preferences_v2",
  CART: "ayaan_cart",
  WISHLIST: "ayaan_wishlist",
} as const;

class MockStore {
  private inMemoryCache: Record<string, unknown> = {};

  private getItem<T>(key: string, defaultValue: T): T {
    if (this.inMemoryCache[key] !== undefined) {
      return this.inMemoryCache[key] as T;
    }

    if (typeof window === "undefined") {
      return defaultValue;
    }

    try {
      const stored = localStorage.getItem(key);
      if (stored) {
        const parsed = JSON.parse(stored);
        this.inMemoryCache[key] = parsed;
        return parsed;
      }
    } catch {
      // Fallback
    }

    const clonedDefault = Array.isArray(defaultValue) ? ([...defaultValue] as unknown as T) : defaultValue;
    this.inMemoryCache[key] = clonedDefault;
    this.setItem(key, clonedDefault);
    return clonedDefault;
  }

  private setItem<T>(key: string, value: T): void {
    this.inMemoryCache[key] = value;
    if (typeof window !== "undefined") {
      try {
        localStorage.setItem(key, JSON.stringify(value));
        window.dispatchEvent(new CustomEvent("ayaan:data-updated", { detail: { key, value } }));
      } catch {
        // Storage quota or disabled
      }
    }
  }

  invalidateCache(key?: string): void {
    if (key) {
      delete this.inMemoryCache[key];
    } else {
      this.inMemoryCache = {};
    }
  }

  // ==========================================
  // PRODUCTS
  // ==========================================
  getProducts(): B2BProductInput[] {
    const list = this.getItem<B2BProductInput[]>(STORAGE_KEYS.PRODUCTS, INITIAL_MOCK_PRODUCTS);
    let needsCacheUpdate = false;
    // Self-healing synchronization: If stored dataset is smaller than baseline dataset, merge missing products
    if (Array.isArray(list) && list.length < INITIAL_MOCK_PRODUCTS.length) {
      const existingIds = new Set(list.map((p) => String(p.id)));
      const missing = INITIAL_MOCK_PRODUCTS.filter((p) => !existingIds.has(String(p.id)));
      if (missing.length > 0) {
        const merged = [...list, ...missing];
        this.setItem(STORAGE_KEYS.PRODUCTS, merged);
        return merged;
      }
    }
    // Self-healing backfill for Package Assortment Message on cached products
    if (Array.isArray(list)) {
      list.forEach((p) => {
        const existing = (p.packageAssortmentMessage || p.package_assortment_message);
        if (!existing || !existing.trim()) {
          p.packageAssortmentMessage = DEFAULT_PACKAGE_ASSORTMENT_MESSAGE;
          p.package_assortment_message = DEFAULT_PACKAGE_ASSORTMENT_MESSAGE;
          needsCacheUpdate = true;
        }
        if (p.packageAssortmentVisible === undefined && p.package_assortment_visible === undefined) {
          p.packageAssortmentVisible = true;
          p.package_assortment_visible = true;
          needsCacheUpdate = true;
        }
      });
      if (needsCacheUpdate) {
        this.setItem(STORAGE_KEYS.PRODUCTS, list);
      }
    }
    return list;
  }

  getProductByIdOrSlug(idOrSlug: string): B2BProductInput | null {
    const products = this.getProducts();
    const clean = String(idOrSlug).toLowerCase();
    return (
      products.find(
        (p) =>
          String(p.id).toLowerCase() === clean ||
          String(p.slug).toLowerCase() === clean ||
          String(p.productId || (p as any).product_id || "").toLowerCase() === clean ||
          String(p.sku || "").toLowerCase() === clean ||
          (Array.isArray(p.previousSlugs) && p.previousSlugs.some((s) => String(s).toLowerCase() === clean)) ||
          (Array.isArray(p.previous_slugs) && p.previous_slugs.some((s) => String(s).toLowerCase() === clean))
      ) || null
    );
  }

  saveProduct(productInput: Partial<B2BProductInput>): B2BProductInput {
    const products = this.getProducts();
    const existingIndex = products.findIndex((p) => String(p.id) === String(productInput.id));
    const existing = existingIndex >= 0 ? products[existingIndex] : null;

    // 1. Only published products reserve a manual ID. Drafts may share any ID.
    const rawPid = productInput.productId ?? productInput.product_id ?? existing?.productId ?? existing?.product_id;
    const targetPid = rawPid !== undefined && rawPid !== null ? String(rawPid).trim() : "";
    const targetStatus = productInput.status ?? existing?.status ?? "draft";
    if (targetPid && targetStatus === "published") {
      const conflict = products.find(
        (p, idx) =>
          idx !== existingIndex &&
          p.status === "published" &&
          !isProductDeletionExpired(p) &&
          String(p.productId || (p as any).product_id || "").trim().toLowerCase() === targetPid.toLowerCase()
      );
      if (conflict) {
        const err: any = new Error("This Product ID is already assigned to another published product.");
        err.status = 422;
        err.errors = {
          product_id: ["This Product ID is already assigned to another published product."],
          productId: ["This Product ID is already assigned to another published product."],
        };
        throw err;
      }
    }

    const oldName = existing?.name?.trim() || "";
    const incomingName = productInput.name?.trim() || "";
    const isRenamed = existing !== null && incomingName !== "" && incomingName !== oldName;

    // 2. Resolve non-empty SKU uniqueness with auto-suffix (preserve SKU on rename)
    if (existing) {
      if (!productInput.sku) {
        productInput.sku = existing.sku;
      }
    } else {
      const targetSku = productInput.sku?.trim();
      if (targetSku) {
        const resolvedSku = this.resolveUniqueSku(targetSku, existingIndex);
        productInput.sku = resolvedSku;
      }
    }

    // 3. Resolve Slug uniqueness with auto-suffix
    if (isRenamed) {
      const baseCandidate = incomingName.toLowerCase().replace(/['’]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
      const resolvedSlug = this.resolveUniqueSlug(baseCandidate || "product", existingIndex);
      productInput.slug = resolvedSlug;

      if (existing.slug && existing.slug !== resolvedSlug) {
        const prevSlugs: string[] = Array.isArray(existing.previousSlugs)
          ? [...existing.previousSlugs]
          : (Array.isArray(existing.previous_slugs) ? [...existing.previous_slugs] : []);
        if (!prevSlugs.includes(existing.slug)) {
          prevSlugs.push(existing.slug);
        }
        const filteredPrev = prevSlugs.filter((s) => s !== resolvedSlug);
        productInput.previousSlugs = filteredPrev;
        productInput.previous_slugs = filteredPrev;
      }

      // Safely replace exact occurrences of oldName in editable description
      const desc = productInput.description ?? existing.description;
      if (oldName && desc && desc.includes(oldName)) {
        productInput.description = desc.split(oldName).join(incomingName);
      }

      const shortDesc = productInput.shortDescription ?? existing.shortDescription;
      if (oldName && shortDesc && shortDesc.includes(oldName)) {
        productInput.shortDescription = shortDesc.split(oldName).join(incomingName);
      }

      // Safely replace exact occurrences of oldName in seoTitle and seoDescription
      const seoTitle = (productInput as any).seoTitle ?? (productInput as any).seo_title ?? existing.seoTitle ?? (existing as any).seo_title;
      if (oldName && seoTitle && seoTitle.includes(oldName)) {
        (productInput as any).seoTitle = seoTitle.split(oldName).join(incomingName);
        (productInput as any).seo_title = (productInput as any).seoTitle;
      } else if (!seoTitle || seoTitle === oldName) {
        (productInput as any).seoTitle = incomingName;
        (productInput as any).seo_title = incomingName;
      }

      const seoDesc = (productInput as any).seoDescription ?? (productInput as any).seo_description ?? existing.seoDescription ?? (existing as any).seo_description;
      if (oldName && seoDesc && seoDesc.includes(oldName)) {
        (productInput as any).seoDescription = seoDesc.split(oldName).join(incomingName);
        (productInput as any).seo_description = (productInput as any).seoDescription;
      }
    } else {
      let targetSlug = productInput.slug?.trim().toLowerCase();
      if (!targetSlug && (productInput.name || existingIndex >= 0)) {
        const nameSource = productInput.name || (existing ? existing.name : "product");
        targetSlug = nameSource.toLowerCase().replace(/['’]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
      } else if (!targetSlug && existing?.slug) {
        targetSlug = existing.slug;
      }
      if (targetSlug) {
        const resolvedSlug = this.resolveUniqueSlug(targetSlug, existingIndex);
        productInput.slug = resolvedSlug;
        if (existing?.slug && existing.slug !== resolvedSlug) {
          const prevSlugs: string[] = Array.isArray(existing.previousSlugs)
            ? [...existing.previousSlugs]
            : (Array.isArray(existing.previous_slugs) ? [...existing.previous_slugs] : []);
          if (!prevSlugs.includes(existing.slug)) {
            prevSlugs.push(existing.slug);
          }
          const filteredPrev = prevSlugs.filter((s) => s !== resolvedSlug);
          productInput.previousSlugs = filteredPrev;
          productInput.previous_slugs = filteredPrev;
        }
      }
    }

    let savedProduct: B2BProductInput;

    if (existingIndex >= 0) {
      const existing = products[existingIndex];
      const cleanUpdates: any = {};
      for (const key of Object.keys(productInput)) {
        if ((productInput as any)[key] !== undefined) {
          cleanUpdates[key] = (productInput as any)[key];
        }
      }
      // Never erase saved productId on partial update if incoming is blank or omitted
      if (!cleanUpdates.productId && !cleanUpdates.product_id && (existing.productId || (existing as any).product_id)) {
        cleanUpdates.productId = existing.productId || (existing as any).product_id;
        cleanUpdates.product_id = cleanUpdates.productId;
      }
      // Preserve or set packageAssortmentMessage
      if (cleanUpdates.packageAssortmentMessage !== undefined || cleanUpdates.package_assortment_message !== undefined) {
        const msg = (cleanUpdates.packageAssortmentMessage ?? cleanUpdates.package_assortment_message);
        const resolved = typeof msg === "string" && msg.trim() ? msg.trim() : DEFAULT_PACKAGE_ASSORTMENT_MESSAGE;
        cleanUpdates.packageAssortmentMessage = resolved;
        cleanUpdates.package_assortment_message = resolved;
      } else if (!existing.packageAssortmentMessage && !existing.package_assortment_message) {
        cleanUpdates.packageAssortmentMessage = DEFAULT_PACKAGE_ASSORTMENT_MESSAGE;
        cleanUpdates.package_assortment_message = DEFAULT_PACKAGE_ASSORTMENT_MESSAGE;
      }
      // Never erase packageAllocations or shippingPackageProfiles if untouched
      if ((!cleanUpdates.packageAllocations || cleanUpdates.packageAllocations.length === 0) && existing.packageAllocations && existing.packageAllocations.length > 0) {
        cleanUpdates.packageAllocations = existing.packageAllocations;
      }
      if ((!cleanUpdates.shippingPackageProfiles || cleanUpdates.shippingPackageProfiles.length === 0) && existing.shippingPackageProfiles && existing.shippingPackageProfiles.length > 0) {
        cleanUpdates.shippingPackageProfiles = existing.shippingPackageProfiles;
      }
      savedProduct = {
        ...existing,
        ...cleanUpdates,
      } as B2BProductInput;
      products[existingIndex] = savedProduct;
    } else {
      savedProduct = normalizeProductData({
        ...productInput,
        id: productInput.id || `prd_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
      });
      products.unshift(savedProduct);
    }

    this.setItem(STORAGE_KEYS.PRODUCTS, products);
    return savedProduct;
  }

  deleteProduct(id: string): boolean {
    const products = this.getProducts().filter((p) => String(p.id) !== String(id));
    this.setItem(STORAGE_KEYS.PRODUCTS, products);
    return true;
  }

  reorderProducts(orders: Array<{ id: string | number; sort_order: number }>): void {
    const products = this.getProducts();
    const orderMap = new Map<string, number>();
    orders.forEach((o) => orderMap.set(String(o.id), o.sort_order));
    products.forEach((p) => {
      const order = orderMap.get(String(p.id));
      if (order !== undefined) {
        p.sort_order = order;
        p.sortOrder = order;
      }
    });
    products.sort((a, b) => ((a.sort_order ?? 0) - (b.sort_order ?? 0)));
    this.setItem(STORAGE_KEYS.PRODUCTS, products);
  }

  moveProductToPosition(id: string | number, targetPosition: number): void {
    const products = this.getProducts();
    const currentIndex = products.findIndex((p) => String(p.id) === String(id));
    if (currentIndex === -1) return;
    const targetIndex = Math.max(0, Math.min(products.length - 1, targetPosition - 1));
    const [moved] = products.splice(currentIndex, 1);
    products.splice(targetIndex, 0, moved);
    products.forEach((p, idx) => {
      p.sort_order = idx + 1;
      p.sortOrder = idx + 1;
    });
    this.setItem(STORAGE_KEYS.PRODUCTS, products);
  }

  // ==========================================
  // CATEGORIES
  // ==========================================
  getCategories(): CategoryModel[] {
    const cats = this.getItem<CategoryModel[]>(STORAGE_KEYS.CATEGORIES, INITIAL_MOCK_CATEGORIES);
    return [...cats].sort((a, b) => ((a.sort_order ?? 0) - (b.sort_order ?? 0)));
  }

  getCategoryBySlug(slugOrId: string): CategoryModel | null {
    const categories = this.getCategories();
    const clean = String(slugOrId).toLowerCase();
    return (
      categories.find(
        (c) => String(c.id).toLowerCase() === clean || String(c.slug).toLowerCase() === clean
      ) || null
    );
  }

  reorderCategories(orders: Array<{ id: string | number; sort_order: number }>): void {
    const categories = this.getCategories();
    const orderMap = new Map<string, number>();
    orders.forEach((o) => orderMap.set(String(o.id), o.sort_order));
    categories.forEach((c) => {
      const order = orderMap.get(String(c.id));
      if (order !== undefined) {
        c.sort_order = order;
        c.landing_sort_order = order;
      }
    });
    categories.sort((a, b) => ((a.sort_order ?? 0) - (b.sort_order ?? 0)));
    this.setItem(STORAGE_KEYS.CATEGORIES, categories);
  }

  moveCategoryToPosition(id: string | number, targetPosition: number): void {
    const categories = this.getCategories();
    const currentIndex = categories.findIndex((c) => String(c.id) === String(id));
    if (currentIndex === -1) return;
    const targetIndex = Math.max(0, Math.min(categories.length - 1, targetPosition - 1));
    const [moved] = categories.splice(currentIndex, 1);
    categories.splice(targetIndex, 0, moved);
    categories.forEach((c, idx) => {
      c.sort_order = idx + 1;
      c.landing_sort_order = idx + 1;
    });
    this.setItem(STORAGE_KEYS.CATEGORIES, categories);
  }

  saveCategory(data: Partial<CategoryModel>): CategoryModel {
    const categories = this.getCategories();
    const id = data.id || `c_${(data.name || "cat").toLowerCase().replace(/[^a-z0-9]+/g, "_")}`;
    const slug = data.slug || (data.name || "cat").toLowerCase().replace(/[^a-z0-9]+/g, "-");

    const img = data.image_url || data.image || "https://images.unsplash.com/photo-1441986300917-64674bd600d8?auto=format&fit=crop&q=80&w=800";
    const category: CategoryModel = {
      id,
      name: data.name || "New Category",
      slug,
      image_url: img,
      image: img,
      description: data.description || "",
      accent_color: data.accent_color,
      sort_order: data.sort_order ?? categories.length + 1,
      is_active: data.is_active ?? true,
    };

    const existingIndex = categories.findIndex((c) => String(c.id) === String(id));
    if (existingIndex >= 0) {
      categories[existingIndex] = { ...categories[existingIndex], ...category };
    } else {
      categories.push(category);
    }

    this.setItem(STORAGE_KEYS.CATEGORIES, categories);
    return category;
  }

  deleteCategory(id: string | number): boolean {
    const categories = this.getCategories().filter((c) => String(c.id) !== String(id));
    this.setItem(STORAGE_KEYS.CATEGORIES, categories);
    return true;
  }

  // ==========================================
  // BRANDS
  // ==========================================
  getBrands(): BrandModel[] {
    const brands = this.getItem<BrandModel[]>(STORAGE_KEYS.BRANDS, INITIAL_MOCK_BRANDS);
    return [...brands].sort((a, b) => ((a.sort_order ?? 0) - (b.sort_order ?? 0)));
  }

  getBrandBySlug(slugOrId: string): BrandModel | null {
    const brands = this.getBrands();
    const clean = String(slugOrId).toLowerCase();
    return (
      brands.find(
        (b) => String(b.id).toLowerCase() === clean || String(b.slug).toLowerCase() === clean
      ) || null
    );
  }

  reorderBrands(orders: Array<{ id: string | number; sort_order: number }>): void {
    const brands = this.getBrands();
    const orderMap = new Map<string, number>();
    orders.forEach((o) => orderMap.set(String(o.id), o.sort_order));
    brands.forEach((b) => {
      const order = orderMap.get(String(b.id));
      if (order !== undefined) {
        b.sort_order = order;
        b.landing_sort_order = order;
      }
    });
    brands.sort((a, b) => ((a.sort_order ?? 0) - (b.sort_order ?? 0)));
    this.setItem(STORAGE_KEYS.BRANDS, brands);
  }

  moveBrandToPosition(id: string | number, targetPosition: number): void {
    const brands = this.getBrands();
    const currentIndex = brands.findIndex((b) => String(b.id) === String(id));
    if (currentIndex === -1) return;
    const targetIndex = Math.max(0, Math.min(brands.length - 1, targetPosition - 1));
    const [moved] = brands.splice(currentIndex, 1);
    brands.splice(targetIndex, 0, moved);
    brands.forEach((b, idx) => {
      b.sort_order = idx + 1;
      b.landing_sort_order = idx + 1;
    });
    this.setItem(STORAGE_KEYS.BRANDS, brands);
  }

  saveBrand(data: Partial<BrandModel>): BrandModel {
    const brands = this.getBrands();
    const id = data.id || `br_${(data.name || "brand").toLowerCase().replace(/[^a-z0-9]+/g, "_")}`;
    const slug = data.slug || (data.name || "brand").toLowerCase().replace(/[^a-z0-9]+/g, "-");

    const logoVal = data.logo_url || data.logo || "";
    const brand: BrandModel = {
      id,
      name: data.name || "New Brand",
      slug,
      logo_url: logoVal,
      logo: logoVal,
      website: data.website || null,
      sort_order: data.sort_order ?? brands.length + 1,
      is_active: data.is_active ?? true,
      products_count: data.products_count ?? 0,
    };

    const existingIndex = brands.findIndex((b) => String(b.id) === String(id));
    if (existingIndex >= 0) {
      brands[existingIndex] = { ...brands[existingIndex], ...brand };
    } else {
      brands.push(brand);
    }

    this.setItem(STORAGE_KEYS.BRANDS, brands);
    return brand;
  }

  deleteBrand(id: string | number): boolean {
    const brands = this.getBrands().filter((b) => String(b.id) !== String(id));
    this.setItem(STORAGE_KEYS.BRANDS, brands);
    return true;
  }

  // ==========================================
  // USERS & AUTH
  // ==========================================
  getUsers(): MockUserData[] {
    const list = this.getItem<MockUserData[]>(STORAGE_KEYS.USERS, INITIAL_MOCK_USERS);
    // Self-healing synchronization: If stored dataset is missing baseline accounts, merge missing users
    if (Array.isArray(list)) {
      let modified = false;
      const normalizedList = list.map((u) => {
        if ((u as any).role === "b2b_buyer") {
          modified = true;
          return { ...u, role: "customer" as const };
        }
        return u;
      });

      const existingEmails = new Set(normalizedList.map((u) => (u.email || "").toLowerCase()));
      const missing = INITIAL_MOCK_USERS.filter((u) => !existingEmails.has((u.email || "").toLowerCase()));
      if (missing.length > 0) {
        const merged = [...normalizedList, ...missing];
        this.setItem(STORAGE_KEYS.USERS, merged);
        return merged;
      }

      if (modified) {
        this.setItem(STORAGE_KEYS.USERS, normalizedList);
        return normalizedList;
      }
      return normalizedList;
    }
    return list;
  }

  getUserById(id: number | string): MockUserData | null {
    return this.getUsers().find((u) => String(u.id) === String(id)) || null;
  }

  getUserByEmail(email: string): MockUserData | null {
    return this.getUsers().find((u) => u.email.toLowerCase() === email.toLowerCase()) || null;
  }

  getActiveUser(): User | null {
    const active = this.getItem<User | null>(STORAGE_KEYS.ACTIVE_USER, null);
    if (active && (active as any).role === "b2b_buyer") {
      active.role = "customer";
      this.setActiveUser(active);
    }
    return active;
  }

  setActiveUser(user: User | null): void {
    this.setItem(STORAGE_KEYS.ACTIVE_USER, user);
    if (user) {
      if (typeof window !== "undefined") {
        const isFrontend = localStorage.getItem("ayaan_frontend_only_mode") === "true";
        const currentToken = localStorage.getItem(STORAGE_KEYS.AUTH_TOKEN);
        // Prompt 7: NEVER overwrite a genuine backend token (Sanctum plainTextToken) with a mock token
        if (isFrontend && (!currentToken || currentToken.startsWith("mock_token_"))) {
          localStorage.setItem(STORAGE_KEYS.AUTH_TOKEN, `mock_token_${user.role}_${user.id}`);
        }
      }
    } else {
      if (typeof window !== "undefined") {
        localStorage.removeItem(STORAGE_KEYS.AUTH_TOKEN);
      }
    }
  }

  saveUser(userData: Partial<MockUserData>): MockUserData {
    const users = this.getUsers();
    const existingIndex = users.findIndex(
      (u) => String(u.id) === String(userData.id) || u.email.toLowerCase() === (userData.email || "").toLowerCase()
    );

    let saved: MockUserData;
    if (existingIndex >= 0) {
      saved = { ...users[existingIndex], ...userData };
      users[existingIndex] = saved;
    } else {
      saved = {
        id: userData.id || Date.now(),
        name: userData.name || "New User",
        email: userData.email || `user${Date.now()}@example.com`,
        password: userData.password || "password",
        role: userData.role === "admin" ? "admin" : "customer",
        phone: userData.phone,
        company_name: userData.company_name,
        tax_id: userData.tax_id,
        country: userData.country,
        business_type: userData.business_type,
        website: userData.website,
        b2b_approval_status: userData.b2b_approval_status || "approved",
        b2b_payment_terms: userData.b2b_payment_terms || "none",
        is_active: userData.is_active ?? true,
        email_verified_at: userData.email_verified_at !== undefined ? userData.email_verified_at : null,
        created_at: new Date().toISOString(),
      };
      users.push(saved);
    }

    this.setItem(STORAGE_KEYS.USERS, users);

    // If updating current active user, sync session
    const currentActive = this.getActiveUser();
    if (currentActive && String(currentActive.id) === String(saved.id)) {
      this.setActiveUser(saved);
    }

    return saved;
  }

  deleteUser(id: number | string): boolean {
    const currentActive = this.getActiveUser();
    if (currentActive && String(currentActive.id) === String(id)) {
      return false; // Prevent deleting active user
    }
    const users = this.getUsers().filter((u) => String(u.id) !== String(id));
    this.setItem(STORAGE_KEYS.USERS, users);
    return true;
  }

  // ==========================================
  // ORDERS
  // ==========================================
  getOrders(): OrderRecord[] {
    const list = this.getItem<OrderRecord[]>(STORAGE_KEYS.ORDERS, INITIAL_MOCK_ORDERS);
    // Self-healing synchronization: If stored dataset is missing baseline orders, merge missing orders
    if (Array.isArray(list)) {
      const existingIds = new Set(list.map((o) => String(o.id)));
      const missing = INITIAL_MOCK_ORDERS.filter((o) => !existingIds.has(String(o.id)));
      if (missing.length > 0) {
        const merged = [...list, ...missing];
        this.setItem(STORAGE_KEYS.ORDERS, merged);
        return merged;
      }
    }
    return list;
  }

  getOrderById(id: string): OrderRecord | null {
    const orders = this.getOrders();
    const clean = String(id).trim().toLowerCase();
    const cleanNoHash = clean.replace(/^#/, "");
    return (
      orders.find((o) => {
        const oId = String(o.id).toLowerCase();
        const oNum = String(o.order_number || "").toLowerCase();
        const oNumNoHash = oNum.replace(/^#/, "");
        return oId === clean || oNum === clean || oNumNoHash === cleanNoHash || oId === cleanNoHash;
      }) || null
    );
  }

  getUserOrders(userId: string | number): OrderRecord[] {
    return this.getOrders().filter((o) => String(o.user_id) === String(userId));
  }

  saveOrder(order: OrderRecord): OrderRecord {
    const orders = this.getOrders();
    const index = orders.findIndex((o) => String(o.id) === String(order.id) || o.order_number === order.order_number);

    if (index >= 0) {
      orders[index] = order;
    } else {
      orders.unshift(order);
    }

    this.setItem(STORAGE_KEYS.ORDERS, orders);
    return order;
  }

  // ==========================================
  // RFQS
  // ==========================================
  getRfqs(): RfqRecord[] {
    return this.getItem<RfqRecord[]>(STORAGE_KEYS.RFQS, INITIAL_MOCK_RFQS);
  }

  getRfqById(id: string): RfqRecord | null {
    const rfqs = this.getRfqs();
    return rfqs.find((r) => r.id === id || r.rfqNumber === id) || null;
  }

  saveRfq(rfq: RfqRecord): RfqRecord {
    const rfqs = this.getRfqs();
    const index = rfqs.findIndex((r) => r.id === rfq.id || r.rfqNumber === rfq.rfqNumber);

    if (index >= 0) {
      rfqs[index] = rfq;
    } else {
      rfqs.unshift(rfq);
    }

    this.setItem(STORAGE_KEYS.RFQS, rfqs);
    return rfq;
  }

  updateRfqStatus(id: string, status: RfqStatus, actorName: string = "Admin", note?: string): RfqRecord | null {
    const rfq = this.getRfqById(id);
    if (!rfq) return null;

    // Idempotent approval handling: repeated approvals do not duplicate events
    const isAlreadyApproved = ["APPROVED", "QUOTATION_GENERATED", "QUOTATION_APPROVED", "ACCEPTED", "PAID"].includes(rfq.status);
    if (status === "APPROVED" && isAlreadyApproved) {
      return rfq;
    }

    rfq.status = status;
    rfq.updatedAt = new Date().toISOString();

    if (status === "APPROVED" || status === "REJECTED") {
      rfq.approvalNote = note !== undefined ? note : (rfq.approvalNote || "");
      if (status === "APPROVED") {
        rfq.approvedBy = actorName || rfq.approvedBy || "Administrator";
        rfq.approvedAt = new Date().toISOString();
      }
    }

    if (!rfq.history) rfq.history = [];
    rfq.history.unshift({
      id: `hist_${Date.now()}`,
      rfqId: id,
      status,
      actorName,
      note: note || `Status updated to ${status}`,
      createdAt: new Date().toISOString(),
    });

    if (note) {
      this.addRfqMessage(id, {
        senderRole: "admin",
        senderName: actorName,
        message: note,
      });
    }

    return this.saveRfq(rfq);
  }

  addRfqMessage(
    rfqId: string,
    message: {
      senderRole: "buyer" | "admin" | "sales";
      senderName: string;
      message: string;
      createdAt?: string;
    }
  ): RfqMessage | null {
    const rfq = this.getRfqById(rfqId);
    if (!rfq) return null;

    const now = message.createdAt || new Date().toISOString();
    const msgObj: RfqMessage = {
      id: `msg_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
      rfqId: rfq.id,
      senderRole: message.senderRole,
      senderName: message.senderName,
      message: message.message,
      createdAt: now,
    };

    if (!rfq.messages) {
      rfq.messages = [];
    }

    rfq.messages.push(msgObj);
    rfq.updatedAt = now;
    this.saveRfq(rfq);
    return msgObj;
  }

  deleteRfq(id: string): boolean {
    const rfqs = this.getRfqs();
    const index = rfqs.findIndex((r) => r.id === id || r.rfqNumber === id);
    if (index < 0) return false;
    const now = new Date().toISOString();
    rfqs[index].deleted_at = now;
    rfqs[index].deletedAt = now;
    rfqs[index].is_deleted = true;
    this.setItem(STORAGE_KEYS.RFQS, rfqs);
    return true;
  }

  restoreRfq(id: string): RfqRecord | null {
    const rfqs = this.getRfqs();
    const index = rfqs.findIndex((r) => r.id === id || r.rfqNumber === id);
    if (index < 0) return null;
    rfqs[index].deleted_at = null as any;
    rfqs[index].deletedAt = null as any;
    rfqs[index].is_deleted = false;
    this.setItem(STORAGE_KEYS.RFQS, rfqs);
    return rfqs[index];
  }

  // ==========================================
  // QUOTATIONS
  // ==========================================
  getQuotations(): QuotationRecord[] {
    return this.getItem<QuotationRecord[]>(STORAGE_KEYS.QUOTATIONS, INITIAL_MOCK_QUOTATIONS);
  }

  getQuotationById(id: string): QuotationRecord | null {
    const quotes = this.getQuotations();
    return quotes.find((q) => q.id === id || q.quotationNumber === id) || null;
  }

  getQuotationByRfqId(rfqId: string): QuotationRecord | null {
    const quotes = this.getQuotations();
    return quotes.find((q) => q.rfqId === rfqId || q.rfqNumber === rfqId) || null;
  }

  saveQuotation(quote: QuotationRecord): QuotationRecord {
    const quotes = this.getQuotations();
    const index = quotes.findIndex(
      (q) => q.id === quote.id || q.quotationNumber === quote.quotationNumber
    );

    if (index >= 0) {
      quotes[index] = quote;
    } else {
      quotes.unshift(quote);
    }

    this.setItem(STORAGE_KEYS.QUOTATIONS, quotes);
    return quote;
  }

  updateQuotationStatus(id: string, status: QuotationStatus): QuotationRecord | null {
    const quote = this.getQuotationById(id);
    if (!quote) return null;

    quote.status = status;
    quote.updatedAt = new Date().toISOString();
    return this.saveQuotation(quote);
  }

  // ==========================================
  // INVENTORY & SINGLE UTTARA WAREHOUSE
  // ==========================================
  getInventory(): InventoryRecord[] {
    const raw = this.getItem<InventoryRecord[]>(STORAGE_KEYS.INVENTORY, INITIAL_MOCK_INVENTORY);
    if (!Array.isArray(raw)) return [];
    return raw;
  }

  getWarehouses(): Warehouse[] {
    const count = this.getInventory().length;
    return INITIAL_MOCK_WAREHOUSES.map((w) => ({
      ...w,
      inventories_count: count,
    }));
  }

  adjustInventory(payload: InventoryAdjustmentPayload): InventoryRecord | null {
    const inventoryList = this.getInventory();
    let item: InventoryRecord | undefined;
    if (payload.product_id) {
      item = inventoryList.find(
        (i) =>
          String(i.product_id) === String(payload.product_id) ||
          String(i.product?.id) === String(payload.product_id)
      );
    }
    if (!item && payload.inventory_id) {
      item = inventoryList.find((i) => String(i.id) === String(payload.inventory_id));
    }
    if (!item) {
      // Create a virtual inventory record for this product if needed
      if (payload.product_id) {
        const prod = this.getProducts().find(
          (p) => String(p.id) === String(payload.product_id) || p.productId === payload.product_id
        );
        const initQty = prod ? Number(prod.availableStock ?? prod.stock ?? 0) : 0;
        item = {
          id: Date.now(),
          product_id: typeof payload.product_id === "number" ? payload.product_id : parseInt(String(payload.product_id).replace(/\D/g, ""), 10) || 1,
          warehouse_id: 1,
          quantity: initQty,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
          product: prod ? {
            id: prod.id,
            name: prod.name,
            slug: prod.slug,
            sku: prod.sku,
            brand: prod.brand,
            category: prod.categoryName,
            images: prod.images,
          } : undefined,
          adjustments: [],
        };
        inventoryList.push(item);
      } else {
        return null;
      }
    }

    const prev = item.quantity;
    const diff = payload.adjustment_amount ?? ((payload.new_quantity ?? prev) - prev);
    if (diff === 0 && payload.new_quantity === undefined) {
      throw new Error("Adjustment quantity cannot be zero.");
    }
    if (prev + diff < 0) {
      throw new Error(`Cannot reduce stock below zero. Current available stock is ${prev} PCS.`);
    }
    const result = Math.max(0, prev + diff);

    item.quantity = result;
    item.updated_at = new Date().toISOString();

    if (!item.adjustments) item.adjustments = [];
    item.adjustments.unshift({
      id: Date.now(),
      previous_quantity: prev,
      adjustment_amount: diff,
      resulting_quantity: result,
      reason: payload.reason,
      notes: payload.notes,
      created_at: new Date().toISOString(),
      admin_user: {
        id: 1,
        name: "Ayaan Admin",
        email: "admin@ayaanclothing.com",
      },
    });

    this.setItem(STORAGE_KEYS.INVENTORY, inventoryList);

    // Sync product in mockStore.products
    const prodId = payload.product_id || item.product_id || item.product?.id;
    if (prodId) {
      const products = this.getProducts();
      const pIndex = products.findIndex((p) => String(p.id) === String(prodId) || p.productId === prodId);
      if (pIndex >= 0) {
        products[pIndex].stock = result;
        products[pIndex].availableStock = result;
        products[pIndex].onHandStock = result;
        if (result > 0 && products[pIndex].isSoldOut) {
          products[pIndex].isSoldOut = false;
        } else if (result <= 0) {
          products[pIndex].isSoldOut = true;
        }
        this.setItem(STORAGE_KEYS.PRODUCTS, products);
      }
    }

    return item;
  }

  // ==========================================
  // COUPONS
  // ==========================================
  getCoupons(): CouponRecord[] {
    const list = this.getItem<CouponRecord[]>(STORAGE_KEYS.COUPONS, INITIAL_MOCK_COUPONS);
    if (Array.isArray(list)) {
      const existingCodes = new Set(list.map((c) => (c.code || "").toUpperCase().trim()));
      const missing = INITIAL_MOCK_COUPONS.filter(
        (c) => !existingCodes.has((c.code || "").toUpperCase().trim())
      );
      if (missing.length > 0) {
        const merged = [...list, ...missing];
        this.setItem(STORAGE_KEYS.COUPONS, merged);
        return merged;
      }
      return list;
    }
    return list;
  }

  saveCoupon(couponData: Partial<CouponRecord>): CouponRecord {
    const coupons = [...this.getCoupons()];
    const existingIndex = coupons.findIndex((c) => c.id === couponData.id);

    let saved: CouponRecord;
    if (existingIndex >= 0) {
      saved = { ...coupons[existingIndex], ...couponData } as CouponRecord;
      coupons[existingIndex] = saved;
    } else {
      saved = {
        id: Date.now(),
        code: (couponData.code || "DISCOUNT").toUpperCase().trim(),
        discount_type: couponData.discount_type || "percentage",
        discount_value: couponData.discount_value || 10,
        min_spend: couponData.min_spend ?? 500,
        max_discount: couponData.max_discount,
        usage_limit: couponData.usage_limit,
        usage_count: couponData.usage_count || 0,
        starts_at: couponData.starts_at || new Date().toISOString(),
        expires_at: couponData.expires_at,
        is_active: couponData.is_active ?? true,
        created_at: new Date().toISOString(),
      };
      coupons.unshift(saved);
    }

    this.setItem(STORAGE_KEYS.COUPONS, coupons);
    return saved;
  }

  incrementCouponUsage(codeOrId: string | number): void {
    const coupons = this.getCoupons();
    const clean = String(codeOrId).toUpperCase().trim();
    const coupon = coupons.find(
      (c) => String(c.id) === String(codeOrId) || (c.code || "").toUpperCase().trim() === clean
    );
    if (coupon) {
      coupon.usage_count = (coupon.usage_count || 0) + 1;
      this.saveCoupon(coupon);
    }
  }

  deleteCoupon(id: number | string): boolean {
    const coupons = this.getCoupons().filter((c) => String(c.id) !== String(id));
    this.setItem(STORAGE_KEYS.COUPONS, coupons);
    return true;
  }

  // ==========================================
  // COUPON ADMIN BINDINGS (Prompt 1)
  // ==========================================
  getCouponBindings(params?: { search?: string; admin_id?: number; coupon_id?: number }): any[] {
    let list = this.getItem<any[]>("ayaan_mock_coupon_bindings", []);
    if (params?.admin_id) {
      list = list.filter((b) => b.admin_user_id === params.admin_id);
    }
    if (params?.coupon_id) {
      list = list.filter((b) => b.coupon_id === params.coupon_id);
    }
    if (params?.search) {
      const q = params.search.toLowerCase();
      list = list.filter((b) => 
        (b.coupon?.code || "").toLowerCase().includes(q) ||
        (b.adminUser?.name || "").toLowerCase().includes(q) ||
        (b.adminUser?.email || "").toLowerCase().includes(q)
      );
    }
    return list;
  }

  createCouponBinding(couponId: number, adminUserId: number, isCommissionOwner = false): any {
    const bindings = this.getCouponBindings();
    const existing = bindings.find((b) => b.coupon_id === couponId && b.admin_user_id === adminUserId);
    if (existing) {
      throw new Error("This administrator is already bound to this coupon.");
    }
    const coupons = this.getCoupons();
    const coupon = coupons.find((c) => Number(c.id) === Number(couponId));
    const user = this.getUsers().find((u) => Number(u.id) === Number(adminUserId));

    if (isCommissionOwner && coupon) {
      (coupon as any).commission_owner_user_id = adminUserId;
      (coupon as any).commission_owner = user ? { id: Number(user.id), name: user.name, email: user.email } : null;
      this.saveCoupon(coupon);
    }

    const newBinding = {
      id: Date.now(),
      coupon_id: couponId,
      admin_user_id: adminUserId,
      is_commission_owner: isCommissionOwner,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
      coupon: coupon ? {
        id: coupon.id,
        code: coupon.code,
        discount_type: coupon.discount_type,
        discount_value: coupon.discount_value,
        manager_commission_type: (coupon as any).manager_commission_type,
        manager_commission_value: (coupon as any).manager_commission_value,
        commission_owner_user_id: (coupon as any).commission_owner_user_id,
        commission_owner: (coupon as any).commission_owner,
        is_active: coupon.is_active,
      } : undefined,
      adminUser: user ? {
        id: Number(user.id),
        name: user.name,
        email: user.email,
        role: String(user.role || "admin"),
        status: (user as any).status || (user.is_active !== false ? "active" : "inactive"),
      } : undefined,
    };
    bindings.unshift(newBinding);
    this.setItem("ayaan_mock_coupon_bindings", bindings);
    return newBinding;
  }

  setCouponCommissionOwner(couponId: number, adminUserId: number | null): any {
    const coupons = this.getCoupons();
    const coupon = coupons.find((c) => Number(c.id) === Number(couponId));
    if (!coupon) throw new Error("Coupon not found");
    const user = adminUserId ? this.getUsers().find((u) => Number(u.id) === Number(adminUserId)) : null;
    (coupon as any).commission_owner_user_id = adminUserId;
    (coupon as any).commission_owner = user ? { id: Number(user.id), name: user.name, email: user.email } : null;
    this.saveCoupon(coupon);
    return coupon;
  }

  deleteCouponBinding(bindingId: number): boolean {
    const bindings = this.getCouponBindings();
    const binding = bindings.find((b) => Number(b.id) === Number(bindingId));
    if (binding) {
      const coupon = this.getCoupons().find((c) => Number(c.id) === Number(binding.coupon_id));
      if (coupon && Number((coupon as any).commission_owner_user_id) === Number(binding.admin_user_id)) {
        throw new Error("Cannot unbind administrator because they are the designated commission owner for this coupon. Please reassign or clear the commission owner first.");
      }
    }
    const remaining = bindings.filter((b) => Number(b.id) !== Number(bindingId));
    this.setItem("ayaan_mock_coupon_bindings", remaining);
    return true;
  }

  getActiveAdmins(search?: string): Array<{ id: number; name: string; email: string; role: string; status: string }> {
    let users = this.getUsers().filter((u) => u.role === "admin" && ((u as any).status || (u.is_active !== false ? "active" : "inactive")) === "active");
    if (search) {
      const q = search.toLowerCase();
      users = users.filter((u) => u.name.toLowerCase().includes(q) || u.email.toLowerCase().includes(q));
    }
    return users.map((u) => ({
      id: Number(u.id),
      name: u.name,
      email: u.email,
      role: String(u.role || "admin"),
      status: (u as any).status || "active",
    }));
  }

  // ── Coupon Sales Reporting (Prompt 2 Mock) ───────────────────────────
  getCouponSalesSummary(params?: { coupon_id?: number; date_filter?: string; start_date?: string; end_date?: string; search?: string }): any {
    const bindings = this.getCouponBindings();
    const boundCouponIds = bindings.map((b) => Number(b.coupon_id));
    const allCoupons = this.getCoupons();
    const boundCoupons = allCoupons.filter((c) => boundCouponIds.includes(Number(c.id)));

    const orders = this.getOrders().filter((o) => {
      const cid = (o as any).coupon_id ? Number((o as any).coupon_id) : null;
      if (!cid || !boundCouponIds.includes(cid)) return false;
      if (params?.coupon_id && cid !== Number(params.coupon_id)) return false;
      const status = String(o.status).toLowerCase();
      if (status === "cancelled" || status === "refunded") return false;
      return true;
    });

    const totalOrders = orders.length;
    const totalSales = orders.reduce((sum, o) => sum + Number(o.total_amount || 0), 0);
    const totalDiscounts = orders.reduce((sum, o) => sum + Number(o.discount_amount || 0), 0);

    return {
      has_bindings: bindings.length > 0,
      bound_coupons_count: boundCoupons.length,
      bound_coupons: boundCoupons.map((c) => ({
        id: Number(c.id),
        code: c.code,
        discount_type: c.discount_type,
        discount_value: Number(c.discount_value),
        is_active: Boolean(c.is_active),
      })),
      total_orders: totalOrders,
      total_sales: Math.round(totalSales * 100) / 100,
      total_customer_discounts: Math.round(totalDiscounts * 100) / 100,
      total_discounts: Math.round(totalDiscounts * 100) / 100,
      legacy_unknown_discount_orders: 0,
      total_manager_earnings: Math.round(totalDiscounts * 0.5 * 100) / 100,
      currency: "USD",
    };
  }

  getCouponSalesOrders(params?: { coupon_id?: number; admin_id?: number; order_status?: string; date_filter?: string; start_date?: string; end_date?: string; search?: string; sort?: string; page?: number; per_page?: number | string }): any {
    const bindings = this.getCouponBindings();
    const boundCouponIds = bindings.map((b) => Number(b.coupon_id));
    const coupons = this.getCoupons();

    let list = this.getOrders().filter((o) => {
      const cid = (o as any).coupon_id ? Number((o as any).coupon_id) : null;
      if (!cid || !boundCouponIds.includes(cid)) return false;
      if (params?.coupon_id && cid !== Number(params.coupon_id)) return false;
      const status = String(o.status).toLowerCase();
      if (status === "cancelled" || status === "refunded") return false;
      return true;
    });

    if (params?.search) {
      const q = params.search.toLowerCase().trim();
      list = list.filter((o) => 
        o.order_number?.toLowerCase().includes(q) ||
        o.email?.toLowerCase().includes(q) ||
        o.shipping_name?.toLowerCase().includes(q)
      );
    }

    if (params?.sort === "oldest") {
      list.sort((a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime());
    } else if (params?.sort === "highest_value") {
      list.sort((a, b) => Number(b.total_amount || 0) - Number(a.total_amount || 0));
    } else if (params?.sort === "lowest_value") {
      list.sort((a, b) => Number(a.total_amount || 0) - Number(b.total_amount || 0));
    } else {
      list.sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
    }

    const page = params?.page || 1;
    const isAll = params?.per_page === "all";
    const numericPerPage = isAll ? Math.max(1, list.length) : Number(params?.per_page) || 20;
    const total = list.length;
    const start = isAll ? 0 : (page - 1) * numericPerPage;
    const slice = (isAll ? list : list.slice(start, start + numericPerPage)).map((o) => {
      const coupon = coupons.find((c) => Number(c.id) === Number((o as any).coupon_id));
      return {
        id: String(o.id),
        order_number: o.order_number,
        status: o.status,
        payment_status: o.payment_status,
        fulfillment_status: o.fulfillment_status,
        currency: o.currency || "USD",
        subtotal: Number(o.subtotal || 0),
        shipping_cost: Number(o.shipping_cost || 0),
        tax_amount: Number(o.tax_amount || 0),
        discount_amount: Number(o.discount_amount || 0),
        total_amount: Number(o.total_amount || 0),
        coupon_id: (o as any).coupon_id ? String((o as any).coupon_id) : null,
        coupon_code: coupon ? coupon.code : (o as any).coupon_code || null,
        coupon: coupon ? {
          id: String(coupon.id),
          code: coupon.code,
          discount_type: coupon.discount_type,
          discount_value: Number(coupon.discount_value),
        } : null,
        email: o.email,
        shipping_name: o.shipping_name,
        placed_at: o.placed_at || o.created_at,
        created_at: o.created_at,
      };
    });

    return {
      data: slice,
      current_page: isAll ? 1 : page,
      last_page: isAll ? 1 : (Math.ceil(total / numericPerPage) || 1),
      per_page: params?.per_page || 20,
      total,
      from: total > 0 ? start + 1 : null,
      to: total > 0 ? (isAll ? total : Math.min(start + numericPerPage, total)) : null,
    };
  }

  getCouponsOverview(params?: { search?: string }): any[] {
    const coupons = this.getCoupons();
    const bindings = this.getCouponBindings();
    const admins = this.getActiveAdmins();
    const orders = this.getOrders();

    return coupons.map((c) => {
      const boundAdminIds = bindings.filter((b) => Number(b.coupon_id) === Number(c.id)).map((b) => Number(b.admin_user_id));
      const boundAdminsList = admins.filter((a) => boundAdminIds.includes(Number(a.id)));
      const couponOrders = orders.filter((o) => (o as any).coupon_id && Number((o as any).coupon_id) === Number(c.id));
      const ordersCount = couponOrders.length;
      const salesValue = couponOrders.reduce((sum, o) => sum + Number(o.total_amount || 0), 0);
      const totalDiscount = couponOrders.reduce((sum, o) => sum + Number(o.discount_amount || 0), 0);

      const isExpired = c.expires_at ? new Date(c.expires_at).getTime() < Date.now() : false;
      const status = !c.is_active ? "inactive" : isExpired ? "expired" : "active";

      return {
        id: Number(c.id),
        code: c.code,
        status,
        is_active: Boolean(c.is_active),
        discount_type: c.discount_type,
        discount_value: Number(c.discount_value),
        min_spend: Number(c.min_spend || 0),
        max_discount: c.max_discount ? Number(c.max_discount) : null,
        manager_commission_type: (c as any).manager_commission_type || null,
        manager_commission_value: (c as any).manager_commission_value !== undefined ? Number((c as any).manager_commission_value) : null,
        commission_owner: (c as any).commission_owner || null,
        usage_limit: c.usage_limit ? Number(c.usage_limit) : null,
        usage_count: Number(c.usage_count || 0),
        remaining_usage: c.usage_limit ? Math.max(0, Number(c.usage_limit) - Number(c.usage_count || 0)) : null,
        starts_at: c.starts_at || null,
        expires_at: c.expires_at || null,
        orders_count: ordersCount,
        sales_value: Math.round(salesValue * 100) / 100,
        total_customer_discounts: Math.round(totalDiscount * 100) / 100,
        total_discount: Math.round(totalDiscount * 100) / 100,
        legacy_unknown_discount_orders: 0,
        total_manager_earnings: Math.round(totalDiscount * 0.5 * 100) / 100,
        bound_admins: boundAdminsList.map((a) => ({ id: a.id, name: a.name, email: a.email })),
      };
    });
  }

  getCouponSalesOrder(id: number | string): any {
    return this.getOrders().find((o) => String(o.id) === String(id) || o.order_number === String(id)) || null;
  }

  exportCouponSalesCsv(params?: { coupon_id?: number; date_filter?: string; start_date?: string; end_date?: string; search?: string; sort?: string }): Blob {
    const ordersRes = this.getCouponSalesOrders({ ...params, page: 1, per_page: 10000 });
    const rows = [
      ["Order Number", "Order Date", "Customer", "Coupon", "Discount", "Order Total", "Status"]
    ];

    for (const o of ordersRes.data) {
      rows.push([
        o.order_number,
        o.created_at,
        o.shipping_name || o.email || "Customer",
        o.coupon_code || "N/A",
        Number(o.discount_amount || 0).toFixed(2),
        Number(o.total_amount || 0).toFixed(2),
        o.status || "Pending",
      ]);
    }

    const csvContent = "\uFEFF" + rows.map((r) => r.map((cell: any) => `"${String(cell).replace(/"/g, '""')}"`).join(",")).join("\n");
    return new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
  }

  // ==========================================
  // BUSINESS PROFILE & PREFERENCES
  // ==========================================
  getBusinessProfile(): BusinessProfile {
    return this.getItem<BusinessProfile>(STORAGE_KEYS.BUSINESS_PROFILE, BUSINESS_PROFILE);
  }

  saveBusinessProfile(data: Partial<BusinessProfile>): BusinessProfile {
    const current = this.getBusinessProfile();
    const updated: BusinessProfile = {
      ...current,
      ...data,
      address: {
        ...current.address,
        ...(data.address || {}),
      },
      contact: {
        ...current.contact,
        ...(data.contact || {}),
      },
      // Strictly preserve approved Pubali Bank Limited export wire details
      banking: {
        ...BUSINESS_PROFILE.banking,
        ...(data.banking || {}),
        bankName: "Pubali Bank Limited",
        accountTitle: "M/S AYAAN  CLOTHING",
        accountNo: "1788-901-044316",
        accountNumber: "1788-901-044316",
        swiftCode: "PUBABDDH210",
        bankAddress: "Nawabpur Road Branch,\n125 Nawabpur Road,\nDhaka-1100,\nBangladesh",
        branch: "Nawabpur Road Branch",
        routingNumber: null,
      },
    };
    this.setItem(STORAGE_KEYS.BUSINESS_PROFILE, updated);
    return updated;
  }

  getSystemPreferences(): SystemPreferences {
    return this.getItem<SystemPreferences>(STORAGE_KEYS.SYSTEM_PREFERENCES, INITIAL_SYSTEM_PREFERENCES);
  }

  saveSystemPreferences(data: Partial<SystemPreferences>): SystemPreferences {
    const current = this.getSystemPreferences();
    const updated: SystemPreferences = {
      ...current,
      ...data,
      currency: "USD", // Strictly USD
      updated_at: new Date().toISOString(),
    };
    this.setItem(STORAGE_KEYS.SYSTEM_PREFERENCES, updated);
    return updated;
  }

  // ==========================================
  // RESET ALL DEMO DATA
  // ==========================================
  resetAllMockData(): void {
    this.inMemoryCache = {};

    if (typeof window !== "undefined") {
      try {
        localStorage.removeItem(STORAGE_KEYS.PRODUCTS);
        localStorage.removeItem(STORAGE_KEYS.CATEGORIES);
        localStorage.removeItem(STORAGE_KEYS.BRANDS);
        localStorage.removeItem(STORAGE_KEYS.USERS);
        localStorage.removeItem(STORAGE_KEYS.ACTIVE_USER);
        localStorage.removeItem(STORAGE_KEYS.AUTH_TOKEN);
        localStorage.removeItem(STORAGE_KEYS.ORDERS);
        localStorage.removeItem(STORAGE_KEYS.RFQS);
        localStorage.removeItem(STORAGE_KEYS.QUOTATIONS);
        localStorage.removeItem(STORAGE_KEYS.INVENTORY);
        localStorage.removeItem(STORAGE_KEYS.WAREHOUSES);
        localStorage.removeItem(STORAGE_KEYS.COUPONS);
        localStorage.removeItem(STORAGE_KEYS.BUSINESS_PROFILE);
        localStorage.removeItem(STORAGE_KEYS.SYSTEM_PREFERENCES);
        localStorage.removeItem(STORAGE_KEYS.CART);
        localStorage.removeItem(STORAGE_KEYS.WISHLIST);
        localStorage.removeItem("ayaan_customer_addresses_v1");
        localStorage.removeItem("ayaan_recent_searches");
      } catch {
        // Ignore
      }
    }

    // Re-seed baseline data
    this.setItem(STORAGE_KEYS.PRODUCTS, INITIAL_MOCK_PRODUCTS);
    this.setItem(STORAGE_KEYS.CATEGORIES, INITIAL_MOCK_CATEGORIES);
    this.setItem(STORAGE_KEYS.BRANDS, INITIAL_MOCK_BRANDS);
    this.setItem(STORAGE_KEYS.USERS, INITIAL_MOCK_USERS);
    this.setItem(STORAGE_KEYS.ORDERS, INITIAL_MOCK_ORDERS);
    this.setItem(STORAGE_KEYS.RFQS, INITIAL_MOCK_RFQS);
    this.setItem(STORAGE_KEYS.QUOTATIONS, INITIAL_MOCK_QUOTATIONS);
    this.setItem(STORAGE_KEYS.INVENTORY, INITIAL_MOCK_INVENTORY);
    this.setItem(STORAGE_KEYS.WAREHOUSES, INITIAL_MOCK_WAREHOUSES);
    this.setItem(STORAGE_KEYS.COUPONS, INITIAL_MOCK_COUPONS);
    this.setItem(STORAGE_KEYS.BUSINESS_PROFILE, BUSINESS_PROFILE);
    this.setItem(STORAGE_KEYS.SYSTEM_PREFERENCES, INITIAL_SYSTEM_PREFERENCES);
    this.setItem(STORAGE_KEYS.ACTIVE_USER, null);

    if (typeof window !== "undefined") {
      window.dispatchEvent(new CustomEvent("ayaan:data-reset", { detail: { timestamp: Date.now() } }));
    }
  }

  formatSuffix(n: number): string {
    return n < 10 ? `0${n}` : `${n}`;
  }

  resolveUniqueSlug(candidate: string, existingIndex: number = -1): string {
    const trimmed = candidate.trim().toLowerCase();
    if (!trimmed) return trimmed;
    const products = this.getProducts();

    // Check if initial candidate is free
    const isTaken = products.some(
      (p, idx) =>
        idx !== existingIndex &&
        (Boolean(p.slug && p.slug.trim().toLowerCase() === trimmed) ||
          (Array.isArray(p.previousSlugs) && p.previousSlugs.some((s) => String(s).toLowerCase() === trimmed)) ||
          (Array.isArray(p.previous_slugs) && p.previous_slugs.some((s) => String(s).toLowerCase() === trimmed)))
    );
    if (!isTaken) return trimmed;

    // Determine base slug:
    let baseSlug = trimmed;
    let startNum = 1;
    const leadingZeroMatch = trimmed.match(/^(.*)-(0[1-9])$/);
    if (leadingZeroMatch) {
      baseSlug = leadingZeroMatch[1];
      startNum = parseInt(leadingZeroMatch[2], 10) + 1;
    } else {
      const genericMatch = trimmed.match(/^(.*)-(1[0-9]|[2-9]\d+)$/);
      if (genericMatch) {
        const potentialBase = genericMatch[1];
        const hasBase = products.some(
          (p, idx) =>
            idx !== existingIndex &&
            Boolean(
              (p.slug && p.slug.trim().toLowerCase() === potentialBase) ||
              (p.slug && p.slug.trim().toLowerCase() === `${potentialBase}-01`) ||
              (Array.isArray(p.previousSlugs) && p.previousSlugs.some((s) => String(s).toLowerCase() === potentialBase)) ||
              (Array.isArray(p.previous_slugs) && p.previous_slugs.some((s) => String(s).toLowerCase() === potentialBase))
            )
        );
        if (hasBase) {
          baseSlug = potentialBase;
          startNum = parseInt(genericMatch[2], 10) + 1;
        }
      }
    }

    let num = startNum;
    while (true) {
      const candidateSlug = `${baseSlug}-${this.formatSuffix(num)}`;
      const conflict = products.some(
        (p, idx) =>
          idx !== existingIndex &&
          (Boolean(p.slug && p.slug.trim().toLowerCase() === candidateSlug) ||
            (Array.isArray(p.previousSlugs) && p.previousSlugs.some((s) => String(s).toLowerCase() === candidateSlug)) ||
            (Array.isArray(p.previous_slugs) && p.previous_slugs.some((s) => String(s).toLowerCase() === candidateSlug)))
      );
      if (!conflict) {
        return candidateSlug;
      }
      num++;
    }
  }

  resolveUniqueSku(candidate: string, existingIndex: number = -1): string {
    const trimmed = candidate.trim();
    if (!trimmed) return trimmed;
    const products = this.getProducts();

    // Check if initial candidate is free
    const isTaken = products.some(
      (p, idx) => idx !== existingIndex && Boolean(p.sku && p.sku.trim().toLowerCase() === trimmed.toLowerCase())
    );
    if (!isTaken) return trimmed;

    // Determine base SKU:
    let baseSku = trimmed;
    let startNum = 1;
    const skuWithSuffixMatch = trimmed.match(/^(.*-[0-9]{4})-(\d+)$/i);
    if (skuWithSuffixMatch) {
      baseSku = skuWithSuffixMatch[1];
      startNum = parseInt(skuWithSuffixMatch[2], 10) + 1;
    } else {
      const leadingZeroMatch = trimmed.match(/^(.*)-(0[1-9])$/);
      if (leadingZeroMatch) {
        baseSku = leadingZeroMatch[1];
        startNum = parseInt(leadingZeroMatch[2], 10) + 1;
      } else {
        const genericMatch = trimmed.match(/^(.*)-(1[0-9]|[2-9]\d+)$/);
        if (genericMatch) {
          const potentialBase = genericMatch[1];
          const hasBase = products.some(
            (p, idx) =>
              idx !== existingIndex &&
              Boolean(
                (p.sku && p.sku.trim().toLowerCase() === potentialBase.toLowerCase()) ||
                (p.sku && p.sku.trim().toLowerCase() === `${potentialBase}-01`.toLowerCase())
              )
          );
          if (hasBase) {
            baseSku = potentialBase;
            startNum = parseInt(genericMatch[2], 10) + 1;
          }
        }
      }
    }

    let num = startNum;
    while (true) {
      const candidateSku = `${baseSku}-${this.formatSuffix(num)}`;
      const conflict = products.some(
        (p, idx) => idx !== existingIndex && Boolean(p.sku && p.sku.trim().toLowerCase() === candidateSku.toLowerCase())
      );
      if (!conflict) {
        return candidateSku;
      }
      num++;
    }
  }

  checkUniqueness(params: { slug?: string; sku?: string; excludeId?: string | number; productId?: string }): {
    slug?: { requested: string; is_available: boolean; suggested: string; adjusted: boolean };
    sku?: { requested: string; is_available: boolean; suggested: string; adjusted: boolean };
    product_id?: {
      requested: string;
      normalized: string;
      is_available: boolean;
      valid_format?: boolean;
      conflict_scope?: "published" | null;
      message?: string | null;
    };
  } {
    const products = this.getProducts();
    let existingIndex = -1;
    if (params.excludeId !== undefined) {
      const idStr = String(params.excludeId);
      existingIndex = products.findIndex(
        (p) => String(p.id) === idStr
      );
    }

    const result: any = {};

    if (params.productId) {
      const requested = String(params.productId);
      const normalized = requested.trim();
      if (normalized) {
        const validFormat = normalized.length <= 255 && /^[A-Za-z0-9\-\/]+$/.test(normalized);
        if (!validFormat) {
          result.product_id = {
            requested,
            normalized,
            is_available: false,
            valid_format: false,
            conflict_scope: null,
            message:
              normalized.length > 255
                ? "Product ID must not exceed 255 characters."
                : "Product ID may only contain letters, numbers, hyphens (-), and slashes (/).",
          };
        } else {
          const conflict = products.find(
            (p, idx) =>
              idx !== existingIndex &&
              p.status === "published" &&
              !isProductDeletionExpired(p) &&
              String(p.productId || (p as any).product_id || "").trim().toLowerCase() === normalized.toLowerCase()
          );
          result.product_id = {
            requested,
            normalized,
            is_available: !conflict,
            valid_format: true,
            conflict_scope: conflict ? "published" : null,
            message: conflict ? "This Product ID is already assigned to another published product." : null,
          };
        }
      }
    }

    if (params.slug) {
      const requested = params.slug.trim().toLowerCase();
      if (requested) {
        const suggested = this.resolveUniqueSlug(requested, existingIndex);
        const isAvailable = requested === suggested;
        result.slug = {
          requested,
          is_available: isAvailable,
          suggested,
          adjusted: !isAvailable,
        };
      }
    }

    if (params.sku) {
      const requested = params.sku.trim();
      if (requested) {
        const suggested = this.resolveUniqueSku(requested, existingIndex);
        const isAvailable = requested.toLowerCase() === suggested.toLowerCase();
        result.sku = {
          requested,
          is_available: isAvailable,
          suggested,
          adjusted: !isAvailable,
        };
      }
    }

    return result;
  }
}

export const mockStore = new MockStore();

if (typeof window !== "undefined") {
  (window as any).__mockStore = mockStore;
}

