package frontedge

import (
	"net/http"
	"testing"
)

func TestNewService(t *testing.T) {
	svc := NewService()
	if svc == nil {
		t.Fatalf("Expected non-nil Frontedge Service")
	}

	mux := http.NewServeMux()
	svc.RegisterRoutes(mux)
}
