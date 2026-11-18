import { apiClient } from "@/services/api-client";
import { isFrontendOnly } from "@/lib/frontend-mode";
import { mockStore } from "@/lib/mock-data/mock-store";
import { AdminPermissionsProvenance } from "./rbac.service";

export interface AdminAssignedCoupon {
  id: number;
  code: string;
  discount_type: string;
  discount_value: number;
  is_active: boolean;
}

export interface AdminRoleItem {
  id: number;
  name: string;
  slug: string;
  is_system: boolean;
  is_active?: boolean;
}

export interface AdminUserRecord {
  id: number | string;
  name: string;
  email: string;
  role: "admin";
  status: "active" | "inactive" | "pending_activation";
  is_super_admin: boolean;
  access_level?: string;
  phone?: string;
  company_name?: string;
  avatar_url?: string;
  is_demo?: boolean;
  password_change_required?: boolean;
  invitation_status?: "pending" | "sent" | "completed" | "failed" | null;
  invitation_sent_at?: string;
  invitation_error?: string;
  roles?: AdminRoleItem[];
  role_count?: number;
  direct_permissions?: { id: number; name: string; slug: string; module: string }[];
  direct_permissions_count?: number;
  effective_permissions_count?: number;
  effective_permissions?: string[];
  assigned_coupons?: AdminAssignedCoupon[];
  assigned_coupons_count?: number;
  created_at?: string;
  updated_at?: string;
}

export interface CreateAdminUserInput {
  name: string;
  email: string;
  password?: string;
  phone?: string;
  status?: "active" | "inactive" | "pending_activation";
  send_invitation?: boolean;
  role_slugs?: string[];
  direct_permission_slugs?: string[];
  coupon_ids?: number[];
  access_level?: string;
}

export interface UpdateAdminUserInput {
  name?: string;
  email?: string;
  password?: string;
  password_confirmation?: string;
  phone?: string;
  status?: "active" | "inactive" | "pending_activation";
  role_slugs?: string[];
  direct_permission_slugs?: string[];
  coupon_ids?: number[];
  access_level?: string;
}

export class AdminUserService {
  /**
   * GET /api/v1/admin/administrators
   * Fetch dedicated list of system administrators with RBAC roles and effective permissions.
   */
  async getAdminUsers(params?: { search?: string; status?: string; role?: string }): Promise<AdminUserRecord[]> {
    if (!isFrontendOnly()) {
      try {
        const res = await apiClient.get<any>("/admin/administrators", { params });
        const list = res?.data || res;
        if (Array.isArray(list)) {
          return list.map((a: any) => ({
            id: a.id,
            name: a.name,
            email: a.email,
            role: "admin" as const,
            status: a.status || "active",
            is_super_admin: Boolean(a.is_super_admin),
            access_level: a.access_level || (a.is_super_admin ? "super_admin" : "admin"),
            phone: a.phone || "",
            company_name: a.company_name || "Ayaan Sourcing Ltd.",
            avatar_url: a.avatar_url,
            is_demo: Boolean(a.is_demo),
            password_change_required: Boolean(a.password_change_required),
            invitation_status: a.invitation_status || null,
            invitation_sent_at: a.invitation_sent_at,
            invitation_error: a.invitation_error,
            roles: Array.isArray(a.roles) ? a.roles : [],
            role_count: a.role_count ?? (Array.isArray(a.roles) ? a.roles.length : 0),
            direct_permissions: Array.isArray(a.direct_permissions) ? a.direct_permissions : [],
            direct_permissions_count: a.direct_permissions_count ?? (Array.isArray(a.direct_permissions) ? a.direct_permissions.length : 0),
            effective_permissions_count: a.effective_permissions_count ?? (a.effective_permissions ? a.effective_permissions.length : 0),
            effective_permissions: Array.isArray(a.effective_permissions) ? a.effective_permissions : [],
            assigned_coupons: Array.isArray(a.assigned_coupons) ? a.assigned_coupons : [],
            assigned_coupons_count: a.assigned_coupons_count ?? (Array.isArray(a.assigned_coupons) ? a.assigned_coupons.length : 0),
            created_at: a.created_at,
            updated_at: a.updated_at,
          }));
        }
      } catch (err) {
        console.warn("Failed to fetch admin users from backend API, falling back to local store:", err);
      }
    }

    // Local / Mock fallback: filter strictly to admin accounts only
    let admins = mockStore.getUsers().filter((u) => u.role === "admin");

    if (params?.search) {
      const q = params.search.toLowerCase().trim();
      admins = admins.filter(
        (a) =>
          a.name.toLowerCase().includes(q) ||
          a.email.toLowerCase().includes(q) ||
          (a.phone && a.phone.toLowerCase().includes(q))
      );
    }

    return admins.map((a) => ({
      id: a.id,
      name: a.name,
      email: a.email,
      role: "admin" as const,
      status: ((a as any).status as "active" | "inactive") || "active",
      is_super_admin: Boolean((a as any).is_super_admin),
      access_level: (a as any).access_level || "super_admin",
      phone: a.phone || "",
      company_name: a.company_name || "Ayaan Sourcing Ltd.",
      avatar_url: a.avatar_url,
      is_demo: Boolean((a as any).is_demo),
      roles: [],
      role_count: 0,
      effective_permissions_count: 0,
      effective_permissions: [],
      created_at: a.created_at || new Date().toISOString(),
      updated_at: (a as any).updated_at || new Date().toISOString(),
    }));
  }

