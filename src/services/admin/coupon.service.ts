import { mockStore } from "@/lib/mock-data/mock-store";
import { apiClient } from "@/services/api-client";
import { isFrontendOnly } from "@/lib/frontend-mode";

export type CouponDiscountType = "percentage" | "flat";
export type PromoDiscountType = CouponDiscountType;

export interface CouponRecord {
  id: number;
  code: string;
  discount_type: CouponDiscountType;
  discount_value: number;
  min_spend: number; // Minimum Order Amount (USD) - mandatory, must be > 0
  max_discount?: number | null;
  manager_commission_type?: "flat" | "per_piece" | "percentage" | null;
  manager_commission_value?: number | null;
  commission_owner_user_id?: number | null;
  assigned_admin_user_id?: number | null;
  commission_owner?: {
    id: number;
    name: string;
    email: string;
  } | null;
  commissionOwner?: {
    id: number;
    name: string;
    email: string;
  } | null;
  assigned_admin?: {
    id: number;
    name: string;
    email: string;
  } | null;
  assignedAdmin?: {
    id: number;
    name: string;
    email: string;
  } | null;
  admins?: Array<{
    id: number;
    name: string;
    email: string;
  }>;
  usage_limit?: number | null;
  usage_count: number;
  starts_at?: string | null;
  expires_at?: string | null;
  is_active: boolean;
  created_at: string;
}

export interface CouponAdminBindingRecord {
  id: number;
  coupon_id: number;
  admin_user_id: number;
  is_commission_owner?: boolean;
  created_by?: number | null;
  created_at: string;
  updated_at: string;
  coupon?: {
    id: number;
    code: string;
    discount_type: string;
    discount_value: number;
    min_spend?: number;
    max_discount?: number;
    manager_commission_type?: string | null;
    manager_commission_value?: number | null;
    commission_owner_user_id?: number | null;
    commission_owner?: {
      id: number;
      name: string;
      email: string;
    } | null;
    commissionOwner?: {
      id: number;
      name: string;
      email: string;
    } | null;
    is_active: boolean;
    expires_at?: string;
    usage_count: number;
  };
  adminUser?: {
    id: number;
    name: string;
    email: string;
    role: string;
    status: string;
  };
  admin_user?: {
    id: number;
    name: string;
    email: string;
    role: string;
    status: string;
  };
  creator?: {
    id: number;
    name: string;
    email: string;
  };
}

export class AdminCouponService {
  async getCoupons(params?: { status?: string; search?: string; type?: string }): Promise<CouponRecord[]> {
    if (!isFrontendOnly()) {
      const res = await apiClient.get<any>("/admin/coupons", { params });
      const list = Array.isArray(res) ? res : res?.data;
      if (Array.isArray(list)) return list;
      return [];
    }

    let list = mockStore.getCoupons();
    if (params?.type && params.type !== "all") {
      const isPerc = params.type === "percentage";
      list = list.filter((c) => (c.discount_type === "percentage") === isPerc);
    }
    if (params?.status === "active") {
      list = list.filter((c) => c.is_active);
    } else if (params?.status === "inactive") {
      list = list.filter((c) => !c.is_active);
    }
    if (params?.search) {
      const q = params.search.toLowerCase();
      list = list.filter((c) => c.code.toLowerCase().includes(q));
    }
    return list;
  }

  async createCoupon(data: Partial<CouponRecord>): Promise<CouponRecord> {
    if (!isFrontendOnly()) {
      const res = await apiClient.post<any>("/admin/coupons", data);
      return (res?.data || res) as CouponRecord;
    }
    return mockStore.saveCoupon(data);
  }

  async updateCoupon(id: number, data: Partial<CouponRecord>): Promise<CouponRecord> {
    if (!isFrontendOnly()) {
      const res = await apiClient.put<any>(`/admin/coupons/${id}`, data);
      return (res?.data || res) as CouponRecord;
    }
    return mockStore.saveCoupon({ ...data, id });
  }

  async deleteCoupon(id: number): Promise<boolean> {
    if (!isFrontendOnly()) {
      await apiClient.delete(`/admin/coupons/${id}`);
      return true;
    }
    return mockStore.deleteCoupon(id);
  }

  // ── Coupon Admin Bindings (Prompt 1) ───────────────────────────────────

