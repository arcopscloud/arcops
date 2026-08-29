"use strict";
/**
 * @arcops/sdk — 100% Complete Official ArcOps TypeScript Client SDK
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.TelemetryModule = exports.DeployModule = exports.StorageModule = exports.CronModule = exports.SecretModule = exports.PubSubModule = exports.QueueModule = exports.StateModule = exports.KVModule = exports.DBModule = exports.AuthModule = exports.ArcOpsClient = void 0;
exports.createClient = createClient;
class ArcOpsClient {
    constructor(config) {
        this.config = config;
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
exports.ArcOpsClient = ArcOpsClient;
function createClient(config) {
    return new ArcOpsClient(config);
}
class BaseClient {
    constructor(baseUrl, config) {
        this.baseUrl = baseUrl;
        this.config = config;
    }
    async request(method, path, body) {
        const headers = { "Content-Type": "application/json" };
        if (this.config.apiKey)
            headers["X-Anon-Key"] = this.config.apiKey;
        if (this.config.serviceRoleKey)
            headers["X-Service-Role-Key"] = this.config.serviceRoleKey;
        if (this.config.authToken)
            headers["Authorization"] = `Bearer ${this.config.authToken}`;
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
    connectCall(procedure, body) {
        return this.request("POST", procedure, body);
    }
    post(path, body) { return this.request("POST", path, body); }
    get(path) { return this.request("GET", path); }
    delete(path) { return this.request("DELETE", path); }
}
// ── 1. ArcAuth Identity Module (14 APIs) ────────────────────────────────────
class AuthModule extends BaseClient {
    async signup(data) { return this.post("/api/auth/register", data); }
    async login(data) { return this.post("/api/auth/login", data); }
    async me() { return this.get("/api/auth/me"); }
    async logout() { return this.post("/api/auth/logout", {}); }
    async sendOTP(data) { return this.post("/api/auth/otp/send", data); }
    async verifyOTP(data) { return this.post("/api/auth/otp/verify", data); }
    async sendMagicLink(data) { return this.post("/api/auth/magic-link/send", data); }
    async verifyMagicLink(data) { return this.post("/api/auth/magic-link/verify", data); }
    async getOAuthURL(provider) { return `${this.baseUrl}/api/auth/oauth/${provider}`; }
    async createAPIKey(data) { return this.post("/api/auth/api-keys", data); }
    async listAPIKeys() { return this.get("/api/auth/api-keys"); }
    async revokeAPIKey(keyId) { return this.delete(`/api/auth/api-keys/${keyId}`); }
    async getQuotas() { return this.get("/api/auth/tenant/quotas"); }
    async updateQuotas(data) {
        return this.post("/api/auth/tenant/update-quotas", {
            db_mode: data.mode, db_quota_mb: data.pgQuotaMB, db_quota_mongo_mb: data.mongoQuotaMB,
        });
    }
}
exports.AuthModule = AuthModule;
// ── 2. DBMux Engine Module (ConnectRPC Protocol Procedures) ──────────────────
class DBModule extends BaseClient {
    constructor() {
        super(...arguments);
        this.mysql = {
            query: (sql, params = []) => this.connectCall("/dbmux.v1.MySQL/Query", { sql, params }),
            exec: (sql, params = []) => this.connectCall("/dbmux.v1.MySQL/Exec", { sql, params }),
        };
        this.sqlite = {
            query: (sql, params = []) => this.connectCall("/dbmux.v1.SQLite/Query", { sql, params }),
            exec: (sql, params = []) => this.connectCall("/dbmux.v1.SQLite/Exec", { sql, params }),
        };
        this.mongo = {
            find: (collection, filter) => this.connectCall("/dbmux.v1.Mongo/Find", { collection, filter }),
            insert: (collection, document) => this.connectCall("/dbmux.v1.Mongo/Insert", { collection, document }),
            update: (collection, filter, update) => this.connectCall("/dbmux.v1.Mongo/Update", { collection, filter, update }),
            delete: (collection, filter) => this.connectCall("/dbmux.v1.Mongo/Delete", { collection, filter }),
            count: (collection, filter) => this.connectCall("/dbmux.v1.Mongo/Count", { collection, filter }),
        };
        this.vector = {
            search: (collection, vector, limit = 10) => this.connectCall("/dbmux.v1.Vector/Search", { collection, vector, limit }),
            upsert: (collection, id, vector, metadata) => this.connectCall("/dbmux.v1.Vector/Upsert", { collection, id, vector, metadata }),
        };
    }
    async query(sql, params = []) { return this.connectCall("/dbmux.v1.Postgres/Query", { sql, params }); }
    async exec(sql, params = []) { return this.connectCall("/dbmux.v1.Postgres/Exec", { sql, params }); }
}
exports.DBModule = DBModule;
// ── 3. KV, State, Queue, PubSub, Secret & Cron Modules (ConnectRPC) ─────────
class KVModule extends BaseClient {
    async set(key, value, ttlSeconds) { return this.connectCall("/dbmux.v1.KV/Set", { key, value, ttl_seconds: ttlSeconds }); }
    async get(key) { return this.connectCall("/dbmux.v1.KV/Get", { key }); }
    async delete(key) { return this.connectCall("/dbmux.v1.KV/Delete", { key }); }
}
exports.KVModule = KVModule;
class StateModule extends BaseClient {
    async save(key, value, ttlSeconds) { return this.connectCall("/dbmux.v1.State/SaveState", { key, value, ttl_seconds: ttlSeconds }); }
    async get(key) { return this.connectCall("/dbmux.v1.State/GetState", { key }); }
    async delete(key) { return this.connectCall("/dbmux.v1.State/DeleteState", { key }); }
}
exports.StateModule = StateModule;
class QueueModule extends BaseClient {
    async enqueue(queueName, payload) { return this.connectCall("/dbmux.v1.Queue/Enqueue", { queue_name: queueName, payload }); }
    async dequeue(queueName) { return this.connectCall("/dbmux.v1.Queue/Dequeue", { queue_name: queueName }); }
}
exports.QueueModule = QueueModule;
class PubSubModule extends BaseClient {
    async publish(channel, payload) { return this.connectCall("/dbmux.v1.PubSub/Publish", { channel, payload }); }
}
exports.PubSubModule = PubSubModule;
class SecretModule extends BaseClient {
    async getSecret(key) { return this.connectCall("/dbmux.v1.Secret/GetSecret", { key }); }
    async getBulkSecrets() { return this.connectCall("/dbmux.v1.Secret/GetBulkSecrets", {}); }
}
exports.SecretModule = SecretModule;
class CronModule extends BaseClient {
    async registerCron(cronName, cronExpr, payload) {
        return this.connectCall("/dbmux.v1.Cron/RegisterCron", { cron_name: cronName, cron_expr: cronExpr, payload });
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
        const intent = await this.post("/api/storage/intent", { filename: fileKey, size });
        if (intent && intent.upload_url && intent.action === "proxy") {
            const headers = { "Content-Type": "application/octet-stream" };
            if (this.config.apiKey)
                headers["X-Anon-Key"] = this.config.apiKey;
            if (this.config.serviceRoleKey)
                headers["X-Service-Role-Key"] = this.config.serviceRoleKey;
            if (this.config.authToken)
                headers["Authorization"] = `Bearer ${this.config.authToken}`;
            const res = await fetch(`${this.baseUrl}${intent.upload_url}`, {
                method: "POST",
                headers,
                body: file,
            });
            return res.json();
        }
        else if (intent && intent.upload_url) {
            await fetch(intent.upload_url, { method: "PUT", body: file });
            return { status: "uploaded", key: intent.key, action: "direct" };
        }
        return intent;
    }
    async download(fileKey) { return `${this.baseUrl}/api/storage/download/${fileKey}`; }
    async list(prefix = "") { return this.get(`/api/storage/list?prefix=${prefix}`); }
    async delete(fileKey) { return this.request("DELETE", `/api/storage/delete/${fileKey}`); }
    // Backward-compatible aliases
    async getUploadIntent(fileKey, size = 1024) { return this.post("/api/storage/intent", { filename: fileKey, size }); }
    async getDownloadUrl(fileKey) { return this.download(fileKey); }
    async listFiles(prefix = "") { return this.list(prefix); }
    async deleteFile(fileKey) { return this.delete(fileKey); }
}
exports.StorageModule = StorageModule;
// ── 5. Frontedge Deployment Module ──────────────────────────────────────────
class DeployModule extends BaseClient {
    async listProjects() { return this.get("/api/frontedge/projects"); }
    async createProject(data) { return this.post("/api/frontedge/projects", data); }
    async getProject(projectId) { return this.get(`/api/frontedge/projects/${projectId}`); }
    async deleteProject(projectId) { return this.delete(`/api/frontedge/projects/${projectId}`); }
    async triggerBuild(data) { return this.post("/api/frontedge/builds", data); }
    async listBuilds(projectId) { return this.get(`/api/frontedge/builds/${projectId}`); }
    async getBuildLogs(buildId) { return this.get(`/api/frontedge/builds/logs/${buildId}`); }
}
exports.DeployModule = DeployModule;
// ── 6. Telemetry & OTEL Ingestion Module ───────────────────────────────────
class TelemetryModule extends BaseClient {
    async ingest(data) { return this.post("/api/telemetry", data); }
}
exports.TelemetryModule = TelemetryModule;
