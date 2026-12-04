package service

import (
	"context"
	"errors"
	"net"
	"strings"
	"testing"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/config"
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

	t.Run("shared public IP A-record subset alone is rejected to prevent domain hijacking", func(t *testing.T) {
		res := &stubSubsiteDNSResolver{
			ips: map[string][]net.IPAddr{
				"partner.com":           {{IP: net.ParseIP("203.0.113.10")}},
				"edge.main.example.com": {{IP: net.ParseIP("203.0.113.10")}},
			},
		}
		method, verified, _ := VerifySubsiteDomainDNS(ctx, res, "partner.com", "tok-123", target)
		require.False(t, verified)
		require.Empty(t, method)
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

	t.Run("legacy cname only remains valid for tls ask renewal", func(t *testing.T) {
		res := &stubSubsiteDNSResolver{
			cnames: map[string]string{
				"legacy.partner.com": "edge.main.example.com.",
			},
		}
		method, verified, err := VerifySubsiteDomainDNS(ctx, res, "legacy.partner.com", "tok-123", target)
		require.NoError(t, err)
		require.True(t, verified)
		require.Equal(t, "cname", method)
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

type ownershipTestDNSResolver struct {
	cnames map[string]string
	ips    map[string][]net.IPAddr
	txts   map[string][]string
	txtErr error
}

func (r *ownershipTestDNSResolver) LookupCNAME(_ context.Context, host string) (string, error) {
	key := strings.ToLower(strings.TrimSuffix(host, "."))
	if v, ok := r.cnames[key]; ok {
		return v, nil
	}
	return "", &net.DNSError{Err: "no cname", Name: host, IsNotFound: true}
}

func (r *ownershipTestDNSResolver) LookupIPAddr(_ context.Context, host string) ([]net.IPAddr, error) {
	key := strings.ToLower(strings.TrimSuffix(host, "."))
	if v, ok := r.ips[key]; ok {
		return v, nil
	}
	return nil, &net.DNSError{Err: "no host", Name: host, IsNotFound: true}
}

func (r *ownershipTestDNSResolver) LookupTXT(_ context.Context, name string) ([]string, error) {
	if r.txtErr != nil {
		return nil, r.txtErr
	}
	key := strings.ToLower(strings.TrimSuffix(name, "."))
	if v, ok := r.txts[key]; ok {
		return v, nil
	}
	return nil, &net.DNSError{Err: "no txt", Name: name, IsNotFound: true}
}

func TestSubsiteDomainOwnershipRequiresTXTAndRouting(t *testing.T) {
	ctx := context.Background()
	target := "edge.main.example.com"

	t.Run("cname only without txt is rejected", func(t *testing.T) {
		res := &ownershipTestDNSResolver{
			cnames: map[string]string{
				"sub.partner.com": "edge.main.example.com.",
			},
		}
		out, err := VerifySubsiteDomainOwnership(ctx, res, "sub.partner.com", "tok-123", target)
		require.Error(t, err)
		require.False(t, out.Verified)
		require.False(t, out.TXTVerified)
		require.True(t, out.RoutingMatched)
		require.Equal(t, "cname", out.RoutingMethod)
		require.Equal(t, "", out.Method)
		require.Equal(t, "_ohlao-verify.sub.partner.com", out.TXTHost)
		require.Equal(t, "ohlao-verify=tok-123", out.TXTValue)
	})

	t.Run("a record only with wrong txt is rejected", func(t *testing.T) {
		res := &ownershipTestDNSResolver{
			txts: map[string][]string{
				"_ohlao-verify.sub.partner.com": {"ohlao-verify=wrong-token"},
			},
			ips: map[string][]net.IPAddr{
				"sub.partner.com": {{IP: net.ParseIP("203.0.113.10")}},
				target:            {{IP: net.ParseIP("203.0.113.10")}},
			},
		}
		out, err := VerifySubsiteDomainOwnership(ctx, res, "sub.partner.com", "tok-123", target)
		require.NoError(t, err)
		require.False(t, out.Verified)
		require.False(t, out.TXTVerified)
		require.True(t, out.RoutingMatched)
		require.Equal(t, "a", out.RoutingMethod)
		require.Equal(t, "", out.Method)
	})

	t.Run("txt only without routing match is rejected", func(t *testing.T) {
		res := &ownershipTestDNSResolver{
			txts: map[string][]string{
				"_ohlao-verify.sub.partner.com": {"ohlao-verify=tok-123"},
			},
			cnames: map[string]string{
				"sub.partner.com": "unrelated.cdn.net.",
			},
		}
		out, err := VerifySubsiteDomainOwnership(ctx, res, "sub.partner.com", "tok-123", target)
		require.NoError(t, err)
		require.False(t, out.Verified)
		require.True(t, out.TXTVerified)
		require.False(t, out.RoutingMatched)
		require.Equal(t, "", out.Method)
	})

	t.Run("txt plus cname passes", func(t *testing.T) {
		res := &ownershipTestDNSResolver{
			txts: map[string][]string{
				"_ohlao-verify.sub.partner.com": {"ohlao-verify=tok-123"},
			},
			cnames: map[string]string{
				"sub.partner.com": "edge.main.example.com.",
			},
		}
		out, err := VerifySubsiteDomainOwnership(ctx, res, "sub.partner.com", "tok-123", target)
		require.NoError(t, err)
		require.True(t, out.Verified)
		require.True(t, out.TXTVerified)
		require.True(t, out.RoutingMatched)
		require.Equal(t, "cname", out.RoutingMethod)
		require.Equal(t, "txt+cname", out.Method)
	})

	t.Run("txt plus root domain a record passes", func(t *testing.T) {
		res := &ownershipTestDNSResolver{
			txts: map[string][]string{
				"_ohlao-verify.partner.com": {"ohlao-verify=tok-123"},
			},
			ips: map[string][]net.IPAddr{
				"partner.com": {{IP: net.ParseIP("203.0.113.10")}},
				target: {
					{IP: net.ParseIP("203.0.113.10")},
					{IP: net.ParseIP("203.0.113.11")},
				},
			},
		}
		out, err := VerifySubsiteDomainOwnership(ctx, res, "partner.com", "tok-123", target)
		require.NoError(t, err)
		require.True(t, out.Verified)
		require.True(t, out.TXTVerified)
		require.True(t, out.RoutingMatched)
		require.Equal(t, "a", out.RoutingMethod)
		require.Equal(t, "txt+a", out.Method)
	})

	t.Run("txt passes with empty expected cname target", func(t *testing.T) {
		res := &ownershipTestDNSResolver{
			txts: map[string][]string{
				"_ohlao-verify.sub.partner.com": {"ohlao-verify=tok-123"},
			},
		}
		out, err := VerifySubsiteDomainOwnership(ctx, res, "sub.partner.com", "tok-123", "")
		require.NoError(t, err)
		require.True(t, out.Verified)
		require.True(t, out.TXTVerified)
		require.True(t, out.RoutingMatched)
		require.Equal(t, "skipped", out.RoutingMethod)
		require.Equal(t, "txt", out.Method)
	})

	t.Run("txt lookup error returns error and stays unverified", func(t *testing.T) {
		res := &ownershipTestDNSResolver{
			cnames: map[string]string{
				"sub.partner.com": "edge.main.example.com.",
			},
			txtErr: errors.New("dns timeout"),
		}
		out, err := VerifySubsiteDomainOwnership(ctx, res, "sub.partner.com", "tok-123", target)
		require.Error(t, err)
		require.False(t, out.Verified)
		require.False(t, out.TXTVerified)
	})
}

type ownershipStubSubsiteRepo struct {
	SubsiteRepository
	domain            *SubsiteDomain
	markVerifiedCalls int
	lastAutoActivate  bool
	audits            []*SubsiteAuditLog
}

func (r *ownershipStubSubsiteRepo) GetDomainByID(_ context.Context, id int64) (*SubsiteDomain, error) {
	if r.domain == nil || r.domain.ID != id {
		return nil, ErrSubsiteDomainNotFound
	}
	cp := *r.domain
	return &cp, nil
}

func (r *ownershipStubSubsiteRepo) MarkDomainVerified(_ context.Context, id int64, autoActivate bool) (*SubsiteDomain, error) {
	r.markVerifiedCalls++
	r.lastAutoActivate = autoActivate
	now := time.Now().UTC()
	r.domain.DNSVerifiedAt = &now
	if autoActivate {
		r.domain.Status = SubsiteDomainStatusActive
	} else {
		r.domain.Status = SubsiteDomainStatusDNSVerified
	}
	cp := *r.domain
	return &cp, nil
}

func (r *ownershipStubSubsiteRepo) CreateAuditLog(_ context.Context, log *SubsiteAuditLog) error {
	r.audits = append(r.audits, log)
	return nil
}

func TestVerifyOwnerDomainDNS_RequiresTXTAndRouting(t *testing.T) {
	ctx := context.Background()
	repo := &ownershipStubSubsiteRepo{
		domain: &SubsiteDomain{
			ID:          77,
			SubsiteID:   10,
			Domain:      "shop.partner.com",
			VerifyToken: "tok-owner-77",
			Status:      SubsiteDomainStatusPendingDNS,
		},
	}
	cfg := &config.Config{}
	cfg.Subsite.CnameTarget = "edge.main.example.com"
	svc := NewSubsiteService(repo, nil, cfg, nil)
	resolver := &ownershipTestDNSResolver{
		cnames: map[string]string{
			"shop.partner.com": "edge.main.example.com.",
		},
		txts: map[string][]string{},
	}
	svc.SetDNSResolver(resolver)
	sub := &Subsite{ID: 10, OwnerUserID: 1, Status: SubsiteStatusActive}

	dom, res, err := svc.VerifyOwnerDomainDNS(ctx, sub, 77, 1, "1.2.3.4")
	require.NoError(t, err)
	require.NotNil(t, dom)
	require.NotNil(t, res)
	require.False(t, res.Verified)
	require.False(t, res.TXTVerified)
	require.True(t, res.RoutingMatched)
	require.Equal(t, 0, repo.markVerifiedCalls)
	require.Empty(t, repo.audits)

	resolver.txts["_ohlao-verify.shop.partner.com"] = []string{"ohlao-verify=tok-owner-77"}
	dom, res, err = svc.VerifyOwnerDomainDNS(ctx, sub, 77, 1, "1.2.3.4")
	require.NoError(t, err)
	require.NotNil(t, dom)
	require.NotNil(t, res)
	require.True(t, res.Verified)
	require.Equal(t, "txt+cname", res.Method)
	require.True(t, res.TXTVerified)
	require.Equal(t, SubsiteDomainStatusActive, dom.Status)
	require.NotNil(t, dom.DNSVerifiedAt)
	require.Equal(t, 1, repo.markVerifiedCalls)
	require.True(t, repo.lastAutoActivate)
	require.Len(t, repo.audits, 1)
	require.Equal(t, "owner.domain.verify_dns", repo.audits[0].Action)
	detailStr := string(repo.audits[0].DetailJSON)
	require.Contains(t, detailStr, `"method":"txt+cname"`)
	require.Contains(t, detailStr, `"txt_verified":true`)
	require.Contains(t, detailStr, `"routing_method":"cname"`)
}
