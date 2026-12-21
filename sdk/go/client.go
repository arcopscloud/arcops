package arcops

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"regexp"
	"strings"
	"time"
)

const DefaultGatewayURL = "https://api.arcopscloud.in"

type Config struct {
	GatewayURL     string
	APIKey         string
	AuthToken      string
	ServiceRoleKey string
	TenantID       string
	HTTPClient     *http.Client
}

type Client struct {
	config     Config
	baseURL    string
	httpClient *http.Client

	Auth    *AuthModule
	DB      *DBModule
	KV      *KVModule
	State   *StateModule
	Queue   *QueueModule
	PubSub  *PubSubModule
	Secret  *SecretModule
	Cron    *CronModule
	Storage *StorageModule
	Deploy  *DeployModule
}

func NewClient(cfg Config) *Client {
	if cfg.HTTPClient == nil {
		cfg.HTTPClient = &http.Client{Timeout: 15 * time.Second}
	}
	baseURL := strings.TrimSpace(cfg.GatewayURL)
	if baseURL == "" {
		baseURL = DefaultGatewayURL
	}
	c := &Client{
		config:     cfg,
		baseURL:    strings.TrimSuffix(baseURL, "/"),
		httpClient: cfg.HTTPClient,
	}
	c.Auth = &AuthModule{client: c}
	c.DB = &DBModule{
		client: c,
		Mongo:  &MongoModule{client: c},
		Vector: &VectorModule{client: c},
		MySQL:  &MySQLModule{client: c},
		SQLite: &SQLiteModule{client: c},
	}
	c.KV = &KVModule{client: c}
	c.State = &StateModule{client: c}
	c.Queue = &QueueModule{client: c}
	c.PubSub = &PubSubModule{client: c}
	c.Secret = &SecretModule{client: c}
	c.Cron = &CronModule{client: c}
	c.Storage = &StorageModule{client: c}
	c.Deploy = &DeployModule{client: c}
	return c
}

func (c *Client) applyHeaders(req *http.Request) {
	effectiveKey := c.config.APIKey
	if effectiveKey == "" {
		effectiveKey = c.config.ServiceRoleKey
	}
	if effectiveKey != "" {
		req.Header.Set("apikey", effectiveKey)
		if c.config.ServiceRoleKey != "" || strings.HasPrefix(effectiveKey, "admin_") {
			req.Header.Set("X-Admin-Key", effectiveKey)
			req.Header.Set("X-Service-Role-Key", effectiveKey)
		} else if strings.HasPrefix(effectiveKey, "sbx_") {
			req.Header.Set("X-Sandbox-Key", effectiveKey)
		} else {
			req.Header.Set("X-Anon-Key", effectiveKey)
		}
	}
	if c.config.TenantID != "" {
		req.Header.Set("X-Tenant-ID", c.config.TenantID)
	}
	if c.config.AuthToken != "" {
		req.Header.Set("Authorization", "Bearer "+c.config.AuthToken)
	}
}

func toStringSlice(params []any) []string {
	out := make([]string, len(params))
	for i, p := range params {
		if p == nil {
			out[i] = ""
		} else {
			out[i] = fmt.Sprint(p)
		}
	}
	return out
}

func toStringValue(v any) string {
	if v == nil {
		return ""
	}
	if s, ok := v.(string); ok {
		return s
	}
	b, err := json.Marshal(v)
	if err != nil {
		return fmt.Sprint(v)
	}
	return string(b)
}

func toStringMap(v any) map[string]string {
	out := map[string]string{}
	if v == nil {
		return out
	}
	if m, ok := v.(map[string]string); ok {
		return m
	}
	if m, ok := v.(map[string]any); ok {
		for k, val := range m {
			out[k] = toStringValue(val)
		}
	}
	return out
}

var ghSlugRegex = regexp.MustCompile(`(?i)github\.com[:/]([^/]+/[^/]+?)(?:\.git)?/?$`)

