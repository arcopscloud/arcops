/**
 * Isomorphic BuckStream Client — Dynamic Gateway URL resolution.
 */
import { getGatewayUrl, requireGatewayUrl } from "../config";

export function getAuthToken(): string {
  if (typeof window === "undefined") return "";
  const raw =
    localStorage.getItem("arcauth_token") ||
    localStorage.getItem("authx_token") ||
    "";
  return raw.replace(/^Bearer\s+/i, "").trim();
}

export class DirectBuckStreamClient {
  constructor(
    private baseUrlProvider: () => string,
    private tokenProvider: () => string
  ) {}

  private get headers(): Record<string, string> {
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
    };
    const token = this.tokenProvider();
    if (token) headers["Authorization"] = `Bearer ${token}`;
    return headers;
  }

  async Upload(file: File | Blob, filename: string, contentType: string) {
    const baseUrl = this.baseUrlProvider();
    const token = this.tokenProvider();
    const headers: Record<string, string> = { "Content-Type": "application/json" };
    if (token) headers["Authorization"] = `Bearer ${token}`;

    const intentRes = await fetch(`${baseUrl}/api/storage/api/upload-intent`, {
      method: "POST",
      headers,
      body: JSON.stringify({
        filename,
        content_type: contentType || "application/octet-stream",
        size: file.size,
      }),
    });

    if (!intentRes.ok) {
      const errText = await intentRes.text();
      throw new Error(`Upload intent failed (${intentRes.status}): ${errText}`);
    }

    const intent = await intentRes.json();

    if (intent.action === "proxy" && intent.upload_url) {
      const uploadUrl = intent.upload_url.startsWith("/api/storage")
        ? `${baseUrl}${intent.upload_url}`
        : `${baseUrl}/api/storage${intent.upload_url}`;

      const proxyHeaders: Record<string, string> = {
        "Content-Type": "application/octet-stream",
      };
      if (token) proxyHeaders["Authorization"] = `Bearer ${token}`;

      const res = await fetch(uploadUrl, {
        method: "POST",
        headers: proxyHeaders,
        body: file,
      });

      if (!res.ok) {
        const errText = await res.text();
        throw new Error(`Proxy upload failed (${res.status}): ${errText}`);
      }
      return res.json();
    } else if (intent.upload_url) {
      const res = await fetch(intent.upload_url, {
        method: "PUT",
        headers: { "Content-Type": contentType || "application/octet-stream" },
        body: file,
      });
      if (!res.ok) {
        throw new Error(`Direct upload failed (${res.status})`);
      }
      return { status: "success", key: intent.key, action: "direct" };
    }

    return intent;
  }

  async List(): Promise<{ objects: string[] }> {
    const baseUrl = this.baseUrlProvider();
    if (!baseUrl) return { objects: [] };
    const res = await fetch(`${baseUrl}/api/storage/api/list`, {
      method: "GET",
      headers: this.headers,
    });
    if (!res.ok) {
      const errText = await res.text();
      throw new Error(`List failed (${res.status}): ${errText}`);
    }
    return res.json();
  }

  async Delete(key: string): Promise<any> {
    const baseUrl = this.baseUrlProvider();
    const res = await fetch(
      `${baseUrl}/api/storage/api/delete?key=${encodeURIComponent(key)}`,
      {
        method: "DELETE",
        headers: this.headers,
      }
    );
    if (!res.ok) {
      const errText = await res.text();
      throw new Error(`Delete failed (${res.status}): ${errText}`);
    }
    return res.json();
  }
}

export function getBuckStreamClient() {
  return new DirectBuckStreamClient(requireGatewayUrl, getAuthToken);
}

export const buckstream = new DirectBuckStreamClient(getGatewayUrl, getAuthToken);
