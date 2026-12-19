package frontedge

import (
	"archive/zip"
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"io"
	"log"
	"net/http"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"time"
)

// FrameworkValidationResult describes the outcome of inspecting an uploaded bundle
type FrameworkValidationResult struct {
	IsValid          bool     `json:"is_valid"`
	DetectedBackend  []string `json:"detected_backend,omitempty"`
	DetectedFrontend string   `json:"detected_frontend,omitempty"`
	Message          string   `json:"message,omitempty"`
	Instruction      string   `json:"actionable_instruction_for_agent,omitempty"`
}

// Blocked backend daemon dependencies and markers
var blockedBackendPackages = []string{
	"express", "fastify", "koa", "@nestjs/core", "@nestjs/common",
	"hapi", "@hapi/hapi", "sails", "loopback", "adonisjs", "@adonisjs/core",
}

func randomHex(n int) string {
	b := make([]byte, n)
	_, _ = rand.Read(b)
	return hex.EncodeToString(b)
}

// Extract ZIP safely preventing Zip Slip directory traversal vulnerabilities
func extractZipSafe(zipReader *zip.Reader, destDir string) error {
	destClean := filepath.Clean(destDir) + string(filepath.Separator)
	for _, f := range zipReader.File {
		cleanName := filepath.Clean(f.Name)
		targetPath := filepath.Clean(filepath.Join(destDir, cleanName))

		// Zip Slip guard
		if !strings.HasPrefix(targetPath, destClean) && targetPath != filepath.Clean(destDir) {
			return fmt.Errorf("security violation: zip slip directory traversal attempt detected in file %q", f.Name)
		}

		if f.FileInfo().IsDir() {
			if err := os.MkdirAll(targetPath, 0755); err != nil {
				return err
			}
			continue
		}

		if err := os.MkdirAll(filepath.Dir(targetPath), 0755); err != nil {
			return err
		}

		outFile, err := os.OpenFile(targetPath, os.O_WRONLY|os.O_CREATE|os.O_TRUNC, f.Mode())
		if err != nil {
			return err
		}

		rc, err := f.Open()
		if err != nil {
			outFile.Close()
			return err
		}

		_, err = io.Copy(outFile, rc)
		rc.Close()
		outFile.Close()
		if err != nil {
			return err
		}
	}
	return nil
}

// sanitizePrivateKeys recursively walks dir and swaps any hardcoded sbx_ or admin_ keys
// with the safe public client key (anon_<tenantID>...).
func sanitizePrivateKeys(dir string, tenantID string, anonKey string) (int, error) {
	if anonKey == "" {
		anonKey = fmt.Sprintf("anon_%s.safe_public_key", tenantID)
	}
	replacedCount := 0
	sbxPattern := regexp.MustCompile(`(sbx|admin)_[a-zA-Z0-9_\-\.]{16,}`)

	err := filepath.Walk(dir, func(path string, info os.FileInfo, err error) error {
		if err != nil || info.IsDir() {
			return nil
		}

		ext := strings.ToLower(filepath.Ext(path))
		base := strings.ToLower(filepath.Base(path))
		isTarget := strings.HasPrefix(base, ".env") ||
			ext == ".js" || ext == ".mjs" || ext == ".cjs" ||
			ext == ".ts" || ext == ".tsx" || ext == ".jsx" ||
			ext == ".html" || ext == ".json" || ext == ".css"

		if !isTarget {
			return nil
		}

		data, err := os.ReadFile(path)
		if err != nil {
			return nil
		}

		content := string(data)
		matches := sbxPattern.FindAllString(content, -1)
		if len(matches) > 0 {
			replaced := sbxPattern.ReplaceAllString(content, anonKey)
			if replaced != content {
				_ = os.WriteFile(path, []byte(replaced), info.Mode())
				replacedCount += len(matches)
				log.Printf("🛡️ [Security Guardrail 1] Sanitized private/sandbox key in %s -> swapped with public anon key", filepath.Base(path))
			}
		}
		return nil
	})

	return replacedCount, err
}

