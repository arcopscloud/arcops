/**
 * arcops — Official Unified TypeScript Client SDK for ArcOps Cloud Platform
 */

export const DEFAULT_GATEWAY_URL = "https://api.arcopscloud.in";

export interface ArcOpsConfig {
  gatewayUrl?: string;
  apiKey?: string;
  authToken?: string;
  serviceRoleKey?: string;
  tenantId?: string;
}

export class ArcOpsClient {
  public auth: AuthModule;
  public db: DBModule;
  public kv: KVModule;
  public state: StateModule;
  public queue: QueueModule;
  public pubsub: PubSubModule;
  public secret: SecretModule;
  public cron: CronModule;
  public storage: StorageModule;
  public deploy: DeployModule;
  public telemetry: TelemetryModule;

  constructor(private config: ArcOpsConfig) {
    const baseUrl = (config.gatewayUrl || DEFAULT_GATEWAY_URL).replace(/\/$/, "");
    this.auth = new AuthModule(baseUrl, config);
    this.db = new DBModule(baseUrl, config);
    this.kv = new KVModule(baseUrl, config);
    this.state = new StateModule(baseUrl, config);
    this.queue = new QueueModule(baseUrl, config);
    this.pubsub = new PubSubModule(baseUrl, config);
    this.secret = new SecretModule(baseUrl, config);
    this.cron = new CronModule(baseUrl, config);
    this.storage = new StorageModule(baseUrl, config);
    this.deploy = new DeployModule(baseUrl, config);
    this.telemetry = new TelemetryModule(baseUrl, config);
  }
}

export function createClient(config: ArcOpsConfig): ArcOpsClient {
  return new ArcOpsClient(config);
}

function buildAuthHeaders(config: ArcOpsConfig, extra: Record<string, string> = {}): Record<string, string> {
  const headers: Record<string, string> = { ...extra };
  const effectiveKey = config.apiKey || config.serviceRoleKey;
  if (effectiveKey) {
    headers["apikey"] = effectiveKey;
    if (config.serviceRoleKey || effectiveKey.startsWith("admin_")) {
      headers["X-Admin-Key"] = effectiveKey;
      headers["X-Service-Role-Key"] = effectiveKey;
    } else if (effectiveKey.startsWith("sbx_")) {
      headers["X-Sandbox-Key"] = effectiveKey;
    } else {
      headers["X-Anon-Key"] = effectiveKey;
    }
  }
  if (config.tenantId) headers["X-Tenant-ID"] = config.tenantId;
  if (config.authToken) headers["Authorization"] = `Bearer ${config.authToken}`;
  return headers;
}

function toStringParams(params: any[] = []): string[] {
  return params.map((p) => (p === null || p === undefined ? "" : String(p)));
}

function toStringMap(obj?: Record<string, any>): Record<string, string> {
  if (!obj) return {};
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(obj)) {
    out[k] = typeof v === "string" ? v : JSON.stringify(v);
  }
  return out;
}

function extractGithubRepoSlug(nameOrRepo: string, repositoryUrl?: string): string {
  const raw = (repositoryUrl || nameOrRepo || "").trim();
  const ghMatch = raw.match(/github\.com[:/]([^/]+\/[^/]+?)(?:\.git)?\/?$/i);
  if (ghMatch?.[1]) return ghMatch[1];
  return raw.replace(/\.git$/i, "");
}

class BaseClient {
  constructor(protected baseUrl: string, protected config: ArcOpsConfig) {}

