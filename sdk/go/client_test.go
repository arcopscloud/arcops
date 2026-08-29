package arcops

import (
	"context"
	"net/http"
	"net/http/httptest"
	"testing"
)

func TestGoSDKClient(t *testing.T) {
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		switch r.URL.Path {
		case "/api/auth/login":
			w.WriteHeader(http.StatusOK)
			_, _ = w.Write([]byte(`{"message":"logged in","token":"test_token_123"}`))
		case "/dbmux.v1.Postgres/Query":
			w.WriteHeader(http.StatusOK)
			_, _ = w.Write([]byte(`{"rows":[{"id":1,"name":"test"}]}`))
		default:
			w.WriteHeader(http.StatusNotFound)
		}
	}))
	defer server.Close()

	client := NewClient(Config{
		GatewayURL: server.URL,
		APIKey:     "test_anon_key",
		TenantID:   "tenant_123",
	})

	ctx := context.Background()

	// 1. Test Auth Login
	res, err := client.Auth.Login(ctx, "test@example.com", "password123")
	if err != nil {
		t.Fatalf("Login failed: %v", err)
	}
	if res["token"] != "test_token_123" {
		t.Errorf("Expected token test_token_123, got %v", res["token"])
	}

	// 2. Test DB Query via ConnectRPC
	dbRes, err := client.DB.Query(ctx, "SELECT 1", nil)
	if err != nil {
		t.Fatalf("DB Query failed: %v", err)
	}
	if dbRes["rows"] == nil {
		t.Errorf("Expected rows in response, got nil")
	}
}
