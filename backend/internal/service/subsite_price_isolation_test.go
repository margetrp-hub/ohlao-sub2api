package service

import (
	"context"
	"errors"
	"testing"

	"github.com/Wei-Shaw/sub2api/internal/config"
	"github.com/Wei-Shaw/sub2api/internal/pkg/pagination"
	"github.com/stretchr/testify/require"
)

type subsitePriceIsolationRepo struct {
	SubsiteRepository
	userSubsite map[int64]int64
	viewsByUser map[int64]map[int64]SubsiteGroupConfigView
	pricing     map[string]*SubsiteBillingResolution
	listErr     error
}

func (r *subsitePriceIsolationRepo) GetUserSubsiteID(_ context.Context, userID int64) (*int64, error) {
	if sid, ok := r.userSubsite[userID]; ok && sid > 0 {
		v := sid
		return &v, nil
	}
	return nil, nil
}

func (r *subsitePriceIsolationRepo) ListEffectiveSubsiteRatesForUser(_ context.Context, _ int64, userID int64) (map[int64]SubsiteGroupConfigView, error) {
	if r.listErr != nil {
		return nil, r.listErr
	}
	return r.viewsByUser[userID], nil
}

func (r *subsitePriceIsolationRepo) ResolveSubsiteGroupPricing(_ context.Context, subsiteID, userID, groupID int64) (*SubsiteBillingResolution, error) {
	if r.pricing == nil {
		return nil, nil
	}
	res := r.pricing[subsiteRateKey(subsiteID, userID, groupID)]
	if res == nil {
		return nil, nil
	}
	cp := *res
	return &cp, nil
}

type priceIsolationAPIKeyRepo struct {
	APIKeyRepository
	keys []APIKey
}

func (r *priceIsolationAPIKeyRepo) ListByUserID(_ context.Context, _ int64, params pagination.PaginationParams, _ APIKeyListFilters) ([]APIKey, *pagination.PaginationResult, error) {
	out := make([]APIKey, len(r.keys))
	copy(out, r.keys)
	return out, &pagination.PaginationResult{Total: int64(len(out)), Page: params.Page, PageSize: params.PageSize, Pages: 1}, nil
}

type priceIsolationUserRepo struct {
	UserRepository
	users map[int64]*User
}

func (r *priceIsolationUserRepo) GetByID(_ context.Context, id int64) (*User, error) {
	return r.users[id], nil
}

type priceIsolationGroupRepo struct {
	GroupRepository
	groups []Group
}

func (r *priceIsolationGroupRepo) ListActive(_ context.Context) ([]Group, error) {
	return append([]Group(nil), r.groups...), nil
}

func (r *priceIsolationGroupRepo) GetByIDLite(_ context.Context, id int64) (*Group, error) {
	for i := range r.groups {
		if r.groups[i].ID == id {
			cp := r.groups[i]
			return &cp, nil
		}
	}
	return nil, ErrGroupNotFound
}

type priceIsolationUserSubRepo struct {
	UserSubscriptionRepository
}

func (r *priceIsolationUserSubRepo) ListActiveByUserID(_ context.Context, _ int64) ([]UserSubscription, error) {
	return nil, nil
}

type priceIsolationUserGroupRateRepo struct {
	UserGroupRateRepository
	rates map[int64]map[int64]float64
}

func (r *priceIsolationUserGroupRateRepo) GetByUserID(_ context.Context, userID int64) (map[int64]float64, error) {
	return r.rates[userID], nil
}

