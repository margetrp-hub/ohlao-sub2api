package service

import (
	"context"
	"encoding/json"
	"sync"
	"testing"
	"time"

	"entgo.io/ent/dialect"
	entsql "entgo.io/ent/dialect/sql"
	"github.com/DATA-DOG/go-sqlmock"
	dbent "github.com/Wei-Shaw/sub2api/ent"
	"github.com/Wei-Shaw/sub2api/internal/config"
	"github.com/stretchr/testify/require"
)

type stubM2SubsiteRepo struct {
	SubsiteRepository
	mu              sync.Mutex
	userSubsite     map[int64]int64
	distGroups      []DistributableGroupItem
	groupConfigs    map[int64]SubsiteGroupConfigView
	userRates       map[string]float64
	pricing         map[string]*SubsiteBillingResolution
	ledgerRefs      map[string]bool
	wallet          SubsiteWallet
	todayTransfer   float64
	ownerBalance    float64
	commissionCalls int
	thawCalls       int
}

func (s *stubM2SubsiteRepo) GetUserSubsiteID(_ context.Context, userID int64) (*int64, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if sid, ok := s.userSubsite[userID]; ok && sid > 0 {
		v := sid
		return &v, nil
	}
	return nil, nil
}

func (s *stubM2SubsiteRepo) ListAdminDistributableGroups(_ context.Context) ([]DistributableGroupItem, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	return append([]DistributableGroupItem(nil), s.distGroups...), nil
}

func (s *stubM2SubsiteRepo) UpdateGroupDistribution(_ context.Context, groupID int64, distributable bool, minRate *float64) (*DistributableGroupItem, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	for i := range s.distGroups {
		if s.distGroups[i].ID == groupID {
			s.distGroups[i].SubsiteDistributable = distributable
			if minRate != nil && *minRate > 0 {
				v := *minRate
				s.distGroups[i].SubsiteMinRateMultiplier = &v
				s.distGroups[i].EffectiveBaseRate = v
			} else {
				s.distGroups[i].SubsiteMinRateMultiplier = nil
				s.distGroups[i].EffectiveBaseRate = s.distGroups[i].RateMultiplier
			}
			cp := s.distGroups[i]
			return &cp, nil
		}
	}
	return nil, ErrGroupNotFound
}

func (s *stubM2SubsiteRepo) ListSubsiteGroupConfigs(_ context.Context, _ int64) ([]SubsiteGroupConfigView, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	out := make([]SubsiteGroupConfigView, 0, len(s.groupConfigs))
	for _, view := range s.groupConfigs {
		out = append(out, view)
	}
	return out, nil
}

func (s *stubM2SubsiteRepo) UpsertSubsiteGroupConfig(_ context.Context, _ int64, groupID int64, input SubsiteGroupConfigUpsertInput) (*SubsiteGroupConfigView, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.groupConfigs == nil {
		s.groupConfigs = make(map[int64]SubsiteGroupConfigView)
	}
	view := SubsiteGroupConfigView{
		GroupID:        groupID,
		Enabled:        input.Enabled,
		DisplayName:    input.DisplayName,
		Description:    input.Description,
		RateMultiplier: input.RateMultiplier,
		SortOrder:      input.SortOrder,
	}
	s.groupConfigs[groupID] = view
	return &view, nil
}

func (s *stubM2SubsiteRepo) UpsertSubsiteUserGroupRate(_ context.Context, subsiteID, userID, groupID int64, rate float64) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.userRates == nil {
		s.userRates = make(map[string]float64)
	}
	s.userRates[subsiteRateKey(subsiteID, userID, groupID)] = rate
	return nil
}

func (s *stubM2SubsiteRepo) ResolveSubsiteGroupPricing(_ context.Context, subsiteID, userID, groupID int64) (*SubsiteBillingResolution, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.pricing == nil {
		return nil, nil
	}
	res := s.pricing[subsiteRateKey(subsiteID, userID, groupID)]
	if res == nil {
		return nil, nil
	}
	cp := *res
	return &cp, nil
}

