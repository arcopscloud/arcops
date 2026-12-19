package pkg

import (
	"bytes"
	"context"
	"crypto/hmac"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"io"
	"net/http"
	"strings"
	"sync"
	"time"
)

// ---------------------------------------------------------------------------
// In-process Key Cache (for ArcAuth API key lookups)
// ---------------------------------------------------------------------------

type cachedKeyResult struct {
	UserID    string
	Role      string
	ExpiresAt time.Time
}

var (
	keyCache    = map[string]*cachedKeyResult{}
	keyCacheMu  sync.RWMutex
	keyCacheTTL = 5 * time.Minute
)

func getCachedKey(hash string) (*cachedKeyResult, bool) {
	keyCacheMu.RLock()
	defer keyCacheMu.RUnlock()
	v, ok := keyCache[hash]
	if !ok || time.Now().After(v.ExpiresAt) {
		return nil, false
	}
	return v, true
}

func setCachedKey(hash string, userID, role string) {
	keyCacheMu.Lock()
	defer keyCacheMu.Unlock()
	keyCache[hash] = &cachedKeyResult{
		UserID:    userID,
		Role:      role,
		ExpiresAt: time.Now().Add(keyCacheTTL),
	}
}

func validateAPIKey(ctx context.Context, arcAuthURL, rawKey string) (userID, role string) {
	sum := sha256.Sum256([]byte(rawKey))
	keyHash := hex.EncodeToString(sum[:])

	if cached, ok := getCachedKey(keyHash); ok {
		return cached.UserID, cached.Role
	}

	body, _ := json.Marshal(map[string]string{"key_hash": keyHash})
	req, err := http.NewRequestWithContext(ctx, http.MethodPost,
		arcAuthURL+"/api/auth/keys/validate",
		bytes.NewReader(body),
	)
	if err != nil {
		return "", ""
	}
	req.Header.Set("Content-Type", "application/json")

	resp, err := sharedPooledClient.Do(req)
	if err != nil || resp.StatusCode != http.StatusOK {
		if resp != nil {
			_, _ = io.Copy(io.Discard, resp.Body)
			resp.Body.Close()
		}
		return "", ""
	}
	defer resp.Body.Close()

	var result struct {
		UserID string `json:"user_id"`
		Role   string `json:"role"`
	}
	if err := json.NewDecoder(resp.Body).Decode(&result); err != nil {
		return "", ""
	}

	setCachedKey(keyHash, result.UserID, result.Role)
	return result.UserID, result.Role
}

// ---------------------------------------------------------------------------
// Local JWT Verification & Email Extraction
// ---------------------------------------------------------------------------

type JWTClaims struct {
	Sub   string `json:"sub"`
	Email string `json:"email"`
	Role  string `json:"role"`
	Exp   int64  `json:"exp"`
}

type cachedJWTClaims struct {
	claims JWTClaims
	exp    time.Time
}

var (
	jwtCache       sync.Map
	jwtCleanerOnce sync.Once
)

func startJWTCleaner() {
	jwtCleanerOnce.Do(func() {
		go func() {
			ticker := time.NewTicker(30 * time.Second)
			defer ticker.Stop()
			for range ticker.C {
				now := time.Now()
				jwtCache.Range(func(key, val any) bool {
					if c, ok := val.(*cachedJWTClaims); ok && now.After(c.exp) {
						jwtCache.Delete(key)
					}
					return true
				})
				keyCacheMu.Lock()
				for hash, entry := range keyCache {
					if now.After(entry.ExpiresAt) {
						delete(keyCache, hash)
					}
				}
				keyCacheMu.Unlock()
			}
		}()
	})
}

// ResetJWTCache clears all cached JWT claims (for tests).
func ResetJWTCache() {
	jwtCache.Range(func(key, val any) bool {
		jwtCache.Delete(key)
		return true
	})
}

