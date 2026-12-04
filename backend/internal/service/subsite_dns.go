package service

import (
	"context"
	"net"
	"strings"
	"sync"
	"time"
)

const (
	// SubsiteDNSVerifyTXTPrefix is the DNS TXT record prefix checked to verify
	// domain ownership when CNAME verification is unavailable.
	SubsiteDNSVerifyTXTPrefix    = "_ohlao-verify."
	subsiteDNSLookupTimeout      = 5 * time.Second
	subsiteDNSFallbackTimeout    = 3 * time.Second
	subsiteDNSFallbackDialWindow = 2 * time.Second
)

var subsiteFallbackDNSServers = []string{
	"119.29.29.29:53",
	"223.5.5.5:53",
	"1.1.1.1:53",
	"8.8.8.8:53",
}

// SubsiteDNSResolver abstracts DNS TXT / CNAME lookups so ownership verification
// can be tested deterministically without external network calls.
type SubsiteDNSResolver interface {
	LookupTXT(ctx context.Context, name string) ([]string, error)
	LookupCNAME(ctx context.Context, host string) (string, error)
}

type subsiteFallbackDNSResolver interface {
	LookupTXTFallback(ctx context.Context, name string) ([]string, error)
	LookupCNAMEFallback(ctx context.Context, host string) ([]string, error)
}

type subsiteIPDNSResolver interface {
	LookupIPAddr(ctx context.Context, host string) ([]net.IPAddr, error)
}

type subsiteFallbackIPDNSResolver interface {
	LookupIPAddrFallback(ctx context.Context, host string) ([]net.IPAddr, error)
}

type defaultSubsiteDNSResolver struct {
	resolver        *net.Resolver
	fallbackServers []string
}

func NewDefaultSubsiteDNSResolver() SubsiteDNSResolver {
	return &defaultSubsiteDNSResolver{
		resolver:        net.DefaultResolver,
		fallbackServers: subsiteFallbackDNSServers,
	}
}

func ensureAbsoluteDNSName(name string) string {
	trimmed := strings.TrimSpace(name)
	if trimmed == "" || strings.HasSuffix(trimmed, ".") {
		return trimmed
	}
	return trimmed + "."
}

func newSubsiteDirectDNSResolver(serverAddr string) *net.Resolver {
	dialer := &net.Dialer{Timeout: subsiteDNSFallbackDialWindow}
	return &net.Resolver{
		PreferGo: true,
		Dial: func(ctx context.Context, network, _ string) (net.Conn, error) {
			return dialer.DialContext(ctx, network, serverAddr)
		},
	}
}

func (r *defaultSubsiteDNSResolver) LookupTXT(ctx context.Context, name string) ([]string, error) {
	fqdn := ensureAbsoluteDNSName(name)
	if r == nil || r.resolver == nil {
		return net.DefaultResolver.LookupTXT(ctx, fqdn)
	}
	return r.resolver.LookupTXT(ctx, fqdn)
}

func (r *defaultSubsiteDNSResolver) LookupCNAME(ctx context.Context, host string) (string, error) {
	fqdn := ensureAbsoluteDNSName(host)
	if r == nil || r.resolver == nil {
		return net.DefaultResolver.LookupCNAME(ctx, fqdn)
	}
	return r.resolver.LookupCNAME(ctx, fqdn)
}

func (r *defaultSubsiteDNSResolver) LookupIPAddr(ctx context.Context, host string) ([]net.IPAddr, error) {
	fqdn := ensureAbsoluteDNSName(host)
	if r == nil || r.resolver == nil {
		return net.DefaultResolver.LookupIPAddr(ctx, fqdn)
	}
	return r.resolver.LookupIPAddr(ctx, fqdn)
}

func (r *defaultSubsiteDNSResolver) LookupTXTFallback(ctx context.Context, name string) ([]string, error) {
	if r == nil || len(r.fallbackServers) == 0 {
		return nil, nil
	}
	fqdn := ensureAbsoluteDNSName(name)
	fallbackCtx, cancel := context.WithTimeout(ctx, subsiteDNSFallbackTimeout)
	defer cancel()

	var (
		wg       sync.WaitGroup
		mu       sync.Mutex
		merged   []string
		seen     = make(map[string]struct{})
		firstErr error
	)
	for _, srv := range r.fallbackServers {
		wg.Add(1)
		go func(addr string) {
			defer wg.Done()
			recs, err := newSubsiteDirectDNSResolver(addr).LookupTXT(fallbackCtx, fqdn)
			mu.Lock()
			defer mu.Unlock()
			if err != nil {
				if firstErr == nil {
					firstErr = err
				}
				return
			}
			for _, rec := range recs {
				if _, dup := seen[rec]; dup {
					continue
				}
				seen[rec] = struct{}{}
				merged = append(merged, rec)
			}
		}(srv)
	}
	wg.Wait()
	if len(merged) > 0 {
		return merged, nil
	}
	return nil, firstErr
}