func (s *stubM2SubsiteRepo) RecordUsageCommissionAtomic(_ context.Context, _ int64, input SubsiteUsageCommissionInput, platformCost, spreadAmount float64, freezeDays int) (bool, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.commissionCalls++
	if s.ledgerRefs == nil {
		s.ledgerRefs = make(map[string]bool)
	}
	if s.ledgerRefs[input.RequestID] {
		return false, nil
	}
	s.ledgerRefs[input.RequestID] = true
	if spreadAmount > 0 {
		if freezeDays == 0 {
			s.wallet.AvailableCommission = QuantizeUsageBillingAmount(s.wallet.AvailableCommission + spreadAmount)
		} else {
			s.wallet.FrozenCommission = QuantizeUsageBillingAmount(s.wallet.FrozenCommission + spreadAmount)
		}
		s.wallet.TotalEarned = QuantizeUsageBillingAmount(s.wallet.TotalEarned + spreadAmount)
	}
	_ = platformCost
	return true, nil
}

func (s *stubM2SubsiteRepo) ThawDueCommissionsAtomic(_ context.Context, _ int64) (int64, float64, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.thawCalls++
	return 0, 0, nil
}

func (s *stubM2SubsiteRepo) ForceThawCommissionsAtomic(_ context.Context, _ int64) (int64, float64, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.thawCalls++
	return 0, 0, nil
}

func (s *stubM2SubsiteRepo) TransferCommissionToBalanceAtomic(_ context.Context, _ int64, _ int64, amount, dailyLimit float64, _ string, _ string) (*SubsiteWallet, float64, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.wallet.DebtBalance > 0 {
		return nil, 0, ErrSubsiteWalletDebtExists
	}
	if s.wallet.AvailableCommission+1e-9 < amount {
		return nil, 0, ErrSubsiteInsufficientBalance
	}
	if dailyLimit > 0 && s.todayTransfer+amount > dailyLimit+1e-9 {
		return nil, 0, ErrSubsiteDailyTransferLimit
	}
	s.wallet.AvailableCommission = QuantizeUsageBillingAmount(s.wallet.AvailableCommission - amount)
	s.wallet.TotalWithdrawn = QuantizeUsageBillingAmount(s.wallet.TotalWithdrawn + amount)
	s.todayTransfer = QuantizeUsageBillingAmount(s.todayTransfer + amount)
	s.ownerBalance = QuantizeUsageBillingAmount(s.ownerBalance + amount)
	cp := s.wallet
	return &cp, s.ownerBalance, nil
}

func (s *stubM2SubsiteRepo) CreateAuditLog(_ context.Context, _ *SubsiteAuditLog) error {
	return nil
}

func subsiteRateKey(subsiteID, userID, groupID int64) string {
	return time.Unix(0, 0).UTC().Format("") + // deterministic string formatting without fmt overhead
		func() string {
			return string(rune('0'+subsiteID)) + ":" + string(rune('0'+userID)) + ":" + string(rune('0'+groupID))
		}()
}

func TestSubsiteSpreadCalculation(t *testing.T) {
	t.Run("no markup yields zero spread", func(t *testing.T) {
		cost, spread := CalculateSpread(1.25, 1.0, 1.0)
		require.Equal(t, 1.25, cost)
		require.Equal(t, 0.0, spread)
	})

	t.Run("exact spread preserves billed = cost + spread", func(t *testing.T) {
		// L0 = 1.0, L1 = 1.5 => spread ratio = 0.5 / 1.5 = 1/3; billed = 0.30 => spread = 0.10, cost = 0.20
		cost, spread := CalculateSpread(0.30, 1.0, 1.5)
		require.InDelta(t, 0.10, spread, 1e-8)
		require.InDelta(t, 0.20, cost, 1e-8)
		require.InDelta(t, 0.30, cost+spread, 1e-8)
	})
}

