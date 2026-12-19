/**
 * Dynamic ArcOps Gateway URL Configuration (Single-Tenant / Self-Hosted Open Source)
 * No managed cloud URL is hardcoded as default. The admin configures their own
 * self-hosted ArcOps Gateway URL via UI (persisted in localStorage) or build env.
 */

export const GATEWAY_STORAGE_KEY = "arcops_gateway_url";
export const GATEWAY_CHANGED_EVENT = "arcops_gateway_url_changed";

export function normalizeGatewayUrl(raw: string): string {
  const trimmed = raw.trim().replace(/\/+$/, "");
  if (!trimmed) return "";
  let candidate = trimmed;
  if (!/^https?:\/\//i.test(candidate)) {
    candidate = /^localhost(?::|$)|^127\.0\.0\.1(?::|$)|^0\.0\.0\.0(?::|$)/i.test(candidate)
      ? `http://${candidate}`
      : `https://${candidate}`;
  }
  const parsed = new URL(candidate);
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error("ArcOps URL must start with http:// or https://");
  }
  return `${parsed.origin}${parsed.pathname === "/" ? "" : parsed.pathname.replace(/\/+$/, "")}`;
}

export function getEnvGatewayUrl(): string {
  const raw =
    (typeof process !== "undefined" &&
      (process.env.NEXT_PUBLIC_GATEWAY_URL || process.env.VITE_GATEWAY_URL)) ||
    "";
  if (!raw.trim()) return "";
  try {
    return normalizeGatewayUrl(raw);
  } catch {
    return "";
  }
}

export function getGatewayUrl(): string {
  if (typeof window !== "undefined") {
    try {
      const stored = localStorage.getItem(GATEWAY_STORAGE_KEY);
      if (stored && stored.trim()) {
        return normalizeGatewayUrl(stored);
      }
    } catch {
      // ignore storage errors
    }
  }
  return getEnvGatewayUrl();
}

export function hasConfiguredGatewayUrl(): boolean {
  return Boolean(getGatewayUrl());
}

export function requireGatewayUrl(): string {
  const url = getGatewayUrl();
  if (!url) {
    throw new Error("ArcOps instance URL is not configured. Enter your self-hosted Gateway URL first.");
  }
  return url;
}

export function setGatewayUrl(rawUrl: string): string {
  const normalized = normalizeGatewayUrl(rawUrl);
  if (!normalized) {
    throw new Error("Please enter a valid ArcOps Gateway URL (e.g. http://localhost:8000).");
  }
  if (typeof window !== "undefined") {
    const prev = getGatewayUrl();
    localStorage.setItem(GATEWAY_STORAGE_KEY, normalized);
    if (prev && prev !== normalized) {
      // Prevent sending session tokens issued by one backend to another instance
      localStorage.removeItem("arcauth_token");
      localStorage.removeItem("authx_token");
      localStorage.removeItem("arcauth_user");
      localStorage.removeItem("authx_user");
      window.dispatchEvent(new Event("arcauth_login_success"));
      window.dispatchEvent(new Event("authx_login_success"));
    }
    window.dispatchEvent(new Event(GATEWAY_CHANGED_EVENT));
  }
  return normalized;
}

export function clearGatewayUrl(): void {
  if (typeof window === "undefined") return;
  localStorage.removeItem(GATEWAY_STORAGE_KEY);
  localStorage.removeItem("arcauth_token");
  localStorage.removeItem("authx_token");
  localStorage.removeItem("arcauth_user");
  localStorage.removeItem("authx_user");
  window.dispatchEvent(new Event("arcauth_login_success"));
  window.dispatchEvent(new Event("authx_login_success"));
  window.dispatchEvent(new Event(GATEWAY_CHANGED_EVENT));
}

export async function probeGatewayHealth(
  rawUrl: string
): Promise<{ ok: boolean; normalizedUrl: string; message: string }> {
  const normalizedUrl = normalizeGatewayUrl(rawUrl);
  if (!normalizedUrl) {
    return { ok: false, normalizedUrl: "", message: "Enter a URL to test." };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    const res = await fetch(`${normalizedUrl}/health`, {
      method: "GET",
      signal: controller.signal,
    });
    if (res.ok) {
      return { ok: true, normalizedUrl, message: "Connected to ArcOps Gateway." };
    }
    const rpcRes = await fetch(`${normalizedUrl}/rpc/healthz`, {
      method: "GET",
      signal: controller.signal,
    });
    if (rpcRes.ok) {
      return { ok: true, normalizedUrl, message: "Connected to ArcOps Gateway." };
    }
    return {
      ok: false,
      normalizedUrl,
      message: `Gateway responded with HTTP ${res.status}.`,
    };
  } catch (err: unknown) {
    const msg =
      err instanceof Error && err.name === "AbortError"
        ? "Connection timed out after 5s."
        : err instanceof Error
        ? err.message
        : "Could not reach ArcOps Gateway.";
    return { ok: false, normalizedUrl, message: msg };
  } finally {
    clearTimeout(timer);
  }
}

