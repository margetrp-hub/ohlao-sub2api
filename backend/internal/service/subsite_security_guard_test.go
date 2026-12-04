package service

import (
	"context"
	"testing"

	"github.com/Wei-Shaw/sub2api/internal/config"
	"github.com/stretchr/testify/require"
)

// 未上架/不可分销/分站停用的分组，分站用户必须按主站零售倍率结算且不产生站长分润。
func TestSubsiteDisabledGroupFallsBackToRetailWithoutCommission(t *testing.T) {
	ctx := context.Background()
	base := SubsiteBillingResolution{
		SubsiteID: 7, OwnerUserID: 70, SubsiteStatus: SubsiteStatusActive,
		MaxMarkupRatio: 3.0, Distributable: true, GroupEnabled: true,
		PlatformBaseRate: 0.5, SubsiteRate: 0.5, EffectiveRate: 0.5,
	}
	cases := map[string]func(r *SubsiteBillingResolution){
		"group not enabled by owner": func(r *SubsiteBillingResolution) { r.GroupEnabled = false },
		"group not distributable":    func(r *SubsiteBillingResolution) { r.Distributable = false },
		"subsite suspended":          func(r *SubsiteBillingResolution) { r.SubsiteStatus = SubsiteStatusSuspended },
	}
	for name, mutate := range cases {
		t.Run(name, func(t *testing.T) {
			res := base
			mutate(&res)
			repo := &stubM2SubsiteRepo{
				userSubsite: map[int64]int64{7: 7},
				pricing:     map[string]*SubsiteBillingResolution{subsiteRateKey(7, 7, 1): &res},
			}
			svc := NewSubsiteService(repo, nil, &config.Config{}, nil)

			rate, _, isSub := svc.ResolveUserEffectiveGroupRate(ctx, 7, 1, 1.2)
			require.True(t, isSub)
			require.Equal(t, 1.2, rate, "must bill at retail group rate")
			// 第二次命中缓存也必须保持零售价
			rate, _, _ = svc.ResolveUserEffectiveGroupRate(ctx, 7, 1, 1.2)
			require.Equal(t, 1.2, rate)

			svc.RecordUsageCommission(ctx, SubsiteUsageCommissionInput{RequestID: "r-" + name, UserID: 7, GroupID: 1, BilledAmount: 1})
			require.Zero(t, repo.commissionCalls, "no owner commission for non-enabled group")
		})
	}
}

func TestSubsiteReservedDomainCoversPlatformApex(t *testing.T) {
	ctx := context.Background()
	cfg := &config.Config{}
	cfg.Subsite.CnameTarget = "cname.platform.example"
	svc := NewSubsiteService(&stubM2SubsiteRepo{}, nil, cfg, nil)
	for _, d := range []string{"platform.example", "api.platform.example", "fast.platform.example", "cn.platform.example", "cname.platform.example"} {
		require.True(t, svc.isReservedDomain(ctx, d), d)
	}
	require.False(t, svc.isReservedDomain(ctx, "partner.example.com"))
}
