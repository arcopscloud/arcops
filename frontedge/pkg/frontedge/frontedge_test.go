package frontedge

import (
	"net/http"
	"strings"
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

func TestWorkflowTemplate_BestOf2Integration(t *testing.T) {
	if rawWorkflowTemplate == "" {
		t.Fatalf("rawWorkflowTemplate should not be empty")
	}

	// 1. Verify official BestOf2 GitHub Action is used
	if !strings.Contains(rawWorkflowTemplate, "arcopscloud/bestof2@v1") {
		t.Fatalf("rawWorkflowTemplate must use official GitHub Action 'arcopscloud/bestof2@v1'")
	}

	// 2. Verify placeholder substitution
	rendered := strings.ReplaceAll(rawWorkflowTemplate, "{{BRANCH}}", "main")
	if !strings.Contains(rendered, "branches:\n      - main") {
		t.Fatalf("Rendered template should contain replaced branch")
	}
}