  /**
   * Alias for getAdminUsers
   */
  async getAdministrators(params?: { search?: string; status?: string; role?: string }): Promise<AdminUserRecord[]> {
    return this.getAdminUsers(params);
  }

  /**
   * GET /api/v1/admin/administrators/{id}
   */
  async getAdminUserById(id: number | string): Promise<AdminUserRecord> {
    if (!isFrontendOnly()) {
      try {
        const res = await apiClient.get<any>(`/admin/administrators/${id}`);
        const data = res?.data || res;
        return {
          id: data.id,
          name: data.name,
          email: data.email,
          role: "admin",
          status: data.status || "active",
          is_super_admin: Boolean(data.is_super_admin),
          access_level: data.access_level || (data.is_super_admin ? "super_admin" : "admin"),
          phone: data.phone || "",
          company_name: data.company_name,
          avatar_url: data.avatar_url,
          roles: Array.isArray(data.roles) ? data.roles : [],
          role_count: data.role_count ?? (Array.isArray(data.roles) ? data.roles.length : 0),
          direct_permissions: Array.isArray(data.direct_permissions) ? data.direct_permissions : [],
          direct_permissions_count: data.direct_permissions_count ?? (Array.isArray(data.direct_permissions) ? data.direct_permissions.length : 0),
          effective_permissions_count: data.effective_permissions_count ?? (data.effective_permissions ? data.effective_permissions.length : 0),
          effective_permissions: Array.isArray(data.effective_permissions) ? data.effective_permissions : [],
          assigned_coupons: Array.isArray(data.assigned_coupons) ? data.assigned_coupons : [],
          assigned_coupons_count: data.assigned_coupons_count ?? (Array.isArray(data.assigned_coupons) ? data.assigned_coupons.length : 0),
          created_at: data.created_at,
          updated_at: data.updated_at,
        };
      } catch (err) {
        console.warn("Failed to fetch admin user by ID from API:", err);
      }
    }

    const u = mockStore.getUserById(id);
    if (!u || u.role !== "admin") {
      throw new Error("Administrator account not found");
    }

    return {
      id: u.id,
      name: u.name,
      email: u.email,
      role: "admin",
      status: ((u as any).status as "active" | "inactive") || "active",
      is_super_admin: Boolean((u as any).is_super_admin),
      access_level: (u as any).access_level || "super_admin",
      phone: u.phone || "",
      company_name: u.company_name,
      avatar_url: u.avatar_url,
      roles: [],
      role_count: 0,
      direct_permissions: [],
      direct_permissions_count: 0,
      effective_permissions_count: 0,
      effective_permissions: [],
      assigned_coupons: [],
      assigned_coupons_count: 0,
      created_at: u.created_at,
    };
  }