func (r *defaultSubsiteDNSResolver) LookupCNAMEFallback(ctx context.Context, host string) ([]string, error) {
	if r == nil || len(r.fallbackServers) == 0 {
		return nil, nil
	}
	fqdn := ensureAbsoluteDNSName(host)
	fallbackCtx, cancel := context.WithTimeout(ctx, subsiteDNSFallbackTimeout)
	defer cancel()

	var (
		wg       sync.WaitGroup
		mu       sync.Mutex
		merged   []string
		seen     = make(map[string]struct{})
		firstErr error
	)
	for _, srv := range r.fallbackServers {
		wg.Add(1)
		go func(addr string) {
			defer wg.Done()
			cname, err := newSubsiteDirectDNSResolver(addr).LookupCNAME(fallbackCtx, fqdn)
			mu.Lock()
			defer mu.Unlock()
			if err != nil {
				if firstErr == nil {
					firstErr = err
				}
				return
			}
			cname = strings.TrimSpace(cname)
			if cname == "" {
				return
			}
			if _, dup := seen[cname]; dup {
				return
			}
			seen[cname] = struct{}{}
			merged = append(merged, cname)
		}(srv)
	}
	wg.Wait()
	if len(merged) > 0 {
		return merged, nil
	}
	return nil, firstErr
}

func (r *defaultSubsiteDNSResolver) LookupIPAddrFallback(ctx context.Context, host string) ([]net.IPAddr, error) {
	if r == nil || len(r.fallbackServers) == 0 {
		return nil, nil
	}
	fqdn := ensureAbsoluteDNSName(host)
	fallbackCtx, cancel := context.WithTimeout(ctx, subsiteDNSFallbackTimeout)
	defer cancel()

	var (
		wg       sync.WaitGroup
		mu       sync.Mutex
		merged   []net.IPAddr
		seen     = make(map[string]struct{})
		firstErr error
	)
	for _, srv := range r.fallbackServers {
		wg.Add(1)
		go func(addr string) {
			defer wg.Done()
			addrs, err := newSubsiteDirectDNSResolver(addr).LookupIPAddr(fallbackCtx, fqdn)
			mu.Lock()
			defer mu.Unlock()
			if err != nil {
				if firstErr == nil {
					firstErr = err
				}
				return
			}
			for _, a := range addrs {
				if a.IP == nil {
					continue
				}
				key := a.IP.String()
				if _, dup := seen[key]; dup {
					continue
				}
				seen[key] = struct{}{}
				merged = append(merged, a)
			}
		}(srv)
	}
	wg.Wait()
	if len(merged) > 0 {
		return merged, nil
	}
	return nil, firstErr
}

func isPublicUnicastIP(ip net.IP) bool {
	if ip == nil {
		return false
	}
	if ip.IsLoopback() || ip.IsPrivate() || ip.IsLinkLocalUnicast() || ip.IsLinkLocalMulticast() || ip.IsMulticast() || ip.IsUnspecified() {
		return false
	}
	if ip4 := ip.To4(); ip4 != nil {
		if ip4[0] == 100 && ip4[1] >= 64 && ip4[1] <= 127 {
			return false
		}
		if ip4[0] == 0 || ip4[0] >= 240 {
			return false
		}
	}
	return true
}

func extractPublicIPSet(addrs []net.IPAddr) map[string]struct{} {
	if len(addrs) == 0 {
		return nil
	}
	out := make(map[string]struct{}, len(addrs))
	for _, a := range addrs {
		if a.IP == nil {
			continue
		}
		if !isPublicUnicastIP(a.IP) {
			return nil
		}
		ip := a.IP
		if ip4 := ip.To4(); ip4 != nil {
			ip = ip4
		}
		out[ip.String()] = struct{}{}
	}
	return out
}