func TestSubsitePricingAndCommissionAndTransfer(t *testing.T) {
	ctx := context.Background()
	subsite := &Subsite{
		ID:                 7,
		OwnerUserID:        70,
		Status:             SubsiteStatusActive,
		MaxMarkupRatio:     3.0,
		DailyTransferLimit: 100.0,
	}

	repo := &stubM2SubsiteRepo{
		userSubsite: map[int64]int64{
			700: 7,
			800: 8,
		},
		distGroups: []DistributableGroupItem{
			{ID: 1, Name: "Claude", Platform: "anthropic", RateMultiplier: 1.0, SubsiteDistributable: true, EffectiveBaseRate: 1.0},
			{ID: 2, Name: "Private", Platform: "openai", RateMultiplier: 1.0, SubsiteDistributable: false, EffectiveBaseRate: 1.0},
		},
		pricing: map[string]*SubsiteBillingResolution{
			subsiteRateKey(7, 700, 1): {
				SubsiteID:        7,
				OwnerUserID:      70,
				SubsiteStatus:    SubsiteStatusActive,
				MaxMarkupRatio:   3.0,
				Distributable:    true,
				GroupEnabled:     true,
				PlatformBaseRate: 1.0,
				SubsiteRate:      1.5,
				EffectiveRate:    1.5,
				FreezeDays:       7,
			},
		},
		ownerBalance: 10.0,
	}

	svc := NewSubsiteService(repo, nil, &config.Config{}, nil)

	t.Run("L1 & L2 pricing bounds enforced", func(t *testing.T) {
		_, err := svc.UpsertOwnerGroupConfig(ctx, subsite, 70, 2, SubsiteGroupConfigUpsertInput{Enabled: true, RateMultiplier: 1.5}, "127.0.0.1")
		require.ErrorIs(t, err, ErrSubsiteGroupNotDistributable)

		_, err = svc.UpsertOwnerGroupConfig(ctx, subsite, 70, 1, SubsiteGroupConfigUpsertInput{Enabled: true, RateMultiplier: 0.9}, "127.0.0.1")
		require.ErrorIs(t, err, ErrSubsiteRateOutOfRange)

		_, err = svc.UpsertOwnerGroupConfig(ctx, subsite, 70, 1, SubsiteGroupConfigUpsertInput{Enabled: true, RateMultiplier: 3.1}, "127.0.0.1")
		require.ErrorIs(t, err, ErrSubsiteRateOutOfRange)

		cfgView, err := svc.UpsertOwnerGroupConfig(ctx, subsite, 70, 1, SubsiteGroupConfigUpsertInput{Enabled: true, DisplayName: "Partner Claude", RateMultiplier: 1.5}, "127.0.0.1")
		require.NoError(t, err)
		require.Equal(t, 1.5, cfgView.RateMultiplier)

		err = svc.SetOwnerUserGroupRate(ctx, subsite, 70, 700, 1, 3.5, "127.0.0.1")
		require.ErrorIs(t, err, ErrSubsiteRateOutOfRange)

		err = svc.SetOwnerUserGroupRate(ctx, subsite, 70, 700, 1, 2.0, "127.0.0.1")
		require.NoError(t, err)
	})

	t.Run("idempotent usage commission recording", func(t *testing.T) {
		rate, _, isSub := svc.ResolveUserEffectiveGroupRate(ctx, 700, 1, 99.0)
		require.True(t, isSub)
		require.Equal(t, 1.5, rate)

		// Main-site user falls back to default group rate
		mainRate, _, isSubMain := svc.ResolveUserEffectiveGroupRate(ctx, 999, 1, 2.5)
		require.False(t, isSubMain)
		require.Equal(t, 2.5, mainRate)

		input := SubsiteUsageCommissionInput{
			RequestID:    "req-idempotent-1",
			UserID:       700,
			GroupID:      1,
			BilledAmount: 0.30,
			TotalTokens:  1200,
			OccurredAt:   time.Now().UTC(),
		}
		svc.RecordUsageCommission(ctx, input)
		svc.RecordUsageCommission(ctx, input)

		require.InDelta(t, 0.10, repo.wallet.FrozenCommission, 1e-8)
		require.InDelta(t, 0.10, repo.wallet.TotalEarned, 1e-8)
	})

	t.Run("transfer validates debt, balance, daily limit and updates main balance", func(t *testing.T) {
		repo.mu.Lock()
		repo.wallet.AvailableCommission = 150.0
		repo.wallet.DebtBalance = 5.0
		repo.mu.Unlock()

		_, _, err := svc.TransferCommissionToBalance(ctx, subsite, 70, 10.0, "test", "127.0.0.1")
		require.ErrorIs(t, err, ErrSubsiteWalletDebtExists)

		repo.mu.Lock()
		repo.wallet.DebtBalance = 0
		repo.mu.Unlock()

		_, _, err = svc.TransferCommissionToBalance(ctx, subsite, 70, 200.0, "too much", "127.0.0.1")
		require.ErrorIs(t, err, ErrSubsiteInsufficientBalance)

		_, _, err = svc.TransferCommissionToBalance(ctx, subsite, 70, 120.0, "over daily limit", "127.0.0.1")
		require.ErrorIs(t, err, ErrSubsiteDailyTransferLimit)

		w, newBal, err := svc.TransferCommissionToBalance(ctx, subsite, 70, 40.0, "payout", "127.0.0.1")
		require.NoError(t, err)
		require.InDelta(t, 110.0, w.AvailableCommission, 1e-8)
		require.InDelta(t, 40.0, w.TotalWithdrawn, 1e-8)
		require.InDelta(t, 50.0, newBal, 1e-8)
	})

	t.Run("login tenant isolation blocks foreign users on subsite domains", func(t *testing.T) {
		subCtx := WithSubsiteTenant(ctx, &SubsiteTenant{
			ID:           7,
			OwnerUserID:  70,
			Status:       SubsiteStatusActive,
			Domain:       "partner7.example.com",
			DomainStatus: SubsiteDomainStatusActive,
		})

		require.NoError(t, svc.ValidateLoginTenant(subCtx, &User{ID: 700}))
		require.NoError(t, svc.ValidateLoginTenant(subCtx, &User{ID: 70}))
		require.ErrorIs(t, svc.ValidateLoginTenant(subCtx, &User{ID: 800}), ErrSubsiteAccountMismatch)
		require.ErrorIs(t, svc.ValidateLoginTenant(subCtx, &User{ID: 999}), ErrSubsiteAccountMismatch)
		// Main site blocks downstream subsite users (800), while allowing main-site users (999) and subsite owners (70)
		require.ErrorIs(t, svc.ValidateLoginTenant(ctx, &User{ID: 800}), ErrSubsiteAccountMismatch)
		require.NoError(t, svc.ValidateLoginTenant(ctx, &User{ID: 999}))
		require.NoError(t, svc.ValidateLoginTenant(ctx, &User{ID: 70}))
	})
}