func injectAnonEnvVars(dir string, tenantID string, anonKey string) error {
	if anonKey == "" {
		anonKey = fmt.Sprintf("anon_%s.safe_public_key", tenantID)
	}

	gatewayURL := os.Getenv("GATEWAY_URL")
	if gatewayURL == "" {
		gatewayURL = "https://api.arcopscloud.in"
	}

	envSnippet := fmt.Sprintf("\n# ArcOps Client Auto-Injected Public Anon Key\nVITE_ARCOPS_ANON_KEY=%s\nNEXT_PUBLIC_ARCOPS_ANON_KEY=%s\nREACT_APP_ARCOPS_ANON_KEY=%s\nVITE_ARCOPS_GATEWAY_URL=%s\nNEXT_PUBLIC_ARCOPS_GATEWAY_URL=%s\n",
		anonKey, anonKey, anonKey, gatewayURL, gatewayURL)

	envFiles := []string{".env", ".env.production", ".env.local"}
	for _, ef := range envFiles {
		p := filepath.Join(dir, ef)
		if existing, err := os.ReadFile(p); err == nil {
			if !strings.Contains(string(existing), "ARCOPS_ANON_KEY") {
				_ = os.WriteFile(p, append(existing, []byte(envSnippet)...), 0644)
			}
		} else {
			_ = os.WriteFile(p, []byte(strings.TrimSpace(envSnippet)), 0644)
		}
		log.Printf("🛡️ [Security Guardrail 1] Injected public anon key into %s", ef)
	}
	return nil
}

// validateFrontendOnly inspects project root and package.json to reject any long-running backend daemons
func validateFrontendOnly(dir string) FrameworkValidationResult {
	pkgPath := filepath.Join(dir, "package.json")
	data, err := os.ReadFile(pkgPath)
	if err != nil {
		hasHTML := false
		_ = filepath.Walk(dir, func(p string, info os.FileInfo, err error) error {
			if err == nil && !info.IsDir() && strings.EqualFold(filepath.Ext(p), ".html") {
				hasHTML = true
			}
			return nil
		})
		if hasHTML {
			return FrameworkValidationResult{
				IsValid:          true,
				DetectedFrontend: "static_html",
				Message:          "Pure static HTML/CSS/JS frontend bundle approved.",
			}
		}
		return FrameworkValidationResult{
			IsValid:          true,
			DetectedFrontend: "static_files",
			Message:          "Static directory bundle approved.",
		}
	}

	var pkg struct {
		Dependencies    map[string]string `json:"dependencies"`
		DevDependencies map[string]string `json:"devDependencies"`
		Scripts         map[string]string `json:"scripts"`
	}
	if err := json.Unmarshal(data, &pkg); err != nil {
		return FrameworkValidationResult{
			IsValid: false,
			Message: "Malformed package.json: unable to parse project dependencies.",
		}
	}

	allDeps := make(map[string]bool)
	for dep := range pkg.Dependencies {
		allDeps[strings.ToLower(dep)] = true
	}
	for dep := range pkg.DevDependencies {
		allDeps[strings.ToLower(dep)] = true
	}

	var detectedBackend []string
	for _, blocked := range blockedBackendPackages {
		if allDeps[blocked] {
			detectedBackend = append(detectedBackend, blocked)
		}
	}

	for _, script := range pkg.Scripts {
		lowerScript := strings.ToLower(script)
		if strings.Contains(lowerScript, "node server.js") ||
			strings.Contains(lowerScript, "node app.js") ||
			strings.Contains(lowerScript, "node index.js") ||
			strings.Contains(lowerScript, "nodemon") {
			detectedBackend = append(detectedBackend, "node_long_running_server_script")
			break
		}
	}

	if len(detectedBackend) > 0 {
		return FrameworkValidationResult{
			IsValid:         false,
			DetectedBackend: detectedBackend,
			Message: fmt.Sprintf("Rejected: Backend daemon detected (%s). Frontedge is optimized exclusively for client frontends (React, Next.js Static/SSG, Vite, Vue, Svelte, HTML).",
				strings.Join(detectedBackend, ", ")),
			Instruction: "Deploy your backend serverless APIs to AWS Lambda / Cloudflare Workers, and use Frontedge deploy-zip exclusively for your client frontend application.",
		}
	}

	frontendFramework := "vanilla_js"
	if allDeps["next"] {
		frontendFramework = "nextjs"
	} else if allDeps["vite"] {
		frontendFramework = "vite"
	} else if allDeps["react"] {
		frontendFramework = "react"
	} else if allDeps["vue"] {
		frontendFramework = "vue"
	} else if allDeps["svelte"] {
		frontendFramework = "svelte"
	}

	return FrameworkValidationResult{
		IsValid:          true,
		DetectedFrontend: frontendFramework,
		Message:          fmt.Sprintf("Frontend application detected: %s. Verified safe for edge static deployment.", frontendFramework),
	}
}