  /**
   * POST /api/v1/admin/administrators
   */
  async createAdminUser(payload: CreateAdminUserInput): Promise<AdminUserRecord> {
    if (!isFrontendOnly()) {
      const res = await apiClient.post<any>("/admin/administrators", payload);
      const data = res?.data || res;
      return {
        id: data.id,
        name: data.name,
        email: data.email,
        role: "admin",
        status: data.status || "active",
        is_super_admin: Boolean(data.is_super_admin),
        access_level: data.access_level || "admin",
        phone: data.phone || "",
        roles: Array.isArray(data.roles) ? data.roles : [],
        role_count: data.role_count ?? (Array.isArray(data.roles) ? data.roles.length : 0),
        direct_permissions: Array.isArray(data.direct_permissions) ? data.direct_permissions : [],
        direct_permissions_count: data.direct_permissions_count ?? (Array.isArray(data.direct_permissions) ? data.direct_permissions.length : 0),
        effective_permissions_count: data.effective_permissions_count ?? 0,
        effective_permissions: Array.isArray(data.effective_permissions) ? data.effective_permissions : [],
        assigned_coupons: Array.isArray(data.assigned_coupons) ? data.assigned_coupons : [],
        assigned_coupons_count: data.assigned_coupons_count ?? (Array.isArray(data.assigned_coupons) ? data.assigned_coupons.length : 0),
        created_at: data.created_at,
      };
    }

    const newAdmin = mockStore.saveUser({
      name: payload.name,
      email: payload.email,
      role: "admin",
      phone: payload.phone,
      company_name: "Ayaan Sourcing Ltd.",
      status: payload.status || "active",
      is_super_admin: false,
    } as any);

    return {
      id: newAdmin.id,
      name: newAdmin.name,
      email: newAdmin.email,
      role: "admin",
      status: ((newAdmin as any).status as "active" | "inactive") || "active",
      is_super_admin: false,
      access_level: "admin",
      phone: newAdmin.phone,
      roles: [],
      role_count: 0,
      direct_permissions: [],
      direct_permissions_count: 0,
      effective_permissions_count: 0,
      effective_permissions: [],
      assigned_coupons: [],
      assigned_coupons_count: 0,
      created_at: newAdmin.created_at,
    };
  }

  /**
   * PUT /api/v1/admin/administrators/{id}
   */
  async updateAdminUser(id: number | string, payload: UpdateAdminUserInput): Promise<AdminUserRecord> {
    if (!isFrontendOnly()) {
      const res = await apiClient.put<any>(`/admin/administrators/${id}`, payload);
      const data = res?.data || res;
      return {
        id: data.id,
        name: data.name,
        email: data.email,
        role: "admin",
        status: data.status,
        is_super_admin: Boolean(data.is_super_admin),
        access_level: data.access_level,
        phone: data.phone || "",
        roles: Array.isArray(data.roles) ? data.roles : [],
        role_count: data.role_count ?? (Array.isArray(data.roles) ? data.roles.length : 0),
        direct_permissions: Array.isArray(data.direct_permissions) ? data.direct_permissions : [],
        direct_permissions_count: data.direct_permissions_count ?? (Array.isArray(data.direct_permissions) ? data.direct_permissions.length : 0),
        effective_permissions_count: data.effective_permissions_count ?? 0,
        effective_permissions: Array.isArray(data.effective_permissions) ? data.effective_permissions : [],
        assigned_coupons: Array.isArray(data.assigned_coupons) ? data.assigned_coupons : [],
        assigned_coupons_count: data.assigned_coupons_count ?? (Array.isArray(data.assigned_coupons) ? data.assigned_coupons.length : 0),
        updated_at: data.updated_at,
      };
    }

    const updated = mockStore.saveUser({
      id,
      ...(payload.name && { name: payload.name }),
      ...(payload.email && { email: payload.email }),
      ...(payload.phone !== undefined && { phone: payload.phone }),
      ...(payload.status && { status: payload.status }),
    } as any);

    if (!updated) {
      throw new Error("Failed to update administrator account in local store");
    }

    return {
      id: updated.id,
      name: updated.name,
      email: updated.email,
      role: "admin",
      status: ((updated as any).status as "active" | "inactive") || "active",
      is_super_admin: Boolean((updated as any).is_super_admin),
      access_level: "admin",
      phone: updated.phone,
      roles: [],
      role_count: 0,
      effective_permissions_count: 0,
      effective_permissions: [],
      updated_at: (updated as any).updated_at,
    };
  }