func extractRepoSlug(name, repoURL string) string {
	raw := strings.TrimSpace(repoURL)
	if raw == "" {
		raw = strings.TrimSpace(name)
	}
	if m := ghSlugRegex.FindStringSubmatch(raw); len(m) > 1 {
		return m[1]
	}
	return strings.TrimSuffix(raw, ".git")
}

func (c *Client) connectCall(ctx context.Context, procedure string, reqBody any) (map[string]any, error) {
	b, err := json.Marshal(reqBody)
	if err != nil {
		return nil, err
	}

	req, err := http.NewRequestWithContext(ctx, "POST", c.baseURL+procedure, bytes.NewReader(b))
	if err != nil {
		return nil, err
	}

	req.Header.Set("Content-Type", "application/json")
	c.applyHeaders(req)

	resp, err := c.httpClient.Do(req)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()

	respData, err := io.ReadAll(resp.Body)
	if err != nil {
		return nil, err
	}

	if resp.StatusCode >= 400 {
		return nil, fmt.Errorf("ConnectRPC error (%s) [%d]: %s", procedure, resp.StatusCode, string(respData))
	}

	var res map[string]any
	if err := json.Unmarshal(respData, &res); err != nil {
		return nil, err
	}
	return res, nil
}

func (c *Client) request(ctx context.Context, method, path string, body any) ([]byte, error) {
	var bodyReader io.Reader
	if body != nil {
		b, err := json.Marshal(body)
		if err != nil {
			return nil, err
		}
		bodyReader = bytes.NewReader(b)
	}

	req, err := http.NewRequestWithContext(ctx, method, c.baseURL+path, bodyReader)
	if err != nil {
		return nil, err
	}

	req.Header.Set("Content-Type", "application/json")
	c.applyHeaders(req)

	resp, err := c.httpClient.Do(req)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()

	respData, err := io.ReadAll(resp.Body)
	if err != nil {
		return nil, err
	}

	if resp.StatusCode >= 400 {
		return nil, fmt.Errorf("ArcOps API error (%d): %s", resp.StatusCode, string(respData))
	}
	return respData, nil
}

// ── 1. Auth Module ──────────────────────────────────────────────────────────
type AuthModule struct{ client *Client }

func (m *AuthModule) Signup(ctx context.Context, email, password, fullName string) (map[string]any, error) {
	resp, err := m.client.request(ctx, "POST", "/api/auth/register", map[string]string{"email": email, "password": password, "full_name": fullName})
	if err != nil { return nil, err }
	var res map[string]any
	return res, json.Unmarshal(resp, &res)
}

func (m *AuthModule) Login(ctx context.Context, email, password string) (map[string]any, error) {
	resp, err := m.client.request(ctx, "POST", "/api/auth/login", map[string]string{"email": email, "password": password})
	if err != nil { return nil, err }
	var res map[string]any
	return res, json.Unmarshal(resp, &res)
}

func (m *AuthModule) Me(ctx context.Context) (map[string]any, error) {
	resp, err := m.client.request(ctx, "GET", "/api/auth/me", nil)
	if err != nil { return nil, err }
	var res map[string]any
	return res, json.Unmarshal(resp, &res)
}

func (m *AuthModule) Logout(ctx context.Context) (map[string]any, error) {
	resp, err := m.client.request(ctx, "POST", "/api/auth/logout", map[string]any{})
	if err != nil { return nil, err }
	var res map[string]any
	return res, json.Unmarshal(resp, &res)
}

func (m *AuthModule) SendOTP(ctx context.Context, target string) (map[string]any, error) {
	resp, err := m.client.request(ctx, "POST", "/api/auth/otp/send", map[string]string{"target": target})
	if err != nil { return nil, err }
	var res map[string]any
	return res, json.Unmarshal(resp, &res)
}

func (m *AuthModule) VerifyOTP(ctx context.Context, target, code string) (map[string]any, error) {
	resp, err := m.client.request(ctx, "POST", "/api/auth/otp/verify", map[string]string{"target": target, "code": code})
	if err != nil { return nil, err }
	var res map[string]any
	return res, json.Unmarshal(resp, &res)
}

