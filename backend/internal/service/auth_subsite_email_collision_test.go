package service

import (
	"context"
	"testing"

	"github.com/Wei-Shaw/sub2api/internal/config"
	"github.com/stretchr/testify/require"
)

type stubEmailLookupUserRepo struct {
	UserRepository
	byEmail map[string]*User
}

func (r *stubEmailLookupUserRepo) GetByEmail(_ context.Context, email string) (*User, error) {
	if u, ok := r.byEmail[email]; ok {
		return u, nil
	}
	return nil, ErrUserNotFound
}

func TestAuthServiceEmailExistsErrorDistinguishesCrossSiteCollision(t *testing.T) {
	subRepo := newStubCommerceRepo()
	subRepo.userSubsite[201] = 10 // belongs to subsite 10
	subRepo.userSubsite[202] = 20 // belongs to subsite 20
	// user 300 has no subsite_id => main-site user

	subSvc := NewSubsiteService(subRepo, nil, &config.Config{}, nil)
	userRepo := &stubEmailLookupUserRepo{
		byEmail: map[string]*User{
			"same@example.com":  {ID: 201, Email: "same@example.com"},
			"other@example.com": {ID: 202, Email: "other@example.com"},
			"main@example.com":  {ID: 300, Email: "main@example.com"},
		},
	}

	authSvc := &AuthService{
		userRepo:       userRepo,
		subsiteService: subSvc,
	}

	mainCtx := context.Background()
	sub10Ctx := WithSubsiteTenant(context.Background(), &SubsiteTenant{
		ID:          10,
		OwnerUserID: 100,
		Status:      SubsiteStatusActive,
		Domain:      "sub10.example.com",
	})

	// 1. Main site always returns EMAIL_EXISTS.
	require.ErrorIs(t, authSvc.emailExistsError(mainCtx, "main@example.com"), ErrEmailExists)
	require.ErrorIs(t, authSvc.emailExistsError(mainCtx, "same@example.com"), ErrEmailExists)

	// 2. Same subsite duplicate returns EMAIL_EXISTS so user knows they can sign in here.
	require.ErrorIs(t, authSvc.emailExistsError(sub10Ctx, "same@example.com"), ErrEmailExists)

	// 3. Main-site user or another subsite user colliding on subsite 10 returns SUBSITE_EMAIL_OCCUPIED.
	errMain := authSvc.emailExistsError(sub10Ctx, "main@example.com")
	require.ErrorIs(t, errMain, ErrSubsiteEmailOccupied)
	require.NotContains(t, errMain.Error(), "main")

	errOther := authSvc.emailExistsError(sub10Ctx, "other@example.com")
	require.ErrorIs(t, errOther, ErrSubsiteEmailOccupied)
}