  async getBindings(params?: { search?: string; admin_id?: number; coupon_id?: number }): Promise<CouponAdminBindingRecord[]> {
    if (!isFrontendOnly()) {
      const res = await apiClient.get<any>("/admin/coupon-bindings", { params });
      const list = Array.isArray(res) ? res : res?.data;
      if (Array.isArray(list)) return list;
      return [];
    }
    return mockStore.getCouponBindings(params);
  }

  async bindAdmin(couponId: number, adminUserId: number, isCommissionOwner = false): Promise<CouponAdminBindingRecord> {
    if (!isFrontendOnly()) {
      const res = await apiClient.post<any>("/admin/coupon-bindings", {
        coupon_id: couponId,
        admin_user_id: adminUserId,
        is_commission_owner: isCommissionOwner,
      });
      return (res?.data || res) as CouponAdminBindingRecord;
    }
    return mockStore.createCouponBinding(couponId, adminUserId);
  }

  async setCommissionOwner(couponId: number, adminUserId: number | null): Promise<CouponRecord> {
    if (!isFrontendOnly()) {
      const res = await apiClient.put<any>(`/admin/coupon-bindings/${couponId}/commission-owner`, {
        admin_user_id: adminUserId,
      });
      return (res?.data || res) as CouponRecord;
    }
    return mockStore.setCouponCommissionOwner(couponId, adminUserId);
  }

  async unbindAdmin(bindingId: number): Promise<boolean> {
    if (!isFrontendOnly()) {
      await apiClient.delete(`/admin/coupon-bindings/${bindingId}`);
      return true;
    }
    return mockStore.deleteCouponBinding(bindingId);
  }

  async getEligibleAdmins(search?: string): Promise<Array<{ id: number; name: string; email: string; role: string; status: string }>> {
    if (!isFrontendOnly()) {
      const res = await apiClient.get<any>("/admin/administrators", { params: { search, status: "active" } });
      const list = Array.isArray(res) ? res : res?.data;
      if (Array.isArray(list)) return list;
      return [];
    }
    return mockStore.getActiveAdmins(search);
  }

  // ── Coupon Sales Reporting (Prompt 2) ─────────────────────────────────

  async getCouponSalesSummary(params?: {
    coupon_id?: number;
    admin_id?: number;
    order_status?: string;
    date_filter?: string;
    start_date?: string;
    end_date?: string;
    search?: string;
  }): Promise<CouponSalesSummary> {
    if (!isFrontendOnly()) {
      const res = await apiClient.get<any>("/admin/coupon-sales/summary", { params });
      return (res?.data || res) as CouponSalesSummary;
    }
    return mockStore.getCouponSalesSummary(params);
  }

  async getCouponSalesOrders(params?: {
    coupon_id?: number;
    admin_id?: number;
    order_status?: string;
    date_filter?: string;
    start_date?: string;
    end_date?: string;
    search?: string;
    sort?: string;
    page?: number;
    per_page?: number | string;
  }): Promise<CouponSalesOrdersResponse> {
    if (!isFrontendOnly()) {
      const res = await apiClient.get<any>("/admin/coupon-sales/orders", { params });
      return (res?.data || res) as CouponSalesOrdersResponse;
    }
    return mockStore.getCouponSalesOrders(params);
  }

  async getCouponsOverview(params?: { search?: string }): Promise<CouponPerformanceRecord[]> {
    if (!isFrontendOnly()) {
      const res = await apiClient.get<any>("/admin/coupon-sales/coupons-overview", { params });
      const list = Array.isArray(res) ? res : res?.data;
      if (Array.isArray(list)) return list;
      return [];
    }
    return mockStore.getCouponsOverview(params);
  }

  async getCouponSalesOrder(id: number | string): Promise<any> {
    if (!isFrontendOnly()) {
      const res = await apiClient.get<any>(`/admin/coupon-sales/orders/${id}`);
      return res?.data || res;
    }
    return mockStore.getCouponSalesOrder(id);
  }