func TestSubsiteMembershipDiscountBlocked(t *testing.T) {
	db, mock, err := sqlmock.New()
	require.NoError(t, err)
	defer func() { _ = db.Close() }()

	client := dbent.NewClient(dbent.Driver(entsql.OpenDB(dialect.Postgres, db)))
	usageSvc := NewUsageService(nil, nil, client, nil)

	tiers := defaultMembershipTiers()
	tiers[2].Discount = 0.85
	tiers[3].Discount = 0.85
	tiers[4].Discount = 0.85
	tiers[5].Discount = 0.85
	tiersJSON, err := json.Marshal(tiers)
	require.NoError(t, err)

	now := time.Now().UTC()
	// Subsite user with high consumption still receives Discount=1.0, Level=0.
	mock.ExpectQuery("SELECT COALESCE").WithArgs(int64(700)).
		WillReturnRows(sqlmock.NewRows([]string{"amount", "complete", "since", "now", "tiers", "subsite_id"}).
			AddRow(1200.0, true, now, now, string(tiersJSON), int64(7)))

	mSub, err := usageSvc.GetUserMembership(context.Background(), 700)
	require.NoError(t, err)
	require.Equal(t, 0, mSub.Tier.Level)
	require.InDelta(t, 1.0, mSub.Tier.Discount, 1e-10)
	require.Nil(t, mSub.NextTier)

	// Main-site user with identical consumption keeps main membership tier discount.
	mock.ExpectQuery("SELECT COALESCE").WithArgs(int64(701)).
		WillReturnRows(sqlmock.NewRows([]string{"amount", "complete", "since", "now", "tiers", "subsite_id"}).
			AddRow(1200.0, true, now, now, string(tiersJSON), nil))

	mMain, err := usageSvc.GetUserMembership(context.Background(), 701)
	require.NoError(t, err)
	require.GreaterOrEqual(t, mMain.Tier.Level, 2)
	require.InDelta(t, 0.85, mMain.Tier.Discount, 1e-10)

	require.NoError(t, mock.ExpectationsWereMet())
}

