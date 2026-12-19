package arcops

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"
)

func TestGoSDKClient(t *testing.T) {
	var lastAuthHeader, lastDBQuery string

	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		lastAuthHeader = r.Header.Get("X-Sandbox-Key")
		switch r.URL.Path {
		case "/api/auth/login":
			w.WriteHeader(http.StatusOK)
			_, _ = w.Write([]byte(`{"message":"logged in","token":"test_token_123"}`))
		case "/dbmux.v1.Postgres/Query":
			var body map[string]any
			_ = json.NewDecoder(r.Body).Decode(&body)
			if q, ok := body["query"].(string); ok {
				lastDBQuery = q
			}
			w.WriteHeader(http.StatusOK)
			_, _ = w.Write([]byte(`{"rows":[{"id":1,"name":"test"}]}`))
		case "/dbmux.v1.KV/Del", "/dbmux.v1.Vector/Insert":
			w.WriteHeader(http.StatusOK)
			_, _ = w.Write([]byte(`{"success":true}`))
		case "/api/projects":
			w.WriteHeader(http.StatusCreated)
			_, _ = w.Write([]byte(`{"success":true,"project":{"id":"prj_1"}}`))
		case "/api/storage/api/delete":
			w.WriteHeader(http.StatusOK)
			_, _ = w.Write([]byte(`{"deleted":true}`))
		default:
			w.WriteHeader(http.StatusNotFound)
		}
	}))
	defer server.Close()

	client := NewClient(Config{
		GatewayURL: server.URL,
		APIKey:     "sbx_tenant_key_12345678",
		TenantID:   "tenant_123",
	})

	ctx := context.Background()

	// 1. Test Auth Login + X-Sandbox-Key header
	res, err := client.Auth.Login(ctx, "test@example.com", "password123")
	if err != nil {
		t.Fatalf("Login failed: %v", err)
	}
	if res["token"] != "test_token_123" || lastAuthHeader != "sbx_tenant_key_12345678" {
		t.Errorf("Unexpected login token (%v) or X-Sandbox-Key (%q)", res["token"], lastAuthHeader)
	}

	// 2. Test DB Query via ConnectRPC (`query` field)
	dbRes, err := client.DB.Query(ctx, "SELECT 1", []any{42})
	if err != nil {
		t.Fatalf("DB Query failed: %v", err)
	}
	if dbRes["rows"] == nil || lastDBQuery != "SELECT 1" {
		t.Errorf("Expected rows & query='SELECT 1', got %v / %q", dbRes["rows"], lastDBQuery)
	}

	// 3. Test updated KV/Del, Vector/Insert, Frontedge /api/projects, BuckStream /api/storage/api/delete
	if _, err := client.KV.Delete(ctx, "k1"); err != nil {
		t.Fatalf("KV.Delete failed: %v", err)
	}
	if _, err := client.DB.Vector.Upsert(ctx, "docs", "p1", []float32{0.1, 0.2}, map[string]any{"tag": "v1"}); err != nil {
		t.Fatalf("Vector.Upsert failed: %v", err)
	}
	if _, err := client.Deploy.CreateProject(ctx, "app", "https://github.com/octocat/hello.git", "vite"); err != nil {
		t.Fatalf("Deploy.CreateProject failed: %v", err)
	}
	if _, err := client.Storage.Delete(ctx, "uploads/a.png"); err != nil {
		t.Fatalf("Storage.Delete failed: %v", err)
	}

	defaultClient := NewClient(Config{APIKey: "sbx_default_test"})
	if defaultClient.baseURL != "https://api.arcopscloud.in" {
		t.Fatalf("expected default baseURL https://api.arcopscloud.in, got %q", defaultClient.baseURL)
	}
}
