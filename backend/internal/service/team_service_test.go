package service

import (
	"context"
	"sync"
	"testing"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/config"
	"github.com/stretchr/testify/require"
)

type teamSettingRepoStub struct {
	SettingRepository
	mu   sync.Mutex
	data map[string]string
}

func newTeamSettingRepoStub(initial map[string]string) *teamSettingRepoStub {
	cp := make(map[string]string, len(initial))
	for k, v := range initial {
		cp[k] = v
	}
	return &teamSettingRepoStub{data: cp}
}

func (s *teamSettingRepoStub) GetValue(_ context.Context, key string) (string, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if v, ok := s.data[key]; ok {
		return v, nil
	}
	return "", ErrSettingNotFound
}

func (s *teamSettingRepoStub) GetMultiple(_ context.Context, keys []string) (map[string]string, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	out := make(map[string]string, len(keys))
	for _, k := range keys {
		if v, ok := s.data[k]; ok {
			out[k] = v
		}
	}
	return out, nil
}

func (s *teamSettingRepoStub) SetMultiple(_ context.Context, settings map[string]string) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	for k, v := range settings {
		s.data[k] = v
	}
	return nil
}

type teamBillingCacheStub struct {
	BillingCache
	invalidatedUsers []int64
}

func (s *teamBillingCacheStub) InvalidateUserBalance(_ context.Context, userID int64) error {
	s.invalidatedUsers = append(s.invalidatedUsers, userID)
	return nil
}

type teamAPIKeyRepoStub struct {
	APIKeyRepository
	keysByID map[int64]struct {
		key   string
		owner int64
	}
	deletedIDs []int64
}

func (s *teamAPIKeyRepoStub) GetKeyAndOwnerID(_ context.Context, id int64) (string, int64, error) {
	item, ok := s.keysByID[id]
	if !ok {
		return "", 0, ErrAPIKeyNotFound
	}
	return item.key, item.owner, nil
}

func (s *teamAPIKeyRepoStub) DeleteWithAudit(_ context.Context, id int64) error {
	s.deletedIDs = append(s.deletedIDs, id)
	return nil
}

type teamAPIKeyCacheStub struct {
	APIKeyCache
	deletedKeys []string
}

func (s *teamAPIKeyCacheStub) DeleteAuthCache(_ context.Context, key string) error {
	s.deletedKeys = append(s.deletedKeys, key)
	return nil
}

func (s *teamAPIKeyCacheStub) PublishAuthCacheInvalidation(_ context.Context, _ string) error {
	return nil
}

type fakeTeamRepo struct {
	TeamRepository
	snapshots    map[int64]*TeamUserSnapshot
	latestApps   map[int64]*TeamApplication
	appsByID     map[int64]*TeamApplication
	teamsByID    map[int64]*EnterpriseTeam
	teamsByCode  map[string]*EnterpriseTeam
	members      map[string]*EnterpriseTeamMember
	memberLimits map[int64]int
	keysToRevoke map[string][]string
	keyIDsToDel  map[string][]int64
	nextID       int64
}

func newFakeTeamRepo() *fakeTeamRepo {
	return &fakeTeamRepo{
		snapshots:    make(map[int64]*TeamUserSnapshot),
		latestApps:   make(map[int64]*TeamApplication),
		appsByID:     make(map[int64]*TeamApplication),
		teamsByID:    make(map[int64]*EnterpriseTeam),
		teamsByCode:  make(map[string]*EnterpriseTeam),
		members:      make(map[string]*EnterpriseTeamMember),
		memberLimits: make(map[int64]int),
		keysToRevoke: make(map[string][]string),
		keyIDsToDel:  make(map[string][]int64),
		nextID:       1,
	}
}

func memberMapKey(teamID, userID int64) string {
	return string(rune(teamID)) + ":" + string(rune(userID))
}

func (r *fakeTeamRepo) GetUserSnapshot(_ context.Context, userID int64) (*TeamUserSnapshot, error) {
	if snap, ok := r.snapshots[userID]; ok {
		return snap, nil
	}
	return &TeamUserSnapshot{UserID: userID}, nil
}

func (r *fakeTeamRepo) GetLatestApplication(_ context.Context, userID int64) (*TeamApplication, error) {
	return r.latestApps[userID], nil
}

