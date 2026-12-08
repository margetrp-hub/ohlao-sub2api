package handler

import (
	"context"
	"encoding/json"
	"net/http"
	"testing"

	"github.com/Wei-Shaw/sub2api/internal/config"
	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/stretchr/testify/require"
)

type handlerSubsiteIsolationRepo struct {
	service.SubsiteRepository
	userSubsite map[int64]int64
	pricing     map[int64]*service.SubsiteBillingResolution
}

func (r *handlerSubsiteIsolationRepo) GetUserSubsiteID(_ context.Context, userID int64) (*int64, error) {
	if sid, ok := r.userSubsite[userID]; ok && sid > 0 {
		v := sid
		return &v, nil
	}
	return nil, nil
}

func (r *handlerSubsiteIsolationRepo) ResolveSubsiteGroupPricing(_ context.Context, _, userID, _ int64) (*service.SubsiteBillingResolution, error) {
	res := r.pricing[userID]
	if res == nil {
		return nil, nil
	}
	cp := *res
	return &cp, nil
}

type billingGroupLiteRepo struct {
	service.GroupRepository
	group *service.Group
}

func (r *billingGroupLiteRepo) GetByIDLite(_ context.Context, _ int64) (*service.Group, error) {
	cp := *r.group
	return &cp, nil
}

func TestAvailableChannel_AppliesSubsiteGroupPresentation(t *testing.T) {
	visible := []userAvailableGroup{
		{
			ID:             109,
			Name:           "ChatGPT 特价",
			i18n:           service.GroupI18n{"zh": {Name: "主站中文名"}},
			Platform:       service.PlatformOpenAI,
			RateMultiplier: 0.045,
		},
	}
	userGroupMap := map[int64]service.Group{
		109: {
			ID:             109,
			Name:           "分站特价专线",
			I18n:           nil,
			Platform:       service.PlatformOpenAI,
			RateMultiplier: 0.06,
		},
	}

	applyUserAvailableGroupPresentation(visible, userGroupMap)
	localizeUserAvailableGroups(visible, "zh-CN")

	require.Equal(t, "分站特价专线", visible[0].Name)
	require.InDelta(t, 0.06, visible[0].RateMultiplier, 1e-9)
}

func TestModelPlaza_FilterAndEnrichSubsiteGroups(t *testing.T) {
	plazaGroups := []service.PlazaGroup{
		{
			ID:             109,
			Name:           "ChatGPT 特价",
			Description:    "主站描述",
			I18n:           service.GroupI18n{"zh": {Name: "主站中文名", Description: "主站中文描述"}},
			Platform:       service.PlatformOpenAI,
			RateMultiplier: 0.045,
		},
		{
			ID:             110,
			Name:           "主站未上架分组",
			Platform:       service.PlatformAnthropic,
			RateMultiplier: 0.2,
		},
	}
	subsiteViews := map[int64]service.SubsiteGroupConfigView{
		109: {
			GroupID:              109,
			GroupName:            "ChatGPT 特价",
			Enabled:              true,
			DisplayName:          "分站特价专线",
			Description:          "分站说明",
			HasCustomDisplayName: true,
			HasCustomDescription: true,
			RateMultiplier:       0.06,
		},
		110: {
			GroupID:        110,
			Enabled:        false,
			RateMultiplier: 0.3,
		},
	}

	filtered := filterAndEnrichSubsitePlazaGroups(plazaGroups, subsiteViews)
	require.Len(t, filtered, 1)
	require.Equal(t, int64(109), filtered[0].ID)

	// 普通分站用户无 userRates 覆盖：只输出分站售价 0.06，无 user_rate_multiplier
	ordinaryDTOs := toLocalizedModelPlazaGroups(filtered, map[int64]float64{}, "zh-CN")
	require.Len(t, ordinaryDTOs, 1)
	require.Equal(t, "分站特价专线", ordinaryDTOs[0].Name)
	require.Equal(t, "分站说明", ordinaryDTOs[0].Description)
	require.InDelta(t, 0.06, ordinaryDTOs[0].RateMultiplier, 1e-9)
	require.Nil(t, ordinaryDTOs[0].UserRateMultiplier)

	// 分站 VIP 用户有专属倍率 0.05：基准价仍为分站售价 0.06，绝不泄露主站底价 0.045
	vipDTOs := toLocalizedModelPlazaGroups(filtered, map[int64]float64{109: 0.05}, "zh-CN")
	require.Len(t, vipDTOs, 1)
	require.InDelta(t, 0.06, vipDTOs[0].RateMultiplier, 1e-9)
	require.NotNil(t, vipDTOs[0].UserRateMultiplier)
	require.InDelta(t, 0.05, *vipDTOs[0].UserRateMultiplier, 1e-9)
}