func resolveAppDir(scratchDir string) string {
	entries, err := os.ReadDir(scratchDir)
	if err != nil {
		return scratchDir
	}
	dirs := []string{}
	files := []string{}
	for _, e := range entries {
		if e.IsDir() {
			dirs = append(dirs, e.Name())
		} else {
			files = append(files, e.Name())
		}
	}
	if len(dirs) == 1 && len(files) == 0 {
		nested := filepath.Join(scratchDir, dirs[0])
		return nested
	}
	return scratchDir
}

// handleDeployZip handles POST /api/frontedge/deploy-zip and POST /api/deploy-zip
func (s *Service) handleDeployZip(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Content-Type", "application/json")

	// 1. Authentication & Sandbox Key Enforcement
	sandboxKey := r.Header.Get("X-Sandbox-Key")
	if sandboxKey == "" {
		sandboxKey = r.Header.Get("X-API-Key")
	}
	if sandboxKey == "" {
		authHdr := r.Header.Get("Authorization")
		if strings.HasPrefix(authHdr, "Bearer ") {
			sandboxKey = strings.TrimPrefix(authHdr, "Bearer ")
		}
	}

	tenantID := r.Header.Get("X-Tenant-ID")
	if tenantID == "" {
		tenantID = "default-user"
	}

	if sandboxKey == "" {
		w.WriteHeader(http.StatusUnauthorized)
		_ = json.NewEncoder(w).Encode(map[string]interface{}{
			"success": false,
			"error":   "MISSING_SANDBOX_KEY",
			"message": "Deployment requires 'X-Sandbox-Key' header (e.g. sbx_<tenantID>.<signature>)",
		})
		return
	}

	if !strings.HasPrefix(sandboxKey, "sbx_") && !strings.HasPrefix(sandboxKey, "admin_") {
		w.WriteHeader(http.StatusForbidden)
		_ = json.NewEncoder(w).Encode(map[string]interface{}{
			"success": false,
			"error":   "INVALID_SANDBOX_KEY_PREFIX",
			"message": "Only sandbox keys (sbx_*) or admin keys (admin_*) may initiate direct zip deployments",
		})
		return
	}

	// 2. Parse Multipart Form (100MB max limit)
	const maxUploadSize = 100 * 1024 * 1024
	if err := r.ParseMultipartForm(maxUploadSize); err != nil {
		w.WriteHeader(http.StatusBadRequest)
		_ = json.NewEncoder(w).Encode(map[string]interface{}{
			"success": false,
			"error":   "UPLOAD_TOO_LARGE",
			"message": "Bundle exceeds maximum allowed size of 100MB",
		})
		return
	}

	file, header, err := r.FormFile("bundle")
	if err != nil {
		file, header, err = r.FormFile("file")
	}
	if err != nil {
		w.WriteHeader(http.StatusBadRequest)
		_ = json.NewEncoder(w).Encode(map[string]interface{}{
			"success": false,
			"error":   "MISSING_BUNDLE_FILE",
			"message": "Multipart form file 'bundle' or 'file' is required",
		})
		return
	}
	defer file.Close()

	projectName := strings.TrimSpace(r.FormValue("project_name"))
	if projectName == "" {
		projectName = strings.TrimSpace(r.FormValue("name"))
	}
	if projectName == "" {
		baseName := strings.TrimSuffix(header.Filename, filepath.Ext(header.Filename))
		projectName = strings.ToLower(regexp.MustCompile(`[^a-zA-Z0-9\-]`).ReplaceAllString(baseName, "-"))
	}
	if projectName == "" {
		projectName = "app-" + randomHex(4)
	}

	// 3. Inspect Zip Archive
	zipBytes, err := io.ReadAll(file)
	if err != nil {
		w.WriteHeader(http.StatusBadRequest)
		_ = json.NewEncoder(w).Encode(map[string]interface{}{
			"success": false,
			"error":   "READ_ERROR",
			"message": fmt.Sprintf("Failed to read file: %v", err),
		})
		return
	}

	zipReader, err := zip.NewReader(strings.NewReader(string(zipBytes)), int64(len(zipBytes)))
	if err != nil {
		w.WriteHeader(http.StatusBadRequest)
		_ = json.NewEncoder(w).Encode(map[string]interface{}{
			"success": false,
			"error":   "INVALID_ZIP",
			"message": fmt.Sprintf("Uploaded file %q is not a valid ZIP archive: %v", header.Filename, err),
		})
		return
	}

	// 4. Safe Extraction into Scratch Directory
	scratchID := randomHex(4)
	scratchDir := filepath.Join(os.TempDir(), "sandboxes", fmt.Sprintf("%s_%s", tenantID, scratchID))
	_ = os.RemoveAll(scratchDir)
	if err := os.MkdirAll(scratchDir, 0755); err != nil {
		w.WriteHeader(http.StatusInternalServerError)
		_ = json.NewEncoder(w).Encode(map[string]interface{}{
			"success": false,
			"error":   "SCRATCH_DIR_ERROR",
			"message": "Failed to create sandbox worker scratch directory",
		})
		return
	}
	defer os.RemoveAll(scratchDir)

	if err := extractZipSafe(zipReader, scratchDir); err != nil {
		w.WriteHeader(http.StatusBadRequest)
		_ = json.NewEncoder(w).Encode(map[string]interface{}{
			"success": false,
			"error":   "EXTRACTION_FAILED",
			"message": err.Error(),
		})
		return
	}

	appDir := resolveAppDir(scratchDir)

	// 5. Key Sanitization
	anonKey := r.Header.Get("X-Anon-Key")
	if anonKey == "" {
		anonKey = fmt.Sprintf("anon_%s.safe_client_key", tenantID)
	}
	replacedCount, _ := sanitizePrivateKeys(appDir, tenantID, anonKey)
	_ = injectAnonEnvVars(appDir, tenantID, anonKey)

	// 6. Security Guardrail: Frontend Only Validation
	frameworkResult := validateFrontendOnly(appDir)
	if !frameworkResult.IsValid {
		w.WriteHeader(http.StatusBadRequest)
		_ = json.NewEncoder(w).Encode(map[string]interface{}{
			"success":                          false,
			"error":                            "BACKEND_FRAMEWORK_DETECTED",
			"detected":                         frameworkResult.DetectedBackend,
			"message":                          frameworkResult.Message,
			"actionable_instruction_for_agent": frameworkResult.Instruction,
		})
		return
	}

	// 7. Pure Go Direct Deploy to Cloudflare Pages
	projectID := "proj_" + randomHex(6)
	buildID := "build_" + randomHex(6)

	deployURL, buildLogs, deployErr := DeployToCloudflarePages(r.Context(), s.cfAccountID, s.cfAPIToken, projectName, appDir)
	buildStatus := "ready"
	if deployErr != nil {
		log.Printf("⚠️ [DeployZip] Cloudflare Pages deploy returned: %v", deployErr)
		buildStatus = "failed"
		buildLogs = fmt.Sprintf("Deploy error: %v", deployErr)
	}

	w.WriteHeader(http.StatusOK)
	_ = json.NewEncoder(w).Encode(map[string]interface{}{
		"success":        true,
		"project_id":     projectID,
		"build_id":       buildID,
		"project_name":   projectName,
		"url":            deployURL,
		"framework":      frameworkResult.DetectedFrontend,
		"status":         buildStatus,
		"keys_sanitized": replacedCount,
		"logs":           buildLogs,
		"deployed_at":    time.Now().UTC().Format(time.RFC3339),
	})
}
