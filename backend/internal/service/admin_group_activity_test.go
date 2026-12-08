package service

import (
	"context"
	"testing"

	"github.com/stretchr/testify/require"
)

type activityGroupRepoStub struct {
	GroupRepository
	nextID int64
	groups map[int64]*Group
}

func newActivityGroupRepoStub() *activityGroupRepoStub {
	return &activityGroupRepoStub{
		nextID: 1,
		groups: make(map[int64]*Group),
	}
}

func (r *activityGroupRepoStub) ExistsByName(_ context.Context, _ string) (bool, error) {
	return false, nil
}

func (r *activityGroupRepoStub) Create(_ context.Context, g *Group) error {
	r.nextID++
	g.ID = r.nextID
	cp := *g
	r.groups[g.ID] = &cp
	return nil
}

func (r *activityGroupRepoStub) GetByID(_ context.Context, id int64) (*Group, error) {
	g, ok := r.groups[id]
	if !ok {
		return nil, ErrGroupNotFound
	}
	cp := *g
	return &cp, nil
}

func (r *activityGroupRepoStub) Update(_ context.Context, g *Group) error {
	cp := *g
	r.groups[g.ID] = &cp
	return nil
}

func TestAdminGroupIsActivityGroupLifecycle(t *testing.T) {
	ctx := context.Background()
	repo := newActivityGroupRepoStub()
	svc := &adminServiceImpl{groupRepo: repo}

	// 1. Create with IsActivityGroup = true.
	created, err := svc.CreateGroup(ctx, &CreateGroupInput{
		Name:            "Limited Event Pool",
		Platform:        PlatformOpenAI,
		RateMultiplier:  0.1,
		IsActivityGroup: true,
	})
	require.NoError(t, err)
	require.True(t, created.IsActivityGroup)

	// 2. Duplicate preserves IsActivityGroup.
	cloned := cloneGroupForDuplicate(created, "op-1")
	require.True(t, cloned.IsActivityGroup)

	// 3. Partial Update with IsActivityGroup = nil keeps true; explicit false clears it.
	unchanged, err := svc.UpdateGroup(ctx, created.ID, &UpdateGroupInput{
		Name: created.Name,
	})
	require.NoError(t, err)
	require.True(t, unchanged.IsActivityGroup)

	disabled := false
	updated, err := svc.UpdateGroup(ctx, created.ID, &UpdateGroupInput{
		IsActivityGroup: &disabled,
	})
	require.NoError(t, err)
	require.False(t, updated.IsActivityGroup)

	enabled := true
	reEnabled, err := svc.UpdateGroup(ctx, created.ID, &UpdateGroupInput{
		IsActivityGroup: &enabled,
	})
	require.NoError(t, err)
	require.True(t, reEnabled.IsActivityGroup)
}
