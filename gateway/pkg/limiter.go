package pkg

import (
	"context"
	"net"
	"net/http"
	"os"
	"strconv"
	"strings"
	"sync"
	"time"
)

type clientLimit struct {
	tokens   float64
	lastSeen time.Time
}

const numShards = 64

type shard struct {
	sync.Mutex
	clients map[string]*clientLimit
}

var (
	shards          [numShards]shard
	rateLimitPerSec = 30.0
	rateBurst       = 60.0

	// In-memory queue buffer for zero-drop spike smoothing
	queueCapacity  = 4000
	queueTimeout   = 1200 * time.Millisecond
	queueSemaphore chan struct{}
	limiterOnce    sync.Once
)

func getShard(key string) *shard {
	var h uint32 = 2166136261
	for i := 0; i < len(key); i++ {
		h ^= uint32(key[i])
		h *= 16777619
	}
	return &shards[h%numShards]
}

func init() {
	for i := 0; i < numShards; i++ {
		shards[i].clients = make(map[string]*clientLimit)
	}
}

// setClientTokensForTest allows test suites to seed bucket tokens without global contention
func setClientTokensForTest(key string, tokens float64) {
	s := getShard(key)
	s.Lock()
	defer s.Unlock()
	s.clients[key] = &clientLimit{tokens: tokens, lastSeen: time.Now()}
}

func InitLimiter() {
	limiterOnce.Do(func() {
		if limitStr := os.Getenv("RATE_LIMIT_PER_SEC"); limitStr != "" {
			if val, err := strconv.ParseFloat(limitStr, 64); err == nil {
				rateLimitPerSec = val
			}
		}
		if burstStr := os.Getenv("RATE_BURST"); burstStr != "" {
			if val, err := strconv.ParseFloat(burstStr, 64); err == nil {
				rateBurst = val
			}
		}
		if capStr := os.Getenv("RATE_LIMIT_QUEUE_CAPACITY"); capStr != "" {
			if val, err := strconv.Atoi(capStr); err == nil && val > 0 {
				queueCapacity = val
			}
		}
		if timeoutStr := os.Getenv("RATE_LIMIT_QUEUE_TIMEOUT_MS"); timeoutStr != "" {
			if val, err := strconv.Atoi(timeoutStr); err == nil && val > 0 {
				queueTimeout = time.Duration(val) * time.Millisecond
			}
		}

		queueSemaphore = make(chan struct{}, queueCapacity)
		go cleanupClients()
	})
}

func getClientIdentifier(r *http.Request) string {
	if apiKey := r.Header.Get("X-DBMux-Key"); apiKey != "" {
		return "key:" + apiKey
	}
	if userID := r.Header.Get("X-User-ID"); userID != "" {
		return "user:" + userID
	}
	if authHeader := r.Header.Get("Authorization"); strings.HasPrefix(authHeader, "Bearer ") {
		token := strings.TrimPrefix(authHeader, "Bearer ")
		if len(token) > 32 {
			token = token[:32]
		}
		return "auth:" + token
	}
	ip, _, err := net.SplitHostPort(r.RemoteAddr)
	if err != nil {
		ip = r.RemoteAddr
	}
	if ip == "127.0.0.1" || ip == "::1" || ip == "" {
		if cfIP := r.Header.Get("CF-Connecting-IP"); cfIP != "" {
			return "ip:" + strings.TrimSpace(cfIP)
		}
		if xff := r.Header.Get("X-Forwarded-For"); xff != "" {
			ips := strings.Split(xff, ",")
			return "ip:" + strings.TrimSpace(ips[0])
		}
	}
	return "ip:" + ip
}

// tryAcquireToken attempts to consume 1 token for client. Returns (true, 0) if acquired,
// or (false, estimatedWait) when tokens must replenish.
func tryAcquireToken(key string, rps, burst float64) (bool, time.Duration) {
	s := getShard(key)
	s.Lock()
	defer s.Unlock()

	now := time.Now()
	client, exists := s.clients[key]

	if !exists {
		s.clients[key] = &clientLimit{
			tokens:   burst - 1.0,
			lastSeen: now,
		}
		return true, 0
	}

	elapsed := now.Sub(client.lastSeen).Seconds()
	client.lastSeen = now
	client.tokens += elapsed * rps
	if client.tokens > burst {
		client.tokens = burst
	}

	if client.tokens >= 1.0 {
		client.tokens -= 1.0
		return true, 0
	}

	if rps <= 0 {
		return false, queueTimeout
	}
	deficit := 1.0 - client.tokens
	wait := time.Duration((deficit / rps) * float64(time.Second))
	if wait < 5*time.Millisecond {
		wait = 5 * time.Millisecond
	}
	return false, wait
}

// acquireTokenWithBackoff sleeps for the computed replenishment interval using a single timer
// rather than busy-polling on a short ticker.
func acquireTokenWithBackoff(ctx context.Context, key string, rps, burst float64, initialWait time.Duration) bool {
	select {
	case queueSemaphore <- struct{}{}:
		defer func() { <-queueSemaphore }()
	default:
		// Queue capacity exhausted
		return false
	}

	deadline := time.Now().Add(queueTimeout)
	wait := initialWait

	for {
		remaining := time.Until(deadline)
		if remaining <= 0 {
			return false
		}
		if wait <= 0 {
			wait = 5 * time.Millisecond
		}
		if wait > remaining {
			return false
		}

		timer := time.NewTimer(wait)
		select {
		case <-ctx.Done():
			timer.Stop()
			return false
		case <-timer.C:
		}

		acquired, nextWait := tryAcquireToken(key, rps, burst)
		if acquired {
			return true
		}
		wait = nextWait
	}
}

func resolveRateParams(r *http.Request) (rps, burst float64) {
	rps = rateLimitPerSec
	burst = rateBurst
	if customRPSStr := r.Header.Get("X-Rate-Limit-RPS"); customRPSStr != "" {
		if val, err := strconv.ParseFloat(customRPSStr, 64); err == nil && val > 0 {
			rps = val
			burst = rps * 2.0
			if burst < 20.0 {
				burst = 20.0
			}
		}
	}
	return rps, burst
}

func isRateLimited(r *http.Request) bool {
	key := getClientIdentifier(r)
	rps, burst := resolveRateParams(r)

	// Step 1: Immediate token acquisition
	acquired, wait := tryAcquireToken(key, rps, burst)
	if acquired {
		return false
	}

	// Step 2: Graceful single-timer in-memory wait (avoid instant 429 on bursts)
	if acquireTokenWithBackoff(r.Context(), key, rps, burst, wait) {
		return false
	}

	return true
}

func RateLimitMiddleware(next http.Handler) http.Handler {
	InitLimiter() // ensure initialized
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if isRateLimited(r) {
			w.Header().Set("Retry-After", "1")
			w.Header().Set("Content-Type", "application/json")
			w.WriteHeader(http.StatusTooManyRequests)
			_, _ = w.Write([]byte(`{"error":"Too Many Requests","message":"Rate limit exceeded (Burst buffer full). Please retry in 1 second."}`))
			return
		}
		next.ServeHTTP(w, r)
	})
}

func cleanupClients() {
	for {
		time.Sleep(3 * time.Minute)
		now := time.Now()
		for i := 0; i < numShards; i++ {
			s := &shards[i]
			s.Lock()
			for key, client := range s.clients {
				if now.Sub(client.lastSeen) > 5*time.Minute {
					delete(s.clients, key)
				}
			}
			s.Unlock()
		}
	}
}
