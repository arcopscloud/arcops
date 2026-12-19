/**
 * ArcAuth SDK Client (Single-Tenant Self-Hosted ArcOps)
 * Resolves Gateway URL dynamically on every request.
 */

import { getGatewayUrl, requireGatewayUrl } from "../config";

export interface AuthUser {
  id: string;
  email: string;
  mobile?: string;
  full_name?: string;
  avatar_url?: string;
  role?: string;
  created_at?: string;
}

export interface AuthResponse {
  message: string;
  token?: string;
  user?: AuthUser;
}

async function fetchWithTimeout(
  url: string,
  options: RequestInit = {},
  timeoutMs = 8000
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      ...options,
      signal: controller.signal,
    });
  } catch (err: any) {
    if (err?.name === "AbortError") {
      throw new Error(`Auth request timed out after ${timeoutMs / 1000}s`);
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

export class ArcAuthClient {
  private fixedBaseUrl?: string;

  constructor(baseUrl?: string) {
    this.fixedBaseUrl = baseUrl;
  }

  private getBaseUrl(): string {
    return this.fixedBaseUrl ? this.fixedBaseUrl.replace(/\/+$/, "") : requireGatewayUrl();
  }

  private getToken(): string | null {
    if (typeof window === "undefined") return null;
    const raw = localStorage.getItem("arcauth_token") || localStorage.getItem("authx_token");
    if (!raw) return null;
    return raw.replace(/^Bearer\s+/i, "").trim();
  }

  async authenticate(payload: {
    email?: string;
    password?: string;
    method?: "password" | "otp" | "magic_link";
    target?: string;
    code?: string;
    dashboardScope?: boolean;
  }): Promise<AuthResponse> {
    const baseUrl = this.getBaseUrl();
    const qs = payload.dashboardScope ? "?auth=dashboard" : "";
    const headers: Record<string, string> = { "Content-Type": "application/json" };
    if (payload.dashboardScope) headers["X-Auth-Scope"] = "dashboard";

    const res = await fetchWithTimeout(`${baseUrl}/api/auth/authenticate${qs}`, {
      method: "POST",
      headers,
      credentials: "include",
      body: JSON.stringify(payload),
    });

    const data = await res.json();
    if (!res.ok) {
      const err: any = new Error(data.message || data.error || "Authentication failed");
      err.status = res.status;
      throw err;
    }

    if (data.token) {
      localStorage.setItem("arcauth_token", data.token);
      localStorage.setItem("authx_token", data.token);
      if (data.user) {
        localStorage.setItem("arcauth_user", JSON.stringify(data.user));
        localStorage.setItem("authx_user", JSON.stringify(data.user));
      }
      window.dispatchEvent(new Event("arcauth_login_success"));
      window.dispatchEvent(new Event("authx_login_success"));
    }

    return data;
  }

  async sendOTP(
    target: string,
    type: "email" | "sms",
    dashboardScope = true
  ): Promise<{ message: string; mock_otp?: string }> {
    const baseUrl = this.getBaseUrl();
    const qs = dashboardScope ? "?auth=dashboard" : "";
    const headers: Record<string, string> = { "Content-Type": "application/json" };
    if (dashboardScope) headers["X-Auth-Scope"] = "dashboard";

    const res = await fetchWithTimeout(`${baseUrl}/api/auth/otp/send${qs}`, {
      method: "POST",
      headers,
      credentials: "include",
      body: JSON.stringify({ target, type }),
    });

    const data = await res.json();
    if (!res.ok) {
      const err: any = new Error(data.message || data.error || "Failed to send OTP");
      err.status = res.status;
      throw err;
    }
    return data;
  }

  async sendMagicLink(email: string): Promise<{ message: string; magic_url?: string; token?: string }> {
    const baseUrl = this.getBaseUrl();
    const res = await fetchWithTimeout(`${baseUrl}/api/auth/magic-link/send`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({ email }),
    });

    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.message || data.error || "Failed to send Magic Link");
    }
    return data;
  }

  async getMe(): Promise<AuthUser> {
    const baseUrl = this.fixedBaseUrl ? this.fixedBaseUrl.replace(/\/+$/, "") : getGatewayUrl();
    if (!baseUrl) {
      throw new Error("ArcOps Gateway URL not configured");
    }
    const token = this.getToken();
    const res = await fetchWithTimeout(`${baseUrl}/api/auth/me`, {
      method: "GET",
      headers: {
        "Content-Type": "application/json",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      credentials: "include",
    });

    const data = await res.json();
    if (!res.ok) {
      if (res.status === 401) {
        this.logout();
      }
      const err: any = new Error(data.message || data.error || "Unauthorized");
      err.status = res.status;
      throw err;
    }
    return data.user || data;
  }

  // Create API Key — role: 'sbx' | 'anon' | 'admin' | 'api'
  async createAPIKey(
    name: string,
    role: "admin" | "anon" | "sbx" | "api" = "sbx"
  ): Promise<{ id: string; key?: string; raw_key?: string; name: string; key_prefix?: string; key_display?: string; role: string }> {
    const baseUrl = this.getBaseUrl();
    const token = this.getToken();
    const res = await fetchWithTimeout(`${baseUrl}/api/auth/keys`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      credentials: "include",
      body: JSON.stringify({ name, role }),
    });

    const text = await res.text();
    let data: any;
    try {
      data = JSON.parse(text);
    } catch {
      data = { error: text || `HTTP ${res.status} ${res.statusText}` };
    }
    if (!res.ok) {
      throw new Error(data.error || data.message || "Failed to create API key");
    }
    return data;
  }

  async listAPIKeys(): Promise<any[]> {
    const baseUrl = this.fixedBaseUrl ? this.fixedBaseUrl.replace(/\/+$/, "") : getGatewayUrl();
    if (!baseUrl) return [];
    const token = this.getToken();
    try {
      const res = await fetchWithTimeout(`${baseUrl}/api/auth/keys`, {
        method: "GET",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        credentials: "include",
      });
      if (!res.ok) return [];
      const data = await res.json();
      return data.keys || data;
    } catch {
      return [];
    }
  }

  async deleteAPIKey(id: string): Promise<void> {
    const baseUrl = this.getBaseUrl();
    const token = this.getToken();
    await fetchWithTimeout(`${baseUrl}/api/auth/keys?id=${encodeURIComponent(id)}`, {
      method: "DELETE",
      headers: {
        "Content-Type": "application/json",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      credentials: "include",
    });
  }

  logout(redirect = true): void {
    if (typeof window === "undefined") return;
    localStorage.removeItem("arcauth_token");
    localStorage.removeItem("authx_token");
    localStorage.removeItem("arcauth_user");
    localStorage.removeItem("authx_user");
    window.dispatchEvent(new Event("arcauth_login_success"));
    window.dispatchEvent(new Event("authx_login_success"));
    if (redirect && window.location.pathname !== "/login") {
      window.location.href = "/login?expired=true";
    }
  }
}

export const arcauth = new ArcAuthClient();
export const authx = arcauth;
export const AuthXClient = ArcAuthClient;