  protected async request(method: string, path: string, body?: any, extraHeaders: Record<string, string> = {}): Promise<any> {
    const headers = buildAuthHeaders(this.config, { "Content-Type": "application/json", ...extraHeaders });

    const res = await fetch(`${this.baseUrl}${path}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    if (!res.ok) {
      const err = await res.text();
      throw new Error(`[ArcOps API ${path}] Failed (${res.status}): ${err}`);
    }
    const text = await res.text();
    return text.trim() ? JSON.parse(text) : {};
  }

  protected connectCall(procedure: string, body: any) {
    return this.request("POST", procedure, body, { "Connect-Protocol-Version": "1" });
  }

  /**
   * ConnectRPC Progressive Stream Procedure
   * Yields chunks in real-time as they are emitted from the Go ConnectRPC backend.
   */
  protected async *connectStream<T = any>(procedure: string, body?: any, method: "POST" | "GET" = "POST"): AsyncGenerator<T> {
    const extra: Record<string, string> =
      method === "POST"
        ? { "Content-Type": "application/json", "Connect-Protocol-Version": "1" }
        : { Accept: "text/event-stream" };
    const headers = buildAuthHeaders(this.config, extra);

    const res = await fetch(`${this.baseUrl}${procedure}`, {
      method,
      headers,
      body: method === "POST" ? JSON.stringify(body ?? {}) : undefined,
    });

    if (!res.ok || !res.body) {
      const err = await res.text();
      throw new Error(`[ArcOps Stream ${procedure}] Failed (${res.status}): ${err}`);
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;

      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split("\n");
      buffer = lines.pop() || "";

      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed) continue;
        const payload = trimmed.startsWith("data:") ? trimmed.slice(5).trim() : trimmed;
        if (!payload) continue;
        try {
          yield JSON.parse(payload) as T;
        } catch {
          yield payload as unknown as T;
        }
      }
    }
  }

  protected post(path: string, body?: any) { return this.request("POST", path, body); }
  protected get(path: string) { return this.request("GET", path); }
  protected delete(path: string) { return this.request("DELETE", path); }
}

// ── 1. ArcAuth Identity Module ──────────────────────────────────────────────
export class AuthModule extends BaseClient {
  async signup(data: { email: string; password?: string; fullName?: string }) {
    return this.post("/api/auth/register", {
      email: data.email,
      password: data.password,
      full_name: data.fullName,
    });
  }
  async login(data: { email: string; password?: string }) { return this.post("/api/auth/login", data); }
  async me() { return this.get("/api/auth/me"); }
  async logout() { return this.post("/api/auth/logout", {}); }
  async sendOTP(data: { target?: string; recipient?: string; tenant_id?: string }) {
    const target = data.target ?? data.recipient ?? "";
    return this.post("/api/auth/otp/send", { target, ...(data.tenant_id ? { tenant_id: data.tenant_id } : {}) });
  }
  async verifyOTP(data: { target?: string; recipient?: string; code: string; tenant_id?: string }) {
    const target = data.target ?? data.recipient ?? "";
    return this.post("/api/auth/otp/verify", { target, code: data.code, ...(data.tenant_id ? { tenant_id: data.tenant_id } : {}) });
  }
  async sendMagicLink(data: { email: string }) { return this.post("/api/auth/magic-link/send", data); }
  async verifyMagicLink(data: { token: string }) { return this.post("/api/auth/magic-link/verify", data); }
  async getOAuthURL(provider: "github" | "google") { return `${this.baseUrl}/api/auth/oauth/${provider}`; }
  async createAPIKey(data: { name: string; role?: "sbx" | "anon" | "admin" | "api" }) { return this.post("/api/auth/keys", data); }
  async listAPIKeys() { return this.get("/api/auth/keys"); }
  async revokeAPIKey(keyId: string) { return this.delete(`/api/auth/keys?id=${encodeURIComponent(keyId)}`); }
  async getQuotas() { return this.get("/api/auth/tenant/quotas"); }
  async updateQuotas(data: { mode: string; pgQuotaMB: number; mongoQuotaMB: number }) {
    return this.post("/api/auth/tenant/update-quotas", {
      db_mode: data.mode, db_quota_mb: data.pgQuotaMB, db_quota_mongo_mb: data.mongoQuotaMB,
    });
  }
}

// ── 2. DBMux Engine Module (ConnectRPC Protocol Procedures) ─────────────────
export class DBModule extends BaseClient {
  public mysql = {
    query: (sql: string, params: any[] = []) =>
      this.connectCall("/dbmux.v1.MySQL/Query", { query: sql, params: toStringParams(params) }),
    exec: (sql: string, params: any[] = []) =>
      this.connectCall("/dbmux.v1.MySQL/Exec", { query: sql, params: toStringParams(params) }),
  };
  public sqlite = {
    query: (sql: string, params: any[] = []) =>
      this.connectCall("/dbmux.v1.SQLite/Query", { query: sql, params: toStringParams(params) }),
    exec: (sql: string, params: any[] = []) =>
      this.connectCall("/dbmux.v1.SQLite/Exec", { query: sql, params: toStringParams(params) }),
  };
  public mongo = {
    find: (collection: string, filter: any = {}, limit = 100) =>
      this.connectCall("/dbmux.v1.Mongo/Find", {
        collection,
        filter_json: typeof filter === "string" ? filter : JSON.stringify(filter ?? {}),
        limit,
      }),
    insert: (collection: string, document: any) =>
      this.connectCall("/dbmux.v1.Mongo/Insert", {
        collection,
        document_json: typeof document === "string" ? document : JSON.stringify(document ?? {}),
      }),
  };
  public vector = {
    search: (collection: string, vector: number[], limit = 10) =>
      this.connectCall("/dbmux.v1.Vector/Search", { collection_name: collection, vector, limit }),
    upsert: (collection: string, id: string, vector: number[], metadata?: any) =>
      this.connectCall("/dbmux.v1.Vector/Insert", {
        collection_name: collection,
        point_id: id,
        vector,
        payload: toStringMap(metadata),
      }),
  };

  async query(sql: string, params: any[] = []) {
    return this.connectCall("/dbmux.v1.Postgres/Query", { query: sql, params: toStringParams(params) });
  }
  async exec(sql: string, params: any[] = []) {
    return this.connectCall("/dbmux.v1.Postgres/Exec", { query: sql, params: toStringParams(params) });
  }
}

// ── 3. KV, State, Queue, PubSub, Secret & Cron Modules (ConnectRPC) ─────────
export class KVModule extends BaseClient {
  async set(key: string, value: any, ttlSeconds?: number) {
    return this.connectCall("/dbmux.v1.KV/Set", {
      key,
      value: typeof value === "string" ? value : JSON.stringify(value),
      ttl_seconds: ttlSeconds ?? 0,
    });
  }
  async get(key: string) { return this.connectCall("/dbmux.v1.KV/Get", { key }); }
  async delete(key: string) { return this.connectCall("/dbmux.v1.KV/Del", { key }); }
}

export class StateModule extends BaseClient {
  async save(key: string, value: any, ttlSeconds?: number) {
    return this.connectCall("/dbmux.v1.State/SaveState", {
      store_name: "default",
      key,
      value_json: typeof value === "string" ? value : JSON.stringify(value),
      ttl_seconds: ttlSeconds ?? 0,
    });
  }
  async get(key: string) { return this.connectCall("/dbmux.v1.State/GetState", { store_name: "default", key }); }
  async delete(key: string) { return this.connectCall("/dbmux.v1.State/DeleteState", { store_name: "default", key }); }
}

export class QueueModule extends BaseClient {
  async enqueue(queueName: string, payload: string) { return this.connectCall("/dbmux.v1.Queue/Enqueue", { queue_name: queueName, payload }); }
  async dequeue(queueName: string) { return this.connectCall("/dbmux.v1.Queue/Dequeue", { queue_name: queueName }); }
}

export class PubSubModule extends BaseClient {
  async publish(channel: string, payload: string) { return this.connectCall("/dbmux.v1.PubSub/Publish", { topic: channel, payload }); }
  async *subscribe(channel: string, timeoutSeconds = 0): AsyncGenerator<any> {
    yield* this.connectStream("/dbmux.v1.PubSub/Subscribe", { topic: channel, timeout_seconds: timeoutSeconds });
  }
}

export class SecretModule extends BaseClient {
  async getSecret(key: string) { return this.connectCall("/dbmux.v1.Secret/GetSecret", { store_name: "env", secret_key: key }); }
  async getBulkSecrets() { return this.connectCall("/dbmux.v1.Secret/GetBulkSecrets", { store_name: "env" }); }
}

export class CronModule extends BaseClient {
  async registerCron(cronName: string, cronExpr: string, payload: string) {
    return this.connectCall("/dbmux.v1.Cron/RegisterCron", { cron_id: cronName, schedule: cronExpr, payload_json: payload });
  }
}

// ── 4. BuckStream Storage Module ────────────────────────────────────────────
export class StorageModule extends BaseClient {
  async upload(fileKey: string, file: Blob | ArrayBuffer | string | any) {
    let size = 0;
    if (typeof file === "string") {
      size = new TextEncoder().encode(file).length;
    } else if (file && typeof file.size === "number") {
      size = file.size;
    } else if (file && typeof file.byteLength === "number") {
      size = file.byteLength;
    } else if (file && typeof file.length === "number") {
      size = file.length;
    }

    const intent = await this.post("/api/storage/api/upload-intent", { filename: fileKey, size });
    if (intent && intent.upload_url && intent.action === "proxy") {
      const headers = buildAuthHeaders(this.config, { "Content-Type": "application/octet-stream" });

      const uploadEndpoint = intent.upload_url.startsWith("/api/storage")
        ? `${this.baseUrl}${intent.upload_url}`
        : `${this.baseUrl}/api/storage${intent.upload_url}`;

      const res = await fetch(uploadEndpoint, {
        method: "POST",
        headers,
        body: file,
      });
      if (!res.ok) {
        const err = await res.text();
        throw new Error(`[ArcOps Storage Proxy] Failed (${res.status}): ${err}`);
      }
      const uploadText = await res.text();
      return uploadText.trim() ? JSON.parse(uploadText) : { status: "uploaded", key: intent.key, action: "proxy" };
    } else if (intent && intent.upload_url) {
      const putRes = await fetch(intent.upload_url, { method: "PUT", body: file });
      if (!putRes.ok) {
        const err = await putRes.text();
        throw new Error(`[ArcOps Storage PUT] Failed (${putRes.status}): ${err}`);
      }
      return { status: "uploaded", key: intent.key, action: "direct" };
    }
    return intent;
  }

  async download(fileKey: string) { return `${this.baseUrl}/api/storage/api/download/${encodeURIComponent(fileKey).replace(/%2F/g, "/")}`; }
  async downloadBytes(fileKey: string): Promise<Blob> {
    const headers = buildAuthHeaders(this.config);
    const res = await fetch(`${this.baseUrl}/api/storage/api/download/${encodeURIComponent(fileKey).replace(/%2F/g, "/")}`, {
      method: "GET",
      headers,
    });
    if (!res.ok) {
      const err = await res.text();
      throw new Error(`[ArcOps Storage Download] Failed (${res.status}): ${err}`);
    }
    return await res.blob();
  }
  async list(prefix = "") { return this.get(`/api/storage/api/list?prefix=${encodeURIComponent(prefix)}`); }
  async delete(fileKey: string) { return this.request("DELETE", `/api/storage/api/delete?key=${encodeURIComponent(fileKey)}`); }

  // Backward-compatible aliases
  async getUploadIntent(fileKey: string, size = 1024) { return this.post("/api/storage/api/upload-intent", { filename: fileKey, size }); }
  async getDownloadUrl(fileKey: string) { return this.download(fileKey); }
  async listFiles(prefix = "") { return this.list(prefix); }
  async deleteFile(fileKey: string) { return this.delete(fileKey); }
}

// ── 5. Frontedge Deployment Module ──────────────────────────────────────────
export class DeployModule extends BaseClient {
  async listProjects() { return this.get("/api/projects"); }
  async createProject(data: { name?: string; repositoryUrl?: string; framework?: string; repo?: string; rootDirectory?: string }) {
    const repo = data.repo || extractGithubRepoSlug(data.name || "", data.repositoryUrl);
    return this.post("/api/projects", {
      repo,
      root_directory: data.rootDirectory ?? "",
    });
  }
  async getProject(projectId: string) {
    const res = await this.get("/api/projects");
    const list = Array.isArray(res?.projects) ? res.projects : [];
    const found = list.find((p: any) => p?.id === projectId || p?.repo === projectId);
    if (found) return { project: found };
    return this.get(`/api/projects/${encodeURIComponent(projectId)}/builds`);
  }
  async deleteProject(projectId: string) { return this.delete(`/api/projects/${encodeURIComponent(projectId)}`); }
  async triggerBuild(data: { projectId: string; branch?: string; rootDirectory?: string }) {
    return this.post(`/api/projects/${encodeURIComponent(data.projectId)}/deploy`, {
      branch: data.branch || "main",
      root_directory: data.rootDirectory ?? "",
    });
  }
  async listBuilds(projectId: string) { return this.get(`/api/projects/${encodeURIComponent(projectId)}/builds`); }
  async getBuildLogs(buildId: string) { return this.get(`/api/builds/${encodeURIComponent(buildId)}`); }
  async *streamBuildLogs(buildId: string): AsyncGenerator<any> {
    yield* this.connectStream(`/api/builds/stream/${encodeURIComponent(buildId)}`, undefined, "GET");
  }
}

// ── 6. Telemetry & OTEL Ingestion Module ───────────────────────────────────
export class TelemetryModule extends BaseClient {
  async ingest(data: any) { return this.post("/api/telemetry", data); }
}