func parseJWTClaims(tokenStr, secret string) *JWTClaims {
	startJWTCleaner()

	tokenStr = strings.TrimPrefix(tokenStr, "Bearer ")
	if tokenStr == "" {
		return nil
	}

	// 1. Fast path: check in-memory claim cache (sub-microsecond)
	if val, ok := jwtCache.Load(tokenStr); ok {
		if c, ok := val.(*cachedJWTClaims); ok {
			if time.Now().Before(c.exp) {
				return &c.claims
			}
			jwtCache.Delete(tokenStr)
		}
	}

	parts := strings.Split(tokenStr, ".")
	if len(parts) != 3 {
		return nil
	}

	sigInput := parts[0] + "." + parts[1]
	h := hmac.New(sha256.New, []byte(secret))
	h.Write([]byte(sigInput))
	expectedSig := base64.RawURLEncoding.EncodeToString(h.Sum(nil))

	if !hmac.Equal([]byte(parts[2]), []byte(expectedSig)) {
		return nil
	}

	payload := parts[1]
	switch len(payload) % 4 {
	case 2:
		payload += "=="
	case 3:
		payload += "="
	}
	decoded, err := base64.URLEncoding.DecodeString(payload)
	if err != nil {
		return nil
	}
	var claims JWTClaims
	if err := json.Unmarshal(decoded, &claims); err != nil {
		return nil
	}
	if claims.Exp > 0 && time.Now().Unix() > claims.Exp {
		return nil
	}

	// Cache verified claims for 60 seconds (or until token expiry, whichever is shorter)
	ttl := 60 * time.Second
	if claims.Exp > 0 {
		tokenRemaining := time.Until(time.Unix(claims.Exp, 0))
		if tokenRemaining < ttl && tokenRemaining > 0 {
			ttl = tokenRemaining
		}
	}
	jwtCache.Store(tokenStr, &cachedJWTClaims{
		claims: claims,
		exp:    time.Now().Add(ttl),
	})

	return &claims
}

func getHeaderVal(header http.Header, keys ...string) string {
	for _, k := range keys {
		if val := header.Get(k); val != "" {
			return strings.TrimSpace(val)
		}
	}
	return ""
}

func sanitizeEmailToken(s string) string {
	s = strings.ToLower(s)
	s = strings.ReplaceAll(s, "\r", "")
	s = strings.ReplaceAll(s, "\n", "")
	s = strings.ReplaceAll(s, "\t", "")
	return strings.Trim(s, " \"'")
}

func isEmailInAdminList(email, adminEmailsList string) bool {
	if email == "" || adminEmailsList == "" {
		return false
	}
	email = sanitizeEmailToken(email)
	if email == "" {
		return false
	}
	for _, admin := range strings.Split(adminEmailsList, ",") {
		admin = sanitizeEmailToken(admin)
		if admin == "" {
			continue
		}
		if admin == email {
			return true
		}
		if strings.HasPrefix(admin, "@") && strings.HasSuffix(email, admin) {
			return true
		}
		if strings.HasPrefix(admin, "*@") && strings.HasSuffix(email, strings.TrimPrefix(admin, "*")) {
			return true
		}
	}
	return false
}

// ---------------------------------------------------------------------------
// EnforceAuthMiddleware
// ---------------------------------------------------------------------------

// StripUntrustedHeadersMiddleware removes client-spoofed internal identity and rate-limit headers
// on public/unauthenticated routes that do not run EnforceAuthMiddleware.
func StripUntrustedHeadersMiddleware(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		r.Header.Del("X-Tenant-ID")
		r.Header.Del("X-User-ID")
		r.Header.Del("X-Auth-Role")
		r.Header.Del("X-Rate-Limit-RPS")
		next.ServeHTTP(w, r)
	})
}