func (m *AuthModule) SendMagicLink(ctx context.Context, email string) (map[string]any, error) {
	resp, err := m.client.request(ctx, "POST", "/api/auth/magic-link/send", map[string]string{"email": email})
	if err != nil { return nil, err }
	var res map[string]any
	return res, json.Unmarshal(resp, &res)
}

func (m *AuthModule) VerifyMagicLink(ctx context.Context, token string) (map[string]any, error) {
	resp, err := m.client.request(ctx, "POST", "/api/auth/magic-link/verify", map[string]string{"token": token})
	if err != nil { return nil, err }
	var res map[string]any
	return res, json.Unmarshal(resp, &res)
}

func (m *AuthModule) GetOAuthURL(ctx context.Context, provider string) (string, error) {
	return m.client.baseURL + "/api/auth/oauth/" + provider, nil
}

func (m *AuthModule) CreateAPIKey(ctx context.Context, name string) (map[string]any, error) {
	resp, err := m.client.request(ctx, "POST", "/api/auth/keys", map[string]string{"name": name})
	if err != nil { return nil, err }
	var res map[string]any
	return res, json.Unmarshal(resp, &res)
}

func (m *AuthModule) ListAPIKeys(ctx context.Context) (map[string]any, error) {
	resp, err := m.client.request(ctx, "GET", "/api/auth/keys", nil)
	if err != nil { return nil, err }
	var res map[string]any
	return res, json.Unmarshal(resp, &res)
}

func (m *AuthModule) RevokeAPIKey(ctx context.Context, keyID string) (map[string]any, error) {
	resp, err := m.client.request(ctx, "DELETE", "/api/auth/keys?id="+url.QueryEscape(keyID), nil)
	if err != nil { return nil, err }
	var res map[string]any
	return res, json.Unmarshal(resp, &res)
}

func (m *AuthModule) GetQuotas(ctx context.Context) (map[string]any, error) {
	resp, err := m.client.request(ctx, "GET", "/api/auth/tenant/quotas", nil)
	if err != nil { return nil, err }
	var res map[string]any
	return res, json.Unmarshal(resp, &res)
}

func (m *AuthModule) UpdateQuotas(ctx context.Context, mode string, pgQuotaMB, mongoQuotaMB int) (map[string]any, error) {
	resp, err := m.client.request(ctx, "POST", "/api/auth/tenant/update-quotas", map[string]any{
		"db_mode":           mode,
		"db_quota_mb":       pgQuotaMB,
		"db_quota_mongo_mb": mongoQuotaMB,
	})
	if err != nil { return nil, err }
	var res map[string]any
	return res, json.Unmarshal(resp, &res)
}

// ── 2. DBMux Engine Module (ConnectRPC) ──────────────────────────────────────
type DBModule struct {
	client *Client
	Mongo  *MongoModule
	Vector *VectorModule
	MySQL  *MySQLModule
	SQLite *SQLiteModule
}

func (m *DBModule) Query(ctx context.Context, sql string, params []any) (map[string]any, error) {
	return m.client.connectCall(ctx, "/dbmux.v1.Postgres/Query", map[string]any{"query": sql, "params": toStringSlice(params)})
}

func (m *DBModule) Exec(ctx context.Context, sql string, params []any) (map[string]any, error) {
	return m.client.connectCall(ctx, "/dbmux.v1.Postgres/Exec", map[string]any{"query": sql, "params": toStringSlice(params)})
}

type MySQLModule struct{ client *Client }
func (m *MySQLModule) Query(ctx context.Context, sql string, params []any) (map[string]any, error) {
	return m.client.connectCall(ctx, "/dbmux.v1.MySQL/Query", map[string]any{"query": sql, "params": toStringSlice(params)})
}
func (m *MySQLModule) Exec(ctx context.Context, sql string, params []any) (map[string]any, error) {
	return m.client.connectCall(ctx, "/dbmux.v1.MySQL/Exec", map[string]any{"query": sql, "params": toStringSlice(params)})
}

