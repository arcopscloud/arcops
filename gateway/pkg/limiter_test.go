package pkg

import (
	"net/http"
	"net/http/httptest"
	"sync"
	"testing"
	"time"
)

func TestRateLimiter(t *testing.T) {
	InitLimiter()

	handler := RateLimitMiddleware(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusOK)
	}))

	req := httptest.NewRequest("GET", "/health", nil)
	rec := httptest.NewRecorder()

	handler.ServeHTTP(rec, req)
	if rec.Code != http.StatusOK {
		t.Errorf("Expected status 200, got %d", rec.Code)
	}
}

func TestSTLimiter_QueueBufferAndOverflow(t *testing.T) {
	InitLimiter()

	origTimeout := queueTimeout
	origSem := queueSemaphore
	defer func() {
		queueTimeout = origTimeout
		queueSemaphore = origSem
	}()

	queueTimeout = 350 * time.Millisecond
	queueSemaphore = make(chan struct{}, 2)

	handler := RateLimitMiddleware(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusOK)
	}))

	// Use custom low rate (20 RPS -> burst 20) on an isolated client IP and verify queue buffer drains smoothly
	t.Run("burst queued and smoothed without dropping", func(t *testing.T) {
		// Pre-seed bucket with 0 tokens so incoming requests enter queue buffer and replenish within 200ms
		setClientTokensForTest("ip:10.0.0.55", 0)

		var wg sync.WaitGroup
		codes := make([]int, 2)
		for i := 0; i < 2; i++ {
			wg.Add(1)
			go func(idx int) {
				defer wg.Done()
				req := httptest.NewRequest("GET", "/rpc/test", nil)
				req.RemoteAddr = "10.0.0.55:12345"
				req.Header.Set("X-Rate-Limit-RPS", "20")
				rec := httptest.NewRecorder()
				handler.ServeHTTP(rec, req)
				codes[idx] = rec.Code
			}(i)
		}
		wg.Wait()

		for idx, code := range codes {
			if code != http.StatusOK {
				t.Errorf("request %d expected 200 after queue smoothing, got %d", idx, code)
			}
		}
	})

	t.Run("full queue buffer rejects overflow with 429", func(t *testing.T) {
		// Saturate semaphore slots to simulate exhausted buffer
		queueSemaphore <- struct{}{}
		queueSemaphore <- struct{}{}
		defer func() {
			<-queueSemaphore
			<-queueSemaphore
		}()

		setClientTokensForTest("ip:10.0.0.99", 0)

		req := httptest.NewRequest("GET", "/rpc/test", nil)
		req.RemoteAddr = "10.0.0.99:12345"
		rec := httptest.NewRecorder()
		handler.ServeHTTP(rec, req)

		if rec.Code != http.StatusTooManyRequests {
			t.Fatalf("expected 429 when queue buffer full, got %d", rec.Code)
		}
		if rec.Header().Get("Retry-After") != "1" {
			t.Errorf("expected Retry-After: 1, got %q", rec.Header().Get("Retry-After"))
		}
	})
}

func TestStripUntrustedHeadersMiddleware(t *testing.T) {
	var seenRPS, seenTenant string
	handler := StripUntrustedHeadersMiddleware(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		seenRPS = r.Header.Get("X-Rate-Limit-RPS")
		seenTenant = r.Header.Get("X-Tenant-ID")
		w.WriteHeader(http.StatusOK)
	}))

	req := httptest.NewRequest("POST", "/api/auth/login", nil)
	req.Header.Set("X-Rate-Limit-RPS", "999999")
	req.Header.Set("X-Tenant-ID", "spoofed-tenant")
	rec := httptest.NewRecorder()

	handler.ServeHTTP(rec, req)
	if rec.Code != http.StatusOK {
		t.Fatalf("expected 200, got %d", rec.Code)
	}
	if seenRPS != "" || seenTenant != "" {
		t.Fatalf("expected spoofed headers stripped, got rps=%q tenant=%q", seenRPS, seenTenant)
	}
}
