//go:build unit

package service

import (
	"context"
	"testing"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/config"
	"github.com/stretchr/testify/require"
)

type invitationTeamRepoStub struct {
	*fakeTeamRepo
}

func newInvitationTeamRepoStub() *invitationTeamRepoStub {
	return &invitationTeamRepoStub{fakeTeamRepo: newFakeTeamRepo()}
}

func (r *invitationTeamRepoStub) ListPendingInvitationsByUser(_ context.Context, userID int64) ([]EnterpriseTeamInvitation, error) {
	out := make([]EnterpriseTeamInvitation, 0)
	for _, m := range r.members {
		if m.UserID != userID || m.Status != TeamMemberStatusInvited {
			continue
		}
		team, ok := r.teamsByID[m.TeamID]
		if !ok || team.Status != TeamStatusActive {
			continue
		}
		out = append(out, EnterpriseTeamInvitation{
			TeamID:       team.ID,
			TeamName:     team.Name,
			OwnerEmail:   team.OwnerEmail,
			Role:         m.Role,
			DailyQuota:   m.DailyQuota,
			MonthlyQuota: m.MonthlyQuota,
			Note:         m.Note,
			InvitedAt:    m.JoinedAt,
		})
	}
	return out, nil
}

func (r *invitationTeamRepoStub) AcceptInvitationAtomic(_ context.Context, teamID, userID int64) (*EnterpriseTeam, error) {
	team, ok := r.teamsByID[teamID]
	if !ok {
		return nil, ErrTeamNotFound
	}
	if team.Status != TeamStatusActive {
		return nil, ErrTeamForbidden
	}
	if snap, ok := r.snapshots[userID]; ok && (snap.IsSubsiteUser || snap.IsSubsiteOwner || snap.HasPendingSubsiteApp) {
		return nil, ErrTeamSubsiteConflict
	}
	m, ok := r.members[memberMapKey(teamID, userID)]
	if !ok {
		return nil, ErrTeamNotFound
	}
	if m.Status == TeamMemberStatusActive {
		return nil, ErrTeamMemberExists
	}
	if m.Status != TeamMemberStatusInvited {
		return nil, ErrTeamForbidden
	}
	activeCount := 0
	for _, other := range r.members {
		if other.TeamID == teamID && other.Status == TeamMemberStatusActive {
			activeCount++
		}
	}
	if activeCount >= team.MaxMembers {
		return nil, ErrTeamMemberLimit
	}
	m.Status = TeamMemberStatusActive
	m.JoinedAt = time.Now().UTC()
	return team, nil
}

func (r *invitationTeamRepoStub) DeclineInvitation(_ context.Context, teamID, userID int64) error {
	k := memberMapKey(teamID, userID)
	m, ok := r.members[k]
	if !ok || m.Status != TeamMemberStatusInvited {
		return ErrTeamNotFound
	}
	delete(r.members, k)
	return nil
}