type SQLiteModule struct{ client *Client }
func (m *SQLiteModule) Query(ctx context.Context, sql string, params []any) (map[string]any, error) {
	return m.client.connectCall(ctx, "/dbmux.v1.SQLite/Query", map[string]any{"query": sql, "params": toStringSlice(params)})
}
func (m *SQLiteModule) Exec(ctx context.Context, sql string, params []any) (map[string]any, error) {
	return m.client.connectCall(ctx, "/dbmux.v1.SQLite/Exec", map[string]any{"query": sql, "params": toStringSlice(params)})
}

type MongoModule struct{ client *Client }
func (m *MongoModule) Find(ctx context.Context, collection string, filter any) (map[string]any, error) {
	filterJSON := "{}"
	if filter != nil {
		filterJSON = toStringValue(filter)
	}
	return m.client.connectCall(ctx, "/dbmux.v1.Mongo/Find", map[string]any{"collection": collection, "filter_json": filterJSON, "limit": 100})
}
func (m *MongoModule) Insert(ctx context.Context, collection string, document any) (map[string]any, error) {
	docJSON := "{}"
	if document != nil {
		docJSON = toStringValue(document)
	}
	return m.client.connectCall(ctx, "/dbmux.v1.Mongo/Insert", map[string]any{"collection": collection, "document_json": docJSON})
}

type VectorModule struct{ client *Client }
func (m *VectorModule) Search(ctx context.Context, collection string, vector []float32, limit int) (map[string]any, error) {
	return m.client.connectCall(ctx, "/dbmux.v1.Vector/Search", map[string]any{"collection_name": collection, "vector": vector, "limit": limit})
}
func (m *VectorModule) Upsert(ctx context.Context, collection, id string, vector []float32, metadata any) (map[string]any, error) {
	return m.client.connectCall(ctx, "/dbmux.v1.Vector/Insert", map[string]any{"collection_name": collection, "point_id": id, "vector": vector, "payload": toStringMap(metadata)})
}

// ── 3. KV, State, Queue, PubSub, Secret & Cron Modules ──────────────────────
type KVModule struct{ client *Client }
func (m *KVModule) Set(ctx context.Context, key string, value any, ttlSeconds int) (map[string]any, error) {
	return m.client.connectCall(ctx, "/dbmux.v1.KV/Set", map[string]any{"key": key, "value": toStringValue(value), "ttl_seconds": ttlSeconds})
}
func (m *KVModule) Get(ctx context.Context, key string) (map[string]any, error) {
	return m.client.connectCall(ctx, "/dbmux.v1.KV/Get", map[string]string{"key": key})
}
func (m *KVModule) Delete(ctx context.Context, key string) (map[string]any, error) {
	return m.client.connectCall(ctx, "/dbmux.v1.KV/Del", map[string]string{"key": key})
}

type StateModule struct{ client *Client }
func (m *StateModule) Save(ctx context.Context, key string, value any, ttlSeconds int) (map[string]any, error) {
	return m.client.connectCall(ctx, "/dbmux.v1.State/SaveState", map[string]any{"store_name": "default", "key": key, "value_json": toStringValue(value), "ttl_seconds": ttlSeconds})
}
func (m *StateModule) Get(ctx context.Context, key string) (map[string]any, error) {
	return m.client.connectCall(ctx, "/dbmux.v1.State/GetState", map[string]string{"store_name": "default", "key": key})
}
func (m *StateModule) Delete(ctx context.Context, key string) (map[string]any, error) {
	return m.client.connectCall(ctx, "/dbmux.v1.State/DeleteState", map[string]string{"store_name": "default", "key": key})
}

type QueueModule struct{ client *Client }
func (m *QueueModule) Enqueue(ctx context.Context, queueName, payload string) (map[string]any, error) {
	return m.client.connectCall(ctx, "/dbmux.v1.Queue/Enqueue", map[string]string{"queue_name": queueName, "payload": payload})
}
func (m *QueueModule) Dequeue(ctx context.Context, queueName string) (map[string]any, error) {
	return m.client.connectCall(ctx, "/dbmux.v1.Queue/Dequeue", map[string]string{"queue_name": queueName})
}