func TestUserMembership_ThreeTrackIsolation(t *testing.T) {
	db, mock, err := sqlmock.New()
	require.NoError(t, err)
	defer func() { _ = db.Close() }()

	client := dbent.NewClient(dbent.Driver(entsql.OpenDB(dialect.Postgres, db)))
	usageSvc := NewUsageService(nil, nil, client, nil)

	tiers := defaultMembershipTiers()
	tiers[2].Discount = 0.80
	tiers[3].Discount = 0.80
	tiers[4].Discount = 0.80
	tiers[5].Discount = 0.80
	tiersJSON, err := json.Marshal(tiers)
	require.NoError(t, err)

	now := time.Now().UTC()
	cols := []string{"amount", "complete", "since", "now", "tiers", "subsite_id", "is_subsite_owner", "team_discount"}

	// Track 1: Subsite owner receives Discount=1.0, Level=0 despite high consumption.
	mock.ExpectQuery("SELECT COALESCE").WithArgs(int64(801)).
		WillReturnRows(sqlmock.NewRows(cols).AddRow(3000.0, true, now, now, string(tiersJSON), nil, true, nil))
	mOwner, err := usageSvc.GetUserMembership(context.Background(), 801)
	require.NoError(t, err)
	require.Equal(t, 0, mOwner.Tier.Level)
	require.InDelta(t, 1.0, mOwner.Tier.Discount, 1e-10)

	// Track 2a: Enterprise team owner with team discount (0.75) better than C2C (0.80) uses 0.75.
	mock.ExpectQuery("SELECT COALESCE").WithArgs(int64(802)).
		WillReturnRows(sqlmock.NewRows(cols).AddRow(3000.0, true, now, now, string(tiersJSON), nil, false, 0.75))
	mTeam, err := usageSvc.GetUserMembership(context.Background(), 802)
	require.NoError(t, err)
	require.Equal(t, 0, mTeam.Tier.Level)
	require.Equal(t, "企业团队", mTeam.Tier.Name)
	require.InDelta(t, 0.75, mTeam.Tier.Discount, 1e-10)

	// Track 2b: Enterprise team owner with weaker team discount (0.88) keeps better personal VIP discount (0.80).
	mock.ExpectQuery("SELECT COALESCE").WithArgs(int64(804)).
		WillReturnRows(sqlmock.NewRows(cols).AddRow(3000.0, true, now, now, string(tiersJSON), nil, false, 0.88))
	mTeamKeepPersonal, err := usageSvc.GetUserMembership(context.Background(), 804)
	require.NoError(t, err)
	require.Equal(t, "企业团队", mTeamKeepPersonal.Tier.Name)
	require.InDelta(t, 0.80, mTeamKeepPersonal.Tier.Discount, 1e-10)

	// Track 2c: Team with default 1.0 discount never clobbers personal VIP discount (0.80).
	mock.ExpectQuery("SELECT COALESCE").WithArgs(int64(805)).
		WillReturnRows(sqlmock.NewRows(cols).AddRow(3000.0, true, now, now, string(tiersJSON), nil, false, 1.0))
	mTeamDefault, err := usageSvc.GetUserMembership(context.Background(), 805)
	require.NoError(t, err)
	require.GreaterOrEqual(t, mTeamDefault.Tier.Level, 3)
	require.InDelta(t, 0.80, mTeamDefault.Tier.Discount, 1e-10)

	// Track 3: Regular main-site C2C user keeps C2C tier discount (0.80).
	mock.ExpectQuery("SELECT COALESCE").WithArgs(int64(803)).
		WillReturnRows(sqlmock.NewRows(cols).AddRow(3000.0, true, now, now, string(tiersJSON), nil, false, nil))
	mC2C, err := usageSvc.GetUserMembership(context.Background(), 803)
	require.NoError(t, err)
	require.GreaterOrEqual(t, mC2C.Tier.Level, 3)
	require.InDelta(t, 0.80, mC2C.Tier.Discount, 1e-10)

	require.NoError(t, mock.ExpectationsWereMet())
}

