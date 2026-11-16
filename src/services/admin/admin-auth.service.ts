import { User } from "@/types/api";
import { mockStore } from "@/lib/mock-data/mock-store";
import { apiClient } from "@/services/api-client";
import { isFrontendOnly } from "@/lib/frontend-mode";
import { securityService } from "@/services/security.service";

export const ADMIN_STORAGE_KEYS = {
  ADMIN_SESSION: "ayaan_admin_session",
  ADMIN_TOKEN: "ayaan_admin_token",
};

export interface AdminLoginCredentials {
  email: string;
  password: string;
  website_url_hp?: string;
  form_token?: string;
}

export interface AdminAuthResponse {
  user: User;
  token: string;
}

export class AdminAuthService {
  /**
   * Retrieves the currently authenticated admin user from the dedicated admin session storage.
   */
  getAdminUser(): User | null {
    if (typeof window === "undefined") return null;
    try {
      const raw = localStorage.getItem(ADMIN_STORAGE_KEYS.ADMIN_SESSION);
      if (!raw) return null;
      const user = JSON.parse(raw) as User;
      if (user && user.role === "admin") {
        return user;
      }
      return null;
    } catch {
      return null;
    }
  }

  /**
   * Retrieves the raw admin token from localStorage.
   */
  getAdminToken(): string | null {
    if (typeof window === "undefined") return null;
    return localStorage.getItem(ADMIN_STORAGE_KEYS.ADMIN_TOKEN);
  }

  /**
   * Validates the active admin session with the Laravel backend.
   * If the token is expired or unauthorized, clears local session and returns null.
   */
  async verifyAdminSession(): Promise<User | null> {
    if (typeof window === "undefined") return null;

    const token = this.getAdminToken();
    if (!token) {
      return null;
    }

    if (!isFrontendOnly()) {
      try {
        const res = await apiClient.get<any>("/auth/me", { token });
        const userData = "data" in res && res.data ? res.data : res;
        if (userData && userData.role === "admin") {
          localStorage.setItem(ADMIN_STORAGE_KEYS.ADMIN_SESSION, JSON.stringify(userData));
          apiClient.setAdminToken(token);
          return userData;
        }
        // Account does not have admin privileges
        this.clearAdminSession();
        return null;
      } catch (err: any) {
        if (err?.status === 401 || err?.status === 403) {
          this.clearAdminSession();
          return null;
        }
        // Fallback to cached admin user if transient network error
        return this.getAdminUser();
      }
    }

    return this.getAdminUser();
  }

  /**
   * Clears all local admin session artifacts.
   */
  clearAdminSession(): void {
    if (typeof window !== "undefined") {
      const hadSession = Boolean(
        localStorage.getItem(ADMIN_STORAGE_KEYS.ADMIN_SESSION) ||
        localStorage.getItem(ADMIN_STORAGE_KEYS.ADMIN_TOKEN)
      );
      localStorage.removeItem(ADMIN_STORAGE_KEYS.ADMIN_SESSION);
      localStorage.removeItem(ADMIN_STORAGE_KEYS.ADMIN_TOKEN);
      if (hadSession) {
        window.dispatchEvent(new CustomEvent("ayaan:admin-auth-changed", { detail: { user: null } }));
      }
    }
  }