type PubSubModule struct{ client *Client }
func (m *PubSubModule) Publish(ctx context.Context, channel, payload string) (map[string]any, error) {
	return m.client.connectCall(ctx, "/dbmux.v1.PubSub/Publish", map[string]string{"topic": channel, "payload": payload})
}

type SecretModule struct{ client *Client }
func (m *SecretModule) GetSecret(ctx context.Context, key string) (map[string]any, error) {
	return m.client.connectCall(ctx, "/dbmux.v1.Secret/GetSecret", map[string]string{"store_name": "env", "secret_key": key})
}
func (m *SecretModule) GetBulkSecrets(ctx context.Context) (map[string]any, error) {
	return m.client.connectCall(ctx, "/dbmux.v1.Secret/GetBulkSecrets", map[string]string{"store_name": "env"})
}

type CronModule struct{ client *Client }
func (m *CronModule) RegisterCron(ctx context.Context, cronName, cronExpr, payload string) (map[string]any, error) {
	return m.client.connectCall(ctx, "/dbmux.v1.Cron/RegisterCron", map[string]string{
		"cron_id": cronName, "schedule": cronExpr, "payload_json": payload,
	})
}

// ── 4. BuckStream Object Storage Module ─────────────────────────────────────
type StorageModule struct{ client *Client }
func (m *StorageModule) Upload(ctx context.Context, fileKey string, content []byte) (map[string]any, error) {
	intent, err := m.client.connectCall(ctx, "/api/storage/api/upload-intent", map[string]any{"filename": fileKey, "size": int64(len(content))})
	if err != nil { return nil, err }
	uploadURL, _ := intent["upload_url"].(string)
	action, _ := intent["action"].(string)
	if action == "proxy" && uploadURL != "" {
		if !strings.HasPrefix(uploadURL, "/api/storage") {
			uploadURL = "/api/storage" + uploadURL
		}
		req, err := http.NewRequestWithContext(ctx, "POST", m.client.baseURL+uploadURL, bytes.NewReader(content))
		if err != nil { return nil, err }
		req.Header.Set("Content-Type", "application/octet-stream")
		m.client.applyHeaders(req)
		resp, err := m.client.httpClient.Do(req)
		if err != nil { return nil, err }
		defer resp.Body.Close()
		respData, err := io.ReadAll(resp.Body)
		if err != nil { return nil, err }
		if resp.StatusCode >= 400 {
			return nil, fmt.Errorf("BuckStream upload proxy error (%d): %s", resp.StatusCode, string(respData))
		}
		var res map[string]any
		return res, json.Unmarshal(respData, &res)
	} else if uploadURL != "" {
		req, err := http.NewRequestWithContext(ctx, "PUT", uploadURL, bytes.NewReader(content))
		if err != nil { return nil, err }
		resp, err := m.client.httpClient.Do(req)
		if err != nil { return nil, err }
		defer resp.Body.Close()
		if resp.StatusCode >= 400 {
			return nil, fmt.Errorf("BuckStream direct upload error (%d)", resp.StatusCode)
		}
		return map[string]any{"status": "uploaded", "key": intent["key"], "action": "direct"}, nil
	}
	return intent, nil
}
func encodeStoragePath(fileKey string) string {
	trimmed := strings.TrimPrefix(fileKey, "/")
	parts := strings.Split(trimmed, "/")
	for i, part := range parts {
		parts[i] = url.PathEscape(part)
	}
	return strings.Join(parts, "/")
}