func TestAdminBatchUpdateGroupDistribution(t *testing.T) {
	ctx := context.Background()
	r1 := 0.5
	repo := &stubM2SubsiteRepo{
		distGroups: []DistributableGroupItem{
			{ID: 1, Name: "OpenAI Pool", Platform: PlatformOpenAI, Status: StatusActive, RateMultiplier: 1.0, EffectiveBaseRate: 1.0},
			{ID: 2, Name: "Anthropic Pool", Platform: PlatformAnthropic, Status: StatusActive, RateMultiplier: 1.2, EffectiveBaseRate: 1.2},
		},
	}
	svc := &SubsiteService{repo: repo}

	badRate := -1.0
	_, err := svc.AdminBatchUpdateGroupDistribution(ctx, 1, []BatchGroupDistributionInput{
		{GroupID: 1, SubsiteDistributable: true},
		{GroupID: 2, SubsiteDistributable: true, SubsiteMinRateMultiplier: &badRate},
	}, "127.0.0.1")
	require.ErrorIs(t, err, ErrSubsiteRateOutOfRange)
	require.False(t, repo.distGroups[0].SubsiteDistributable, "validation failure must abort batch before writes")

	updated, err := svc.AdminBatchUpdateGroupDistribution(ctx, 1, []BatchGroupDistributionInput{
		{GroupID: 1, SubsiteDistributable: true, SubsiteMinRateMultiplier: &r1},
		{GroupID: 2, SubsiteDistributable: true},
	}, "127.0.0.1")
	require.NoError(t, err)
	require.Len(t, updated, 2)
	require.True(t, updated[0].SubsiteDistributable)
	require.InDelta(t, 0.5, updated[0].EffectiveBaseRate, 1e-10)
	require.True(t, updated[1].SubsiteDistributable)
	require.InDelta(t, 1.2, updated[1].EffectiveBaseRate, 1e-10)
}

func TestBatchUpsertOwnerGroupConfigs(t *testing.T) {
	ctx := context.Background()
	subsite := &Subsite{ID: 9, OwnerUserID: 90, Status: SubsiteStatusActive, MaxMarkupRatio: 3.0}
	repo := &stubM2SubsiteRepo{
		distGroups: []DistributableGroupItem{
			{ID: 10, Name: "OAI", Platform: PlatformOpenAI, Status: StatusActive, SubsiteDistributable: true, EffectiveBaseRate: 1.0},
			{ID: 11, Name: "Claude", Platform: PlatformAnthropic, Status: StatusActive, SubsiteDistributable: true, EffectiveBaseRate: 1.0},
			{ID: 12, Name: "Closed", Platform: PlatformGemini, Status: StatusActive, SubsiteDistributable: false, EffectiveBaseRate: 1.0},
		},
	}
	svc := &SubsiteService{repo: repo}

	_, err := svc.BatchUpsertOwnerGroupConfigs(ctx, subsite, 90, []BatchSubsiteGroupConfigInput{
		{GroupID: 10, SubsiteGroupConfigUpsertInput: SubsiteGroupConfigUpsertInput{Enabled: true, RateMultiplier: 1.2}},
		{GroupID: 12, SubsiteGroupConfigUpsertInput: SubsiteGroupConfigUpsertInput{Enabled: true, RateMultiplier: 1.2}},
	}, "127.0.0.1")
	require.ErrorIs(t, err, ErrSubsiteGroupNotDistributable)
	require.Empty(t, repo.groupConfigs, "non-distributable group must reject the whole batch before writes")

	views, err := svc.BatchUpsertOwnerGroupConfigs(ctx, subsite, 90, []BatchSubsiteGroupConfigInput{
		{GroupID: 10, SubsiteGroupConfigUpsertInput: SubsiteGroupConfigUpsertInput{Enabled: true, DisplayName: "OpenAI Pro", RateMultiplier: 1.5}},
		{GroupID: 11, SubsiteGroupConfigUpsertInput: SubsiteGroupConfigUpsertInput{Enabled: true, DisplayName: "Claude Pro", RateMultiplier: 2.0}},
	}, "127.0.0.1")
	require.NoError(t, err)
	require.Len(t, views, 2)
}