func (r *fakeTeamRepo) CreateApplicationAtomic(_ context.Context, userID int64, teamName, reason, qualType string, feeAmount float64, autoApprove bool, maxMembers int, inviteCode string) (*TeamApplication, *EnterpriseTeam, error) {
	r.nextID++
	now := time.Now().UTC()
	app := &TeamApplication{
		ID:                r.nextID,
		UserID:            userID,
		TeamName:          teamName,
		ApplyReason:       reason,
		QualificationType: qualType,
		FeeAmount:         feeAmount,
		Status:            TeamAppStatusPending,
		CreatedAt:         now,
		UpdatedAt:         now,
	}
	var team *EnterpriseTeam
	if autoApprove {
		app.Status = TeamAppStatusApproved
		r.nextID++
		team = &EnterpriseTeam{
			ID:                r.nextID,
			Name:              teamName,
			OwnerUserID:       userID,
			Status:            TeamStatusActive,
			DiscountRate:      1.0,
			MaxMembers:        maxMembers,
			InviteCode:        inviteCode,
			QualificationType: qualType,
			FeeAmount:         feeAmount,
		}
		app.TeamID = &team.ID
		r.teamsByID[team.ID] = team
		r.teamsByCode[inviteCode] = team
	}
	r.latestApps[userID] = app
	r.appsByID[app.ID] = app
	return app, team, nil
}

func (r *fakeTeamRepo) AdminRejectApplicationAtomic(_ context.Context, appID, adminID int64, note string) (*TeamApplication, error) {
	app, ok := r.appsByID[appID]
	if !ok {
		return nil, ErrTeamAppNotFound
	}
	if app.Status != TeamAppStatusPending {
		return nil, ErrTeamAppAlreadyHandled
	}
	now := time.Now().UTC()
	app.Status = TeamAppStatusRejected
	app.ReviewNote = note
	app.ReviewedBy = &adminID
	app.ReviewedAt = &now
	if app.FeeAmount > 0 {
		app.FeeRefundedAt = &now
	}
	return app, nil
}

func (r *fakeTeamRepo) GetTeamByID(_ context.Context, teamID int64) (*EnterpriseTeam, error) {
	t, ok := r.teamsByID[teamID]
	if !ok {
		return nil, ErrTeamNotFound
	}
	return t, nil
}

func (r *fakeTeamRepo) GetTeamByInviteCode(_ context.Context, code string) (*EnterpriseTeam, error) {
	t, ok := r.teamsByCode[code]
	if !ok {
		return nil, ErrTeamNotFound
	}
	return t, nil
}

func (r *fakeTeamRepo) GetMember(_ context.Context, teamID, userID int64) (*EnterpriseTeamMember, error) {
	m, ok := r.members[memberMapKey(teamID, userID)]
	if !ok {
		return nil, ErrTeamNotFound
	}
	return m, nil
}

func (r *fakeTeamRepo) AddMemberAtomic(_ context.Context, teamID, userID int64, role string, dailyQuota, monthlyQuota float64, note string) (*EnterpriseTeamMember, error) {
	if limit, ok := r.memberLimits[teamID]; ok && limit <= 0 {
		return nil, ErrTeamMemberLimit
	}
	if limit, ok := r.memberLimits[teamID]; ok {
		r.memberLimits[teamID] = limit - 1
	}
	m := &EnterpriseTeamMember{
		ID:           userID + 1000,
		TeamID:       teamID,
		UserID:       userID,
		Role:         role,
		Status:       TeamMemberStatusActive,
		DailyQuota:   dailyQuota,
		MonthlyQuota: monthlyQuota,
		Note:         note,
	}
	r.members[memberMapKey(teamID, userID)] = m
	return m, nil
}

func (r *fakeTeamRepo) UpdateMemberAndSyncKeys(_ context.Context, teamID, memberUserID int64, role, status *string, dailyQuota, monthlyQuota *float64, note *string) (*EnterpriseTeamMember, []string, error) {
	m, ok := r.members[memberMapKey(teamID, memberUserID)]
	if !ok {
		return nil, nil, ErrTeamNotFound
	}
	if role != nil {
		m.Role = *role
	}
	if status != nil {
		m.Status = *status
	}
	if dailyQuota != nil {
		m.DailyQuota = *dailyQuota
	}
	if monthlyQuota != nil {
		m.MonthlyQuota = *monthlyQuota
	}
	if note != nil {
		m.Note = *note
	}
	return m, r.keysToRevoke[memberMapKey(teamID, memberUserID)], nil
}

func (r *fakeTeamRepo) RemoveMemberAndCollectKeys(_ context.Context, teamID, memberUserID int64) ([]string, error) {
	k := memberMapKey(teamID, memberUserID)
	delete(r.members, k)
	return r.keysToRevoke[k], nil
}

