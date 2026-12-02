package service

import (
	"context"
	"encoding/json"
	"log/slog"
	"os"
	"sort"
	"strconv"
	"strings"
	"sync"
	"time"
)

const (
	// SettingKeySMTPRelays 存储 JSON 格式的备用 SMTP 节点数组。
	SettingKeySMTPRelays = "smtp_relays"

	smtpPrimaryRelayID     = "primary"
	defaultSMTPRelayCD     = 60 * time.Second
	defaultSMTPRelayPort   = 587
	envSMTPRelaysJSON      = "OHLAO_SMTP_RELAYS_JSON"
	defaultSMTPRelayPrior  = 10
)

// SMTPRelayNode 描述一个备用 SMTP 节点（JSON 可配于 SettingKeySMTPRelays 或 OHLAO_SMTP_RELAYS_JSON）。
type SMTPRelayNode struct {
	ID       string `json:"id"`
	Enabled  bool   `json:"enabled"`
	Priority int    `json:"priority"`
	Host     string `json:"host"`
	Port     int    `json:"port"`
	Username string `json:"username"`
	Password string `json:"password"`
	From     string `json:"from"`
	FromName string `json:"from_name"`
	UseTLS   bool   `json:"use_tls"`
}

type smtpRelayCandidate struct {
	id       string
	priority int
	inCool   bool
	cfg      *SMTPConfig
}

// SMTPRelayPool 维护多个 SMTP 节点的进程内短时故障冷却与优先级排序。
type SMTPRelayPool struct {
	mu            sync.Mutex
	nowFunc       func() time.Time
	cooldownDur   time.Duration
	cooldownUntil map[string]time.Time
}

// NewSMTPRelayPool 创建多节点 SMTP 故障转移池。
func NewSMTPRelayPool() *SMTPRelayPool {
	return &SMTPRelayPool{
		nowFunc:       time.Now,
		cooldownDur:   defaultSMTPRelayCD,
		cooldownUntil: make(map[string]time.Time),
	}
}

func (p *SMTPRelayPool) isCooling(nodeID string, now time.Time) bool {
	if p == nil || nodeID == "" {
		return false
	}
	until, ok := p.cooldownUntil[nodeID]
	return ok && now.Before(until)
}

// MarkFailed 标记某 SMTP 节点发送失败并进入冷却窗口（60s）。
func (p *SMTPRelayPool) MarkFailed(nodeID string) {
	if p == nil || nodeID == "" {
		return
	}
	p.mu.Lock()
	p.cooldownUntil[nodeID] = p.nowFunc().Add(p.cooldownDur)
	p.mu.Unlock()
}

// MarkSucceeded 在某 SMTP 节点发送成功后清除其失败冷却状态。
func (p *SMTPRelayPool) MarkSucceeded(nodeID string) {
	if p == nil || nodeID == "" {
		return
	}
	p.mu.Lock()
	delete(p.cooldownUntil, nodeID)
	p.mu.Unlock()
}

// SelectCandidates 按「健康节点优先 + 优先级升序」排列候选 SMTP 节点；
// 冷却期内的节点降为末尾兜底，绝不因全部节点短暂报错而彻底放弃尝试。
func (p *SMTPRelayPool) SelectCandidates(primary *SMTPConfig, extras []SMTPRelayNode) []smtpRelayCandidate {
	now := time.Now()
	if p != nil && p.nowFunc != nil {
		now = p.nowFunc()
	}

	var candidates []smtpRelayCandidate
	if p != nil {
		p.mu.Lock()
	}
	if primary != nil && strings.TrimSpace(primary.Host) != "" {
		candidates = append(candidates, smtpRelayCandidate{
			id:       smtpPrimaryRelayID,
			priority: 0,
			inCool:   p.isCooling(smtpPrimaryRelayID, now),
			cfg:      primary,
		})
	}
	for i, node := range extras {
		host := strings.TrimSpace(node.Host)
		if !node.Enabled || host == "" {
			continue
		}
		nodeID := strings.TrimSpace(node.ID)
		if nodeID == "" {
			nodeID = "relay-" + strconv.Itoa(i+1)
		}
		port := node.Port
		if port <= 0 {
			port = defaultSMTPRelayPort
		}
		priority := node.Priority
		if priority <= 0 {
			priority = defaultSMTPRelayPrior + i
		}
		cfg := &SMTPConfig{
			Host:     host,
			Port:     port,
			Username: strings.TrimSpace(node.Username),
			Password: strings.TrimSpace(node.Password),
			From:     strings.TrimSpace(node.From),
			FromName: strings.TrimSpace(node.FromName),
			UseTLS:   node.UseTLS,
		}
		if cfg.From == "" && primary != nil {
			cfg.From = primary.From
		}
		if cfg.FromName == "" && primary != nil {
			cfg.FromName = primary.FromName
		}
		candidates = append(candidates, smtpRelayCandidate{
			id:       nodeID,
			priority: priority,
			inCool:   p.isCooling(nodeID, now),
			cfg:      cfg,
		})
	}
	if p != nil {
		p.mu.Unlock()
	}

	sort.SliceStable(candidates, func(i, j int) bool {
		if candidates[i].inCool != candidates[j].inCool {
			return !candidates[i].inCool
		}
		return candidates[i].priority < candidates[j].priority
	})
	return candidates
}

func parseSMTPRelaysJSON(raw string) []SMTPRelayNode {
	trimmed := strings.TrimSpace(raw)
	if trimmed == "" {
		return nil
	}
	var nodes []SMTPRelayNode
	if err := json.Unmarshal([]byte(trimmed), &nodes); err != nil {
		slog.Warn("smtp_relays_json_invalid", "error", err)
		return nil
	}
	return nodes
}

func (s *EmailService) loadExtraSMTPRelays(ctx context.Context) []SMTPRelayNode {
	if s != nil && s.settingRepo != nil {
		if raw, err := s.settingRepo.GetValue(ctx, SettingKeySMTPRelays); err == nil && strings.TrimSpace(raw) != "" {
			if parsed := parseSMTPRelaysJSON(raw); len(parsed) > 0 {
				return parsed
			}
		}
	}
	return parseSMTPRelaysJSON(os.Getenv(envSMTPRelaysJSON))
}