func TestSubsiteOwnerDiscountPricingAndSpread(t *testing.T) {
	ctx := context.Background()

	require.InDelta(t, 0.97, EffectiveSubsiteBaseRate(1.0, 0.97), 1e-8)
	require.InDelta(t, 0.94, EffectiveSubsiteBaseRate(1.0, 0.94), 1e-8)
	require.InDelta(t, 1.0, EffectiveSubsiteBaseRate(1.0, 0), 1e-8)
	require.ErrorIs(t, ValidateSubsiteDiscountRate(0.49), ErrSubsiteInvalidInput)
	require.ErrorIs(t, ValidateSubsiteDiscountRate(1.01), ErrSubsiteInvalidInput)
	require.NoError(t, ValidateSubsiteDiscountRate(0.94))

	l3Subsite := &Subsite{
		ID:             12,
		OwnerUserID:    120,
		Status:         SubsiteStatusActive,
		MaxMarkupRatio: 3.0,
		DiscountRate:   0.94,
	}
	repo := &stubM2SubsiteRepo{
		userSubsite: map[int64]int64{1200: 12},
		distGroups: []DistributableGroupItem{
			{ID: 1, Name: "Claude", Platform: PlatformAnthropic, Status: StatusActive, RateMultiplier: 1.0, SubsiteDistributable: true, EffectiveBaseRate: 1.0},
		},
		pricing: map[string]*SubsiteBillingResolution{
			subsiteRateKey(12, 1200, 1): {
				SubsiteID:        12,
				OwnerUserID:      120,
				SubsiteStatus:    SubsiteStatusActive,
				MaxMarkupRatio:   3.0,
				Distributable:    true,
				GroupEnabled:     true,
				PlatformBaseRate: 0.94,
				SubsiteRate:      1.0,
				EffectiveRate:    1.0,
				FreezeDays:       7,
			},
		},
	}
	svc := NewSubsiteService(repo, nil, &config.Config{}, nil)

	// 低于 0.94 禁止
	_, err := svc.UpsertOwnerGroupConfig(ctx, l3Subsite, 120, 1, SubsiteGroupConfigUpsertInput{Enabled: true, RateMultiplier: 0.93}, "127.0.0.1")
	require.ErrorIs(t, err, ErrSubsiteRateOutOfRange)

	// 可下调至 0.94，最高上限仍为 1.0 * 3.0 = 3.0
	cfgLow, err := svc.UpsertOwnerGroupConfig(ctx, l3Subsite, 120, 1, SubsiteGroupConfigUpsertInput{Enabled: true, RateMultiplier: 0.94}, "127.0.0.1")
	require.NoError(t, err)
	require.InDelta(t, 0.94, cfgLow.RateMultiplier, 1e-8)

	cfgHigh, err := svc.UpsertOwnerGroupConfig(ctx, l3Subsite, 120, 1, SubsiteGroupConfigUpsertInput{Enabled: true, RateMultiplier: 3.0}, "127.0.0.1")
	require.NoError(t, err)
	require.InDelta(t, 3.0, cfgHigh.RateMultiplier, 1e-8)

	// 下游按 1.00 消费 $10.00 时，L3 站长(0.94) 自动获得 6% 批发差价分润 ($0.60)，平台结算成本 $9.40
	svc.RecordUsageCommission(ctx, SubsiteUsageCommissionInput{
		RequestID:    "req-l3-spread-1",
		UserID:       1200,
		GroupID:      1,
		BilledAmount: 10.0,
		TotalTokens:  5000,
		OccurredAt:   time.Now().UTC(),
	})
	require.InDelta(t, 0.60, repo.wallet.FrozenCommission, 1e-8)
	require.InDelta(t, 0.60, repo.wallet.TotalEarned, 1e-8)
}