func (r *fakeTeamRepo) UpdateTeamInfo(_ context.Context, teamID int64, name, desc *string, allowedGroupIDs *[]int64) (*EnterpriseTeam, []string, error) {
	t, ok := r.teamsByID[teamID]
	if !ok {
		return nil, nil, ErrTeamNotFound
	}
	if name != nil {
		t.Name = *name
	}
	if desc != nil {
		t.Description = *desc
	}
	if allowedGroupIDs != nil {
		t.AllowedGroupIDs = append([]int64(nil), (*allowedGroupIDs)...)
	}
	return t, nil, nil
}

func TestTeamService_QualificationAndApply(t *testing.T) {
	ctx := context.Background()
	settingRepo := newTeamSettingRepoStub(map[string]string{
		SettingKeyTeamEnabled:              "true",
		SettingKeyTeamSelfApplyEnabled:     "true",
		SettingKeyTeamSelfApplyAutoApprove: "false",
		SettingKeyTeamSelfApplyMinRecharge: "500",
		SettingKeyTeamSelfApplyBalanceFee:  "99",
	})
	settingSvc := NewSettingService(settingRepo, &config.Config{})
	repo := newFakeTeamRepo()
	billingCache := &teamBillingCacheStub{}
	svc := NewTeamService(repo, settingRepo, settingSvc, nil, billingCache)

	// Subsite user or owner is blocked from opening an enterprise team.
	repo.snapshots[10] = &TeamUserSnapshot{UserID: 10, IsSubsiteUser: true, TotalRecharged: 1000}
	_, _, err := svc.SubmitApplication(ctx, 10, "Subsite Team", "need team")
	require.ErrorIs(t, err, ErrTeamSubsiteConflict)

	// Insufficient recharge and insufficient balance.
	repo.snapshots[11] = &TeamUserSnapshot{UserID: 11, TotalRecharged: 100, Balance: 50}
	_, _, err = svc.SubmitApplication(ctx, 11, "Low Funds Team", "need team")
	require.ErrorIs(t, err, ErrTeamInsufficientFunds)

	// Insufficient recharge (<500) pays balance fee (99) and invalidates balance cache.
	repo.snapshots[12] = &TeamUserSnapshot{UserID: 12, TotalRecharged: 100, Balance: 150}
	appFee, _, err := svc.SubmitApplication(ctx, 12, "Fee Team", "pay fee")
	require.NoError(t, err)
	require.Equal(t, TeamQualBalanceFee, appFee.QualificationType)
	require.InDelta(t, 99.0, appFee.FeeAmount, 1e-9)
	require.Contains(t, billingCache.invalidatedUsers, int64(12))

	// Rejecting paid application refunds fee and invalidates balance cache again.
	billingCache.invalidatedUsers = nil
	rejected, err := svc.AdminRejectApplication(ctx, appFee.ID, 1, "denied")
	require.NoError(t, err)
	require.Equal(t, TeamAppStatusRejected, rejected.Status)
	require.NotNil(t, rejected.FeeRefundedAt)
	require.Contains(t, billingCache.invalidatedUsers, int64(12))

	// Qualifying recharge (>=500) opens free application; auto-approve creates active team directly.
	settingRepo.data[SettingKeyTeamSelfApplyAutoApprove] = "true"
	repo.snapshots[13] = &TeamUserSnapshot{UserID: 13, TotalRecharged: 600, Balance: 10}
	billingCache.invalidatedUsers = nil
	appFree, createdTeam, err := svc.SubmitApplication(ctx, 13, "VIP Org", "recharged")
	require.NoError(t, err)
	require.Equal(t, TeamQualRecharge, appFree.QualificationType)
	require.InDelta(t, 0.0, appFree.FeeAmount, 1e-9)
	require.NotNil(t, createdTeam)
	require.Equal(t, TeamStatusActive, createdTeam.Status)
	require.Empty(t, billingCache.invalidatedUsers)
}

