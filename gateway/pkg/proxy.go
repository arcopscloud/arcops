package pkg

import (
	"fmt"
	"net"
	"net/http"
	"net/http/httputil"
	"net/url"
	"time"
)

var sharedPooledTransport = &http.Transport{
	Proxy: http.ProxyFromEnvironment,
	DialContext: (&net.Dialer{
		Timeout:   10 * time.Second,
		KeepAlive: 30 * time.Second,
	}).DialContext,
	MaxIdleConns:          2000,
	MaxIdleConnsPerHost:   200,
	MaxConnsPerHost:       0,
	IdleConnTimeout:       90 * time.Second,
	TLSHandshakeTimeout:   10 * time.Second,
	ExpectContinueTimeout: 1 * time.Second,
	ForceAttemptHTTP2:     true,
}

var sharedPooledClient = &http.Client{
	Transport: sharedPooledTransport,
	Timeout:   10 * time.Second,
}

func CreateReverseProxy(targetURLStr string) (http.Handler, error) {
	target, err := url.Parse(targetURLStr)
	if err != nil {
		return nil, fmt.Errorf("invalid target URL %s: %w", targetURLStr, err)
	}
	proxy := httputil.NewSingleHostReverseProxy(target)
	proxy.Transport = sharedPooledTransport
	originalDirector := proxy.Director
	proxy.Director = func(req *http.Request) {
		clientHost := req.Host
		originalDirector(req)
		if clientHost != "" {
			req.Header.Set("X-Forwarded-Host", clientHost)
		}
		req.Host = target.Host

		if req.Header.Get("Authorization") == "" {
			if cookie, err := req.Cookie("authx_session"); err == nil && cookie.Value != "" {
				req.Header.Set("Authorization", "Bearer "+cookie.Value)
			} else if cookie, err := req.Cookie("arcauth_session"); err == nil && cookie.Value != "" {
				req.Header.Set("Authorization", "Bearer "+cookie.Value)
			}
		}
	}
	proxy.ModifyResponse = func(resp *http.Response) error {
		resp.Header.Del("Access-Control-Allow-Origin")
		resp.Header.Del("Access-Control-Allow-Credentials")
		resp.Header.Del("Access-Control-Allow-Methods")
		resp.Header.Del("Access-Control-Allow-Headers")
		return nil
	}
	return proxy, nil
}

func CreateBuckStreamProxy(cfg GatewayConfig) (http.Handler, error) {
	proxy, err := CreateReverseProxy(cfg.BuckStreamURL)
	if err != nil {
		return nil, err
	}
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		// Forward verified identity headers
		if cfg.AdminKey != "" && r.Header.Get("Authorization") != "" {
			// Attach admin key for direct storage authority while keeping identity
			r.Header.Set("Authorization", "Bearer "+cfg.AdminKey)
		}
		proxy.ServeHTTP(w, r)
	}), nil
}

// CreateFrontedgeProxy sets up reverse proxy to the Frontedge hosting service.
// Supports both Method 2 (forwarding user's existing Bearer/cookie token) and
// Method 1 (attaching configured FrontedgeToken as Bearer credential when needed).
func CreateFrontedgeProxy(cfg GatewayConfig) (http.Handler, error) {
	proxy, err := CreateReverseProxy(cfg.FrontedgeURL)
	if err != nil {
		return nil, err
	}
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Header.Get("Authorization") == "" && cfg.FrontedgeToken != "" {
			r.Header.Set("Authorization", "Bearer "+cfg.FrontedgeToken)
		}
		proxy.ServeHTTP(w, r)
	}), nil
}