func lookupSubsitePublicIPSet(ctx context.Context, resolver SubsiteDNSResolver, host string) map[string]struct{} {
	ipResolver, ok := resolver.(subsiteIPDNSResolver)
	if !ok || ipResolver == nil {
		return nil
	}
	fqdn := ensureAbsoluteDNSName(host)
	lookupCtx, cancel := context.WithTimeout(ctx, subsiteDNSLookupTimeout)
	addrs, err := ipResolver.LookupIPAddr(lookupCtx, fqdn)
	cancel()
	if err == nil && len(addrs) > 0 {
		return extractPublicIPSet(addrs)
	}
	if fb, ok := resolver.(subsiteFallbackIPDNSResolver); ok && fb != nil {
		if fbAddrs, fbErr := fb.LookupIPAddrFallback(ctx, fqdn); fbErr == nil {
			return extractPublicIPSet(fbAddrs)
		}
	}
	return nil
}

func ipSetIsNonEmptySubset(domainIPs, targetIPs map[string]struct{}) bool {
	if len(domainIPs) == 0 || len(targetIPs) == 0 {
		return false
	}
	for ip := range domainIPs {
		if _, ok := targetIPs[ip]; !ok {
			return false
		}
	}
	return true
}

func matchSubsiteDomainRoutingTarget(
	ctx context.Context,
	resolver SubsiteDNSResolver,
	normalizedDomain string,
	rawCnameTarget string,
) (method string, resolved string, matched bool) {
	cnameTarget := strings.ToLower(strings.TrimSuffix(strings.TrimSpace(rawCnameTarget), "."))
	if cnameTarget == "" || normalizedDomain == "" {
		return "", "", false
	}
	if resolver == nil {
		resolver = NewDefaultSubsiteDNSResolver()
	}

	var targetCanonicals []string
	targetPrimaryChecked := false
	targetFallbackChecked := false
	addTargetCanonical := func(raw string) {
		c := strings.ToLower(strings.TrimSuffix(strings.TrimSpace(raw), "."))
		if c == "" || c == cnameTarget {
			return
		}
		for _, existing := range targetCanonicals {
			if existing == c {
				return
			}
		}
		targetCanonicals = append(targetCanonicals, c)
	}
	matchCNAME := func(candidate string, allowFallbackTarget bool) bool {
		if candidate == "" || candidate == normalizedDomain {
			return false
		}
		if candidate == cnameTarget {
			return true
		}
		if !targetPrimaryChecked {
			targetPrimaryChecked = true
			tCtx, tCancel := context.WithTimeout(ctx, subsiteDNSLookupTimeout)
			targetRaw, targetErr := resolver.LookupCNAME(tCtx, ensureAbsoluteDNSName(cnameTarget))
			tCancel()
			if targetErr == nil {
				addTargetCanonical(targetRaw)
			}
		}
		if len(targetCanonicals) == 0 && allowFallbackTarget && !targetFallbackChecked {
			targetFallbackChecked = true
			if fallback, ok := resolver.(subsiteFallbackDNSResolver); ok {
				fbCtx, fbCancel := context.WithTimeout(ctx, subsiteDNSLookupTimeout)
				fbTargets, fbErr := fallback.LookupCNAMEFallback(fbCtx, ensureAbsoluteDNSName(cnameTarget))
				fbCancel()
				if fbErr == nil {
					for _, rawTarget := range fbTargets {
						addTargetCanonical(rawTarget)
					}
				}
			}
		}
		for _, tc := range targetCanonicals {
			if candidate == tc {
				return true
			}
		}
		return false
	}

	lookupCtx, cancel := context.WithTimeout(ctx, subsiteDNSLookupTimeout)
	rawCname, lookupErr := resolver.LookupCNAME(lookupCtx, ensureAbsoluteDNSName(normalizedDomain))
	cancel()
	resolvedCname := strings.ToLower(strings.TrimSuffix(strings.TrimSpace(rawCname), "."))
	if lookupErr == nil && matchCNAME(resolvedCname, false) {
		return "cname", resolvedCname, true
	}

	if fallback, ok := resolver.(subsiteFallbackDNSResolver); ok {
		if fbCnames, fbErr := fallback.LookupCNAMEFallback(ctx, ensureAbsoluteDNSName(normalizedDomain)); fbErr == nil {
			for _, raw := range fbCnames {
				cand := strings.ToLower(strings.TrimSuffix(strings.TrimSpace(raw), "."))
				if cand == "" || cand == normalizedDomain {
					continue
				}
				if resolvedCname == "" || resolvedCname == normalizedDomain {
					resolvedCname = cand
				}
				if matchCNAME(cand, true) {
					return "cname", cand, true
				}
			}
		}
	}

	if resolvedCname == normalizedDomain {
		resolvedCname = ""
	}
	return "", resolvedCname, false
}