func EnforceAuthMiddleware(cfg GatewayConfig, next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Method == http.MethodOptions {
			next.ServeHTTP(w, r)
			return
		}

		path := r.URL.Path

		// Public endpoints (Auth endpoints, Landing page, Health check, Public downloads)
		if path == "/health" || path == "/healthz" ||
			strings.HasPrefix(path, "/api/auth/") ||
			strings.HasPrefix(path, "/public/") {
			next.ServeHTTP(w, r)
			return
		}

		// Extract any provided API Key from single standard header ('apikey') or legacy headers
		rawAPIKey := getHeaderVal(r.Header, "apikey", "X-API-Key", "X-Admin-Key", "X-Service-Role-Key", "X-Anon-Key", "X-Sandbox-Key", "X-Sandbox-ID")

		// Helper to set both headers for SDK/service parity across ST and MT
		setIdentity := func(id, role string) {
			r.Header.Set("X-Tenant-ID", id)
			r.Header.Set("X-User-ID", id)
			r.Header.Set("X-Auth-Role", role)
		}

		// 1. Check if tokenCandidate is in Bearer header or Cookie
		authHeader := strings.TrimSpace(r.Header.Get("Authorization"))
		var tokenCandidate string
		if strings.HasPrefix(authHeader, "Bearer ") {
			tokenCandidate = strings.TrimPrefix(authHeader, "Bearer ")
		} else if cookie, err := r.Cookie("arcauth_session"); err == nil && cookie.Value != "" {
			tokenCandidate = cookie.Value
		} else if cookie, err := r.Cookie("authx_session"); err == nil && cookie.Value != "" {
			tokenCandidate = cookie.Value
		}

		// If Bearer token is an API Key (not a 3-part JWT dot notation) or matches known key prefix
		if rawAPIKey == "" && tokenCandidate != "" {
			if strings.HasPrefix(tokenCandidate, "sbx_") ||
				strings.HasPrefix(tokenCandidate, "admin_") ||
				strings.HasPrefix(tokenCandidate, "anon_") ||
				strings.HasPrefix(tokenCandidate, "arc_") ||
				strings.HasPrefix(tokenCandidate, "api_") ||
				!strings.Contains(tokenCandidate, ".") ||
				(cfg.AdminKey != "" && tokenCandidate == cfg.AdminKey) ||
				(cfg.AnonKey != "" && tokenCandidate == cfg.AnonKey) ||
				(cfg.SandboxKey != "" && tokenCandidate == cfg.SandboxKey) {
				rawAPIKey = tokenCandidate
			}
		}

		// 2. UNIFIED SINGLE-HEADER API KEY RESOLUTION (Admin, Anon, or Sandbox)
		if rawAPIKey != "" {
			// Direct env key matches
			if cfg.AdminKey != "" && rawAPIKey == cfg.AdminKey {
				setIdentity("admin", "admin")
				next.ServeHTTP(w, r)
				return
			}
			if cfg.AnonKey != "" && rawAPIKey == cfg.AnonKey {
				setIdentity("anon", "anon")
				next.ServeHTTP(w, r)
				return
			}
			if cfg.SandboxKey != "" && rawAPIKey == cfg.SandboxKey {
				setIdentity("sandbox", "sbx")
				next.ServeHTTP(w, r)
				return
			}

			// ArcAuth Database validation (ArcAuth determines whether key is admin, anon, or sbx)
			if userID, role := validateAPIKey(r.Context(), cfg.ArcAuthURL, rawAPIKey); userID != "" {
				if role == "sbx" || strings.HasPrefix(rawAPIKey, "sbx_") {
					if !strings.HasPrefix(userID, "sandbox_") {
						userID = "sandbox_" + userID
					}
					role = "sbx"
				}
				setIdentity(userID, role)
				next.ServeHTTP(w, r)
				return
			}
		}

		// 3. JWT VERIFICATION (User session tokens)
		if tokenCandidate != "" {
			if tokenClaims := parseJWTClaims(tokenCandidate, cfg.JWTSecret); tokenClaims != nil {
				userID := tokenClaims.Sub
				if userID == "" {
					userID = tokenClaims.Email
				}
				// If JWT contains Admin Email or Admin Role -> ROOT PRIVILEGE
				if (tokenClaims.Email != "" && isEmailInAdminList(tokenClaims.Email, cfg.AdminEmails)) || tokenClaims.Role == "admin" {
					setIdentity(userID, "admin")
					next.ServeHTTP(w, r)
					return
				}
				setIdentity(userID, "authenticated")
				next.ServeHTTP(w, r)
				return
			}
		}

		// Reject
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusUnauthorized)
		_ = json.NewEncoder(w).Encode(map[string]string{
			"code":    "unauthorized",
			"message": "Missing or invalid authentication credential",
		})
	})
}
