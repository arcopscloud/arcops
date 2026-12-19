package frontedge

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"log"
	"mime/multipart"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"time"
)

type CloudflarePagesResponse struct {
	Success  bool     `json:"success"`
	Errors   []CFErr  `json:"errors"`
	Messages []string `json:"messages"`
	Result   *struct {
		ID      string   `json:"id"`
		URL     string   `json:"url"`
		Aliases []string `json:"aliases"`
	} `json:"result,omitempty"`
}

type CFErr struct {
	Code    int    `json:"code"`
	Message string `json:"message"`
}

// EnsureCloudflarePagesProject creates the Cloudflare Pages project if it does not already exist
func EnsureCloudflarePagesProject(ctx context.Context, accountID, apiToken, projectName string) error {
	if accountID == "" || apiToken == "" || strings.HasPrefix(apiToken, "mock") {
		return nil
	}

	url := fmt.Sprintf("https://api.cloudflare.com/client/v4/accounts/%s/pages/projects", accountID)
	payload := map[string]interface{}{
		"name":              projectName,
		"production_branch": "main",
	}

	bodyBytes, err := json.Marshal(payload)
	if err != nil {
		return err
	}

	req, err := http.NewRequestWithContext(ctx, "POST", url, bytes.NewBuffer(bodyBytes))
	if err != nil {
		return err
	}

	req.Header.Set("Authorization", "Bearer "+apiToken)
	req.Header.Set("Content-Type", "application/json")

	client := &http.Client{Timeout: 10 * time.Second}
	resp, err := client.Do(req)
	if err != nil {
		return err
	}
	defer resp.Body.Close()

	if resp.StatusCode == http.StatusOK || resp.StatusCode == http.StatusCreated || resp.StatusCode == http.StatusConflict {
		return nil
	}

	respBody, _ := io.ReadAll(resp.Body)
	if strings.Contains(string(respBody), "already exists") {
		return nil
	}

	log.Printf("ℹ️ [Cloudflare Pages] EnsureProject note (%d): %s", resp.StatusCode, string(respBody))
	return nil
}

// DeployToCloudflarePages performs a pure Go direct upload of static files to Cloudflare Pages
func DeployToCloudflarePages(ctx context.Context, accountID, apiToken, projectName, appDir string) (deployURL string, logs string, err error) {
	if accountID == "" || apiToken == "" || strings.HasPrefix(apiToken, "mock") {
		simulatedURL := fmt.Sprintf("https://%s-sandbox.pages.dev", projectName)
		return simulatedURL, "Build and deployment simulated in test sandbox (Cloudflare direct upload ready)", nil
	}

	if pErr := EnsureCloudflarePagesProject(ctx, accountID, apiToken, projectName); pErr != nil {
		log.Printf("⚠️ [Cloudflare Pages] EnsureProject warning: %v", pErr)
	}

	bodyBuf := &bytes.Buffer{}
	mpWriter := multipart.NewWriter(bodyBuf)

	fileCount := 0
	err = filepath.Walk(appDir, func(path string, info os.FileInfo, walkErr error) error {
		if walkErr != nil || info.IsDir() {
			return nil
		}

		relPath, rErr := filepath.Rel(appDir, path)
		if rErr != nil {
			return rErr
		}

		if strings.HasPrefix(relPath, ".git") || strings.Contains(relPath, "node_modules") {
			return nil
		}

		normPath := "/" + strings.ReplaceAll(relPath, "\\", "/")

		part, cErr := mpWriter.CreateFormFile(normPath, filepath.Base(path))
		if cErr != nil {
			return cErr
		}

		f, oErr := os.Open(path)
		if oErr != nil {
			return oErr
		}
		defer f.Close()

		if _, cpErr := io.Copy(part, f); cpErr != nil {
			return cpErr
		}

		fileCount++
		return nil
	})

	if err != nil {
		return "", "", fmt.Errorf("failed to prepare deployment files: %w", err)
	}

	if fileCount == 0 {
		return "", "", fmt.Errorf("no static files found to deploy in %s", appDir)
	}

	if err := mpWriter.Close(); err != nil {
		return "", "", fmt.Errorf("failed to close multipart writer: %w", err)
	}

	deployEndpoint := fmt.Sprintf("https://api.cloudflare.com/client/v4/accounts/%s/pages/projects/%s/deployments", accountID, projectName)
	req, err := http.NewRequestWithContext(ctx, "POST", deployEndpoint, bodyBuf)
	if err != nil {
		return "", "", fmt.Errorf("failed to create deployment request: %w", err)
	}

	req.Header.Set("Authorization", "Bearer "+apiToken)
	req.Header.Set("Content-Type", mpWriter.FormDataContentType())

	client := &http.Client{Timeout: 60 * time.Second}
	resp, err := client.Do(req)
	if err != nil {
		return "", "", fmt.Errorf("cloudflare API HTTP call failed: %w", err)
	}
	defer resp.Body.Close()

	respBody, err := io.ReadAll(resp.Body)
	if err != nil {
		return "", "", fmt.Errorf("failed to read cloudflare deployment response: %w", err)
	}

	var cfResp CloudflarePagesResponse
	if err := json.Unmarshal(respBody, &cfResp); err != nil {
		return "", "", fmt.Errorf("failed to parse cloudflare deployment response: %w (body: %s)", err, string(respBody))
	}

	if !cfResp.Success || resp.StatusCode < 200 || resp.StatusCode >= 300 {
		errDetail := "unknown error"
		if len(cfResp.Errors) > 0 {
			errDetail = cfResp.Errors[0].Message
		}
		return "", "", fmt.Errorf("cloudflare deployment failed (status %d): %s", resp.StatusCode, errDetail)
	}

	finalURL := fmt.Sprintf("https://%s.pages.dev", projectName)
	if cfResp.Result != nil && cfResp.Result.URL != "" {
		finalURL = cfResp.Result.URL
	}

	logMsg := fmt.Sprintf("Pure Go Direct Upload succeeded: %d static files deployed to %s", fileCount, finalURL)
	log.Printf("🚀 [Cloudflare Pages] %s", logMsg)

	return finalURL, logMsg, nil
}
