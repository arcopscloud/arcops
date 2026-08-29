package io.arcops;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;

public class ArcOpsClient {
    private final String gatewayUrl;
    private final String apiKey;
    private final String authToken;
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
        this.gatewayUrl = gatewayUrl.replaceAll("/$", "");
        this.apiKey = apiKey;
        this.authToken = authToken;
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

    public String request(String method, String path, String jsonBody) throws Exception {
        HttpRequest.Builder builder = HttpRequest.newBuilder()
                .uri(URI.create(gatewayUrl + path))
                .header("Content-Type", "application/json");

        if ("POST".equalsIgnoreCase(method)) {
            builder.POST(HttpRequest.BodyPublishers.ofString(jsonBody != null ? jsonBody : "{}"));
        } else if ("DELETE".equalsIgnoreCase(method)) {
            builder.DELETE();
        } else {
            builder.GET();
        }

        if (apiKey != null) builder.header("X-Anon-Key", apiKey);
        if (serviceRoleKey != null) builder.header("X-Service-Role-Key", serviceRoleKey);
        if (authToken != null) builder.header("Authorization", "Bearer " + authToken);

        HttpResponse<String> response = httpClient.send(builder.build(), HttpResponse.BodyHandlers.ofString());
        if (response.statusCode() >= 400) {
            throw new RuntimeException("ArcOps API Error (" + response.statusCode() + "): " + response.body());
        }
        return response.body();
    }

    public String connectCall(String procedure, String jsonBody) throws Exception {
        return request("POST", procedure, jsonBody);
    }

    public static class AuthModule {
        private final ArcOpsClient client;
        public AuthModule(ArcOpsClient client) { this.client = client; }
        public String signup(String email, String password) throws Exception {
            return client.request("POST", "/api/auth/register", "{\"email\":\"" + email + "\",\"password\":\"" + password + "\"}");
        }
        public String login(String email, String password) throws Exception {
            return client.request("POST", "/api/auth/login", "{\"email\":\"" + email + "\",\"password\":\"" + password + "\"}");
        }
        public String me() throws Exception { return client.request("GET", "/api/auth/me", null); }
        public String logout() throws Exception { return client.request("POST", "/api/auth/logout", "{}"); }
    }

    public static class DBModule {
        private final ArcOpsClient client;
        public DBModule(ArcOpsClient client) { this.client = client; }
        public String query(String sql) throws Exception {
            return client.connectCall("/dbmux.v1.Postgres/Query", "{\"sql\":\"" + sql + "\"}");
        }
        public String exec(String sql) throws Exception {
            return client.connectCall("/dbmux.v1.Postgres/Exec", "{\"sql\":\"" + sql + "\"}");
        }
    }

    public static class KVModule {
        private final ArcOpsClient client;
        public KVModule(ArcOpsClient client) { this.client = client; }
        public String set(String key, String value) throws Exception {
            return client.connectCall("/dbmux.v1.KV/Set", "{\"key\":\"" + key + "\",\"value\":\"" + value + "\"}");
        }
        public String get(String key) throws Exception {
            return client.connectCall("/dbmux.v1.KV/Get", "{\"key\":\"" + key + "\"}");
        }
    }

    public static class StateModule {
        private final ArcOpsClient client;
        public StateModule(ArcOpsClient client) { this.client = client; }
        public String save(String key, String value) throws Exception {
            return client.connectCall("/dbmux.v1.State/SaveState", "{\"key\":\"" + key + "\",\"value\":\"" + value + "\"}");
        }
    }

    public static class QueueModule {
        private final ArcOpsClient client;
        public QueueModule(ArcOpsClient client) { this.client = client; }
        public String enqueue(String queueName, String payload) throws Exception {
            return client.connectCall("/dbmux.v1.Queue/Enqueue", "{\"queue_name\":\"" + queueName + "\",\"payload\":\"" + payload + "\"}");
        }
    }

    public static class PubSubModule {
        private final ArcOpsClient client;
        public PubSubModule(ArcOpsClient client) { this.client = client; }
        public String publish(String channel, String payload) throws Exception {
            return client.connectCall("/dbmux.v1.PubSub/Publish", "{\"channel\":\"" + channel + "\",\"payload\":\"" + payload + "\"}");
        }
    }

    public static class SecretModule {
        private final ArcOpsClient client;
        public SecretModule(ArcOpsClient client) { this.client = client; }
        public String getSecret(String key) throws Exception {
            return client.connectCall("/dbmux.v1.Secret/GetSecret", "{\"key\":\"" + key + "\"}");
        }
    }

    public static class CronModule {
        private final ArcOpsClient client;
        public CronModule(ArcOpsClient client) { this.client = client; }
        public String registerCron(String cronName, String cronExpr, String payload) throws Exception {
            return client.connectCall("/dbmux.v1.Cron/RegisterCron", "{\"cron_name\":\"" + cronName + "\",\"cron_expr\":\"" + cronExpr + "\",\"payload\":\"" + payload + "\"}");
        }
    }

    public static class StorageModule {
        private final ArcOpsClient client;
        public StorageModule(ArcOpsClient client) { this.client = client; }
        public String upload(String fileKey, long size) throws Exception {
            return client.request("POST", "/api/storage/intent", "{\"filename\":\"" + fileKey + "\",\"size\":" + size + "}");
        }
        public String download(String fileKey) {
            return client.gatewayUrl + "/api/storage/download/" + fileKey;
        }
        public String list(String prefix) throws Exception {
            return client.request("GET", "/api/storage/list?prefix=" + prefix, null);
        }
        public String delete(String fileKey) throws Exception {
            return client.request("DELETE", "/api/storage/delete/" + fileKey, null);
        }

        public String getUploadIntent(String fileKey) throws Exception { return upload(fileKey, 1024); }
        public String getDownloadUrl(String fileKey) { return download(fileKey); }
        public String downloadFile(String fileKey) throws Exception { return client.request("GET", "/api/storage/download/" + fileKey, null); }
        public String listFiles(String prefix) throws Exception { return list(prefix); }
        public String deleteFile(String fileKey) throws Exception { return delete(fileKey); }
    }

    public static class DeployModule {
        private final ArcOpsClient client;
        public DeployModule(ArcOpsClient client) { this.client = client; }
        public String listProjects() throws Exception { return client.request("GET", "/api/frontedge/projects", null); }
        public String triggerBuild(String projectId, String branch) throws Exception {
            return client.request("POST", "/api/frontedge/builds", "{\"project_id\":\"" + projectId + "\",\"branch\":\"" + branch + "\"}");
        }
    }
}
