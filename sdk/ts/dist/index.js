"use strict";
/**
 * arcops — Official Unified TypeScript Client SDK for ArcOps Cloud Platform
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.TelemetryModule = exports.DeployModule = exports.StorageModule = exports.CronModule = exports.SecretModule = exports.PubSubModule = exports.QueueModule = exports.StateModule = exports.KVModule = exports.DBModule = exports.AuthModule = exports.ArcOpsClient = exports.DEFAULT_GATEWAY_URL = void 0;
exports.createClient = createClient;
exports.DEFAULT_GATEWAY_URL = "https://api.arcopscloud.in";
class ArcOpsClient {
    constructor(config) {
        this.config = config;
        const baseUrl = (config.gatewayUrl || exports.DEFAULT_GATEWAY_URL).replace(/\/$/, "");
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
exports.ArcOpsClient = ArcOpsClient;
function createClient(config) {
    return new ArcOpsClient(config);
}
function buildAuthHeaders(config, extra = {}) {
    const headers = { ...extra };
    const effectiveKey = config.apiKey || config.serviceRoleKey;
    if (effectiveKey) {
        headers["apikey"] = effectiveKey;
        if (config.serviceRoleKey || effectiveKey.startsWith("admin_")) {
            headers["X-Admin-Key"] = effectiveKey;
            headers["X-Service-Role-Key"] = effectiveKey;
        }
        else if (effectiveKey.startsWith("sbx_")) {
            headers["X-Sandbox-Key"] = effectiveKey;
        }
        else {
            headers["X-Anon-Key"] = effectiveKey;
        }
    }
    if (config.tenantId)
        headers["X-Tenant-ID"] = config.tenantId;
    if (config.authToken)
        headers["Authorization"] = `Bearer ${config.authToken}`;
    return headers;
}
function toStringParams(params = []) {
    return params.map((p) => (p === null || p === undefined ? "" : String(p)));
}
function toStringMap(obj) {
    if (!obj)
        return {};
    const out = {};
    for (const [k, v] of Object.entries(obj)) {
        out[k] = typeof v === "string" ? v : JSON.stringify(v);
    }
    return out;
}
function extractGithubRepoSlug(nameOrRepo, repositoryUrl) {
    const raw = (repositoryUrl || nameOrRepo || "").trim();
    const ghMatch = raw.match(/github\.com[:/]([^/]+\/[^/]+?)(?:\.git)?\/?$/i);
    if (ghMatch?.[1])
        return ghMatch[1];
    return raw.replace(/\.git$/i, "");
}
class BaseClient {
    constructor(baseUrl, config) {
        this.baseUrl = baseUrl;
        this.config = config;
    }
    async request(method, path, body, extraHeaders = {}) {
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
    connectCall(procedure, body) {
        return this.request("POST", procedure, body, { "Connect-Protocol-Version": "1" });
    }
    /**
     * ConnectRPC Progressive Stream Procedure
     * Yields chunks in real-time as they are emitted from the Go ConnectRPC backend.
     */
    async *connectStream(procedure, body, method = "POST") {
        const extra = method === "POST"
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
            if (done)
                break;
            buffer += decoder.decode(value, { stream: true });
            const lines = buffer.split("\n");
            buffer = lines.pop() || "";
            for (const line of lines) {
                const trimmed = line.trim();
                if (!trimmed)
                    continue;
                const payload = trimmed.startsWith("data:") ? trimmed.slice(5).trim() : trimmed;
                if (!payload)
                    continue;
                try {
                    yield JSON.parse(payload);
                }
                catch {
                    yield payload;
                }
            }
        }
    }
    post(path, body) { return this.request("POST", path, body); }
    get(path) { return this.request("GET", path); }
    delete(path) { return this.request("DELETE", path); }
}
// ── 1. ArcAuth Identity Module ──────────────────────────────────────────────
class AuthModule extends BaseClient {
    async signup(data) {
        return this.post("/api/auth/register", {
            email: data.email,
            password: data.password,
            full_name: data.fullName,
        });
    }
    async login(data) { return this.post("/api/auth/login", data); }
    async me() { return this.get("/api/auth/me"); }
    async logout() { return this.post("/api/auth/logout", {}); }
    async sendOTP(data) {
        const target = data.target ?? data.recipient ?? "";
        return this.post("/api/auth/otp/send", { target, ...(data.tenant_id ? { tenant_id: data.tenant_id } : {}) });
    }
    async verifyOTP(data) {
        const target = data.target ?? data.recipient ?? "";
        return this.post("/api/auth/otp/verify", { target, code: data.code, ...(data.tenant_id ? { tenant_id: data.tenant_id } : {}) });
    }
    async sendMagicLink(data) { return this.post("/api/auth/magic-link/send", data); }
    async verifyMagicLink(data) { return this.post("/api/auth/magic-link/verify", data); }
    async getOAuthURL(provider) { return `${this.baseUrl}/api/auth/oauth/${provider}`; }
    async createAPIKey(data) { return this.post("/api/auth/keys", data); }
    async listAPIKeys() { return this.get("/api/auth/keys"); }
    async revokeAPIKey(keyId) { return this.delete(`/api/auth/keys?id=${encodeURIComponent(keyId)}`); }
    async getQuotas() { return this.get("/api/auth/tenant/quotas"); }
    async updateQuotas(data) {
        return this.post("/api/auth/tenant/update-quotas", {
            db_mode: data.mode, db_quota_mb: data.pgQuotaMB, db_quota_mongo_mb: data.mongoQuotaMB,
        });
    }
}
exports.AuthModule = AuthModule;
// ── 2. DBMux Engine Module (ConnectRPC Protocol Procedures) ─────────────────
class DBModule extends BaseClient {
    constructor() {
        super(...arguments);
        this.mysql = {
            query: (sql, params = []) => this.connectCall("/dbmux.v1.MySQL/Query", { query: sql, params: toStringParams(params) }),
            exec: (sql, params = []) => this.connectCall("/dbmux.v1.MySQL/Exec", { query: sql, params: toStringParams(params) }),
        };
        this.sqlite = {
            query: (sql, params = []) => this.connectCall("/dbmux.v1.SQLite/Query", { query: sql, params: toStringParams(params) }),
            exec: (sql, params = []) => this.connectCall("/dbmux.v1.SQLite/Exec", { query: sql, params: toStringParams(params) }),
        };
        this.mongo = {
            find: (collection, filter = {}, limit = 100) => this.connectCall("/dbmux.v1.Mongo/Find", {
                collection,
                filter_json: typeof filter === "string" ? filter : JSON.stringify(filter ?? {}),
                limit,
            }),
            insert: (collection, document) => this.connectCall("/dbmux.v1.Mongo/Insert", {
                collection,
                document_json: typeof document === "string" ? document : JSON.stringify(document ?? {}),
            }),
        };
        this.vector = {
            search: (collection, vector, limit = 10) => this.connectCall("/dbmux.v1.Vector/Search", { collection_name: collection, vector, limit }),
            upsert: (collection, id, vector, metadata) => this.connectCall("/dbmux.v1.Vector/Insert", {
                collection_name: collection,
                point_id: id,
                vector,
                payload: toStringMap(metadata),
            }),
        };
    }
    async query(sql, params = []) {
        return this.connectCall("/dbmux.v1.Postgres/Query", { query: sql, params: toStringParams(params) });
    }
    async exec(sql, params = []) {
        return this.connectCall("/dbmux.v1.Postgres/Exec", { query: sql, params: toStringParams(params) });
    }
}
exports.DBModule = DBModule;
// ── 3. KV, State, Queue, PubSub, Secret & Cron Modules (ConnectRPC) ─────────
class KVModule extends BaseClient {
    async set(key, value, ttlSeconds) {
        return this.connectCall("/dbmux.v1.KV/Set", {
            key,
            value: typeof value === "string" ? value : JSON.stringify(value),
            ttl_seconds: ttlSeconds ?? 0,
        });
    }
    async get(key) { return this.connectCall("/dbmux.v1.KV/Get", { key }); }
    async delete(key) { return this.connectCall("/dbmux.v1.KV/Del", { key }); }
}
exports.KVModule = KVModule;
class StateModule extends BaseClient {
    async save(key, value, ttlSeconds) {
        return this.connectCall("/dbmux.v1.State/SaveState", {
            store_name: "default",
            key,
            value_json: typeof value === "string" ? value : JSON.stringify(value),
            ttl_seconds: ttlSeconds ?? 0,
        });
    }
    async get(key) { return this.connectCall("/dbmux.v1.State/GetState", { store_name: "default", key }); }
    async delete(key) { return this.connectCall("/dbmux.v1.State/DeleteState", { store_name: "default", key }); }
}
exports.StateModule = StateModule;
class QueueModule extends BaseClient {
    async enqueue(queueName, payload) { return this.connectCall("/dbmux.v1.Queue/Enqueue", { queue_name: queueName, payload }); }
    async dequeue(queueName) { return this.connectCall("/dbmux.v1.Queue/Dequeue", { queue_name: queueName }); }
}
exports.QueueModule = QueueModule;
class PubSubModule extends BaseClient {
    async publish(channel, payload) { return this.connectCall("/dbmux.v1.PubSub/Publish", { topic: channel, payload }); }
    async *subscribe(channel, timeoutSeconds = 0) {
        yield* this.connectStream("/dbmux.v1.PubSub/Subscribe", { topic: channel, timeout_seconds: timeoutSeconds });
    }
}
exports.PubSubModule = PubSubModule;
class SecretModule extends BaseClient {
    async getSecret(key) { return this.connectCall("/dbmux.v1.Secret/GetSecret", { store_name: "env", secret_key: key }); }
    async getBulkSecrets() { return this.connectCall("/dbmux.v1.Secret/GetBulkSecrets", { store_name: "env" }); }
}
exports.SecretModule = SecretModule;
class CronModule extends BaseClient {
    async registerCron(cronName, cronExpr, payload) {
        return this.connectCall("/dbmux.v1.Cron/RegisterCron", { cron_id: cronName, schedule: cronExpr, payload_json: payload });
    }
}
exports.CronModule = CronModule;
// ── 4. BuckStream Storage Module ────────────────────────────────────────────
class StorageModule extends BaseClient {
    async upload(fileKey, file) {
        let size = 0;
        if (typeof file === "string") {
            size = new TextEncoder().encode(file).length;
        }
        else if (file && typeof file.size === "number") {
            size = file.size;
        }
        else if (file && typeof file.byteLength === "number") {
            size = file.byteLength;
        }
        else if (file && typeof file.length === "number") {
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
        }
        else if (intent && intent.upload_url) {
            const putRes = await fetch(intent.upload_url, { method: "PUT", body: file });
            if (!putRes.ok) {
                const err = await putRes.text();
                throw new Error(`[ArcOps Storage PUT] Failed (${putRes.status}): ${err}`);
            }
            return { status: "uploaded", key: intent.key, action: "direct" };
        }
        return intent;
    }
    async download(fileKey) { return `${this.baseUrl}/api/storage/api/download/${encodeURIComponent(fileKey).replace(/%2F/g, "/")}`; }
    async downloadBytes(fileKey) {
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
    async delete(fileKey) { return this.request("DELETE", `/api/storage/api/delete?key=${encodeURIComponent(fileKey)}`); }
    // Backward-compatible aliases
    async getUploadIntent(fileKey, size = 1024) { return this.post("/api/storage/api/upload-intent", { filename: fileKey, size }); }
    async getDownloadUrl(fileKey) { return this.download(fileKey); }
    async listFiles(prefix = "") { return this.list(prefix); }
    async deleteFile(fileKey) { return this.delete(fileKey); }
}
exports.StorageModule = StorageModule;
// ── 5. Frontedge Deployment Module ──────────────────────────────────────────
class DeployModule extends BaseClient {
    async listProjects() { return this.get("/api/projects"); }
    async createProject(data) {
        const repo = data.repo || extractGithubRepoSlug(data.name || "", data.repositoryUrl);
        return this.post("/api/projects", {
            repo,
            root_directory: data.rootDirectory ?? "",
        });
    }
    async getProject(projectId) {
        const res = await this.get("/api/projects");
        const list = Array.isArray(res?.projects) ? res.projects : [];
        const found = list.find((p) => p?.id === projectId || p?.repo === projectId);
        if (found)
            return { project: found };
        return this.get(`/api/projects/${encodeURIComponent(projectId)}/builds`);
    }
    async deleteProject(projectId) { return this.delete(`/api/projects/${encodeURIComponent(projectId)}`); }
    async triggerBuild(data) {
        return this.post(`/api/projects/${encodeURIComponent(data.projectId)}/deploy`, {
            branch: data.branch || "main",
            root_directory: data.rootDirectory ?? "",
        });
    }
    async listBuilds(projectId) { return this.get(`/api/projects/${encodeURIComponent(projectId)}/builds`); }
    async getBuildLogs(buildId) { return this.get(`/api/builds/${encodeURIComponent(buildId)}`); }
    async *streamBuildLogs(buildId) {
        yield* this.connectStream(`/api/builds/stream/${encodeURIComponent(buildId)}`, undefined, "GET");
    }
}
exports.DeployModule = DeployModule;
// ── 6. Telemetry & OTEL Ingestion Module ───────────────────────────────────
class TelemetryModule extends BaseClient {
    async ingest(data) { return this.post("/api/telemetry", data); }
}
exports.TelemetryModule = TelemetryModule;
