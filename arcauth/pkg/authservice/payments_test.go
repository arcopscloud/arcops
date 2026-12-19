package authservice

import (
	"bytes"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestST_TenantPaymentsUnifiedFlow(t *testing.T) {
	t.Setenv("ARCAUTH_DATABASE_URL", "file::memory:?cache=shared&mode=memory")
	t.Setenv("PAYMENT_ENCRYPTION_KEY", "test-encryption-key-for-st-payments-12345")
	t.Setenv("RAZORPAY_KEY_ID", "rzp_test_mock_12345")
	t.Setenv("RAZORPAY_KEY_SECRET", "mock_secret_key_67890")

	svc, err := NewAuthService("", "")
	if err != nil {
		t.Fatalf("Failed to initialize AuthService: %v", err)
	}

	mux := http.NewServeMux()
	svc.RegisterRoutes(mux)
	server := httptest.NewServer(mux)
	defer server.Close()

	client := server.Client()

	// -------------------------------------------------------------------------
	// 1. TEST RAZORPAY CHECKOUT (Using .env fallback credentials)
	// -------------------------------------------------------------------------
	checkoutPayload := map[string]interface{}{
		"amount":         499.00,
		"currency":       "INR",
		"customer_email": "vibe_coder@example.com",
		"customer_phone": "+919876543210",
		"provider":       "razorpay",
		"metadata": map[string]interface{}{
			"tier": "pro_bundle",
		},
	}
	body, _ := json.Marshal(checkoutPayload)
	req, _ := http.NewRequest("POST", server.URL+"/api/tenant/payments/checkout", bytes.NewBuffer(body))
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("X-Tenant-ID", "tenant_alpha_001")

	resp, err := client.Do(req)
	if err != nil {
		t.Fatalf("Checkout request failed: %v", err)
	}
	if resp.StatusCode != http.StatusOK {
		t.Fatalf("Expected 200 OK from checkout, got %d", resp.StatusCode)
	}

	var checkoutRes map[string]interface{}
	_ = json.NewDecoder(resp.Body).Decode(&checkoutRes)
	resp.Body.Close()

	if checkoutRes["success"] != true {
		t.Fatalf("Expected success=true, got %+v", checkoutRes)
	}
	orderID, _ := checkoutRes["order_id"].(string)
	if !strings.HasPrefix(orderID, "order_rzp_mock_") {
		t.Fatalf("Expected mock razorpay order ID, got %s", orderID)
	}
	// Verify aliasing for unified SDKs:
	if checkoutRes["client_secret"] != orderID {
		t.Fatalf("Expected client_secret to match order_id for Razorpay, got %v", checkoutRes["client_secret"])
	}
	if checkoutRes["public_key"] != "rzp_test_mock_12345" || checkoutRes["key_id"] != "rzp_test_mock_12345" {
		t.Fatalf("Expected public_key & key_id aliased to rzp_test_mock_12345, got %v / %v", checkoutRes["public_key"], checkoutRes["key_id"])
	}

	// -------------------------------------------------------------------------
	// 2. TEST RAZORPAY VERIFICATION
	// -------------------------------------------------------------------------
	verifyPayload := map[string]interface{}{
		"provider":   "razorpay",
		"order_id":   orderID,
		"payment_id": "pay_rzp_test_112233",
		"signature":  "test_signature",
		"tenant_id":  "tenant_alpha_001",
	}
	vBody, _ := json.Marshal(verifyPayload)
	vReq, _ := http.NewRequest("POST", server.URL+"/api/tenant/payments/verify", bytes.NewBuffer(vBody))
	vReq.Header.Set("Content-Type", "application/json")

	vResp, err := client.Do(vReq)
	if err != nil {
		t.Fatalf("Verify request failed: %v", err)
	}
	if vResp.StatusCode != http.StatusOK {
		t.Fatalf("Expected 200 OK from verify, got %d", vResp.StatusCode)
	}

	var verifyRes map[string]interface{}
	_ = json.NewDecoder(vResp.Body).Decode(&verifyRes)
	vResp.Body.Close()

	if verifyRes["verified"] != true || verifyRes["status"] != "PAID" {
		t.Fatalf("Expected verified=true and status=PAID, got %+v", verifyRes)
	}

	// -------------------------------------------------------------------------
	// 3. TEST STRIPE CHECKOUT (With Dynamic Config API)
	// -------------------------------------------------------------------------
	// Configure Stripe credentials via POST /api/tenant/payments/config
	configPayload := map[string]interface{}{
		"tenant_id":      "tenant_beta_002",
		"provider":       "stripe",
		"public_key":     "pk_test_mock_stripe_key",
		"secret_key":     "sk_test_mock_stripe_secret",
		"webhook_secret": "whsec_stripe_test",
		"currency":       "USD",
		"is_live":        false,
	}
	cBody, _ := json.Marshal(configPayload)
	cReq, _ := http.NewRequest("POST", server.URL+"/api/tenant/payments/config", bytes.NewBuffer(cBody))
	cReq.Header.Set("Content-Type", "application/json")
	cResp, err := client.Do(cReq)
	if err != nil || cResp.StatusCode != http.StatusOK {
		t.Fatalf("Config request failed: %v (code %d)", err, cResp.StatusCode)
	}
	cResp.Body.Close()

	// Now checkout with Stripe on tenant_beta_002
	stripeCheckoutPayload := map[string]interface{}{
		"amount":         29.99,
		"currency":       "USD",
		"customer_email": "stripe_customer@example.com",
		"tenant_id":      "tenant_beta_002",
		"provider":       "stripe",
	}
	sBody, _ := json.Marshal(stripeCheckoutPayload)
	sReq, _ := http.NewRequest("POST", server.URL+"/api/v1/payments/checkout", bytes.NewBuffer(sBody))
	sReq.Header.Set("Content-Type", "application/json")

	sResp, err := client.Do(sReq)
	if err != nil || sResp.StatusCode != http.StatusOK {
		t.Fatalf("Stripe checkout failed: %v (code %d)", err, sResp.StatusCode)
	}

	var sRes map[string]interface{}
	_ = json.NewDecoder(sResp.Body).Decode(&sRes)
	sResp.Body.Close()

	if sRes["success"] != true {
		t.Fatalf("Expected Stripe checkout success=true, got: %+v", sRes)
	}
	stripeOrderID, _ := sRes["order_id"].(string)
	if !strings.HasPrefix(stripeOrderID, "cs_test_mock_") {
		t.Fatalf("Expected mock stripe session ID (cs_test_mock_...), got: %s", stripeOrderID)
	}
	if sRes["public_key"] != "pk_test_mock_stripe_key" {
		t.Fatalf("Expected public_key pk_test_mock_stripe_key, got: %v", sRes["public_key"])
	}

	// -------------------------------------------------------------------------
	// 4. TEST STRIPE VERIFY
	// -------------------------------------------------------------------------
	stripeVerifyPayload := map[string]interface{}{
		"provider":   "stripe",
		"order_id":   stripeOrderID,
		"payment_id": "pi_mock_12345",
	}
	svBody, _ := json.Marshal(stripeVerifyPayload)
	svReq, _ := http.NewRequest("POST", server.URL+"/api/payments/verify", bytes.NewBuffer(svBody))
	svReq.Header.Set("Content-Type", "application/json")

	svResp, err := client.Do(svReq)
	if err != nil || svResp.StatusCode != http.StatusOK {
		t.Fatalf("Stripe verify failed: %v (code %d)", err, svResp.StatusCode)
	}

	var svRes map[string]interface{}
	_ = json.NewDecoder(svResp.Body).Decode(&svRes)
	svResp.Body.Close()

	if svRes["verified"] != true || svRes["status"] != "PAID" {
		t.Fatalf("Expected Stripe order verified=true and status=PAID, got %+v", svRes)
	}
}

