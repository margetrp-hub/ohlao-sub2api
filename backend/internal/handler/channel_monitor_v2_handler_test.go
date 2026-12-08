package handler

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/Wei-Shaw/sub2api/internal/server/middleware"
	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/require"
)

type channelMonitorV2GroupAuthorizerStub struct {
	groups       []service.Group
	publicGroups []service.Group
	err          error
	publicErr    error
	calls        []int64
	publicCalls  int
}

func (s *channelMonitorV2GroupAuthorizerStub) GetAvailableGroups(_ context.Context, userID int64) ([]service.Group, error) {
	s.calls = append(s.calls, userID)
	return s.groups, s.err
}

func (s *channelMonitorV2GroupAuthorizerStub) GetPublicGroups(_ context.Context) ([]service.Group, error) {
	s.publicCalls++
	return s.publicGroups, s.publicErr
}

func TestChannelMonitorV2QueryListSupportsRepeatedAndCommaValues(t *testing.T) {
	c, _ := gin.CreateTestContext(nil)
	c.Request = httptest.NewRequest("GET", "/?platform=openai,grok&platform=anthropic", nil)
	require.Equal(t, []string{"openai", "grok", "anthropic"}, queryList(c, "platform"))
}

func TestChannelMonitorV2GroupByQueryDefaultsAndRejectsInvalid(t *testing.T) {
	groupBy, err := service.ParseChannelMonitorV2GroupBy("")
	require.NoError(t, err)
	require.Equal(t, service.ChannelMonitorV2GroupByPlatformGroup, groupBy)
	_, err = service.ParseChannelMonitorV2GroupBy("invalid")
	require.Error(t, err)
}

func TestChannelMonitorV2MatrixHandlerRejectsInvalidGroupBy(t *testing.T) {
	gin.SetMode(gin.TestMode)
	recorder := httptest.NewRecorder()
	c, _ := gin.CreateTestContext(recorder)
	c.Request = httptest.NewRequest(http.MethodGet, "/channel-monitor-v2/matrix?group_by=invalid", nil)
	h := NewChannelMonitorV2Handler(service.NewChannelMonitorV2Service(nil), nil)
	h.Matrix(c)
	require.Equal(t, http.StatusBadRequest, recorder.Code)
}

func TestChannelMonitorV2ScopeFilterUsesAvailableGroupsForOrdinaryUser(t *testing.T) {
	recorder := httptest.NewRecorder()
	c, _ := gin.CreateTestContext(recorder)
	c.Request = httptest.NewRequest(http.MethodGet, "/channel-monitor-v2/snapshot", nil)
	c.Set(string(middleware.ContextKeyUser), middleware.AuthSubject{UserID: 42})
	authorizer := &channelMonitorV2GroupAuthorizerStub{groups: []service.Group{{ID: 3}, {ID: 7}}}
	h := &ChannelMonitorV2Handler{apiKeyService: authorizer}
	filter := service.ChannelMonitorV2Filter{GroupIDs: []int64{7, 9}}

	require.True(t, h.scopeFilter(c, &filter, false))
	require.True(t, filter.RestrictGroups)
	require.Equal(t, []int64{3, 7}, filter.AllowedGroupIDs)
	require.Equal(t, []int64{42}, authorizer.calls)
}

func TestChannelMonitorV2ScopeFilterPreservesEmptyOrdinaryUserScope(t *testing.T) {
	recorder := httptest.NewRecorder()
	c, _ := gin.CreateTestContext(recorder)
	c.Request = httptest.NewRequest(http.MethodGet, "/channel-monitor-v2/snapshot", nil)
	c.Set(string(middleware.ContextKeyUser), middleware.AuthSubject{UserID: 42})
	h := &ChannelMonitorV2Handler{apiKeyService: &channelMonitorV2GroupAuthorizerStub{}}
	filter := service.ChannelMonitorV2Filter{}

	require.True(t, h.scopeFilter(c, &filter, false))
	require.True(t, filter.RestrictGroups)
	require.Empty(t, filter.AllowedGroupIDs)
}

func TestChannelMonitorV2ScopeFilterLeavesAdminUnrestricted(t *testing.T) {
	authorizer := &channelMonitorV2GroupAuthorizerStub{}
	h := &ChannelMonitorV2Handler{apiKeyService: authorizer}
	filter := service.ChannelMonitorV2Filter{GroupIDs: []int64{9}}

	require.True(t, h.scopeFilter(nil, &filter, true))
	require.False(t, filter.RestrictGroups)
	require.Nil(t, filter.AllowedGroupIDs)
	require.Empty(t, authorizer.calls)
}

func TestChannelMonitorV2PublicGroupsAndScopeRestrictsToPublicGroups(t *testing.T) {
	gin.SetMode(gin.TestMode)
	authorizer := &channelMonitorV2GroupAuthorizerStub{
		publicGroups: []service.Group{
			{ID: 11, Name: "GPT Public", Platform: "openai", RateMultiplier: 0.065},
			{ID: 22, Name: "Claude Public", Platform: "anthropic", RateMultiplier: 0.8},
		},
	}
	h := &ChannelMonitorV2Handler{apiKeyService: authorizer}

	// 1. Verify scopePublicFilterWithNames restricts AllowedGroupIDs strictly to public groups.
	rec1 := httptest.NewRecorder()
	c1, _ := gin.CreateTestContext(rec1)
	c1.Request = httptest.NewRequest(http.MethodGet, "/api/v1/public/channel-monitor-v2/snapshot", nil)
	filter := service.ChannelMonitorV2Filter{GroupIDs: []int64{11, 999}}
	names, ok := h.scopePublicFilterWithNames(c1, &filter)
	require.True(t, ok)
	require.True(t, filter.RestrictGroups)
	require.Equal(t, []int64{11, 22}, filter.AllowedGroupIDs)
	require.Equal(t, map[int64]string{11: "GPT Public", 22: "Claude Public"}, names)

	// 2. Verify PublicGroups returns minimal sanitized DTO without requiring auth.
	rec2 := httptest.NewRecorder()
	c2, _ := gin.CreateTestContext(rec2)
	c2.Request = httptest.NewRequest(http.MethodGet, "/api/v1/public/channel-monitor-v2/groups", nil)
	h.PublicGroups(c2)
	require.Equal(t, http.StatusOK, rec2.Code)
	var envelope struct {
		Code int                     `json:"code"`
		Data []publicMonitorGroupDTO `json:"data"`
	}
	require.NoError(t, json.Unmarshal(rec2.Body.Bytes(), &envelope))
	require.Equal(t, 0, envelope.Code)
	require.Len(t, envelope.Data, 2)
	require.Equal(t, int64(11), envelope.Data[0].ID)
	require.InDelta(t, 0.065, envelope.Data[0].RateMultiplier, 1e-9)
	require.Equal(t, 2, authorizer.publicCalls)
}
