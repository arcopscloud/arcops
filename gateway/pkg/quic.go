package pkg

import (
	"crypto/ecdsa"
	"crypto/elliptic"
	"crypto/rand"
	"crypto/x509"
	"crypto/x509/pkix"
	"encoding/pem"
	"fmt"
	"log"
	"math/big"
	"net"
	"net/http"
	"os"
	"path/filepath"
	"time"

	"github.com/quic-go/quic-go/http3"
)

// AltSvcMiddleware injects the Alt-Svc header into responses to advertise HTTP/3 capability.
func AltSvcMiddleware(port string, next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Alt-Svc", fmt.Sprintf(`h3=":%s"; ma=86400`, port))
		next.ServeHTTP(w, r)
	})
}

// EnsureCertificates ensures TLS cert.pem and key.pem exist for HTTP/3 QUIC listener.
func EnsureCertificates() (string, string, error) {
	certPath := os.Getenv("GATEWAY_TLS_CERT")
	keyPath := os.Getenv("GATEWAY_TLS_KEY")

	if certPath != "" && keyPath != "" {
		if _, err1 := os.Stat(certPath); err1 == nil {
			if _, err2 := os.Stat(keyPath); err2 == nil {
				return certPath, keyPath, nil
			}
		}
	}

	tmpDir := os.TempDir()
	certFile := filepath.Join(tmpDir, "arcops_gateway_cert.pem")
	keyFile := filepath.Join(tmpDir, "arcops_gateway_key.pem")

	if _, err1 := os.Stat(certFile); err1 == nil {
		if _, err2 := os.Stat(keyFile); err2 == nil {
			return certFile, keyFile, nil
		}
	}

	// Auto-generate self-signed TLS cert for local development/staging
	priv, err := ecdsa.GenerateKey(elliptic.P256(), rand.Reader)
	if err != nil {
		return "", "", fmt.Errorf("failed to generate private key: %w", err)
	}

	notBefore := time.Now()
	notAfter := notBefore.Add(365 * 24 * time.Hour)
	serialNumberNumber, _ := rand.Int(rand.Reader, new(big.Int).Lsh(big.NewInt(1), 128))

	template := x509.Certificate{
		SerialNumber: serialNumberNumber,
		Subject: pkix.Name{
			Organization: []string{"ArcOps Cloud Infrastructure"},
			CommonName:   "localhost",
		},
		NotBefore:             notBefore,
		NotAfter:              notAfter,
		KeyUsage:              x509.KeyUsageKeyEncipherment | x509.KeyUsageDigitalSignature,
		ExtKeyUsage:           []x509.ExtKeyUsage{x509.ExtKeyUsageServerAuth},
		BasicConstraintsValid: true,
		IPAddresses:           []net.IP{net.ParseIP("127.0.0.1"), net.ParseIP("0.0.0.0")},
		DNSNames:              []string{"localhost", "gateway"},
	}

	certBytes, err := x509.CreateCertificate(rand.Reader, &template, &template, &priv.PublicKey, priv)
	if err != nil {
		return "", "", fmt.Errorf("failed to create certificate: %w", err)
	}

	certOut, err := os.Create(certFile)
	if err != nil {
		return "", "", err
	}
	_ = pem.Encode(certOut, &pem.Block{Type: "CERTIFICATE", Bytes: certBytes})
	_ = certOut.Close()

	keyOut, err := os.OpenFile(keyFile, os.O_WRONLY|os.O_CREATE|os.O_TRUNC, 0600)
	if err != nil {
		return "", "", err
	}
	privBytes, err := x509.MarshalECPrivateKey(priv)
	if err != nil {
		_ = keyOut.Close()
		return "", "", err
	}
	_ = pem.Encode(keyOut, &pem.Block{Type: "EC PRIVATE KEY", Bytes: privBytes})
	_ = keyOut.Close()

	return certFile, keyFile, nil
}

// StartQUICServer initializes the HTTP/3 listener over UDP in a background goroutine.
func StartQUICServer(port string, handler http.Handler) {
	certFile, keyFile, err := EnsureCertificates()
	if err != nil {
		log.Printf("⚠️ [QUIC / HTTP/3] Could not prepare TLS certificates: %v", err)
		return
	}

	h3Server := &http3.Server{
		Addr:    ":" + port,
		Handler: handler,
	}

	go func() {
		log.Printf("⚡ [QUIC / HTTP/3 Engine] Listening on UDP 0.0.0.0:%s", port)
		if err := h3Server.ListenAndServeTLS(certFile, keyFile); err != nil {
			log.Printf("ℹ️ [QUIC / HTTP/3 Engine] QUIC UDP Listener stopped: %v", err)
		}
	}()
}