  /**
   * Authenticates an administrator against Laravel backend (or mockStore fallback in frontend-only mode)
   * and establishes an isolated admin session.
   */
  async loginAdmin(credentials: AdminLoginCredentials): Promise<AdminAuthResponse> {
    const email = (credentials.email || "").trim().toLowerCase();
    const password = credentials.password || "";

    if (!isFrontendOnly()) {
      let tokenToUse = credentials.form_token;
      if (!tokenToUse) {
        tokenToUse = (await securityService.getFormToken("admin-login")) || undefined;
      }
      const headers: Record<string, string> = {};
      if (tokenToUse) {
        headers["X-Form-Token"] = tokenToUse;
      }
      const payload: Record<string, any> = {
        email,
        password,
        website_url_hp: credentials.website_url_hp ?? "",
      };

      const res = await apiClient.post<any>("/auth/admin/login", payload, { headers });
      const authData = "data" in res && res.data ? res.data : res;
      const user = authData?.user;
      const token = authData?.token;

      if (!user) {
        throw new Error("Invalid response received from authentication server.");
      }

      if (user.role !== "admin") {
        throw new Error("Access Denied: This account does not possess administrator privileges.");
      }

      if (typeof window !== "undefined") {
        localStorage.setItem(ADMIN_STORAGE_KEYS.ADMIN_SESSION, JSON.stringify(user));
        localStorage.setItem(ADMIN_STORAGE_KEYS.ADMIN_TOKEN, token);
        window.dispatchEvent(new CustomEvent("ayaan:admin-auth-changed", { detail: { user, token } }));
      }
      apiClient.setAdminToken(token);

      // In addition to server-side Set-Cookie in admin login response, explicitly synchronize preview grant
      await this.requestPreviewGrant().catch(() => {});

      return { user, token };
    }

    const user = mockStore.getUserByEmail(email);

    if (!user) {
      throw new Error("Administrator account not found with the provided email.");
    }

    if (user.password && user.password !== password) {
      throw new Error("Invalid administrator password provided.");
    }

    if (user.role !== "admin") {
      throw new Error("Access Denied: This account does not possess administrator privileges.");
    }

    const token = `admin_token_${user.id}_${Date.now()}`;

    if (typeof window !== "undefined") {
      localStorage.setItem(ADMIN_STORAGE_KEYS.ADMIN_SESSION, JSON.stringify(user));
      localStorage.setItem(ADMIN_STORAGE_KEYS.ADMIN_TOKEN, token);
      window.dispatchEvent(new CustomEvent("ayaan:admin-auth-changed", { detail: { user, token } }));
    }

    return { user, token };
  }

  /**
   * Acquires or renews a short-lived storefront preview grant from Laravel.
   * Establishes the HttpOnly SameSite cookie for seamless storefront browsing.
   */
  async requestPreviewGrant(): Promise<boolean> {
    if (typeof window === "undefined" || isFrontendOnly()) return false;
    const token = this.getAdminToken();
    if (!token) return false;

    try {
      await apiClient.post("/admin/preview-grant", {}, { token });
      return true;
    } catch (err) {
      console.warn("Notice: Failed to establish storefront preview grant:", err);
      return false;
    }
  }

  /**
   * Revokes all active preview grants and purges the preview cookie.
   */
  async revokePreviewGrant(): Promise<boolean> {
    if (typeof window === "undefined" || isFrontendOnly()) return false;
    const token = this.getAdminToken();

    try {
      await apiClient.delete("/admin/preview-grant", { token: token || undefined });
      return true;
    } catch (err) {
      console.warn("Notice: Failed to revoke storefront preview grant:", err);
      return false;
    }
  }

  /**
   * Terminates ONLY the admin session without affecting customer storefront sessions.
   */
  async logoutAdmin(): Promise<void> {
    if (!isFrontendOnly()) {
      try {
        await apiClient.post("/auth/logout");
      } catch {}
      try {
        await this.revokePreviewGrant();
      } catch {}
    }
    this.clearAdminSession();
    apiClient.removeAdminToken();
  }

  /**
   * Starts server-side impersonation of a target administrator.
   * Strictly requires Super Administrator authority.
   */
  async impersonate(adminId: number | string): Promise<any> {
    const res = await apiClient.post<any>(`/admin/administrators/${adminId}/impersonate`);
    return res?.data || res;
  }

  /**
   * Exits active server-side impersonation and restores Super Admin context.
   */
  async exitImpersonation(): Promise<any> {
    const res = await apiClient.post<any>("/admin/impersonation/exit");
    return res?.data || res;
  }

  /**
   * Retrieves active impersonation status from backend.
   */
  async getImpersonationStatus(): Promise<{ active: boolean; session?: any }> {
    try {
      const res = await apiClient.get<any>("/admin/impersonation/status");
      return res?.data || res || { active: false };
    } catch {
      return { active: false };
    }
  }

  /**
   * Prepares demo admin credentials matching Phase 7 specifications.
   */
  getDemoCredentials(): { email: string; password: string; name: string } {
    return {
      email: "admin@ayaanclothing.com",
      password: "password123",
      name: "Ayaan Admin",
    };
  }
}

export const adminAuthService = new AdminAuthService();
