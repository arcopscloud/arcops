package middleware

import (
	"crypto/subtle"
	"net/http"
	"strings"
)

// DeployAuth enforces master admin key validation for deployment routes (/api/deploy/*).
// Gateway-verified requests (X-Tenant-ID or X-User-ID) are accepted.
func DeployAuth(adminKey string, extraTokens ...string) func(http.Handler) http.Handler {
	return checkAuth(false, adminKey, extraTokens...)
}

// UploadAuth accepts either AdminKey OR AnonKey for upload/download/management routes.
// Gateway-verified requests (X-Tenant-ID or X-User-ID) are accepted.
func UploadAuth(adminKey, anonKey string, extraTokens ...string) func(http.Handler) http.Handler {
	tokens := append([]string{anonKey}, extraTokens...)
	return checkAuth(true, adminKey, tokens...)
}

// AuthRequired maintains backward compatibility with legacy single-token callers.
func AuthRequired(token string, extraTokens ...string) func(http.Handler) http.Handler {
	return checkAuth(true, token, extraTokens...)
}

func checkAuth(allowAnon bool, adminKey string, extraTokens ...string) func(http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			// 1. Gateway-verified path: Gateway sets X-Tenant-ID or X-User-ID after validating
			// client credentials against ArcAuth / JWT signature.
			if r.Header.Get("X-Tenant-ID") != "" || r.Header.Get("X-User-ID") != "" {
				next.ServeHTTP(w, r)
				return
			}

			// 2. Direct access: check Bearer token or direct key headers
			provided := extractToken(r)

			// If no keys configured on server at all, fail-open for unconfigured local testing
			if adminKey == "" && len(extraTokens) == 0 {
				next.ServeHTTP(w, r)
				return
			}

			if provided == "" {
				http.Error(w, `{"error":"unauthorized","message":"Missing Authorization header, API key, or Gateway identity"}`, http.StatusUnauthorized)
				return
			}

			// Check Admin Key
			if adminKey != "" && subtle.ConstantTimeCompare([]byte(provided), []byte(adminKey)) == 1 {
				next.ServeHTTP(w, r)
				return
			}

			// Check extra tokens (e.g. Anon Key)
			for _, tok := range extraTokens {
				if tok != "" && subtle.ConstantTimeCompare([]byte(provided), []byte(tok)) == 1 {
					next.ServeHTTP(w, r)
					return
				}
			}

			http.Error(w, `{"error":"unauthorized","message":"Invalid API token"}`, http.StatusUnauthorized)
		})
	}
}

func extractToken(r *http.Request) string {
	if auth := r.Header.Get("Authorization"); auth != "" {
		parts := strings.SplitN(auth, " ", 2)
		if len(parts) == 2 && strings.EqualFold(parts[0], "bearer") {
			return strings.TrimSpace(parts[1])
		}
	}
	for _, hdr := range []string{"X-Admin-Key", "X-Service-Role-Key", "X-Anon-Key", "apikey", "X-API-Key"} {
		if val := r.Header.Get(hdr); val != "" {
			return strings.TrimSpace(val)
		}
	}
	return ""
}
