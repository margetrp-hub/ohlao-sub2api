package service

import (
	"context"
	"errors"
	"net"
	"strings"
	"testing"

	"github.com/stretchr/testify/require"
)

type stubSubsiteDNSResolver struct {
	cnames map[string]string
	txts   map[string][]string
	ips    map[string][]net.IPAddr
}

func (r *stubSubsiteDNSResolver) LookupCNAME(_ context.Context, host string) (string, error) {
	key := strings.ToLower(strings.TrimSuffix(host, "."))
	if val, ok := r.cnames[key]; ok {
		return val, nil
	}
	return "", errors.New("not found")
}

func (r *stubSubsiteDNSResolver) LookupTXT(_ context.Context, name string) ([]string, error) {
	key := strings.ToLower(strings.TrimSuffix(name, "."))
	if val, ok := r.txts[key]; ok {
		return val, nil
	}
	return nil, errors.New("not found")
}

func (r *stubSubsiteDNSResolver) LookupIPAddr(_ context.Context, host string) ([]net.IPAddr, error) {
	key := strings.ToLower(strings.TrimSuffix(host, "."))
	if val, ok := r.ips[key]; ok {
		return val, nil
	}
	return nil, errors.New("not found")
}

func TestSubsiteDNSVerification_CNAMEAndIPAndTXT(t *testing.T) {
	ctx := context.Background()
	target := "edge.main.example.com"

	t.Run("txt-free direct CNAME match", func(t *testing.T) {
		res := &stubSubsiteDNSResolver{
			cnames: map[string]string{
				"ai.partner.com": "edge.main.example.com.",
			},
		}
		method, verified, err := VerifySubsiteDomainDNS(ctx, res, "ai.partner.com", "tok-123", target)
		require.NoError(t, err)
		require.True(t, verified)
		require.Equal(t, "cname", method)
	})

	t.Run("public IP match when apex CNAME flattened", func(t *testing.T) {
		res := &stubSubsiteDNSResolver{
			ips: map[string][]net.IPAddr{
				"partner.com":           {{IP: net.ParseIP("203.0.113.10")}},
				"edge.main.example.com": {{IP: net.ParseIP("203.0.113.10")}},
			},
		}
		method, verified, err := VerifySubsiteDomainDNS(ctx, res, "partner.com", "tok-123", target)
		require.NoError(t, err)
		require.True(t, verified)
		require.Equal(t, "a_record", method)
	})

	t.Run("TXT fallback match when CNAME omitted", func(t *testing.T) {
		res := &stubSubsiteDNSResolver{
			txts: map[string][]string{
				SubsiteDNSVerifyTXTPrefix + "ai.partner.com": {"ohlao-subsite=tok-abc"},
			},
		}
		method, verified, err := VerifySubsiteDomainDNS(ctx, res, "ai.partner.com", "ohlao-subsite=tok-abc", target)
		require.NoError(t, err)
		require.True(t, verified)
		require.Equal(t, "txt", method)
	})

	t.Run("unmatched domain rejected", func(t *testing.T) {
		res := &stubSubsiteDNSResolver{
			cnames: map[string]string{
				"other.partner.com": "unrelated.cdn.net.",
			},
		}
		_, verified, _ := VerifySubsiteDomainDNS(ctx, res, "other.partner.com", "tok-123", target)
		require.False(t, verified)
	})
}
