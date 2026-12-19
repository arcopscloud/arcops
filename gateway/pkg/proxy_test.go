package pkg

import (
	"net/http"
	"net/http/httptest"
	"testing"
)

func TestPlan6_StandaloneGateway_FrontedgeProxy_TokenAndPassthrough(t *testing.T) {
	var receivedAuth string
	var receivedPath string

	backendServer := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		receivedAuth = r.Header.Get("Authorization")
		receivedPath = r.URL.Path
		w.WriteHeader(http.StatusOK)
		_, _ = w.Write([]byte(`{"status":"ok"}`))
	}))
	defer backendServer.Close()

	cfg := GatewayConfig{
		FrontedgeURL:   backendServer.URL,
		FrontedgeToken: "arc_live_tenant_token_123",
	}

	proxyHandler, err := CreateFrontedgeProxy(cfg)
	if err != nil {
		t.Fatalf("Failed to create frontedge proxy: %v", err)
	}

	// Case 1: Method 1 (No incoming auth header -> Injects FrontedgeToken)
	req1 := httptest.NewRequest(http.MethodGet, "/api/projects", nil)
	rr1 := httptest.NewRecorder()
	proxyHandler.ServeHTTP(rr1, req1)

	if rr1.Code != http.StatusOK {
		t.Fatalf("Expected 200, got %d", rr1.Code)
	}
	if receivedAuth != "Bearer arc_live_tenant_token_123" {
		t.Errorf("Expected injected FrontedgeToken 'Bearer arc_live_tenant_token_123', got '%s'", receivedAuth)
	}
	if receivedPath != "/api/projects" {
		t.Errorf("Expected path '/api/projects', got '%s'", receivedPath)
	}

	// Case 2: Method 2 (Incoming user JWT/Key -> Transparently passes through without override)
	req2 := httptest.NewRequest(http.MethodGet, "/api/builds/stream/bld_999", nil)
	req2.Header.Set("Authorization", "Bearer user_custom_jwt_session_abc")
	rr2 := httptest.NewRecorder()
	proxyHandler.ServeHTTP(rr2, req2)

	if rr2.Code != http.StatusOK {
		t.Fatalf("Expected 200, got %d", rr2.Code)
	}
	if receivedAuth != "Bearer user_custom_jwt_session_abc" {
		t.Errorf("Expected passed-through user token 'Bearer user_custom_jwt_session_abc', got '%s'", receivedAuth)
	}
	if receivedPath != "/api/builds/stream/bld_999" {
		t.Errorf("Expected path '/api/builds/stream/bld_999', got '%s'", receivedPath)
	}
}

