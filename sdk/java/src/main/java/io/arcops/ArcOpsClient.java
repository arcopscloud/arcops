package io.arcops;

import java.net.URI;
import java.net.URLEncoder;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;

public class ArcOpsClient {
    public static final String DEFAULT_GATEWAY_URL = "https://api.arcopscloud.in";

    private final String gatewayUrl;
    private final String apiKey;
    private final String authToken;
    private final String tenantId;
    private final String serviceRoleKey;
    private final HttpClient httpClient;

    public final AuthModule auth;
    public final DBModule db;
    public final KVModule kv;
    public final StateModule state;
    public final QueueModule queue;
    public final PubSubModule pubsub;
    public final SecretModule secret;
    public final CronModule cron;
    public final StorageModule storage;
    public final DeployModule deploy;

    public ArcOpsClient(String gatewayUrl, String apiKey, String authToken, String serviceRoleKey) {
        this(gatewayUrl, apiKey, authToken, null, serviceRoleKey);
    }

    public ArcOpsClient(String gatewayUrl, String apiKey, String authToken, String tenantId, String serviceRoleKey) {
        String rawUrl = (gatewayUrl == null || gatewayUrl.isBlank()) ? DEFAULT_GATEWAY_URL : gatewayUrl;
        this.gatewayUrl = rawUrl.replaceAll("/$", "");
        this.apiKey = apiKey;
        this.authToken = authToken;
        this.tenantId = tenantId;
        this.serviceRoleKey = serviceRoleKey;
        this.httpClient = HttpClient.newBuilder()
                .connectTimeout(Duration.ofSeconds(10))
                .build();

        this.auth = new AuthModule(this);
        this.db = new DBModule(this);
        this.kv = new KVModule(this);
        this.state = new StateModule(this);
        this.queue = new QueueModule(this);
        this.pubsub = new PubSubModule(this);
        this.secret = new SecretModule(this);
        this.cron = new CronModule(this);
        this.storage = new StorageModule(this);
        this.deploy = new DeployModule(this);
    }

    private static String encode(String s) {
        return URLEncoder.encode(s == null ? "" : s, StandardCharsets.UTF_8);
    }

    public String request(String method, String path, String jsonBody) throws Exception {
        return request(method, path, jsonBody, false);
    }

    private HttpRequest.Builder newAuthorizedBuilder(String path) {
        HttpRequest.Builder builder = HttpRequest.newBuilder()
                .uri(URI.create(gatewayUrl + path));

        String effectiveKey = (apiKey != null && !apiKey.isEmpty()) ? apiKey : serviceRoleKey;
        if (effectiveKey != null && !effectiveKey.isEmpty()) {
            builder.header("apikey", effectiveKey);
            if ((serviceRoleKey != null && !serviceRoleKey.isEmpty()) || effectiveKey.startsWith("admin_")) {
                builder.header("X-Admin-Key", effectiveKey);
                builder.header("X-Service-Role-Key", effectiveKey);
            } else if (effectiveKey.startsWith("sbx_")) {
                builder.header("X-Sandbox-Key", effectiveKey);
            } else {
                builder.header("X-Anon-Key", effectiveKey);
            }
        }
        if (tenantId != null && !tenantId.isEmpty()) builder.header("X-Tenant-ID", tenantId);
        if (authToken != null && !authToken.isEmpty()) builder.header("Authorization", "Bearer " + authToken);
        return builder;
    }

    private String request(String method, String path, String jsonBody, boolean connectProtocol) throws Exception {
        HttpRequest.Builder builder = newAuthorizedBuilder(path)
                .header("Content-Type", "application/json");
        if (connectProtocol) {
            builder.header("Connect-Protocol-Version", "1");
        }

        if ("POST".equalsIgnoreCase(method)) {
            builder.POST(HttpRequest.BodyPublishers.ofString(jsonBody != null ? jsonBody : "{}"));
        } else if ("DELETE".equalsIgnoreCase(method)) {
            builder.DELETE();
        } else {
            builder.GET();
        }

        HttpResponse<String> response = httpClient.send(builder.build(), HttpResponse.BodyHandlers.ofString());
        if (response.statusCode() >= 400) {
            throw new RuntimeException("ArcOps API Error (" + response.statusCode() + "): " + response.body());
        }
        return response.body();
    }

    public byte[] requestBytes(String path) throws Exception {
        HttpRequest req = newAuthorizedBuilder(path).GET().build();
        HttpResponse<byte[]> response = httpClient.send(req, HttpResponse.BodyHandlers.ofByteArray());
        if (response.statusCode() >= 400) {
            throw new RuntimeException("ArcOps API Error (" + response.statusCode() + "): " + new String(response.body(), StandardCharsets.UTF_8));
        }
        return response.body();
    }

    public String connectCall(String procedure, String jsonBody) throws Exception {
        return request("POST", procedure, jsonBody, true);
    }

    private static String jsonStr(String value) {
        if (value == null) return "null";
        StringBuilder sb = new StringBuilder(value.length() + 2);
        sb.append('"');
        for (int i = 0; i < value.length(); i++) {
            char c = value.charAt(i);
            switch (c) {
                case '"': sb.append("\\\""); break;
                case '\\': sb.append("\\\\"); break;
                case '\b': sb.append("\\b"); break;
                case '\f': sb.append("\\f"); break;
                case '\n': sb.append("\\n"); break;
                case '\r': sb.append("\\r"); break;
                case '\t': sb.append("\\t"); break;
                default:
                    if (c < 0x20) sb.append(String.format("\\u%04x", (int) c));
                    else sb.append(c);
            }
        }
        sb.append('"');
        return sb.toString();
    }

