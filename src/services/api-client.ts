import { ApiValidationError } from "@/types/api";
import { ADMIN_API_BASE_PATH, isAdminRoutePath } from "@/config/site-urls";

export class ApiError extends Error {
  status: number;
  errors?: Record<string, string[]>;
  data?: unknown;

  constructor(status: number, message: string, errors?: Record<string, string[]>, data?: unknown) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.errors = errors;
    this.data = data;
  }

  get isAuthError(): boolean {
    return this.status === 401;
  }

  get isForbiddenError(): boolean {
    return this.status === 403;
  }

  get isNotFoundError(): boolean {
    return this.status === 404;
  }

  get isValidationError(): boolean {
    return this.status === 422;
  }

  get isRateLimited(): boolean {
    return this.status === 429;
  }

  get isServerError(): boolean {
    return this.status >= 500 && this.status <= 599;
  }

  get isNetworkError(): boolean {
    return this.status === 0;
  }
}

interface RequestOptions extends Omit<RequestInit, "body"> {
  params?: Record<string, string | number | boolean | undefined | null>;
  body?: unknown;
  token?: string;
  suppressSessionExpired?: boolean;
  _retryCount?: number;
}

class ApiClient {
  private baseUrl: string;
  private tokenKey = "ayaan_auth_token";

  constructor() {
    let url = "/api/v1";
    if (typeof window === "undefined") {
      url = process.env.INTERNAL_API_URL || process.env.NEXT_PUBLIC_API_URL || "http://127.0.0.1:8000/api/v1";
    } else {
      url = process.env.NEXT_PUBLIC_API_URL || "/api/v1";
      if (url.startsWith("http://127.0.0.1") || url.startsWith("http://localhost")) {
        url = `${window.location.origin}/api/v1`;
      }
    }
    if (process.env.NODE_ENV === "production" && process.env.NEXT_PUBLIC_APP_ENV !== "testing" && process.env.APP_ENV !== "testing" && (url.includes(":8000") || url.includes("127.0.0.1") || url.includes("localhost"))) {
      url = "https://ayaanclothing.com/api/v1";
    }
    if (url.endsWith("/")) {
      url = url.slice(0, -1);
    }
    if (!url.includes("/api/v1") && !url.includes("/api")) {
      url = `${url}/api/v1`;
    }
    this.baseUrl = url;
  }

  public getAdminBaseUrl(): string {
    if (typeof process !== "undefined" && process.env.NEXT_PUBLIC_ADMIN_API_URL) {
      let url = process.env.NEXT_PUBLIC_ADMIN_API_URL;
      if (url.endsWith("/")) url = url.slice(0, -1);
      if (!url.includes(ADMIN_API_BASE_PATH) && !url.includes("/api")) {
        url = `${url}${ADMIN_API_BASE_PATH}`;
      }
      return url;
    }
    if (typeof window !== "undefined") {
      return `${window.location.origin}${ADMIN_API_BASE_PATH}`;
    }
    return this.baseUrl.replace(/\/api\/v1$/, ADMIN_API_BASE_PATH);
  }