func TestTeamService_JoinAndMemberKeyRevocation(t *testing.T) {
	ctx := context.Background()
	settingRepo := newTeamSettingRepoStub(map[string]string{
		SettingKeyTeamEnabled: "true",
	})
	settingSvc := NewSettingService(settingRepo, &config.Config{})
	repo := newFakeTeamRepo()

	const teamID int64 = 55
	const ownerID int64 = 100
	const memberID int64 = 200
	const thirdUserID int64 = 300

	repo.teamsByID[teamID] = &EnterpriseTeam{
		ID:          teamID,
		Name:        "Acme AI",
		OwnerUserID: ownerID,
		Status:      TeamStatusActive,
		MaxMembers:  2,
		InviteCode:  "TM-ACME01",
	}
	repo.teamsByCode["TM-ACME01"] = repo.teamsByID[teamID]
	repo.members[memberMapKey(teamID, ownerID)] = &EnterpriseTeamMember{
		TeamID: teamID,
		UserID: ownerID,
		Role:   TeamRoleOwner,
		Status: TeamMemberStatusActive,
	}
	repo.memberLimits[teamID] = 1
	repo.snapshots[memberID] = &TeamUserSnapshot{UserID: memberID}
	repo.snapshots[thirdUserID] = &TeamUserSnapshot{UserID: thirdUserID}

	apiKeyRepo := &teamAPIKeyRepoStub{
		keysByID: map[int64]struct {
			key   string
			owner int64
		}{
			901: {key: "sk-team-member-key-901", owner: ownerID},
		},
	}
	apiKeyCache := &teamAPIKeyCacheStub{}
	apiKeySvc := NewAPIKeyService(apiKeyRepo, nil, nil, nil, nil, apiKeyCache, &config.Config{
		APIKeyAuth: config.APIKeyAuthCacheConfig{L2TTLSeconds: 60},
	})
	svc := NewTeamService(repo, settingRepo, settingSvc, apiKeySvc, &teamBillingCacheStub{})

	// Join by invite code succeeds within member limit, next user hits limit.
	joined, err := svc.JoinByInviteCode(ctx, memberID, "tm-acme01")
	require.NoError(t, err)
	require.Equal(t, teamID, joined.ID)

	_, err = svc.JoinByInviteCode(ctx, thirdUserID, "TM-ACME01")
	require.ErrorIs(t, err, ErrTeamMemberLimit)

	// Disabling member invalidates synced API keys in auth cache.
	disabledStatus := TeamMemberStatusDisabled
	repo.keysToRevoke[memberMapKey(teamID, memberID)] = []string{"sk-team-member-key-901"}
	updated, err := svc.UpdateMember(ctx, ownerID, teamID, memberID, nil, &disabledStatus, nil, nil, nil)
	require.NoError(t, err)
	require.Equal(t, TeamMemberStatusDisabled, updated.Status)
	require.NotEmpty(t, apiKeyCache.deletedKeys)

	// Removing member disables keys in repo transaction and clears auth cache.
	apiKeyCache.deletedKeys = nil
	repo.keysToRevoke[memberMapKey(teamID, memberID)] = []string{"sk-team-member-key-901"}
	err = svc.RemoveMember(ctx, ownerID, teamID, memberID)
	require.NoError(t, err)
	require.NotEmpty(t, apiKeyCache.deletedKeys)

	// Subsite owner / pending subsite applicant is blocked from joining team.
	repo.snapshots[401] = &TeamUserSnapshot{UserID: 401, IsSubsiteOwner: true}
	_, err = svc.JoinByInviteCode(ctx, 401, "TM-ACME01")
	require.ErrorIs(t, err, ErrTeamSubsiteConflict)
	repo.snapshots[402] = &TeamUserSnapshot{UserID: 402, HasPendingSubsiteApp: true}
	_, err = svc.JoinByInviteCode(ctx, 402, "TM-ACME01")
	require.ErrorIs(t, err, ErrTeamSubsiteConflict)

	// Team admin cannot escalate self or member to owner, and cannot remove another admin.
	admin1ID := int64(501)
	admin2ID := int64(502)
	plainID := int64(503)
	repo.members[memberMapKey(teamID, admin1ID)] = &EnterpriseTeamMember{TeamID: teamID, UserID: admin1ID, Role: TeamRoleAdmin, Status: TeamMemberStatusActive}
	repo.members[memberMapKey(teamID, admin2ID)] = &EnterpriseTeamMember{TeamID: teamID, UserID: admin2ID, Role: TeamRoleAdmin, Status: TeamMemberStatusActive}
	repo.members[memberMapKey(teamID, plainID)] = &EnterpriseTeamMember{TeamID: teamID, UserID: plainID, Role: TeamRoleMember, Status: TeamMemberStatusActive}
	ownerRole := TeamRoleOwner
	_, err = svc.UpdateMember(ctx, admin1ID, teamID, admin1ID, &ownerRole, nil, nil, nil, nil)
	require.ErrorIs(t, err, ErrTeamForbidden)
	_, err = svc.UpdateMember(ctx, admin1ID, teamID, plainID, &ownerRole, nil, nil, nil, nil)
	require.ErrorIs(t, err, ErrTeamForbidden)
	_, err = svc.UpdateMember(ctx, ownerID, teamID, plainID, &ownerRole, nil, nil, nil, nil)
	require.ErrorIs(t, err, ErrTeamForbidden)
	err = svc.RemoveMember(ctx, admin1ID, teamID, admin2ID)
	require.ErrorIs(t, err, ErrTeamForbidden)
}