func TestTeamService_InvitationsListAcceptDeclineAndGuards(t *testing.T) {
	ctx := context.Background()
	settingRepo := newTeamSettingRepoStub(map[string]string{
		SettingKeyTeamEnabled: "true",
	})
	settingSvc := NewSettingService(settingRepo, &config.Config{})
	repo := newInvitationTeamRepoStub()
	svc := NewTeamService(repo, settingRepo, settingSvc, nil, &teamBillingCacheStub{})

	var invalidatedUsers []int64
	svc.SetMembershipCacheInvalidator(func(userID int64) {
		invalidatedUsers = append(invalidatedUsers, userID)
	})

	const (
		activeTeamID    int64 = 10
		suspendedTeamID int64 = 11
		fullTeamID      int64 = 12
		ownerID         int64 = 100
		inviteeID       int64 = 200
		subsiteUserID   int64 = 201
		subsiteOwnerID  int64 = 202
		pendingSubAppID int64 = 203
		declinerID      int64 = 204
	)

	now := time.Now().UTC()
	repo.teamsByID[activeTeamID] = &EnterpriseTeam{
		ID: activeTeamID, Name: "Alpha Corp", OwnerUserID: ownerID, OwnerEmail: "owner@alpha.io",
		Status: TeamStatusActive, MaxMembers: 2,
	}
	repo.teamsByID[suspendedTeamID] = &EnterpriseTeam{
		ID: suspendedTeamID, Name: "Paused Corp", OwnerUserID: ownerID,
		Status: TeamStatusSuspended, MaxMembers: 5,
	}
	repo.teamsByID[fullTeamID] = &EnterpriseTeam{
		ID: fullTeamID, Name: "Full Corp", OwnerUserID: ownerID,
		Status: TeamStatusActive, MaxMembers: 1,
	}

	// Owner active in all three teams.
	repo.members[memberMapKey(activeTeamID, ownerID)] = &EnterpriseTeamMember{
		TeamID: activeTeamID, UserID: ownerID, Role: TeamRoleOwner, Status: TeamMemberStatusActive,
	}
	repo.members[memberMapKey(fullTeamID, ownerID)] = &EnterpriseTeamMember{
		TeamID: fullTeamID, UserID: ownerID, Role: TeamRoleOwner, Status: TeamMemberStatusActive,
	}

	// Pending invitations for invitee on activeTeam, suspendedTeam, and fullTeam.
	repo.members[memberMapKey(activeTeamID, inviteeID)] = &EnterpriseTeamMember{
		TeamID: activeTeamID, UserID: inviteeID, Role: TeamRoleAdmin, Status: TeamMemberStatusInvited,
		DailyQuota: 25, MonthlyQuota: 300, Note: "platform team", JoinedAt: now,
	}
	repo.members[memberMapKey(suspendedTeamID, inviteeID)] = &EnterpriseTeamMember{
		TeamID: suspendedTeamID, UserID: inviteeID, Role: TeamRoleMember, Status: TeamMemberStatusInvited,
		JoinedAt: now,
	}
	repo.members[memberMapKey(fullTeamID, inviteeID)] = &EnterpriseTeamMember{
		TeamID: fullTeamID, UserID: inviteeID, Role: TeamRoleMember, Status: TeamMemberStatusInvited,
		JoinedAt: now,
	}
	repo.snapshots[inviteeID] = &TeamUserSnapshot{UserID: inviteeID}

	// 1. ListPendingInvitationsByUser returns only invited rows on active teams.
	list, err := svc.ListPendingInvitationsByUser(ctx, inviteeID)
	require.NoError(t, err)
	require.Len(t, list, 2)
	teamIDs := map[int64]EnterpriseTeamInvitation{}
	for _, inv := range list {
		teamIDs[inv.TeamID] = inv
	}
	require.Contains(t, teamIDs, activeTeamID)
	require.Contains(t, teamIDs, fullTeamID)
	require.NotContains(t, teamIDs, suspendedTeamID)
	require.Equal(t, TeamRoleAdmin, teamIDs[activeTeamID].Role)
	require.InDelta(t, 25.0, teamIDs[activeTeamID].DailyQuota, 1e-9)
	require.InDelta(t, 300.0, teamIDs[activeTeamID].MonthlyQuota, 1e-9)

	// 2. Accepting on suspended team is forbidden.
	_, err = svc.AcceptInvitation(ctx, inviteeID, suspendedTeamID)
	require.ErrorIs(t, err, ErrTeamForbidden)

	// 3. Accepting when active members already reached max_members returns ErrTeamMemberLimit.
	_, err = svc.AcceptInvitation(ctx, inviteeID, fullTeamID)
	require.ErrorIs(t, err, ErrTeamMemberLimit)

	// 4. Accepting on active team with available slot succeeds, preserves role/quotas, and invalidates cache.
	accepted, err := svc.AcceptInvitation(ctx, inviteeID, activeTeamID)
	require.NoError(t, err)
	require.Equal(t, activeTeamID, accepted.ID)
	got, err := repo.GetMember(ctx, activeTeamID, inviteeID)
	require.NoError(t, err)
	require.Equal(t, TeamMemberStatusActive, got.Status)
	require.Equal(t, TeamRoleAdmin, got.Role)
	require.InDelta(t, 25.0, got.DailyQuota, 1e-9)
	require.Contains(t, invalidatedUsers, inviteeID)

	// 5. Re-accepting an already active membership returns ErrTeamMemberExists.
	_, err = svc.AcceptInvitation(ctx, inviteeID, activeTeamID)
	require.ErrorIs(t, err, ErrTeamMemberExists)

	// 6. Declining an already active membership is forbidden (must use RemoveMember/self-leave).
	err = svc.DeclineInvitation(ctx, inviteeID, activeTeamID)
	require.ErrorIs(t, err, ErrTeamForbidden)

	// 7. Subsite conflicts block AcceptInvitation.
	repo.teamsByID[activeTeamID].MaxMembers = 10
	for _, tc := range []struct {
		uid  int64
		snap *TeamUserSnapshot
	}{
		{subsiteUserID, &TeamUserSnapshot{UserID: subsiteUserID, IsSubsiteUser: true}},
		{subsiteOwnerID, &TeamUserSnapshot{UserID: subsiteOwnerID, IsSubsiteOwner: true}},
		{pendingSubAppID, &TeamUserSnapshot{UserID: pendingSubAppID, HasPendingSubsiteApp: true}},
	} {
		repo.snapshots[tc.uid] = tc.snap
		repo.members[memberMapKey(activeTeamID, tc.uid)] = &EnterpriseTeamMember{
			TeamID: activeTeamID, UserID: tc.uid, Role: TeamRoleMember, Status: TeamMemberStatusInvited,
		}
		_, err = svc.AcceptInvitation(ctx, tc.uid, activeTeamID)
		require.ErrorIs(t, err, ErrTeamSubsiteConflict)
	}

	// 8. Declining a pending invitation removes the invited row cleanly.
	repo.members[memberMapKey(activeTeamID, declinerID)] = &EnterpriseTeamMember{
		TeamID: activeTeamID, UserID: declinerID, Role: TeamRoleMember, Status: TeamMemberStatusInvited,
	}
	err = svc.DeclineInvitation(ctx, declinerID, activeTeamID)
	require.NoError(t, err)
	_, err = repo.GetMember(ctx, activeTeamID, declinerID)
	require.ErrorIs(t, err, ErrTeamNotFound)

	// Declining again when no row exists returns ErrTeamNotFound.
	err = svc.DeclineInvitation(ctx, declinerID, activeTeamID)
	require.ErrorIs(t, err, ErrTeamNotFound)
}