func trimSubsiteTXTQuotes(s string) string {
	s = strings.TrimSpace(s)
	for len(s) >= 2 {
		first, last := s[0], s[len(s)-1]
		if (first == '"' && last == '"') || (first == '\'' && last == '\'') || (first == '`' && last == '`') {
			s = strings.TrimSpace(s[1 : len(s)-1])
			continue
		}
		break
	}
	return s
}

func matchSubsiteVerifyTXTToken(rawCandidate, token string) bool {
	val := trimSubsiteTXTQuotes(rawCandidate)
	if val == "" {
		return false
	}
	if val == token {
		return true
	}
	for _, prefix := range []string{"ohlao-verify=", "kedaya-verify="} {
		if len(val) > len(prefix) && strings.EqualFold(val[:len(prefix)], prefix) {
			return trimSubsiteTXTQuotes(val[len(prefix):]) == token
		}
	}
	return false
}

func matchSubsiteVerifyTXTRecord(record, token string) bool {
	trimmed := trimSubsiteTXTQuotes(record)
	if matchSubsiteVerifyTXTToken(trimmed, token) {
		return true
	}
	parts := strings.FieldsFunc(trimmed, func(r rune) bool {
		switch r {
		case ' ', '\t', '\r', '\n', ';', ',':
			return true
		default:
			return false
		}
	})
	for _, part := range parts {
		if matchSubsiteVerifyTXTToken(part, token) {
			return true
		}
	}
	return false
}

func recordsContainSubsiteVerifyToken(records []string, token string) bool {
	for _, rec := range records {
		if matchSubsiteVerifyTXTRecord(rec, token) {
			return true
		}
	}
	return false
}

// VerifySubsiteDomainDNS verifies CNAME/A-record routing to expectedCnameTarget (TXT-free primary)
// or falls back to _ohlao-verify.<domain> TXT verification.
//
// 仅保留给 TLS ask（Caddy 按需签证书）使用：调用方必须先确认域名已具备 DNSVerifiedAt。
// 已上线的分站域名不要求补 TXT，证书续签沿用该“CNAME 或 TXT”的旧语义以免现有分站掉线。
// 新域名的归属验证必须走 VerifySubsiteDomainOwnership（TXT 必选 + 路由指向）。
func VerifySubsiteDomainDNS(
	ctx context.Context,
	resolver SubsiteDNSResolver,
	domain string,
	expectedToken string,
	expectedCnameTarget string,
) (method string, verified bool, err error) {
	normalizedDomain, normErr := NormalizeSubsiteDomain(domain)
	if normErr != nil {
		return "", false, normErr
	}
	if resolver == nil {
		resolver = NewDefaultSubsiteDNSResolver()
	}

	if cnameTarget := strings.ToLower(strings.TrimSuffix(strings.TrimSpace(expectedCnameTarget), ".")); cnameTarget != "" {
		if m, _, ok := matchSubsiteDomainRoutingTarget(ctx, resolver, normalizedDomain, cnameTarget); ok {
			return m, true, nil
		}
	}

	token := strings.TrimSpace(expectedToken)
	if token == "" {
		return "", false, nil
	}

	lookupCtx, cancel := context.WithTimeout(ctx, subsiteDNSLookupTimeout)
	defer cancel()

	txtHost := ensureAbsoluteDNSName(SubsiteDNSVerifyTXTPrefix + normalizedDomain)
	records, txtErr := resolver.LookupTXT(lookupCtx, txtHost)
	if txtErr == nil && recordsContainSubsiteVerifyToken(records, token) {
		return "txt", true, nil
	}

	if fallback, ok := resolver.(subsiteFallbackDNSResolver); ok {
		if fbRecords, fbErr := fallback.LookupTXTFallback(ctx, txtHost); fbErr == nil {
			if recordsContainSubsiteVerifyToken(fbRecords, token) {
				return "txt", true, nil
			}
			return "", false, nil
		}
	}

	if txtErr != nil {
		return "", false, txtErr
	}
	return "", false, nil
}

// SubsiteDomainOwnershipResult 描述一次分站自定义域名归属验证的完整结果。
// 归属由 TXT 记录证明（必选），流量接入由 CNAME 或 A/AAAA 记录证明（必选，未配置 CNAME 目标时跳过）。
type SubsiteDomainOwnershipResult struct {
	Verified       bool   `json:"verified"`
	Method         string `json:"method"`
	TXTVerified    bool   `json:"txt_verified"`
	TXTHost        string `json:"txt_host"`
	TXTValue       string `json:"txt_value"`
	RoutingMatched bool   `json:"routing_matched"`
	RoutingMethod  string `json:"routing_method"`
	ResolvedTarget string `json:"resolved_target,omitempty"`
	CnameTarget    string `json:"cname_target,omitempty"`
}