func TestUserMembership_SubsiteOwnerDiscount9Cols(t *testing.T) {
	db, mock, err := sqlmock.New()
	require.NoError(t, err)
	defer func() { _ = db.Close() }()

	client := dbent.NewClient(dbent.Driver(entsql.OpenDB(dialect.Postgres, db)))
	usageSvc := NewUsageService(nil, nil, client, nil)

	tiers := defaultMembershipTiers()
	tiersJSON, err := json.Marshal(tiers)
	require.NoError(t, err)
	now := time.Now().UTC()
	cols := []string{"amount", "complete", "since", "now", "tiers", "subsite_id", "is_subsite_owner", "team_discount", "subsite_owner_discount"}

	// L2 分站站长本人享 0.97 拿货折，名称为"分站站长"
	mock.ExpectQuery("SELECT COALESCE").WithArgs(int64(901)).
		WillReturnRows(sqlmock.NewRows(cols).AddRow(5000.0, true, now, now, string(tiersJSON), nil, true, nil, 0.97))
	mL2, err := usageSvc.GetUserMembership(context.Background(), 901)
	require.NoError(t, err)
	require.Equal(t, "分站站长", mL2.Tier.Name)
	require.InDelta(t, 0.97, mL2.Tier.Discount, 1e-10)
	require.Len(t, mL2.Tiers, 1)

	// L1 站长 (1.00) 返回 Discount=1.00
	mock.ExpectQuery("SELECT COALESCE").WithArgs(int64(902)).
		WillReturnRows(sqlmock.NewRows(cols).AddRow(5000.0, true, now, now, string(tiersJSON), nil, true, nil, 1.0))
	mL1, err := usageSvc.GetUserMembership(context.Background(), 902)
	require.NoError(t, err)
	require.InDelta(t, 1.0, mL1.Tier.Discount, 1e-10)
	require.Len(t, mL1.Tiers, 1)

	// 分站下游用户保持 1.00 无 C 端会员折，且返回中性白标名称（不暴露“分站”字样）
	mock.ExpectQuery("SELECT COALESCE").WithArgs(int64(903)).
		WillReturnRows(sqlmock.NewRows(cols).AddRow(5000.0, true, now, now, string(tiersJSON), int64(12), false, nil, nil))
	mDown, err := usageSvc.GetUserMembership(context.Background(), 903)
	require.NoError(t, err)
	require.Equal(t, "标准账户", mDown.Tier.Name)
	require.NotContains(t, mDown.Tier.Name, "分站")
	require.InDelta(t, 1.0, mDown.Tier.Discount, 1e-10)
	require.Len(t, mDown.Tiers, 1)

	require.NoError(t, mock.ExpectationsWereMet())
}

func TestPaymentService_IsUserEligibleForC2CRechargeBonus_FailClosed(t *testing.T) {
	db, mock, err := sqlmock.New()
	require.NoError(t, err)
	defer func() { _ = db.Close() }()

	client := dbent.NewClient(dbent.Driver(entsql.OpenDB(dialect.Postgres, db)))
	ps := &PaymentService{entClient: client}

	// 普通 C 端用户返回 true
	mock.ExpectQuery("SELECT").WithArgs(int64(101)).
		WillReturnRows(sqlmock.NewRows([]string{"eligible"}).AddRow(true))
	require.True(t, ps.IsUserEligibleForC2CRechargeBonus(context.Background(), 101))

	// 数据库查询失败必须 fail-closed 返回 false
	mock.ExpectQuery("SELECT").WithArgs(int64(102)).
		WillReturnError(context.DeadlineExceeded)
	require.False(t, ps.IsUserEligibleForC2CRechargeBonus(context.Background(), 102))

	// 未查到用户必须 fail-closed 返回 false
	mock.ExpectQuery("SELECT").WithArgs(int64(103)).
		WillReturnRows(sqlmock.NewRows([]string{"eligible"}))
	require.False(t, ps.IsUserEligibleForC2CRechargeBonus(context.Background(), 103))

	require.NoError(t, mock.ExpectationsWereMet())
}
