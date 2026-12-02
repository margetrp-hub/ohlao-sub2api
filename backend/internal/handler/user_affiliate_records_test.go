package handler

import (
	"context"
	"errors"
	"github.com/Wei-Shaw/sub2api/internal/server/middleware"
	"github.com/Wei-Shaw/sub2api/internal/service"
	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/require"
	"net/http/httptest"
	"testing"
)

type userRebatesRepo struct {
	service.AffiliateRepository
	owner int64
	err   error
}

func (r *userRebatesRepo) ListAffiliateRebatePage(_ context.Context, f service.AffiliateRecordFilter) (*service.AffiliateRebatePage, error) {
	r.owner = *f.InviterID
	return &service.AffiliateRebatePage{Items: []service.AffiliateRebateRecord{}}, r.err
}
func TestUserAffiliateRebatesHTTPIsolationAndRetry(t *testing.T) {
	gin.SetMode(gin.TestMode)
	repo := &userRebatesRepo{}
	h := &UserHandler{affiliateService: service.NewAffiliateService(repo, nil, nil, nil)}
	request := func(auth bool, query string) *httptest.ResponseRecorder {
		w := httptest.NewRecorder()
		c, _ := gin.CreateTestContext(w)
		c.Request = httptest.NewRequest("GET", "/user/aff/rebates"+query, nil)
		if auth {
			c.Set(string(middleware.ContextKeyUser), middleware.AuthSubject{UserID: 42})
		}
		h.ListAffiliateRebates(c)
		return w
	}
	require.Equal(t, 401, request(false, "").Code)
	require.Equal(t, 200, request(true, "?user_id=999&inviter_id=999").Code)
	require.EqualValues(t, 42, repo.owner)
	require.Equal(t, 400, request(true, "?start_at=invalid").Code)
	repo.err = errors.New("temporary failure")
	require.Equal(t, 500, request(true, "").Code)
	repo.err = nil
	require.Equal(t, 200, request(true, "").Code)
}
