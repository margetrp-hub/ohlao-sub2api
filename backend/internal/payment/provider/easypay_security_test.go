package provider

import (
	"context"
	"net/http"
	"net/http/httptest"
	"net/url"
	"testing"
)

func notificationFixture() map[string]string {
	return map[string]string{"pid": "pid-1", "trade_no": "gateway-123", "out_trade_no": "order-123", "type": "alipay", "name": "充值 & credits=1 + 中文", "money": "12.34", "trade_status": "TRADE_SUCCESS", "sign_type": "MD5"}
}
func signedNotification(params map[string]string) string {
	params["sign"] = easyPaySign(params, "pkey-1")
	q := url.Values{}
	for k, v := range params {
		q.Set(k, v)
	}
	return q.Encode()
}
func TestEasyPayNotificationStrictSchema(t *testing.T) {
	p := newTestEasyPay(t, "https://pay.example")
	if n, err := p.VerifyNotification(context.Background(), signedNotification(notificationFixture()), nil); err != nil || n.Amount != 12.34 {
		t.Fatalf("legitimate callback rejected: %v", err)
	}
	for _, key := range []string{"pid", "trade_no", "out_trade_no", "type", "name", "money", "trade_status", "sign_type"} {
		t.Run("missing_"+key, func(t *testing.T) {
			v := notificationFixture()
			delete(v, key)
			if _, err := p.VerifyNotification(context.Background(), signedNotification(v), nil); err == nil {
				t.Fatal("missing field accepted")
			}
		})
	}
	for _, key := range []string{"return_url", "notify_url", "device", "unknown"} {
		for _, value := range []string{"", "injected"} {
			v := notificationFixture()
			v[key] = value
			if _, err := p.VerifyNotification(context.Background(), signedNotification(v), nil); err == nil {
				t.Fatalf("unknown %s accepted", key)
			}
		}
	}
	for _, key := range []string{"pid", "trade_no", "out_trade_no", "money", "sign", "sign_type", "param"} {
		raw := signedNotification(notificationFixture()) + "&" + key + "="
		if key == "param" {
			raw += "&param="
		}
		if _, err := p.VerifyNotification(context.Background(), raw, nil); err == nil {
			t.Fatalf("duplicate %s accepted", key)
		}
	}
	for _, amount := range []string{"NaN", "+Inf", "1e2", "-1", "0", "1.001", " 1.00"} {
		v := notificationFixture()
		v["money"] = amount
		if _, err := p.VerifyNotification(context.Background(), signedNotification(v), nil); err == nil {
			t.Fatalf("invalid amount %s accepted", amount)
		}
	}
	for _, kind := range []string{"RSA", "md5"} {
		v := notificationFixture()
		v["sign_type"] = kind
		if _, err := p.VerifyNotification(context.Background(), signedNotification(v), nil); err == nil {
			t.Fatal("invalid sign_type accepted")
		}
	}
	v := notificationFixture()
	v["pid"] = "other"
	if _, err := p.VerifyNotification(context.Background(), signedNotification(v), nil); err == nil {
		t.Fatal("wrong merchant accepted")
	}
}

func TestEasyPayNotificationRejectsCheckoutSignatureReplay(t *testing.T) {
	// Offline recreation of the unescaped-value ambiguity; only synthetic data.
	checkout := map[string]string{"money": "12.34", "name": "Credits", "notify_url": "https://app.example/notify", "out_trade_no": "order-123", "pid": "pid-1", "return_url": "https://app.example/payment/result?x=1&trade_no=gateway-123&trade_status=TRADE_SUCCESS", "type": "alipay"}
	replay := cloneStringMap(checkout)
	replay["return_url"] = "https://app.example/payment/result?x=1"
	replay["trade_no"] = "gateway-123"
	replay["trade_status"] = "TRADE_SUCCESS"
	originalSign := easyPaySign(checkout, "pkey-1")
	if easyPaySign(replay, "pkey-1") != originalSign {
		t.Fatal("fixture must reproduce unchanged legacy signature")
	}
	q := url.Values{}
	for k, v := range replay {
		q.Set(k, v)
	}
	q.Set("sign", originalSign)
	q.Set("sign_type", "MD5")
	if _, err := newTestEasyPay(t, "https://pay.example").VerifyNotification(context.Background(), q.Encode(), nil); err == nil {
		t.Fatal("checkout signature replay accepted")
	}
}

func TestEasyPayQueryOrderRejectsMissingOrMismatchedEvidence(t *testing.T) {
	for _, body := range []string{
		`{"code":0,"status":1}`,
		`{"code":1,"trade_status":"TRADE_SUCCESS","status":0,"pid":"pid-1","out_trade_no":"order-123","trade_no":"gateway-123","money":"12.34"}`,
		`{"code":1,"status":1,"pid":"pid-1","out_trade_no":"other","trade_no":"gateway-123","money":"12.34"}`,
		`{"code":1,"status":1,"pid":"other","out_trade_no":"order-123","trade_no":"gateway-123","money":"12.34"}`,
		`{"code":1,"status":1,"out_trade_no":"order-123","trade_no":"gateway-123","money":"12.34"}`,
		`{"code":1,"status":1,"pid":"pid-1","out_trade_no":"order-123","money":"12.34"}`,
		`{"code":1,"status":1,"pid":"pid-1","out_trade_no":"order-123","trade_no":"gateway-123","money":"NaN"}`,
		`{"code":1,"status":1,"pid":"pid-1","out_trade_no":"order-123","trade_no":"gateway-123","money":"0"}`,
		`{"code":1,"status":1,"data":{"pid":"pid-1","out_trade_no":"order-123","trade_no":"gateway-123","money":"12.34"}}`,
	} {
		t.Run(body, func(t *testing.T) {
			server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { _, _ = w.Write([]byte(body)) }))
			defer server.Close()
			if _, err := newTestEasyPay(t, server.URL).QueryOrder(context.Background(), "order-123"); err == nil {
				t.Fatal("untrusted query accepted")
			}
		})
	}
}
