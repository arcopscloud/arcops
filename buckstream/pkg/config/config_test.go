package config

import (
	"os"
	"testing"
)

func TestLoadConfig(t *testing.T) {
	os.Setenv("S3_COMPATIBLE_REGION", "eu-central-1")
	defer os.Unsetenv("S3_COMPATIBLE_REGION")

	cfg := LoadConfig()
	if cfg == nil {
		t.Fatalf("Expected non-nil Config")
	}

	if cfg.S3CompatibleRegion != "eu-central-1" {
		t.Errorf("Expected region eu-central-1, got %s", cfg.S3CompatibleRegion)
	}
}