// SubsiteDomainTXTHost 返回域名归属验证所需的 TXT 主机记录（不含末尾点）。
func SubsiteDomainTXTHost(normalizedDomain string) string {
	return SubsiteDNSVerifyTXTPrefix + normalizedDomain
}

// SubsiteDomainTXTValue 返回推荐填写的 TXT 记录值。
func SubsiteDomainTXTValue(token string) string {
	token = strings.TrimSpace(token)
	if token == "" {
		return ""
	}
	return "ohlao-verify=" + token
}

func lookupSubsiteVerifyTXT(ctx context.Context, resolver SubsiteDNSResolver, normalizedDomain, token string) (bool, error) {
	txtHost := ensureAbsoluteDNSName(SubsiteDomainTXTHost(normalizedDomain))
	lookupCtx, cancel := context.WithTimeout(ctx, subsiteDNSLookupTimeout)
	records, txtErr := resolver.LookupTXT(lookupCtx, txtHost)
	cancel()
	if txtErr == nil && recordsContainSubsiteVerifyToken(records, token) {
		return true, nil
	}
	if fallback, ok := resolver.(subsiteFallbackDNSResolver); ok && fallback != nil {
		fbRecords, fbErr := fallback.LookupTXTFallback(ctx, txtHost)
		if fbErr == nil {
			return recordsContainSubsiteVerifyToken(fbRecords, token), nil
		}
		if txtErr == nil {
			txtErr = fbErr
		}
	}
	return false, txtErr
}

// VerifySubsiteDomainOwnership 执行新域名的强制归属验证：
//  1. 必须在 _ohlao-verify.<domain> 配置包含验证令牌的 TXT 记录（证明归属）；
//  2. 必须将域名 CNAME 指向平台目标，或 A/AAAA 全部落在目标解析出的公网 IP 集合内（证明接入）。
//
// 由于 TXT 已证明归属，根域名可以使用 A 记录（或 CNAME 拉平）接入，不再存在“裸 A 记录抢绑”的风险。
// CNAME 目标未配置时跳过路由检查（仅开发/测试环境）。DNS 查询失败一律按未验证处理，错误原样返回供日志使用。
func VerifySubsiteDomainOwnership(
	ctx context.Context,
	resolver SubsiteDNSResolver,
	domain string,
	expectedToken string,
	expectedCnameTarget string,
) (SubsiteDomainOwnershipResult, error) {
	var res SubsiteDomainOwnershipResult
	normalizedDomain, normErr := NormalizeSubsiteDomain(domain)
	if normErr != nil {
		return res, normErr
	}
	if resolver == nil {
		resolver = NewDefaultSubsiteDNSResolver()
	}
	token := strings.TrimSpace(expectedToken)
	cnameTarget := strings.ToLower(strings.TrimSuffix(strings.TrimSpace(expectedCnameTarget), "."))
	res.TXTHost = SubsiteDomainTXTHost(normalizedDomain)
	res.TXTValue = SubsiteDomainTXTValue(token)
	res.CnameTarget = cnameTarget

	var firstErr error
	if token != "" {
		ok, err := lookupSubsiteVerifyTXT(ctx, resolver, normalizedDomain, token)
		res.TXTVerified = ok
		if err != nil && !ok {
			firstErr = err
		}
	}

	if cnameTarget == "" {
		res.RoutingMatched = true
		res.RoutingMethod = "skipped"
	} else {
		method, resolved, matched := matchSubsiteDomainRoutingTarget(ctx, resolver, normalizedDomain, cnameTarget)
		res.ResolvedTarget = resolved
		if matched {
			res.RoutingMatched = true
			res.RoutingMethod = method
		} else {
			domainIPs := lookupSubsitePublicIPSet(ctx, resolver, normalizedDomain)
			targetIPs := lookupSubsitePublicIPSet(ctx, resolver, cnameTarget)
			if ipSetIsNonEmptySubset(domainIPs, targetIPs) {
				res.RoutingMatched = true
				res.RoutingMethod = "a"
			}
		}
	}

	res.Verified = res.TXTVerified && res.RoutingMatched
	if res.Verified {
		if res.RoutingMethod == "skipped" {
			res.Method = "txt"
		} else {
			res.Method = "txt+" + res.RoutingMethod
		}
	}
	return res, firstErr
}