  /**
   * PATCH /api/v1/admin/administrators/{id}/status
   */
  async toggleStatus(id: number | string, status?: "active" | "inactive"): Promise<{ id: number | string; status: "active" | "inactive" }> {
    if (!isFrontendOnly()) {
      const res = await apiClient.patch<any>(`/admin/administrators/${id}/status`, { status });
      const data = res?.data || res;
      return {
        id: data.id,
        status: data.status,
      };
    }

    const user = mockStore.getUserById(id);
    if (!user) throw new Error("Administrator account not found");
    const newStatus = status || ((user as any).status === "active" ? "inactive" : "active");
    mockStore.saveUser({ id, status: newStatus } as any);
    return { id, status: newStatus };
  }

  /**
   * Alias for toggleStatus
   */
  async toggleAdminStatus(id: number | string, status?: "active" | "inactive"): Promise<{ id: number | string; status: "active" | "inactive" }> {
    return this.toggleStatus(id, status);
  }

  /**
   * POST /api/v1/admin/users/{id}/set-password
   * Administratively set password directly. Super Admin only.
   */
  async setPassword(
    id: number | string,
    payload: {
      password: string;
      password_confirmation: string;
      force_password_change?: boolean;
      reason?: string;
      confirm_super_admin?: boolean;
    }
  ): Promise<any> {
    if (!isFrontendOnly()) {
      const res = await apiClient.post<any>(`/admin/users/${id}/set-password`, payload);
      return res?.data || res;
    }
    return { success: true };
  }

  /**
   * POST /api/v1/admin/users/{id}/send-reset-link
   * Send single-use expiring password reset link. Super Admin only.
   */
  async sendResetLink(
    id: number | string,
    payload?: {
      reason?: string;
      confirm_super_admin?: boolean;
    }
  ): Promise<any> {
    if (!isFrontendOnly()) {
      const res = await apiClient.post<any>(`/admin/users/${id}/send-reset-link`, payload || {});
      return res?.data || res;
    }
    return { success: true };
  }

  /**
   * POST /api/v1/admin/administrators/{id}/resend-invitation
   * Resend account onboarding invitation to administrator. Super Admin only.
   */
  async resendInvitation(id: number | string): Promise<any> {
    if (!isFrontendOnly()) {
      const res = await apiClient.post<any>(`/admin/administrators/${id}/resend-invitation`);
      return res?.data || res;
    }
    return { success: true };
  }

  /**
   * POST /api/v1/admin/administrators/{id}/reset-password
   */
  async resetPassword(
    id: number | string,
    password: string,
    options?: {
      password_confirmation?: string;
      force_password_change?: boolean;
      reason?: string;
      confirm_super_admin?: boolean;
    }
  ): Promise<void> {
    if (!isFrontendOnly()) {
      await apiClient.post<any>(`/admin/administrators/${id}/set-password`, {
        password,
        password_confirmation: options?.password_confirmation || password,
        force_password_change: options?.force_password_change ?? true,
        reason: options?.reason,
        confirm_super_admin: options?.confirm_super_admin,
      });
      return;
    }
  }

  /**
   * GET /api/v1/admin/administrators/{id}/permissions
   */
  async getEffectivePermissions(id: number | string): Promise<AdminPermissionsProvenance> {
    const res = await apiClient.get<any>(`/admin/administrators/${id}/permissions`);
    return res?.data || res;
  }

  /**
   * PUT /api/v1/admin/administrators/{id}/permissions
   */
  async updateDirectPermissions(id: number | string, direct_permission_slugs: string[]): Promise<AdminUserRecord> {
    if (!isFrontendOnly()) {
      const res = await apiClient.put<any>(`/admin/administrators/${id}/permissions`, { direct_permission_slugs });
      const data = res?.data || res;
      return {
        ...data,
        roles: Array.isArray(data.roles) ? data.roles : [],
        direct_permissions: Array.isArray(data.direct_permissions) ? data.direct_permissions : [],
      };
    }
    return this.getAdminUserById(id);
  }

  /**
   * DELETE /api/v1/admin/administrators/{id}
   */
  async deleteAdminUser(id: number | string): Promise<void> {
    if (!isFrontendOnly()) {
      await apiClient.delete<any>(`/admin/administrators/${id}`);
      return;
    }

    const success = mockStore.deleteUser(id);
    if (!success) {
      throw new Error("Failed to delete administrator in local store");
    }
  }
}

export const adminUserService = new AdminUserService();