  public getBaseUrl(): string {
    if (this.isAdminContext()) {
      return this.getAdminBaseUrl();
    }
    if (typeof window !== "undefined" && window.location) {
      const hostname = window.location.hostname;
      // Local development environments
      if (hostname === "localhost" || hostname === "127.0.0.1") {
        if (this.baseUrl && !this.baseUrl.includes("ayaanclothing.com") && (this.baseUrl.includes("localhost") || this.baseUrl.includes("127.0.0.1"))) {
          if (hostname === "localhost" && this.baseUrl.includes("127.0.0.1")) {
            return this.baseUrl.replace("127.0.0.1", "localhost");
          }
          if (hostname === "127.0.0.1" && this.baseUrl.includes("localhost")) {
            return this.baseUrl.replace("localhost", "127.0.0.1");
          }
          return this.baseUrl;
        }
        return `http://${hostname}:8000/api/v1`;
      }

      // Production / Staging / Any remote domain (e.g. ayaanclothing.com):
      // The browser must NEVER call 127.0.0.1:8000!
      // If baseUrl is a valid remote URL that doesn't target localhost/127.0.0.1, use it:
      if (this.baseUrl && !this.baseUrl.includes("localhost") && !this.baseUrl.includes("127.0.0.1")) {
        return this.baseUrl;
      }
      // Authoritative fallback: connect to current origin /api/v1 (reverse-proxied by Nginx)
      return `${window.location.origin}/api/v1`;
    }

    // Server-side (SSR / Next.js server runtime)
    const isTestingEnv =
      process.env.NEXT_PUBLIC_APP_ENV === "testing" || process.env.APP_ENV === "testing";

    if (process.env.INTERNAL_API_URL) {
      let internal = process.env.INTERNAL_API_URL;
      if (internal.endsWith("/")) internal = internal.slice(0, -1);
      if (process.env.NODE_ENV === "production" && !isTestingEnv && (internal.includes(":8000") || internal.includes("127.0.0.1") || internal.includes("localhost"))) {
        return "https://ayaanclothing.com/api/v1";
      }
      if (!internal.includes("/api/v1") && !internal.includes("/api")) {
        internal = `${internal}/api/v1`;
      }
      return internal;
    }

    if (process.env.NODE_ENV === "production" && !isTestingEnv && (this.baseUrl.includes("localhost") || this.baseUrl.includes("127.0.0.1"))) {
      return "https://ayaanclothing.com/api/v1";
    }

    return this.baseUrl;
  }

  public isAdminContext(): boolean {
    if (typeof window === "undefined" || !window.location) return false;
    const pathname = window.location.pathname || "";
    const port = window.location.port || "";
    const hostname = window.location.hostname || "";
    return (
      isAdminRoutePath(pathname) ||
      port === "3001" ||
      hostname.startsWith("admin.") ||
      hostname === "admin.localhost"
    );
  }

  private sanitizeStoredToken(token: string | null): string | null {
    if (!token) return null;
    if (token.startsWith("mock_token_") || token.startsWith("admin_token_usr_")) {
      const isFrontend = localStorage.getItem("ayaan_frontend_only_mode") === "true";
      if (!isFrontend) return null;
    }
    return token;
  }

  public getAdminToken(): string | null {
    if (typeof window === "undefined") return null;
    return this.sanitizeStoredToken(localStorage.getItem("ayaan_admin_token"));
  }

  public getToken(): string | null {
    if (typeof window === "undefined") return null;

    const isAdmin = this.isAdminContext();
    const adminToken = localStorage.getItem("ayaan_admin_token");
    const customerToken = localStorage.getItem(this.tokenKey);

    if (isAdmin) {
      // In Admin Context: strictly return ONLY adminToken
      return this.sanitizeStoredToken(adminToken);
    }

    // In Customer Storefront Context: strictly return ONLY customerToken
    return this.sanitizeStoredToken(customerToken);
  }

  public setToken(token: string): void {
    if (typeof window === "undefined") return;
    localStorage.setItem(this.tokenKey, token);
  }

  public setAdminToken(token: string): void {
    if (typeof window === "undefined") return;
    localStorage.setItem("ayaan_admin_token", token);
  }

  public removeToken(): void {
    if (typeof window === "undefined") return;
    localStorage.removeItem(this.tokenKey);
  }

  public removeAdminToken(): void {
    if (typeof window === "undefined") return;
    localStorage.removeItem("ayaan_admin_token");
  }