func (m *StorageModule) Download(ctx context.Context, fileKey string) (string, error) {
	return m.client.baseURL + "/api/storage/api/download/" + encodeStoragePath(fileKey), nil
}
func (m *StorageModule) List(ctx context.Context, prefix string) (map[string]any, error) {
	resp, err := m.client.request(ctx, "GET", "/api/storage/api/list?prefix="+url.QueryEscape(prefix), nil)
	if err != nil { return nil, err }
	var res map[string]any
	return res, json.Unmarshal(resp, &res)
}
func (m *StorageModule) Delete(ctx context.Context, fileKey string) (map[string]any, error) {
	resp, err := m.client.request(ctx, "DELETE", "/api/storage/api/delete?key="+url.QueryEscape(fileKey), nil)
	if err != nil { return nil, err }
	var res map[string]any
	return res, json.Unmarshal(resp, &res)
}
func (m *StorageModule) GetUploadIntent(ctx context.Context, fileKey string) (map[string]any, error) {
	resp, err := m.client.request(ctx, "POST", "/api/storage/api/upload-intent", map[string]any{"filename": fileKey, "size": int64(1024)})
	if err != nil { return nil, err }
	var res map[string]any
	return res, json.Unmarshal(resp, &res)
}
func (m *StorageModule) DownloadFile(ctx context.Context, fileKey string) ([]byte, error) {
	return m.client.request(ctx, "GET", "/api/storage/api/download/"+encodeStoragePath(fileKey), nil)
}
func (m *StorageModule) GetDownloadURL(fileKey string) string {
	return m.client.baseURL + "/api/storage/api/download/" + encodeStoragePath(fileKey)
}
func (m *StorageModule) ListFiles(ctx context.Context, prefix string) (map[string]any, error) {
	return m.List(ctx, prefix)
}
func (m *StorageModule) DeleteFile(ctx context.Context, fileKey string) (map[string]any, error) {
	return m.Delete(ctx, fileKey)
}

// ── 5. Frontedge Deployment & Build Module ──────────────────────────────────
type DeployModule struct{ client *Client }
func (m *DeployModule) ListProjects(ctx context.Context) (map[string]any, error) {
	resp, err := m.client.request(ctx, "GET", "/api/projects", nil)
	if err != nil { return nil, err }
	var res map[string]any
	return res, json.Unmarshal(resp, &res)
}
func (m *DeployModule) CreateProject(ctx context.Context, name, repoURL, framework string) (map[string]any, error) {
	resp, err := m.client.request(ctx, "POST", "/api/projects", map[string]string{
		"repo": extractRepoSlug(name, repoURL),
	})
	if err != nil { return nil, err }
	var res map[string]any
	return res, json.Unmarshal(resp, &res)
}
func (m *DeployModule) GetProject(ctx context.Context, projectID string) (map[string]any, error) {
	res, err := m.ListProjects(ctx)
	if err == nil {
		if projects, ok := res["projects"].([]any); ok {
			for _, item := range projects {
				if p, ok := item.(map[string]any); ok {
					if p["id"] == projectID || p["repo"] == projectID {
						return map[string]any{"project": p}, nil
					}
				}
			}
		}
	}
	return m.ListBuilds(ctx, projectID)
}
func (m *DeployModule) DeleteProject(ctx context.Context, projectID string) (map[string]any, error) {
	resp, err := m.client.request(ctx, "DELETE", "/api/projects/"+url.PathEscape(projectID), nil)
	if err != nil { return nil, err }
	var res map[string]any
	return res, json.Unmarshal(resp, &res)
}
func (m *DeployModule) TriggerBuild(ctx context.Context, projectID, branch string) (map[string]any, error) {
	resp, err := m.client.request(ctx, "POST", "/api/projects/"+url.PathEscape(projectID)+"/deploy", map[string]string{
		"branch": branch,
	})
	if err != nil { return nil, err }
	var res map[string]any
	return res, json.Unmarshal(resp, &res)
}
func (m *DeployModule) ListBuilds(ctx context.Context, projectID string) (map[string]any, error) {
	resp, err := m.client.request(ctx, "GET", "/api/projects/"+url.PathEscape(projectID)+"/builds", nil)
	if err != nil { return nil, err }
	var res map[string]any
	return res, json.Unmarshal(resp, &res)
}
func (m *DeployModule) GetBuildLogs(ctx context.Context, buildID string) (map[string]any, error) {
	resp, err := m.client.request(ctx, "GET", "/api/builds/"+url.PathEscape(buildID), nil)
	if err != nil { return nil, err }
	var res map[string]any
	return res, json.Unmarshal(resp, &res)
}
