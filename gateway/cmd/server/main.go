package main

import (
	"log"
	"net/http"
	"os"
	"strings"
	"time"

	"gateway/pkg"
)

func loadDotEnv(filename string) {
	paths := []string{filename, "../deploy/.env", "deploy/.env", "../../deploy/.env"}
	var data []byte
	var err error
	for _, p := range paths {
		if data, err = os.ReadFile(p); err == nil && len(data) > 0 {
			break
		}
	}
	if len(data) == 0 {
		return
	}
	lines := strings.Split(string(data), "\n")
	for _, line := range lines {
		line = strings.TrimSpace(line)
		if line == "" || strings.HasPrefix(line, "#") {
			continue
		}
		parts := strings.SplitN(line, "=", 2)
		if len(parts) == 2 {
			key := strings.TrimSpace(parts[0])
			val := strings.TrimSpace(parts[1])
			val = strings.Trim(val, " \"'")
			if os.Getenv(key) == "" {
				os.Setenv(key, val)
			}
		}
	}
}

func main() {
	loadDotEnv(".env")
	cfg := pkg.LoadConfig()

	pkg.InitLimiter()

	log.Printf("🚀 Starting ArcOps Single-User Gateway on port :%s", cfg.Port)
	log.Printf(" ├── ArcAuth Service -> %s", cfg.ArcAuthURL)
	log.Printf(" ├── DBMux Service   -> %s", cfg.DBMuxURL)
	log.Printf(" └── BuckStream S3   -> %s", cfg.BuckStreamURL)

	mux := http.NewServeMux()

	// 1. Health check & landing
	mux.HandleFunc("/health", pkg.HandleHealth(cfg))
	mux.HandleFunc("/", func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/" {
			http.NotFound(w, r)
			return
		}
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`{"status":"healthy","service":"ArcOps Single-User Gateway"}`))
	})

	// 2. ArcAuth Reverse Proxy (/api/auth/*)
	arcauthProxy, err := pkg.CreateReverseProxy(cfg.ArcAuthURL)
	if err != nil {
		log.Fatalf("Failed to initialize ArcAuth proxy: %v", err)
	}
	mux.HandleFunc("/api/auth/keys/validate", func(w http.ResponseWriter, r *http.Request) {
		http.Error(w, "Public key validation endpoint is blocked", http.StatusForbidden)
	})
	mux.Handle("/api/auth/", pkg.CorsMiddleware(pkg.StripUntrustedHeadersMiddleware(pkg.RateLimitMiddleware(arcauthProxy))))
	mux.Handle("/api/auth", pkg.CorsMiddleware(pkg.StripUntrustedHeadersMiddleware(pkg.RateLimitMiddleware(arcauthProxy))))

	// Turnkey Payments Proxy (Stripe & Razorpay Checkout - Unified Routes & Headers)
	mux.Handle("/api/tenant/payments/", pkg.CorsMiddleware(pkg.StripUntrustedHeadersMiddleware(pkg.RateLimitMiddleware(arcauthProxy))))
	mux.Handle("/api/tenant/payments", pkg.CorsMiddleware(pkg.StripUntrustedHeadersMiddleware(pkg.RateLimitMiddleware(arcauthProxy))))
	mux.Handle("/api/v1/tenant/payments/", pkg.CorsMiddleware(pkg.StripUntrustedHeadersMiddleware(pkg.RateLimitMiddleware(arcauthProxy))))
	mux.Handle("/api/v1/tenant/payments", pkg.CorsMiddleware(pkg.StripUntrustedHeadersMiddleware(pkg.RateLimitMiddleware(arcauthProxy))))
	mux.Handle("/api/v1/payments/", pkg.CorsMiddleware(pkg.StripUntrustedHeadersMiddleware(pkg.RateLimitMiddleware(arcauthProxy))))
	mux.Handle("/api/v1/payments", pkg.CorsMiddleware(pkg.StripUntrustedHeadersMiddleware(pkg.RateLimitMiddleware(arcauthProxy))))
	mux.Handle("/api/payments/", pkg.CorsMiddleware(pkg.StripUntrustedHeadersMiddleware(pkg.RateLimitMiddleware(arcauthProxy))))
	mux.Handle("/api/payments", pkg.CorsMiddleware(pkg.StripUntrustedHeadersMiddleware(pkg.RateLimitMiddleware(arcauthProxy))))

	// 3. DBMux ConnectRPC Proxy (/rpc/*, /dbmux.v1.*, and /api/dbmux/*) — Enforce Auth
	dbmuxProxy, err := pkg.CreateReverseProxy(cfg.DBMuxURL)
	if err != nil {
		log.Fatalf("Failed to initialize DBMux proxy: %v", err)
	}
	mux.Handle("/rpc/", pkg.CorsMiddleware(pkg.EnforceAuthMiddleware(cfg, pkg.RateLimitMiddleware(http.StripPrefix("/rpc", dbmuxProxy)))))
	mux.Handle("/rpc", pkg.CorsMiddleware(pkg.EnforceAuthMiddleware(cfg, pkg.RateLimitMiddleware(http.StripPrefix("/rpc", dbmuxProxy)))))
	mux.Handle("/dbmux.v1.", pkg.CorsMiddleware(pkg.EnforceAuthMiddleware(cfg, pkg.RateLimitMiddleware(dbmuxProxy))))
	mux.Handle("/api/dbmux/", pkg.CorsMiddleware(pkg.EnforceAuthMiddleware(cfg, pkg.RateLimitMiddleware(http.StripPrefix("/api/dbmux", dbmuxProxy)))))
	mux.Handle("/api/dbmux", pkg.CorsMiddleware(pkg.EnforceAuthMiddleware(cfg, pkg.RateLimitMiddleware(http.StripPrefix("/api/dbmux", dbmuxProxy)))))

	// 4. BuckStream S3 Storage Proxy (/api/storage/*) — Enforce Auth
	buckstreamProxy, err := pkg.CreateBuckStreamProxy(cfg)
	if err != nil {
		log.Fatalf("Failed to initialize BuckStream proxy: %v", err)
	}
	mux.Handle("/api/storage/", pkg.CorsMiddleware(pkg.EnforceAuthMiddleware(cfg, pkg.RateLimitMiddleware(http.StripPrefix("/api/storage", buckstreamProxy)))))
	mux.Handle("/api/storage", pkg.CorsMiddleware(pkg.EnforceAuthMiddleware(cfg, pkg.RateLimitMiddleware(http.StripPrefix("/api/storage", buckstreamProxy)))))

	// 5. Frontedge Cloudflare Pages Deployer Proxy — Enforce Auth
	frontedgeProxy, err := pkg.CreateFrontedgeProxy(cfg)
	if err != nil {
		log.Fatalf("Failed to initialize Frontedge proxy: %v", err)
	}
	mux.Handle("/api/frontedge/", pkg.CorsMiddleware(pkg.EnforceAuthMiddleware(cfg, pkg.RateLimitMiddleware(frontedgeProxy))))
	mux.Handle("/api/frontedge", pkg.CorsMiddleware(pkg.EnforceAuthMiddleware(cfg, pkg.RateLimitMiddleware(frontedgeProxy))))
	mux.Handle("/api/projects/", pkg.CorsMiddleware(pkg.EnforceAuthMiddleware(cfg, pkg.RateLimitMiddleware(frontedgeProxy))))
	mux.Handle("/api/projects", pkg.CorsMiddleware(pkg.EnforceAuthMiddleware(cfg, pkg.RateLimitMiddleware(frontedgeProxy))))
	mux.Handle("/api/builds/", pkg.CorsMiddleware(pkg.EnforceAuthMiddleware(cfg, pkg.RateLimitMiddleware(frontedgeProxy))))
	mux.Handle("/api/builds/stream/", pkg.CorsMiddleware(pkg.StripUntrustedHeadersMiddleware(pkg.RateLimitMiddleware(frontedgeProxy))))
	mux.Handle("/api/user/repos", pkg.CorsMiddleware(pkg.EnforceAuthMiddleware(cfg, pkg.RateLimitMiddleware(frontedgeProxy))))
	mux.Handle("/api/connect-github", pkg.CorsMiddleware(pkg.EnforceAuthMiddleware(cfg, pkg.RateLimitMiddleware(frontedgeProxy))))
	mux.Handle("/api/connect-github/", pkg.CorsMiddleware(pkg.EnforceAuthMiddleware(cfg, pkg.RateLimitMiddleware(frontedgeProxy))))

	// 6. OpenTelemetry & BYODB Ingestion
	mux.Handle("/api/telemetry", pkg.CorsMiddleware(pkg.HandleTelemetryIngest(cfg)))
	mux.Handle("/api/gateway/register-db", pkg.CorsMiddleware(pkg.HandleRegisterDB(cfg)))

	rootHandler := pkg.RecoveryMiddleware(mux)
	if os.Getenv("ENABLE_GATEWAY_QUIC") == "true" {
		rootHandler = pkg.AltSvcMiddleware(cfg.Port, rootHandler)
		// Launch background HTTP/3 QUIC listener on UDP :<port>
		pkg.StartQUICServer(cfg.Port, rootHandler)
		log.Printf("🚀 [Gateway] Microservice running on http://0.0.0.0:%s (TCP + HTTP/3 QUIC UDP)", cfg.Port)
	} else {
		log.Printf("🚀 [Gateway] Microservice running on http://0.0.0.0:%s (TCP)", cfg.Port)
	}
	srv := &http.Server{
		Addr:              ":" + cfg.Port,
		Handler:           rootHandler,
		ReadHeaderTimeout: 10 * time.Second,
		IdleTimeout:       120 * time.Second,
	}
	if err := srv.ListenAndServe(); err != nil && err != http.ErrServerClosed {
		log.Fatalf("Server error: %v", err)
	}
}