  public getSessionId(): string {
    if (typeof window === "undefined") return "";
    let sessionId = localStorage.getItem("ayaan_session_id");
    if (!sessionId) {
      if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
        sessionId = "sess_" + crypto.randomUUID().replace(/-/g, "");
      } else if (typeof crypto !== "undefined" && typeof crypto.getRandomValues === "function") {
        const bytes = new Uint8Array(16);
        crypto.getRandomValues(bytes);
        sessionId =
          "sess_" +
          Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
      } else {
        sessionId = "sess_" + Date.now().toString(36);
      }
      localStorage.setItem("ayaan_session_id", sessionId);
    }
    return sessionId;
  }

  private buildUrl(path: string, params?: Record<string, string | number | boolean | undefined | null>): string {
    let cleanPath = path.startsWith("/") ? path : `/${path}`;
    const base = this.getBaseUrl();
    if (base.endsWith(ADMIN_API_BASE_PATH)) {
      if (cleanPath.startsWith(ADMIN_API_BASE_PATH)) {
        cleanPath = cleanPath.slice(ADMIN_API_BASE_PATH.length);
      } else if (cleanPath.startsWith("/api/v1")) {
        cleanPath = cleanPath.slice(7);
      }
      if (!cleanPath.startsWith("/")) cleanPath = `/${cleanPath}`;
    } else if (base.endsWith("/api/v1") && cleanPath.startsWith("/api/v1")) {
      cleanPath = cleanPath.slice(7);
      if (!cleanPath.startsWith("/")) cleanPath = `/${cleanPath}`;
    }
    const url = new URL(`${base}${cleanPath}`);

    if (params) {
      Object.entries(params).forEach(([key, val]) => {
        if (val !== undefined && val !== null && val !== "") {
          url.searchParams.append(key, String(val));
        }
      });
    }

    return url.toString();
  }

  private async request<T>(path: string, options: RequestOptions = {}): Promise<T> {
    const {
      params,
      body,
      headers,
      token,
      suppressSessionExpired = false,
      _retryCount = 0,
      ...customConfig
    } = options;

    const activeToken = token || this.getToken();
    const sessionId = this.getSessionId();

    const requestHeaders: HeadersInit = {
      "Accept": "application/json",
      ...(body && !(body instanceof FormData) ? { "Content-Type": "application/json" } : {}),
      ...(activeToken ? { "Authorization": `Bearer ${activeToken}` } : {}),
      ...(sessionId ? { "X-Session-Id": sessionId } : {}),
      ...(typeof window === "undefined" && process.env.INTERNAL_API_SECRET
        ? { "X-Internal-Secret": process.env.INTERNAL_API_SECRET }
        : {}),
      ...headers,
    };

    const config: RequestInit = {
      credentials: "include",
      ...customConfig,
      headers: requestHeaders,
      body: body instanceof FormData ? body : (body ? JSON.stringify(body) : undefined),
    };

    let url = "";
    try {
      url = this.buildUrl(path, params);
      const response = await fetch(url, config);

      let responseData: any = null;
      const contentType = response.headers.get("content-type");
      if (contentType && contentType.includes("application/json")) {
        responseData = await response.json().catch(() => null);
      } else {
        responseData = await response.text().catch(() => null);
      }

      if (!response.ok) {
        // 1. Handle 401 Unauthorized with safe, bounded recovery
        if (response.status === 401) {
          // If we had a token and this is the first attempt, try to revalidate once
          const isAuthPath =
            path.includes("/auth/login") ||
            path.includes("/auth/register") ||
            path.includes("/auth/google") ||
            path.includes("/auth/password");
          if (!isAuthPath && activeToken && _retryCount === 0) {
            // Re-fetch token once in case it was refreshed in another tab/context
            const freshToken = this.getToken();
            if (freshToken && freshToken !== activeToken) {
              return this.request<T>(path, { ...options, _retryCount: 1, token: freshToken });
            }
          }

          // If genuinely unauthenticated after checked retry, notify session expiration
          if (!isAuthPath && !suppressSessionExpired && typeof window !== "undefined") {
            const currentPath = window.location.pathname + window.location.search;
            if (!currentPath.includes("/login")) {
              sessionStorage.setItem("ayaan_intended_destination", currentPath);
              sessionStorage.setItem(
                "ayaan_session_expired_message",
                "Your session has expired. Please sign in again to continue."
              );
            }
            window.dispatchEvent(
              new CustomEvent("ayaan:session_expired", {
                detail: { path: currentPath, status: 401 },
              })
            );
          }

          throw new ApiError(
            401,
            responseData?.message || "Your session has expired or authentication is invalid. Please sign in.",
            undefined,
            responseData
          );
        }

        // 2. Standard validation error handling (422)
        if (response.status === 422) {
          const validation = responseData as ApiValidationError | undefined;
          let validationMsg = validation?.message;
          if (validation?.errors) {
            const firstErr = Object.values(validation.errors).flat()[0];
            if (firstErr) {
              validationMsg = firstErr;
            }
          }
          throw new ApiError(
            422,
            validationMsg || "The given data was invalid.",
            validation?.errors,
            responseData
          );
        }

        // 3. Rate limiting (429)
        if (response.status === 429) {
          throw new ApiError(
            429,
            responseData?.message || "Too many requests. Please wait a moment and try again.",
            undefined,
            responseData
          );
        }

        // 4. Access forbidden (403)
        if (response.status === 403) {
          throw new ApiError(
            403,
            responseData?.message || "Access denied. You do not have permission to perform this action.",
            undefined,
            responseData
          );
        }

        // 5. Server errors (500-599)
        if (response.status >= 500 && response.status <= 599) {
          throw new ApiError(
            response.status,
            responseData?.message || "Our server encountered an issue. Please try again shortly.",
            undefined,
            responseData
          );
        }

        // 6. Generic HTTP failure
        const errorMessage =
          responseData?.message ||
          responseData?.error ||
          `Request failed with status ${response.status} (${response.statusText})`;

        throw new ApiError(response.status, errorMessage, undefined, responseData);
      }

      return responseData as T;
    } catch (err: any) {
      if (err instanceof ApiError) {
        throw err;
      }
      const isDev = process.env.NODE_ENV !== "production";
      const method = (config.method || "GET").toUpperCase();
      const diagnostic = isDev
        ? `Backend unreachable or network failure (${method} ${url || path}): ${err?.message || "Check Laravel server on port 8000"}`
        : "Network error or server unreachable. Please check your connection.";
      throw new ApiError(0, diagnostic, undefined, { originalError: err?.message, url, method });
    }
  }

  public get<T>(path: string, options?: RequestOptions): Promise<T> {
    return this.request<T>(path, { ...options, method: "GET" });
  }

  public post<T>(path: string, body?: unknown, options?: RequestOptions): Promise<T> {
    return this.request<T>(path, { ...options, method: "POST", body });
  }

  public put<T>(path: string, body?: unknown, options?: RequestOptions): Promise<T> {
    return this.request<T>(path, { ...options, method: "PUT", body });
  }

  public patch<T>(path: string, body?: unknown, options?: RequestOptions): Promise<T> {
    return this.request<T>(path, { ...options, method: "PATCH", body });
  }

  public delete<T>(path: string, options?: RequestOptions): Promise<T> {
    return this.request<T>(path, { ...options, method: "DELETE" });
  }

  public async downloadBlob(path: string, options?: RequestOptions): Promise<{ blob: Blob; filename: string }> {
    const url = this.buildUrl(path, options?.params);
    const token = options?.token || this.getToken();
    const headers: Record<string, string> = {
      Accept: "application/pdf, application/octet-stream, */*",
    };
    if (token) headers["Authorization"] = `Bearer ${token}`;
    const response = await fetch(url, {
      method: "GET",
      headers,
      credentials: "include",
    });
    if (!response.ok) {
      throw new ApiError(response.status, `Failed to download file: ${response.status} ${response.statusText}`);
    }
    const blob = await response.blob();
    const disposition = response.headers.get("content-disposition");
    let filename = `${path.split("/").filter(Boolean).pop() || "document"}.pdf`;
    if (disposition) {
      const match = disposition.match(/filename=["']?([^"';]+)["']?/i);
      if (match && match[1]) filename = match[1];
    }
    return { blob, filename };
  }
}

export const apiClient = new ApiClient();
