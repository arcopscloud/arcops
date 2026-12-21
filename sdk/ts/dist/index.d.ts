/**
 * arcops — Official Unified TypeScript Client SDK for ArcOps Cloud Platform
 */
export declare const DEFAULT_GATEWAY_URL = "https://api.arcopscloud.in";
export interface ArcOpsConfig {
    gatewayUrl?: string;
    apiKey?: string;
    authToken?: string;
    serviceRoleKey?: string;
    tenantId?: string;
}
export declare class ArcOpsClient {
    private config;
    auth: AuthModule;
    db: DBModule;
    kv: KVModule;
    state: StateModule;
    queue: QueueModule;
    pubsub: PubSubModule;
    secret: SecretModule;
    cron: CronModule;
    storage: StorageModule;
    deploy: DeployModule;
    telemetry: TelemetryModule;
    constructor(config: ArcOpsConfig);
}
export declare function createClient(config: ArcOpsConfig): ArcOpsClient;
declare class BaseClient {
    protected baseUrl: string;
    protected config: ArcOpsConfig;
    constructor(baseUrl: string, config: ArcOpsConfig);
    protected request(method: string, path: string, body?: any, extraHeaders?: Record<string, string>): Promise<any>;
    protected connectCall(procedure: string, body: any): Promise<any>;
    /**
     * ConnectRPC Progressive Stream Procedure
     * Yields chunks in real-time as they are emitted from the Go ConnectRPC backend.
     */
    protected connectStream<T = any>(procedure: string, body?: any, method?: "POST" | "GET"): AsyncGenerator<T>;
    protected post(path: string, body?: any): Promise<any>;
    protected get(path: string): Promise<any>;
    protected delete(path: string): Promise<any>;
}
export declare class AuthModule extends BaseClient {
    signup(data: {
        email: string;
        password?: string;
        fullName?: string;
    }): Promise<any>;
    login(data: {
        email: string;
        password?: string;
    }): Promise<any>;
    me(): Promise<any>;
    logout(): Promise<any>;
    sendOTP(data: {
        target?: string;
        recipient?: string;
        tenant_id?: string;
    }): Promise<any>;
    verifyOTP(data: {
        target?: string;
        recipient?: string;
        code: string;
        tenant_id?: string;
    }): Promise<any>;
    sendMagicLink(data: {
        email: string;
    }): Promise<any>;
    verifyMagicLink(data: {
        token: string;
    }): Promise<any>;
    getOAuthURL(provider: "github" | "google"): Promise<string>;
    createAPIKey(data: {
        name: string;
        role?: "sbx" | "anon" | "admin" | "api";
    }): Promise<any>;
    listAPIKeys(): Promise<any>;
    revokeAPIKey(keyId: string): Promise<any>;
    getQuotas(): Promise<any>;
    updateQuotas(data: {
        mode: string;
        pgQuotaMB: number;
        mongoQuotaMB: number;
    }): Promise<any>;
}
export declare class DBModule extends BaseClient {
    mysql: {
        query: (sql: string, params?: any[]) => Promise<any>;
        exec: (sql: string, params?: any[]) => Promise<any>;
    };
    sqlite: {
        query: (sql: string, params?: any[]) => Promise<any>;
        exec: (sql: string, params?: any[]) => Promise<any>;
    };
    mongo: {
        find: (collection: string, filter?: any, limit?: number) => Promise<any>;
        insert: (collection: string, document: any) => Promise<any>;
    };
    vector: {
        search: (collection: string, vector: number[], limit?: number) => Promise<any>;
        upsert: (collection: string, id: string, vector: number[], metadata?: any) => Promise<any>;
    };
    query(sql: string, params?: any[]): Promise<any>;
    exec(sql: string, params?: any[]): Promise<any>;
}
export declare class KVModule extends BaseClient {
    set(key: string, value: any, ttlSeconds?: number): Promise<any>;
    get(key: string): Promise<any>;
    delete(key: string): Promise<any>;
}
export declare class StateModule extends BaseClient {
    save(key: string, value: any, ttlSeconds?: number): Promise<any>;
    get(key: string): Promise<any>;
    delete(key: string): Promise<any>;
}
export declare class QueueModule extends BaseClient {
    enqueue(queueName: string, payload: string): Promise<any>;
    dequeue(queueName: string): Promise<any>;
}
export declare class PubSubModule extends BaseClient {
    publish(channel: string, payload: string): Promise<any>;
    subscribe(channel: string, timeoutSeconds?: number): AsyncGenerator<any>;
}
export declare class SecretModule extends BaseClient {
    getSecret(key: string): Promise<any>;
    getBulkSecrets(): Promise<any>;
}
export declare class CronModule extends BaseClient {
    registerCron(cronName: string, cronExpr: string, payload: string): Promise<any>;
}
export declare class StorageModule extends BaseClient {
    upload(fileKey: string, file: Blob | ArrayBuffer | string | any): Promise<any>;
    download(fileKey: string): Promise<string>;
    downloadBytes(fileKey: string): Promise<Blob>;
    list(prefix?: string): Promise<any>;
    delete(fileKey: string): Promise<any>;
    getUploadIntent(fileKey: string, size?: number): Promise<any>;
    getDownloadUrl(fileKey: string): Promise<string>;
    listFiles(prefix?: string): Promise<any>;
    deleteFile(fileKey: string): Promise<any>;
}
export declare class DeployModule extends BaseClient {
    listProjects(): Promise<any>;
    createProject(data: {
        name?: string;
        repositoryUrl?: string;
        framework?: string;
        repo?: string;
        rootDirectory?: string;
    }): Promise<any>;
    getProject(projectId: string): Promise<any>;
    deleteProject(projectId: string): Promise<any>;
    triggerBuild(data: {
        projectId: string;
        branch?: string;
        rootDirectory?: string;
    }): Promise<any>;
    listBuilds(projectId: string): Promise<any>;
    getBuildLogs(buildId: string): Promise<any>;
    streamBuildLogs(buildId: string): AsyncGenerator<any>;
}
export declare class TelemetryModule extends BaseClient {
    ingest(data: any): Promise<any>;
}
export {};