  async exportCouponSalesCsv(params?: {
    coupon_id?: number;
    admin_id?: number;
    order_status?: string;
    date_filter?: string;
    start_date?: string;
    end_date?: string;
    search?: string;
    sort?: string;
  }): Promise<Blob> {
    if (!isFrontendOnly()) {
      const baseUrl = apiClient.getBaseUrl();
      const token = apiClient.getToken();
      const url = new URL(`${baseUrl}/admin/coupon-sales/export`);
      if (params) {
        Object.entries(params).forEach(([key, val]) => {
          if (val !== undefined && val !== null && val !== "") {
            url.searchParams.append(key, String(val));
          }
        });
      }

      const res = await fetch(url.toString(), {
        headers: {
          Accept: "text/csv",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
      });

      if (!res.ok) {
        let msg = `Export failed with status ${res.status}`;
        try {
          const json = await res.json();
          if (json?.message) msg = json.message;
        } catch {
          // ignore
        }
        throw new Error(msg);
      }

      return await res.blob();
    }

    return mockStore.exportCouponSalesCsv(params);
  }
}

export function downloadBlob(blob: Blob, filename: string): void {
  if (typeof window === "undefined") return;
  const url = window.URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.style.display = "none";
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    window.URL.revokeObjectURL(url);
    document.body.removeChild(a);
  }, 100);
}

export interface CouponSalesSummary {
  is_super_admin?: boolean;
  has_bindings: boolean;
  has_assigned_coupons?: boolean;
  message?: string;
  bound_coupons_count: number;
  bound_coupons: Array<{
    id: number;
    code: string;
    discount_type: string;
    discount_value: number;
    is_active: boolean;
  }>;
  total_orders: number;
  total_sales: number;
  total_customer_discounts: number;
  total_discounts: number; // backward compatibility
  legacy_unknown_discount_orders: number;
  total_manager_earnings: number;
  unassigned_commissions_amount?: number;
  unassigned_commissions_orders?: number;
  legacy_unknown_commission_orders?: number;
  currency: string;
  total_coupons?: number;
  total_active_coupons?: number;
  total_inactive_coupons?: number;
  total_used_coupons?: number;
  total_remaining_usage?: number;
  eligible_admins?: Array<{
    id: number;
    name: string;
    email: string;
  }>;
}

export interface CouponPerformanceRecord {
  id: number;
  code: string;
  status: "active" | "inactive" | "expired";
  is_active: boolean;
  discount_type: string;
  discount_value: number;
  min_spend: number;
  max_discount?: number | null;
  manager_commission_type?: "flat" | "per_piece" | "percentage" | null;
  manager_commission_value?: number | null;
  commission_owner?: {
    id: number;
    name: string;
    email: string;
  } | null;
  usage_limit?: number | null;
  usage_count: number;
  remaining_usage?: number | null;
  starts_at?: string | null;
  expires_at?: string | null;
  orders_count: number;
  sales_value: number;
  total_customer_discounts: number;
  total_discount: number; // backward compatibility
  legacy_unknown_discount_orders?: number;
  total_manager_earnings: number;
  bound_admins: Array<{
    id: number;
    name: string;
    email: string;
  }>;
}

export interface CouponSalesOrderRecord {
  id: string;
  order_number: string;
  status: string;
  payment_status: string;
  fulfillment_status: string;
  currency: string;
  subtotal: number;
  shipping_cost: number;
  tax_amount: number;
  discount_amount: number;
  coupon_discount_amount?: number | null;
  is_coupon_discount_unknown?: boolean;
  coupon_manager_user_id?: string | null;
  coupon_manager_name?: string | null;
  coupon_manager_email?: string | null;
  coupon_manager_commission_type?: string | null;
  coupon_manager_commission_value?: number | null;
  coupon_manager_commission_piece_quantity?: number | null;
  coupon_commissionable_amount?: number | null;
  coupon_manager_commission_amount?: number | null;
  can_view_commission?: boolean;
  is_commission_owner?: boolean;
  manual_discount_amount?: number;
  total_amount: number;
  coupon_id?: string | null;
  coupon_code?: string | null;
  coupon?: {
    id: string;
    code: string;
    discount_type: string;
    discount_value: number;
    min_spend?: number | null;
    manager_commission_type?: string | null;
    manager_commission_value?: number | null;
    commission_owner_user_id?: number | null;
    commissionOwner?: {
      id: number;
      name: string;
      email: string;
    } | null;
  } | null;
  coupon_manager?: {
    id: number;
    name: string;
    email: string;
  } | null;
  email?: string | null;
  shipping_name?: string | null;
  shipping_phone?: string | null;
  placed_at?: string;
  created_at: string;
}

export interface CouponSalesOrdersResponse {
  data: CouponSalesOrderRecord[];
  current_page: number;
  last_page: number;
  per_page: number;
  total: number;
  from: number | null;
  to: number | null;
}

export const adminCouponService = new AdminCouponService();