func TestSubsitePriceIsolation_HidesMainSiteBaseRateAcrossUserAPIs(t *testing.T) {
	ctx := context.Background()
	vipRate := 0.05
	sameAsSubsite := 0.06

	subRepo := &subsitePriceIsolationRepo{
		userSubsite: map[int64]int64{
			2001: 2, // 分站普通用户
			2002: 2, // 分站 VIP 用户
		},
		viewsByUser: map[int64]map[int64]SubsiteGroupConfigView{
			2001: {
				109: {
					GroupID:                 109,
					GroupName:               "ChatGPT 特价",
					Platform:                PlatformOpenAI,
					PlatformBaseRate:        0.045,
					Enabled:                 true,
					DisplayName:             "分站特价专线",
					Description:             "分站自定义描述",
					HasCustomDisplayName:    true,
					HasCustomDescription:    true,
					RateMultiplier:          0.06,
					EffectiveRateMultiplier: 0.06,
				},
				111: {
					GroupID:                 111,
					GroupName:               "已下架渠道",
					Platform:                PlatformOpenAI,
					PlatformBaseRate:        0.045,
					Enabled:                 false,
					DisplayName:             "历史分站名",
					HasCustomDisplayName:    true,
					RateMultiplier:          0.09,
					EffectiveRateMultiplier: 0.09,
				},
			},
			2002: {
				109: {
					GroupID:                 109,
					GroupName:               "ChatGPT 特价",
					Platform:                PlatformOpenAI,
					PlatformBaseRate:        0.045,
					Enabled:                 true,
					DisplayName:             "分站特价专线",
					HasCustomDisplayName:    true,
					RateMultiplier:          0.06,
					UserRateMultiplier:      &vipRate,
					EffectiveRateMultiplier: 0.05,
				},
				112: {
					GroupID:                 112,
					GroupName:               "同价测试组",
					Platform:                PlatformAnthropic,
					PlatformBaseRate:        0.045,
					Enabled:                 true,
					DisplayName:             "同价测试组",
					RateMultiplier:          0.06,
					UserRateMultiplier:      &sameAsSubsite,
					EffectiveRateMultiplier: 0.06,
				},
			},
		},
	}

	subSvc := NewSubsiteService(subRepo, nil, &config.Config{}, nil)

	mainGroup109 := &Group{
		ID:             109,
		Name:           "ChatGPT 特价",
		Description:    "主站原描述",
		Platform:       PlatformOpenAI,
		Status:         StatusActive,
		RateMultiplier: 0.045,
		I18n: GroupI18n{
			"zh": {Name: "主站中文原名", Description: "主站中文描述"},
		},
	}
	mainGroup111 := &Group{
		ID:             111,
		Name:           "已下架渠道",
		Platform:       PlatformOpenAI,
		Status:         StatusActive,
		RateMultiplier: 0.045,
	}
	mainGroup112 := &Group{
		ID:             112,
		Name:           "同价测试组",
		Platform:       PlatformAnthropic,
		Status:         StatusActive,
		RateMultiplier: 0.045,
	}

	gid109 := int64(109)
	gid111 := int64(111)
	apiKeySvc := &APIKeyService{
		apiKeyRepo: &priceIsolationAPIKeyRepo{
			keys: []APIKey{
				{ID: 1, UserID: 2001, Name: "normal-key", GroupID: &gid109, Group: mainGroup109},
				{ID: 2, UserID: 2001, Name: "delisted-key", GroupID: &gid111, Group: mainGroup111},
			},
		},
		userRepo: &priceIsolationUserRepo{
			users: map[int64]*User{
				2001: {ID: 2001, Status: StatusActive},
				2002: {ID: 2002, Status: StatusActive},
				3001: {ID: 3001, Status: StatusActive}, // 主站普通用户
			},
		},
		groupRepo: &priceIsolationGroupRepo{
			groups: []Group{*mainGroup109, *mainGroup111, *mainGroup112},
		},
		userSubRepo: &priceIsolationUserSubRepo{},
		userGroupRateRepo: &priceIsolationUserGroupRateRepo{
			rates: map[int64]map[int64]float64{
				3001: {109: 0.03},
			},
		},
		subsiteService: subSvc,
	}

	t.Run("ordinary subsite user never sees main-site 0.045 base rate or strikethrough", func(t *testing.T) {
		groups, err := apiKeySvc.GetAvailableGroups(ctx, 2001)
		require.NoError(t, err)
		require.Len(t, groups, 1)
		require.Equal(t, int64(109), groups[0].ID)
		require.InDelta(t, 0.06, groups[0].RateMultiplier, 1e-9)
		require.Equal(t, "分站特价专线", groups[0].Name)
		require.Equal(t, "分站自定义描述", groups[0].Description)
		locName, locDesc := groups[0].I18n.Localize("zh-CN", groups[0].Name, groups[0].Description)
		require.Equal(t, "分站特价专线", locName)
		require.Equal(t, "分站自定义描述", locDesc)

		rates, err := apiKeySvc.GetUserGroupRates(ctx, 2001)
		require.NoError(t, err)
		require.Empty(t, rates, "ordinary subsite user should not receive custom rate overrides")

		keys, _, err := apiKeySvc.List(ctx, 2001, pagination.PaginationParams{Page: 1, PageSize: 20}, APIKeyListFilters{})
		require.NoError(t, err)
		require.Len(t, keys, 2)
		require.InDelta(t, 0.06, keys[0].Group.RateMultiplier, 1e-9)
		require.Equal(t, "分站特价专线", keys[0].Group.Name)
		// 已下架旧 Key 也必须保留分站售价 0.09，不得回落主站底价 0.045
		require.InDelta(t, 0.09, keys[1].Group.RateMultiplier, 1e-9)
		require.Equal(t, "历史分站名", keys[1].Group.Name)
		// 严禁污染原始共享 Group 对象
		require.InDelta(t, 0.045, mainGroup109.RateMultiplier, 1e-9)
		require.Equal(t, "ChatGPT 特价", mainGroup109.Name)

		// 用量日志内嵌 Group 与 APIKey.Group 同样覆写为分站售价
		logs := []UsageLog{
			{ID: 99, UserID: 2001, Group: mainGroup109, APIKey: &APIKey{ID: 1, Group: mainGroup109}},
		}
		require.NoError(t, apiKeySvc.EnrichUsageLogsForUser(ctx, 2001, logs))
		require.InDelta(t, 0.06, logs[0].Group.RateMultiplier, 1e-9)
		require.InDelta(t, 0.06, logs[0].APIKey.Group.RateMultiplier, 1e-9)
		require.InDelta(t, 0.045, mainGroup109.RateMultiplier, 1e-9)
	})

	t.Run("VIP subsite user compares against subsite rate 0.06 rather than main-site 0.045", func(t *testing.T) {
		groups, err := apiKeySvc.GetAvailableGroups(ctx, 2002)
		require.NoError(t, err)
		require.Len(t, groups, 2)
		byID := map[int64]Group{}
		for _, g := range groups {
			byID[g.ID] = g
		}
		require.InDelta(t, 0.06, byID[109].RateMultiplier, 1e-9)

		// /groups/rates 仅返回真正与分站售价不同的 VIP 专属倍率 109->0.05；同价 112 不返回
		customRates, err := apiKeySvc.GetUserGroupRates(ctx, 2002)
		require.NoError(t, err)
		require.Equal(t, map[int64]float64{109: 0.05}, customRates)

		// 后端计费/fallback 使用的 GetEffectiveGroupRatesForUser 仍返回所有已上架分组的最终生效倍率
		effRates, isSub, err := subSvc.GetEffectiveGroupRatesForUser(ctx, 2002)
		require.NoError(t, err)
		require.True(t, isSub)
		require.InDelta(t, 0.05, effRates[109], 1e-9)
		require.InDelta(t, 0.06, effRates[112], 1e-9)
	})

	t.Run("main-site user keeps standard behavior", func(t *testing.T) {
		groups, err := apiKeySvc.GetAvailableGroups(ctx, 3001)
		require.NoError(t, err)
		require.Len(t, groups, 3)
		require.InDelta(t, 0.045, groups[0].RateMultiplier, 1e-9)

		rates, err := apiKeySvc.GetUserGroupRates(ctx, 3001)
		require.NoError(t, err)
		require.Equal(t, map[int64]float64{109: 0.03}, rates)
	})

	t.Run("fail-closed when subsite lookup errors", func(t *testing.T) {
		subRepo.listErr = errors.New("db unavailable")
		defer func() { subRepo.listErr = nil }()

		_, err := apiKeySvc.GetAvailableGroups(ctx, 2001)
		require.Error(t, err)
		_, err = apiKeySvc.GetUserGroupRates(ctx, 2001)
		require.Error(t, err)
	})
}
