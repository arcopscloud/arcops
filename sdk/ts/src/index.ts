/**
 * @arcops/sdk — 100% Complete Official ArcOps TypeScript Client SDK
 */

export interface ArcOpsConfig {
  gatewayUrl: string;
  apiKey?: string;
  authToken?: string;
  serviceRoleKey?: string;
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
    const baseUrl = config.gatewayUrl.replace(/\/$/, "");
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

class BaseClient {
  constructor(protected baseUrl: string, protected config: ArcOpsConfig) {}

  protected async request(method: string, path: string, body?: any): Promise<any> {
    const headers: Record<string, string> = { "Content-Type": "application/json" };
    if (this.config.apiKey) headers["X-Anon-Key"] = this.config.apiKey;
    if (this.config.serviceRoleKey) headers["X-Service-Role-Key"] = this.config.serviceRoleKey;
    if (this.config.authToken) headers["Authorization"] = `Bearer ${this.config.authToken}`;

    const res = await fetch(`${this.baseUrl}${path}`, {
      method,
      headers,
      body: body ? JSON.stringify(body) : undefined,
    });
    if (!res.ok) {
      const err = await res.text();
      throw new Error(`[ArcOps API ${path}] Failed (${res.status}): ${err}`);
    }
    return res.json();
  }

  protected connectCall(procedure: string, body: any) {
    return this.request("POST", procedure, body);
  }

  protected post(path: string, body?: any) { return this.request("POST", path, body); }
  protected get(path: string) { return this.request("GET", path); }
  protected delete(path: string) { return this.request("DELETE", path); }
}

// ── 1. ArcAuth Identity Module (14 APIs) ────────────────────────────────────
export class AuthModule extends BaseClient {
  async signup(data: { email: string; password?: string; fullName?: string }) { return this.post("/api/auth/register", data); }
  async login(data: { email: string; password?: string }) { return this.post("/api/auth/login", data); }
  async me() { return this.get("/api/auth/me"); }
  async logout() { return this.post("/api/auth/logout", {}); }
  async sendOTP(data: { recipient: string }) { return this.post("/api/auth/otp/send", data); }
  async verifyOTP(data: { recipient: string; code: string }) { return this.post("/api/auth/otp/verify", data); }
  async sendMagicLink(data: { email: string }) { return this.post("/api/auth/magic-link/send", data); }
  async verifyMagicLink(data: { token: string }) { return this.post("/api/auth/magic-link/verify", data); }
  async getOAuthURL(provider: "github" | "google") { return `${this.baseUrl}/api/auth/oauth/${provider}`; }
  async createAPIKey(data: { name: string }) { return this.post("/api/auth/api-keys", data); }
  async listAPIKeys() { return this.get("/api/auth/api-keys"); }
  async revokeAPIKey(keyId: string) { return this.delete(`/api/auth/api-keys/${keyId}`); }
  async getQuotas() { return this.get("/api/auth/tenant/quotas"); }
  async updateQuotas(data: { mode: string; pgQuotaMB: number; mongoQuotaMB: number }) {
    return this.post("/api/auth/tenant/update-quotas", {
      db_mode: data.mode, db_quota_mb: data.pgQuotaMB, db_quota_mongo_mb: data.mongoQuotaMB,
    });
  }
}

// ── 2. DBMux Engine Module (ConnectRPC Protocol Procedures) ──────────────────
export class DBModule extends BaseClient {
  public mysql = {
    query: (sql: string, params: any[] = []) => this.connectCall("/dbmux.v1.MySQL/Query", { sql, params }),
    exec: (sql: string, params: any[] = []) => this.connectCall("/dbmux.v1.MySQL/Exec", { sql, params }),
  };
  public sqlite = {
    query: (sql: string, params: any[] = []) => this.connectCall("/dbmux.v1.SQLite/Query", { sql, params }),
    exec: (sql: string, params: any[] = []) => this.connectCall("/dbmux.v1.SQLite/Exec", { sql, params }),
  };
  public mongo = {
    find: (collection: string, filter: any) => this.connectCall("/dbmux.v1.Mongo/Find", { collection, filter }),
    insert: (collection: string, document: any) => this.connectCall("/dbmux.v1.Mongo/Insert", { collection, document }),
    update: (collection: string, filter: any, update: any) => this.connectCall("/dbmux.v1.Mongo/Update", { collection, filter, update }),
    delete: (collection: string, filter: any) => this.connectCall("/dbmux.v1.Mongo/Delete", { collection, filter }),
    count: (collection: string, filter: any) => this.connectCall("/dbmux.v1.Mongo/Count", { collection, filter }),
  };
  public vector = {
    search: (collection: string, vector: number[], limit = 10) => this.connectCall("/dbmux.v1.Vector/Search", { collection, vector, limit }),
    upsert: (collection: string, id: string, vector: number[], metadata?: any) => this.connectCall("/dbmux.v1.Vector/Upsert", { collection, id, vector, metadata }),
  };