    private static String encodePath(String fileKey) {
        if (fileKey == null) return "";
        String trimmed = fileKey.startsWith("/") ? fileKey.substring(1) : fileKey;
        String[] parts = trimmed.split("/", -1);
        for (int i = 0; i < parts.length; i++) {
            parts[i] = encode(parts[i]).replace("+", "%20");
        }
        return String.join("/", parts);
    }

    public static class AuthModule {
        private final ArcOpsClient client;
        public AuthModule(ArcOpsClient client) { this.client = client; }
        public String signup(String email, String password) throws Exception {
            return client.request("POST", "/api/auth/register", "{\"email\":" + jsonStr(email) + ",\"password\":" + jsonStr(password) + "}");
        }
        public String login(String email, String password) throws Exception {
            return client.request("POST", "/api/auth/login", "{\"email\":" + jsonStr(email) + ",\"password\":" + jsonStr(password) + "}");
        }
        public String me() throws Exception { return client.request("GET", "/api/auth/me", null); }
        public String logout() throws Exception { return client.request("POST", "/api/auth/logout", "{}"); }
    }

    public static class DBModule {
        private final ArcOpsClient client;
        public DBModule(ArcOpsClient client) { this.client = client; }
        public String query(String sql) throws Exception {
            return client.connectCall("/dbmux.v1.Postgres/Query", "{\"query\":" + jsonStr(sql) + "}");
        }
        public String exec(String sql) throws Exception {
            return client.connectCall("/dbmux.v1.Postgres/Exec", "{\"query\":" + jsonStr(sql) + "}");
        }
    }

    public static class KVModule {
        private final ArcOpsClient client;
        public KVModule(ArcOpsClient client) { this.client = client; }
        public String set(String key, String value) throws Exception {
            return client.connectCall("/dbmux.v1.KV/Set", "{\"key\":" + jsonStr(key) + ",\"value\":" + jsonStr(value) + "}");
        }
        public String get(String key) throws Exception {
            return client.connectCall("/dbmux.v1.KV/Get", "{\"key\":" + jsonStr(key) + "}");
        }
    }

    public static class StateModule {
        private final ArcOpsClient client;
        public StateModule(ArcOpsClient client) { this.client = client; }
        public String save(String key, String value) throws Exception {
            return client.connectCall("/dbmux.v1.State/SaveState", "{\"store_name\":\"default\",\"key\":" + jsonStr(key) + ",\"value_json\":" + jsonStr(value) + "}");
        }
    }

    public static class QueueModule {
        private final ArcOpsClient client;
        public QueueModule(ArcOpsClient client) { this.client = client; }
        public String enqueue(String queueName, String payload) throws Exception {
            return client.connectCall("/dbmux.v1.Queue/Enqueue", "{\"queue_name\":" + jsonStr(queueName) + ",\"payload\":" + jsonStr(payload) + "}");
        }
    }

    public static class PubSubModule {
        private final ArcOpsClient client;
        public PubSubModule(ArcOpsClient client) { this.client = client; }
        public String publish(String channel, String payload) throws Exception {
            return client.connectCall("/dbmux.v1.PubSub/Publish", "{\"topic\":" + jsonStr(channel) + ",\"payload\":" + jsonStr(payload) + "}");
        }
    }

    public static class SecretModule {
        private final ArcOpsClient client;
        public SecretModule(ArcOpsClient client) { this.client = client; }
        public String getSecret(String key) throws Exception {
            return client.connectCall("/dbmux.v1.Secret/GetSecret", "{\"store_name\":\"env\",\"secret_key\":" + jsonStr(key) + "}");
        }
    }

    public static class CronModule {
        private final ArcOpsClient client;
        public CronModule(ArcOpsClient client) { this.client = client; }
        public String registerCron(String cronName, String cronExpr, String payload) throws Exception {
            return client.connectCall("/dbmux.v1.Cron/RegisterCron", "{\"cron_id\":" + jsonStr(cronName) + ",\"schedule\":" + jsonStr(cronExpr) + ",\"payload_json\":" + jsonStr(payload) + "}");
        }
    }

    public static class StorageModule {
        private final ArcOpsClient client;
        public StorageModule(ArcOpsClient client) { this.client = client; }
        public String upload(String fileKey, long size) throws Exception {
            return client.request("POST", "/api/storage/api/upload-intent", "{\"filename\":" + jsonStr(fileKey) + ",\"size\":" + size + "}");
        }
        public String download(String fileKey) {
            return client.gatewayUrl + "/api/storage/api/download/" + encodePath(fileKey);
        }
        public String list(String prefix) throws Exception {
            return client.request("GET", "/api/storage/api/list?prefix=" + encode(prefix), null);
        }
        public String delete(String fileKey) throws Exception {
            return client.request("DELETE", "/api/storage/api/delete?key=" + encode(fileKey), null);
        }

        public String getUploadIntent(String fileKey) throws Exception { return upload(fileKey, 1024); }
        public String getDownloadUrl(String fileKey) { return download(fileKey); }
        public byte[] downloadBytes(String fileKey) throws Exception {
            return client.requestBytes("/api/storage/api/download/" + encodePath(fileKey));
        }
        public String downloadFile(String fileKey) throws Exception { return client.request("GET", "/api/storage/api/download/" + encodePath(fileKey), null); }
        public String listFiles(String prefix) throws Exception { return list(prefix); }
        public String deleteFile(String fileKey) throws Exception { return delete(fileKey); }
    }

    public static class DeployModule {
        private final ArcOpsClient client;
        public DeployModule(ArcOpsClient client) { this.client = client; }
        public String listProjects() throws Exception { return client.request("GET", "/api/projects", null); }
        public String triggerBuild(String projectId, String branch) throws Exception {
            return client.request("POST", "/api/projects/" + encode(projectId) + "/deploy", "{\"branch\":" + jsonStr(branch) + "}");
        }
    }
}
