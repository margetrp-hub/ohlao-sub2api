//go:build unit

package service

import (
	"context"
	"errors"
	"testing"

	"github.com/Wei-Shaw/sub2api/internal/config"
	"github.com/stretchr/testify/require"
)

func TestWorkspaceSettingsDefaultsAndFreshRead(t *testing.T) {
	repo := &settingPublicRepoStub{values: map[string]string{}}
	svc := NewSettingService(repo, &config.Config{})
	settings, err := svc.GetWorkspaceSettings(context.Background())
	require.NoError(t, err)
	require.True(t, settings.OpsMonitoringEnabled)
	require.True(t, settings.OpsRealtimeMonitoringEnabled)
	require.Equal(t, "auto", settings.OpsQueryModeDefault)
	require.False(t, settings.PaymentEnabled)
	require.False(t, settings.AccountQuotaNotifyEnabled)

	repo.values[SettingKeyOpsMonitoringEnabled] = "off"
	repo.values[SettingKeyOpsRealtimeMonitoringEnabled] = "false"
	repo.values[SettingKeyOpsQueryModeDefault] = "raw"
	repo.values[SettingPaymentEnabled] = "true"
	repo.values[SettingKeyAccountQuotaNotifyEnabled] = "true"
	repo.values[SettingKeyCustomMenuItems] = `[{"id":"ops","label":"OPS","visibility":"admin"}]`
	settings, err = svc.GetWorkspaceSettings(context.Background())
	require.NoError(t, err)
	require.False(t, settings.OpsMonitoringEnabled)
	require.False(t, settings.OpsRealtimeMonitoringEnabled)
	require.Equal(t, "raw", settings.OpsQueryModeDefault)
	require.True(t, settings.PaymentEnabled)
	require.True(t, settings.AccountQuotaNotifyEnabled)
	require.Equal(t, repo.values[SettingKeyCustomMenuItems], settings.CustomMenuItems)

	repo.err = errors.New("database unavailable")
	_, err = svc.GetWorkspaceSettings(context.Background())
	require.ErrorContains(t, err, "database unavailable")
	repo.err = nil
	_, err = svc.GetWorkspaceSettings(context.Background())
	require.NoError(t, err)
}