  async query(sql: string, params: any[] = []) { return this.connectCall("/dbmux.v1.Postgres/Query", { sql, params }); }
  async exec(sql: string, params: any[] = []) { return this.connectCall("/dbmux.v1.Postgres/Exec", { sql, params }); }
}

// ── 3. KV, State, Queue, PubSub, Secret & Cron Modules (ConnectRPC) ─────────
export class KVModule extends BaseClient {
  async set(key: string, value: any, ttlSeconds?: number) { return this.connectCall("/dbmux.v1.KV/Set", { key, value, ttl_seconds: ttlSeconds }); }
  async get(key: string) { return this.connectCall("/dbmux.v1.KV/Get", { key }); }
  async delete(key: string) { return this.connectCall("/dbmux.v1.KV/Delete", { key }); }
}

export class StateModule extends BaseClient {
  async save(key: string, value: any, ttlSeconds?: number) { return this.connectCall("/dbmux.v1.State/SaveState", { key, value, ttl_seconds: ttlSeconds }); }
  async get(key: string) { return this.connectCall("/dbmux.v1.State/GetState", { key }); }
  async delete(key: string) { return this.connectCall("/dbmux.v1.State/DeleteState", { key }); }
}

export class QueueModule extends BaseClient {
  async enqueue(queueName: string, payload: string) { return this.connectCall("/dbmux.v1.Queue/Enqueue", { queue_name: queueName, payload }); }
  async dequeue(queueName: string) { return this.connectCall("/dbmux.v1.Queue/Dequeue", { queue_name: queueName }); }
}

export class PubSubModule extends BaseClient {
  async publish(channel: string, payload: string) { return this.connectCall("/dbmux.v1.PubSub/Publish", { channel, payload }); }
}

export class SecretModule extends BaseClient {
  async getSecret(key: string) { return this.connectCall("/dbmux.v1.Secret/GetSecret", { key }); }
  async getBulkSecrets() { return this.connectCall("/dbmux.v1.Secret/GetBulkSecrets", {}); }
}

export class CronModule extends BaseClient {
  async registerCron(cronName: string, cronExpr: string, payload: string) {
    return this.connectCall("/dbmux.v1.Cron/RegisterCron", { cron_name: cronName, cron_expr: cronExpr, payload });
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

    const intent = await this.post("/api/storage/intent", { filename: fileKey, size });
    if (intent && intent.upload_url && intent.action === "proxy") {
      const headers: Record<string, string> = { "Content-Type": "application/octet-stream" };
      if (this.config.apiKey) headers["X-Anon-Key"] = this.config.apiKey;
      if (this.config.serviceRoleKey) headers["X-Service-Role-Key"] = this.config.serviceRoleKey;
      if (this.config.authToken) headers["Authorization"] = `Bearer ${this.config.authToken}`;

      const res = await fetch(`${this.baseUrl}${intent.upload_url}`, {
        method: "POST",
        headers,
        body: file,
      });
      return res.json();
    } else if (intent && intent.upload_url) {
      await fetch(intent.upload_url, { method: "PUT", body: file });
      return { status: "uploaded", key: intent.key, action: "direct" };
    }
    return intent;
  }

  async download(fileKey: string) { return `${this.baseUrl}/api/storage/download/${fileKey}`; }
  async list(prefix = "") { return this.get(`/api/storage/list?prefix=${prefix}`); }
  async delete(fileKey: string) { return this.request("DELETE", `/api/storage/delete/${fileKey}`); }

  // Backward-compatible aliases
  async getUploadIntent(fileKey: string, size = 1024) { return this.post("/api/storage/intent", { filename: fileKey, size }); }
  async getDownloadUrl(fileKey: string) { return this.download(fileKey); }
  async listFiles(prefix = "") { return this.list(prefix); }
  async deleteFile(fileKey: string) { return this.delete(fileKey); }
}

// ── 5. Frontedge Deployment Module ──────────────────────────────────────────
export class DeployModule extends BaseClient {
  async listProjects() { return this.get("/api/frontedge/projects"); }
  async createProject(data: { name: string; repositoryUrl: string; framework: string }) { return this.post("/api/frontedge/projects", data); }
  async getProject(projectId: string) { return this.get(`/api/frontedge/projects/${projectId}`); }
  async deleteProject(projectId: string) { return this.delete(`/api/frontedge/projects/${projectId}`); }
  async triggerBuild(data: { projectId: string; branch?: string }) { return this.post("/api/frontedge/builds", data); }
  async listBuilds(projectId: string) { return this.get(`/api/frontedge/builds/${projectId}`); }
  async getBuildLogs(buildId: string) { return this.get(`/api/frontedge/builds/logs/${buildId}`); }
}

// ── 6. Telemetry & OTEL Ingestion Module ───────────────────────────────────
export class TelemetryModule extends BaseClient {
  async ingest(data: any) { return this.post("/api/telemetry", data); }
}
