package service

import (
	"context"
	"errors"
	"sync"
	"testing"
	"time"

	"github.com/stretchr/testify/require"
)

type relaySettingRepoStub struct {
	SettingRepository
	values map[string]string
}

func (r *relaySettingRepoStub) GetValue(_ context.Context, key string) (string, error) {
	if v, ok := r.values[key]; ok {
		return v, nil
	}
	return "", ErrSettingNotFound
}

func (r *relaySettingRepoStub) GetMultiple(_ context.Context, keys []string) (map[string]string, error) {
	out := make(map[string]string, len(keys))
	for _, k := range keys {
		if v, ok := r.values[k]; ok {
			out[k] = v
		}
	}
	return out, nil
}

func TestEmailServiceSMTPRelayPoolFailoverCooldownAndRecovery(t *testing.T) {
	now := time.Date(2026, 12, 1, 10, 0, 0, 0, time.UTC)
	var nowMu sync.Mutex
	advance := func(d time.Duration) {
		nowMu.Lock()
		now = now.Add(d)
		nowMu.Unlock()
	}

	repo := &relaySettingRepoStub{
		values: map[string]string{
			SettingKeySMTPHost:     "primary.smtp.example.com",
			SettingKeySMTPPort:     "587",
			SettingKeySMTPFrom:     "noreply@example.com",
			SettingKeySMTPFromName: "OHLao",
			SettingKeySMTPRelays: `[
				{"id":"bak-disabled","enabled":false,"priority":1,"host":"disabled.smtp.example.com","port":587,"from":"noreply@example.com"},
				{"id":"bak-low","enabled":true,"priority":20,"host":"bak2.smtp.example.com","port":587,"from":"noreply@example.com"},
				{"id":"bak-high","enabled":true,"priority":5,"host":"bak1.smtp.example.com","port":465,"use_tls":true}
			]`,
		},
	}

	svc := NewEmailService(repo, nil)
	pool := NewSMTPRelayPool()
	pool.nowFunc = func() time.Time {
		nowMu.Lock()
		defer nowMu.Unlock()
		return now
	}
	svc.relayPool = pool
	svc.relayPoolOnce.Do(func() {})

	primaryFails := true
	var attemptHosts []string
	svc.sendWithConfigFunc = func(cfg *SMTPConfig, to, subject, body string) error {
		attemptHosts = append(attemptHosts, cfg.Host)
		if cfg.Host == "primary.smtp.example.com" && primaryFails {
			return errors.New("primary dial timeout")
		}
		return nil
	}

	// 1. 首次发送：primary 失败后透明故障转移至 bak1（跳过了 disabled 节点与低优先级 bak2）
	err := svc.SendEmail(context.Background(), "user@example.com", "Code", "123456")
	require.NoError(t, err)
	require.Equal(t, []string{"primary.smtp.example.com", "bak1.smtp.example.com"}, attemptHosts)

	// 2. primary 仍在 60s 冷却期内，第二次发送直接优先走健康的 bak1，不浪费连接超时
	attemptHosts = nil
	err = svc.SendEmail(context.Background(), "user@example.com", "Code", "654321")
	require.NoError(t, err)
	require.Equal(t, []string{"bak1.smtp.example.com"}, attemptHosts)

	// 3. 冷却过期且主节点恢复后，自动尝试并命中主节点
	advance(65 * time.Second)
	primaryFails = false
	attemptHosts = nil
	err = svc.SendEmail(context.Background(), "user@example.com", "Code", "999999")
	require.NoError(t, err)
	require.Equal(t, []string{"primary.smtp.example.com"}, attemptHosts)
}

func TestEmailServiceSMTPRelayEnvFallbackAndInvalidJSONSafe(t *testing.T) {
	// 1. 环境变量畸形 JSON 安全降级，不拖垮主节点
	t.Setenv(envSMTPRelaysJSON, "{bad-json")
	repo := &relaySettingRepoStub{
		values: map[string]string{
			SettingKeySMTPHost: "primary.smtp.example.com",
			SettingKeySMTPPort: "587",
			SettingKeySMTPFrom: "noreply@example.com",
		},
	}
	svc := NewEmailService(repo, nil)
	var called string
	svc.sendWithConfigFunc = func(cfg *SMTPConfig, _, _, _ string) error {
		called = cfg.Host
		return nil
	}
	require.NoError(t, svc.SendEmail(context.Background(), "u@example.com", "S", "B"))
	require.Equal(t, "primary.smtp.example.com", called)

	// 2. 无备用节点且主节点也未配置时保持 ErrEmailNotConfigured
	emptyRepo := &relaySettingRepoStub{values: map[string]string{}}
	svcEmpty := NewEmailService(emptyRepo, nil)
	err := svcEmpty.SendEmail(context.Background(), "u@example.com", "S", "B")
	require.ErrorIs(t, err, ErrEmailNotConfigured)

	// 3. 环境变量备用节点可在主节点缺失时独立投递
	t.Setenv(envSMTPRelaysJSON, `[{"id":"env-bak","enabled":true,"priority":1,"host":"envbak.smtp.example.com","port":587,"from":"bak@example.com"}]`)
	var envCalled string
	svcEmpty.sendWithConfigFunc = func(cfg *SMTPConfig, _, _, _ string) error {
		envCalled = cfg.Host
		return nil
	}
	require.NoError(t, svcEmpty.SendEmail(context.Background(), "u@example.com", "S", "B"))
	require.Equal(t, "envbak.smtp.example.com", envCalled)
}