func TestGatewayHandlerKeyBillingInfo_SubsiteHidesMainSiteBaseRate(t *testing.T) {
	groupID := int64(109)
	subRepo := &handlerSubsiteIsolationRepo{
		userSubsite: map[int64]int64{
			2001: 2, // 普通分站用户
			2002: 2, // VIP 分站用户
		},
		pricing: map[int64]*service.SubsiteBillingResolution{
			2001: {
				SubsiteID:            2,
				SubsiteStatus:        service.SubsiteStatusActive,
				Distributable:        true,
				GroupEnabled:         true,
				PlatformBaseRate:     0.045,
				SubsiteRate:          0.06,
				EffectiveRate:        0.06,
				DisplayName:          "分站特价专线",
				Description:          "分站说明",
				HasCustomDisplayName: true,
				HasCustomDescription: true,
			},
			2002: {
				SubsiteID:        2,
				SubsiteStatus:    service.SubsiteStatusActive,
				Distributable:    true,
				GroupEnabled:     true,
				PlatformBaseRate: 0.045,
				SubsiteRate:      0.06,
				EffectiveRate:    0.05,
			},
		},
	}
	subSvc := service.NewSubsiteService(subRepo, nil, &config.Config{}, nil)

	oaiSvc := newKeyBillingOpenAIGatewayService(nil)
	oaiSvc.SetSubsiteService(subSvc)
	gwSvc := newKeyBillingGatewayService(nil)
	gwSvc.SetSubsiteService(subSvc)

	apiKeySvc := service.NewAPIKeyService(
		nil, nil,
		&billingGroupLiteRepo{
			group: &service.Group{
				ID:             groupID,
				Name:           "ChatGPT 特价",
				Description:    "主站说明",
				I18n:           service.GroupI18n{"zh": {Name: "主站中文名", Description: "主站中文说明"}},
				Platform:       service.PlatformOpenAI,
				RateMultiplier: 0.045,
			},
		},
		nil, nil, nil, nil,
	)
	apiKeySvc.SetSubsiteService(subSvc)

	h := &GatewayHandler{
		gatewayService:       gwSvc,
		openAIGatewayService: oaiSvc,
		apiKeyService:        apiKeySvc,
	}

	t.Run("ordinary subsite user sees subsite rate 0.06 with no user override", func(t *testing.T) {
		apiKey := &service.APIKey{
			UserID:  2001,
			GroupID: &groupID,
			Group:   &service.Group{ID: groupID, Platform: service.PlatformOpenAI, RateMultiplier: 0.045},
		}
		c, w := newKeyBillingContext(apiKey)
		c.Request.URL.RawQuery = "include=group"
		c.Request.Header.Set("Accept-Language", "zh-CN")

		h.KeyBillingInfo(c)

		require.Equal(t, http.StatusOK, w.Code)
		var got keyBillingInfoResponse
		require.NoError(t, json.Unmarshal(w.Body.Bytes(), &got))
		require.InDelta(t, 0.06, got.GroupRateMultiplier, 1e-9)
		require.Nil(t, got.UserRateMultiplier)
		require.InDelta(t, 0.06, got.ResolvedRateMultiplier, 1e-9)
		require.InDelta(t, 0.06, got.EffectiveRateMultiplier, 1e-9)
		require.NotNil(t, got.BillingGroupInfo)
		require.Equal(t, "分站特价专线", got.Name)
		require.Equal(t, "分站说明", got.Description)
	})

	t.Run("VIP subsite user sees subsite rate 0.06 as base and 0.05 as user override", func(t *testing.T) {
		apiKey := &service.APIKey{
			UserID:  2002,
			GroupID: &groupID,
			Group:   &service.Group{ID: groupID, Platform: service.PlatformOpenAI, RateMultiplier: 0.045},
		}
		c, w := newKeyBillingContext(apiKey)

		h.KeyBillingInfo(c)

		require.Equal(t, http.StatusOK, w.Code)
		var got keyBillingInfoResponse
		require.NoError(t, json.Unmarshal(w.Body.Bytes(), &got))
		require.InDelta(t, 0.06, got.GroupRateMultiplier, 1e-9)
		require.NotNil(t, got.UserRateMultiplier)
		require.InDelta(t, 0.05, *got.UserRateMultiplier, 1e-9)
		require.InDelta(t, 0.05, got.ResolvedRateMultiplier, 1e-9)
	})
}
