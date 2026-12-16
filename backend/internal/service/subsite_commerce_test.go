package service

import (
	"context"
	"math"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/Wei-Shaw/sub2api/internal/config"
	"github.com/Wei-Shaw/sub2api/internal/domain"
	"github.com/Wei-Shaw/sub2api/internal/pkg/pagination"
	"github.com/stretchr/testify/require"
)

type stubCommerceSubsiteRepo struct {
	SubsiteRepository
	mu                sync.Mutex
	subsites          map[int64]*Subsite
	userSubsite       map[int64]int64
	annSubsite        map[int64]int64
	annScope          map[int64]string
	subsiteActiveAnns map[int64][]Announcement
	redeemSubsite     map[int64]int64
	orderSubsite      map[int64]int64
	wallet            SubsiteWallet
	audits            []SubsiteAuditLog
	rebateRecords     []float64
	reversalCalls     int
	lastReversedAmt   float64
	rechargeStats     float64
	subUserTransfers  int
	adminAdjustAction string
	teamConflictUser  map[int64]bool
	nextID            int64
}

func newStubCommerceRepo() *stubCommerceSubsiteRepo {
	rate := 12.5
	enabled := true
	return &stubCommerceSubsiteRepo{
		subsites: map[int64]*Subsite{
			10: {
				ID:                      10,
				OwnerUserID:             1000,
				Status:                  SubsiteStatusActive,
				SiteName:                "Subsite Ten",
				ShowMainAnnouncements:   true,
				RebateMode:              SubsiteRebateModeHybrid,
				InviteRebateEnabled:     &enabled,
				InviteRebateRatePercent: &rate,
				CommissionFreezeDays:    7,
				DailyTransferLimit:      500,
			},
			20: {
				ID:                    20,
				OwnerUserID:           2000,
				Status:                SubsiteStatusActive,
				SiteName:              "Subsite Twenty",
				ShowMainAnnouncements: false,
				RebateMode:            SubsiteRebateModeSpreadOnly,
				CommissionFreezeDays:  7,
				DailyTransferLimit:    500,
			},
		},
		userSubsite: map[int64]int64{
			101: 10,
			201: 20,
		},
		annSubsite:        make(map[int64]int64),
		annScope:          make(map[int64]string),
		subsiteActiveAnns: make(map[int64][]Announcement),
		redeemSubsite:     make(map[int64]int64),
		orderSubsite:      make(map[int64]int64),
		wallet: SubsiteWallet{
			SubsiteID:           10,
			AvailableCommission: 200,
			FrozenCommission:    50,
		},
		nextID: 100,
	}
}

func (r *stubCommerceSubsiteRepo) GetSubsiteByID(_ context.Context, id int64) (*Subsite, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	if s, ok := r.subsites[id]; ok {
		cp := *s
		return &cp, nil
	}
	return nil, nil
}

func (r *stubCommerceSubsiteRepo) GetUserSubsiteID(_ context.Context, userID int64) (*int64, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	if sid, ok := r.userSubsite[userID]; ok && sid > 0 {
		v := sid
		return &v, nil
	}
	return nil, nil
}

func (r *stubCommerceSubsiteRepo) CreateAuditLog(_ context.Context, entry *SubsiteAuditLog) error {
	r.mu.Lock()
	defer r.mu.Unlock()
	if entry != nil {
		r.audits = append(r.audits, *entry)
	}
	return nil
}

func (r *stubCommerceSubsiteRepo) ThawDueCommissionsAtomic(_ context.Context, _ int64) (int64, float64, error) {
	return 0, 0, nil
}

func (r *stubCommerceSubsiteRepo) ForceThawCommissionsAtomic(_ context.Context, _ int64) (int64, float64, error) {
	return 0, 0, nil
}

func (r *stubCommerceSubsiteRepo) GetAnnouncementSubsiteMap(_ context.Context, ids []int64) (map[int64]int64, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	out := make(map[int64]int64)
	for _, id := range ids {
		if sid, ok := r.annSubsite[id]; ok {
			out[id] = sid
		}
	}
	return out, nil
}

func (r *stubCommerceSubsiteRepo) GetAnnouncementSubsiteID(_ context.Context, id int64) (*int64, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	if sid, ok := r.annSubsite[id]; ok && sid > 0 {
		v := sid
		return &v, nil
	}
	return nil, nil
}

func (r *stubCommerceSubsiteRepo) GetAnnouncementScopeInfo(_ context.Context, id int64) (*int64, string, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	var sidPtr *int64
	if sid, ok := r.annSubsite[id]; ok && sid > 0 {
		v := sid
		sidPtr = &v
	}
	scope := strings.TrimSpace(r.annScope[id])
	if scope == "" {
		scope = domain.AnnouncementSiteScopeMainOnly
	}
	return sidPtr, scope, nil
}

func (r *stubCommerceSubsiteRepo) ListActiveSubsiteAnnouncements(_ context.Context, subsiteID int64, _ time.Time) ([]Announcement, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	return append([]Announcement(nil), r.subsiteActiveAnns[subsiteID]...), nil
}

func (r *stubCommerceSubsiteRepo) CreateSubsiteAnnouncement(_ context.Context, subsiteID int64, a *Announcement) error {
	r.mu.Lock()
	defer r.mu.Unlock()
	r.nextID++
	a.ID = r.nextID
	r.annSubsite[a.ID] = subsiteID
	return nil
}

func (r *stubCommerceSubsiteRepo) UpdateSubsiteAnnouncement(_ context.Context, _ int64, _ *Announcement) error {
	return nil
}

func (r *stubCommerceSubsiteRepo) DeleteSubsiteAnnouncement(_ context.Context, _, _ int64) error {
	return nil
}

func (r *stubCommerceSubsiteRepo) GetRedeemCodeSubsiteID(_ context.Context, codeID int64) (*int64, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	if sid, ok := r.redeemSubsite[codeID]; ok && sid > 0 {
		v := sid
		return &v, nil
	}
	return nil, nil
}

func (r *stubCommerceSubsiteRepo) IssueSubsiteRedeemCodesAtomic(
	_ context.Context,
	_ int64,
	_ int64,
	fundingSource string,
	codes []RedeemCode,
	totalCost float64,
	_, _ string,
) (*SubsiteWallet, []SubsiteRedeemCodeItem, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	if fundingSource == SubsiteRedeemFundingWallet {
		if r.wallet.AvailableCommission < totalCost {
			return nil, nil, ErrSubsiteInsufficientBalance
		}
		r.wallet.AvailableCommission -= totalCost
	}
	out := make([]SubsiteRedeemCodeItem, 0, len(codes))
	for _, c := range codes {
		r.nextID++
		out = append(out, SubsiteRedeemCodeItem{
			ID:        r.nextID,
			Code:      c.Code,
			Type:      c.Type,
			Value:     c.Value,
			Status:    StatusUnused,
			Funding:   fundingSource,
			CreatedAt: c.CreatedAt,
		})
	}
	w := r.wallet
	return &w, out, nil
}

func (r *stubCommerceSubsiteRepo) RevokeSubsiteRedeemCodeAtomic(_ context.Context, subsiteID, _ int64, codeID int64) (*SubsiteRedeemCodeItem, *SubsiteWallet, string, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	r.wallet.AvailableCommission += 10
	w := r.wallet
	return &SubsiteRedeemCodeItem{
		ID:      codeID,
		Code:    "SW-REVOKED",
		Value:   10,
		Status:  StatusDisabled,
		Funding: SubsiteRedeemFundingWallet,
	}, &w, SubsiteRedeemFundingWallet, nil
}

func (r *stubCommerceSubsiteRepo) BindPaymentOrderSubsiteIfEmpty(_ context.Context, orderID, subsiteID int64) (bool, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	if _, exists := r.orderSubsite[orderID]; exists {
		return false, nil
	}
	r.orderSubsite[orderID] = subsiteID
	return true, nil
}

func (r *stubCommerceSubsiteRepo) GetPaymentOrderSubsiteID(_ context.Context, orderID int64) (*int64, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	if sid, ok := r.orderSubsite[orderID]; ok && sid > 0 {
		v := sid
		return &v, nil
	}
	return nil, nil
}

func (r *stubCommerceSubsiteRepo) RecordSubsiteRechargeStatsAtomic(_ context.Context, _ int64, _ int64, rechargeAmount float64) error {
	r.mu.Lock()
	defer r.mu.Unlock()
	r.rechargeStats += rechargeAmount
	return nil
}

func (r *stubCommerceSubsiteRepo) RecordOrderInviteRebateAtomic(_ context.Context, _ int64, _ int64, _ int64, _ float64, rebateAmount float64, _ int, _ string) (bool, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	r.rebateRecords = append(r.rebateRecords, rebateAmount)
	return true, nil
}

func (r *stubCommerceSubsiteRepo) ReverseOrderRebateOnRefundAtomic(_ context.Context, _ int64, orderAmount, refundAmount float64, _ string) (int64, float64, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	r.reversalCalls++
	if len(r.rebateRecords) == 0 {
		return 0, 0, nil
	}
	orig := r.rebateRecords[0]
	rev := QuantizeUsageBillingAmount(orig * math.Min(1.0, refundAmount/orderAmount))
	r.lastReversedAmt = rev
	return 10, rev, nil
}

func (r *stubCommerceSubsiteRepo) TransferCommissionToSubUserAtomic(_ context.Context, _, _, _ int64, amount, _ float64, _, _ string) (*SubsiteWallet, float64, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	if r.wallet.AvailableCommission < amount {
		return nil, 0, ErrSubsiteInsufficientBalance
	}
	r.wallet.AvailableCommission -= amount
	r.subUserTransfers++
	w := r.wallet
	return &w, 100 + amount, nil
}

func (r *stubCommerceSubsiteRepo) TransferBalanceToSubUserAtomic(_ context.Context, _, _, _ int64, amount float64, _, _ string) (*SubsiteWallet, float64, float64, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	if amount > 50 {
		return nil, 0, 0, ErrSubsiteInsufficientBalance
	}
	r.subUserTransfers++
	w := r.wallet
	return &w, 100 + amount, 50 - amount, nil
}

func (r *stubCommerceSubsiteRepo) AdminAdjustSubsiteWalletAtomic(_ context.Context, _ int64, action string, amount float64, _, _ string) (*SubsiteWallet, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	r.adminAdjustAction = action
	if action == SubsiteWalletAdjustCreditAvailable {
		r.wallet.AvailableCommission += amount
	}
	w := r.wallet
	return &w, nil
}

func TestSubsiteAnnouncementIsolation(t *testing.T) {
	repo := newStubCommerceRepo()
	repo.annSubsite[2] = 10
	repo.annSubsite[3] = 20
	repo.annScope[101] = domain.AnnouncementSiteScopeAll
	repo.annScope[102] = domain.AnnouncementSiteScopeSubsiteOnly
	repo.subsiteActiveAnns[10] = []Announcement{{ID: 2, Title: "Sub10 Notice", Status: AnnouncementStatusActive}}
	repo.subsiteActiveAnns[20] = []Announcement{{ID: 3, Title: "Sub20 Notice", Status: AnnouncementStatusActive}}

	svc := NewSubsiteService(repo, nil, &config.Config{}, nil)
	now := time.Now().UTC()
	baseActive := []Announcement{
		{ID: 1, Title: "Legacy Main Notice", Status: AnnouncementStatusActive},
		{ID: 100, Title: "Main Only Notice", Status: AnnouncementStatusActive, Targeting: AnnouncementTargeting{SiteScope: domain.AnnouncementSiteScopeMainOnly}},
		{ID: 101, Title: "Platform Common Notice", Status: AnnouncementStatusActive, Targeting: AnnouncementTargeting{SiteScope: domain.AnnouncementSiteScopeAll}},
		{ID: 102, Title: "Subsite Only Notice", Status: AnnouncementStatusActive, Targeting: AnnouncementTargeting{SiteScope: domain.AnnouncementSiteScopeSubsiteOnly}},
		{ID: 2, Title: "Sub10 Notice", Status: AnnouncementStatusActive},
		{ID: 3, Title: "Sub20 Notice", Status: AnnouncementStatusActive},
	}

	// Main-site user sees legacy + main_only + all, never subsite_only or subsite private announcements.
	mainList, err := svc.FilterAndMergeVisibleAnnouncements(context.Background(), 100, baseActive, now)
	require.NoError(t, err)
	require.Len(t, mainList, 3)
	require.Equal(t, []int64{1, 100, 101}, []int64{mainList[0].ID, mainList[1].ID, mainList[2].ID})

	ok, err := svc.CanUserViewAnnouncement(context.Background(), 100, 2)
	require.NoError(t, err)
	require.False(t, ok)
	ok, err = svc.CanUserViewAnnouncement(context.Background(), 100, 102)
	require.NoError(t, err)
	require.False(t, ok)

	// Subsite 10 user (ShowMainAnnouncements=true) sees all + subsite_only + sub10, never main_only or sub20.
	sub10List, err := svc.FilterAndMergeVisibleAnnouncements(context.Background(), 101, baseActive, now)
	require.NoError(t, err)
	require.Len(t, sub10List, 3)
	require.Equal(t, []int64{101, 102, 2}, []int64{sub10List[0].ID, sub10List[1].ID, sub10List[2].ID})
	ok, _ = svc.CanUserViewAnnouncement(context.Background(), 101, 2)
	require.True(t, ok)
	ok, _ = svc.CanUserViewAnnouncement(context.Background(), 101, 100)
	require.False(t, ok)
	ok, _ = svc.CanUserViewAnnouncement(context.Background(), 101, 101)
	require.True(t, ok)
	ok, _ = svc.CanUserViewAnnouncement(context.Background(), 101, 102)
	require.True(t, ok)
	ok, _ = svc.CanUserViewAnnouncement(context.Background(), 101, 3)
	require.False(t, ok)

	// Subsite 20 tenant/user (ShowMainAnnouncements=false) sees only sub20, all platform announcements are hidden.
	sub20List, err := svc.FilterAndMergeVisibleAnnouncements(context.Background(), 201, baseActive, now)
	require.NoError(t, err)
	require.Len(t, sub20List, 1)
	require.Equal(t, int64(3), sub20List[0].ID)
	ok, _ = svc.CanUserViewAnnouncement(context.Background(), 201, 1)
	require.False(t, ok)
	ok, _ = svc.CanUserViewAnnouncement(context.Background(), 201, 101)
	require.False(t, ok)

	// Create announcement validates schedule & strips HTML in title.
	sub10 := repo.subsites[10]
	later := now.Add(time.Hour)
	_, err = svc.CreateSubsiteAnnouncement(context.Background(), sub10, 1000, SubsiteAnnouncementInput{
		Title:    "<b>Invalid</b>",
		Content:  "hello",
		StartsAt: &later,
		EndsAt:   &now,
	}, "1.2.3.4")
	require.ErrorIs(t, err, ErrAnnouncementInvalidSchedule)

	created, err := svc.CreateSubsiteAnnouncement(context.Background(), sub10, 1000, SubsiteAnnouncementInput{
		Title:      "<b>Promo</b>",
		Content:    "Welcome",
		Status:     AnnouncementStatusActive,
		NotifyMode: AnnouncementNotifyModePopup,
	}, "1.2.3.4")
	require.NoError(t, err)
	require.Equal(t, "Promo", created.Title)
	require.NotEmpty(t, repo.audits)
}

func TestSubsiteRedeemCodeIsolationAndMinting(t *testing.T) {
	repo := newStubCommerceRepo()
	repo.redeemSubsite[500] = 10
	svc := NewSubsiteService(repo, nil, &config.Config{}, nil)

	// Downstream user of subsite 10 passes.
	sid, err := svc.ValidateRedeemCodeForUser(context.Background(), 500, 101)
	require.NoError(t, err)
	require.NotNil(t, sid)
	require.Equal(t, int64(10), *sid)

	// Main-site user, owner without subsite_id, and user of subsite 20 are rejected.
	for _, uid := range []int64{100, 1000, 201} {
		_, err = svc.ValidateRedeemCodeForUser(context.Background(), 500, uid)
		require.ErrorIs(t, err, ErrSubsiteRedeemCodeMismatch)
	}

	// Wire into RedeemService to confirm transactional Use() is never invoked on mismatch.
	redeemRepo := &redeemRejectRepo{
		code: RedeemCode{
			ID:     500,
			Code:   "SW-ABCDEF-123456-ABCDEF-123456",
			Type:   RedeemTypeBalance,
			Value:  10,
			Status: StatusUnused,
		},
	}
	redeemSvc := NewRedeemService(redeemRepo, nil, nil, nil, nil, nil, nil, nil)
	redeemSvc.SetSubsiteService(svc)
	_, err = redeemSvc.Redeem(context.Background(), 100, "SW-ABCDEF-123456-ABCDEF-123456")
	require.ErrorIs(t, err, ErrSubsiteRedeemCodeMismatch)
	require.False(t, redeemRepo.useCalled)

	// Issue SW- wallet codes and SB- balance codes.
	sub10 := repo.subsites[10]
	_, err = svc.IssueSubsiteRedeemCodes(context.Background(), sub10, 1000, SubsiteRedeemIssueInput{
		Count:         0,
		Value:         10,
		FundingSource: SubsiteRedeemFundingWallet,
	}, "1.2.3.4")
	require.ErrorIs(t, err, ErrSubsiteInvalidInput)

	res, err := svc.IssueSubsiteRedeemCodes(context.Background(), sub10, 1000, SubsiteRedeemIssueInput{
		Count:         3,
		Value:         20,
		FundingSource: SubsiteRedeemFundingWallet,
		ExpiresInDays: 30,
		Notes:         "VIP pack",
	}, "1.2.3.4")
	require.NoError(t, err)
	require.Len(t, res.Codes, 3)
	for _, item := range res.Codes {
		require.True(t, strings.HasPrefix(item.Code, SubsiteRedeemPrefixWallet))
	}
	require.InDelta(t, 140.0, res.Wallet.AvailableCommission, 1e-6)

	resBal, err := svc.IssueSubsiteRedeemCodes(context.Background(), sub10, 1000, SubsiteRedeemIssueInput{
		Count:         1,
		Value:         5,
		FundingSource: SubsiteRedeemFundingBalance,
	}, "1.2.3.4")
	require.NoError(t, err)
	require.Len(t, resBal.Codes, 1)
	require.True(t, strings.HasPrefix(resBal.Codes[0].Code, SubsiteRedeemPrefixBalance))

	_, walletAfterRevoke, src, err := svc.RevokeSubsiteRedeemCode(context.Background(), sub10, 1000, 999, "1.2.3.4")
	require.NoError(t, err)
	require.Equal(t, SubsiteRedeemFundingWallet, src)
	require.InDelta(t, 150.0, walletAfterRevoke.AvailableCommission, 1e-6)
}

func TestSubsiteOrderRebateAndRefundReversal(t *testing.T) {
	repo := newStubCommerceRepo()
	svc := NewSubsiteService(repo, nil, &config.Config{}, nil)

	// Main-site user order does not bind or intercept main affiliate.
	sid, err := svc.BindPaymentOrderSubsite(context.Background(), 9001, 100)
	require.NoError(t, err)
	require.Equal(t, int64(0), sid)
	handled, rebate, err := svc.RecordOrderRebateIfApplicable(context.Background(), 9001, 100, 100)
	require.NoError(t, err)
	require.False(t, handled)
	require.Equal(t, 0.0, rebate)

	// Subsite 20 (spread_only) handles the order to suppress main-site affiliate with 0 rebate.
	sid, err = svc.BindPaymentOrderSubsite(context.Background(), 9002, 201)
	require.NoError(t, err)
	require.Equal(t, int64(20), sid)
	handled, rebate, err = svc.RecordOrderRebateIfApplicable(context.Background(), 9002, 201, 100)
	require.NoError(t, err)
	require.True(t, handled)
	require.Equal(t, 0.0, rebate)

	// Subsite 10 (hybrid, 12.5%) accrues 25.00 on 200 order and reverses 50% (12.50) on half refund.
	sid, err = svc.BindPaymentOrderSubsite(context.Background(), 9003, 101)
	require.NoError(t, err)
	require.Equal(t, int64(10), sid)
	handled, rebate, err = svc.RecordOrderRebateIfApplicable(context.Background(), 9003, 101, 200)
	require.NoError(t, err)
	require.True(t, handled)
	require.InDelta(t, 25.0, rebate, 1e-6)

	require.NoError(t, svc.RecordSubsiteRechargeStats(context.Background(), 9003, 101, 200))
	require.InDelta(t, 200.0, repo.rechargeStats, 1e-6)

	require.NoError(t, svc.HandleOrderRefunded(context.Background(), 9003, 101, 200, 100, "partial refund"))
	require.Equal(t, 1, repo.reversalCalls)
	require.InDelta(t, 12.5, repo.lastReversedAmt, 1e-6)

	// M4: Sub-user transfer & admin wallet adjust validation
	sub10 := repo.subsites[10]
	_, _, err = svc.TransferCommissionToSubUser(context.Background(), sub10, 1000, 1000, 10, "self", "1.2.3.4")
	require.ErrorIs(t, err, ErrSubsiteTargetUserNotFound)

	wAfterTransfer, newBal, err := svc.TransferCommissionToSubUser(context.Background(), sub10, 1000, 101, 20, "bonus", "1.2.3.4")
	require.NoError(t, err)
	require.Equal(t, 1, repo.subUserTransfers)
	require.InDelta(t, 120.0, newBal, 1e-6)
	require.InDelta(t, 180.0, wAfterTransfer.AvailableCommission, 1e-6)

	// Main-site balance funding source works independently of commission wallet.
	wAfterBalTransfer, newTargetBal, newOwnerBal, err := svc.TransferToSubUser(context.Background(), sub10, 1000, 101, 15, SubsiteRedeemFundingBalance, "topup from main balance", "1.2.3.4")
	require.NoError(t, err)
	require.Equal(t, 2, repo.subUserTransfers)
	require.InDelta(t, 115.0, newTargetBal, 1e-6)
	require.NotNil(t, newOwnerBal)
	require.InDelta(t, 35.0, *newOwnerBal, 1e-6)
	require.InDelta(t, 180.0, wAfterBalTransfer.AvailableCommission, 1e-6)

	_, _, _, err = svc.TransferToSubUser(context.Background(), sub10, 1000, 101, 10, "invalid_source", "bad", "1.2.3.4")
	require.ErrorIs(t, err, ErrSubsiteInvalidInput)

	_, err = svc.AdminAdjustSubsiteWallet(context.Background(), 10, 1, SubsiteWalletAdjustInput{
		Action: SubsiteWalletAdjustCreditAvailable,
		Amount: 50,
		Note:   "   ",
	}, "1.2.3.4")
	require.ErrorIs(t, err, ErrSubsiteInvalidInput)

	wAfterAdmin, err := svc.AdminAdjustSubsiteWallet(context.Background(), 10, 1, SubsiteWalletAdjustInput{
		Action: SubsiteWalletAdjustCreditAvailable,
		Amount: 50,
		Note:   "campaign subsidy",
	}, "1.2.3.4")
	require.NoError(t, err)
	require.Equal(t, SubsiteWalletAdjustCreditAvailable, repo.adminAdjustAction)
	require.InDelta(t, 230.0, wAfterAdmin.AvailableCommission, 1e-6)

	// Guard pagination import usage sanity
	_ = pagination.PaginationParams{Page: 1, PageSize: 20}
}

func (s *stubCommerceSubsiteRepo) GetUserApplicationStats(_ context.Context, _ int64) (float64, float64, *int64, error) {
	return 500, 500, nil, nil
}

func (s *stubCommerceSubsiteRepo) HasTeamConflict(_ context.Context, userID int64) (bool, error) {
	return s.teamConflictUser != nil && s.teamConflictUser[userID], nil
}

func (s *stubCommerceSubsiteRepo) GetSubsiteByOwnerUserID(_ context.Context, _ int64) (*Subsite, error) {
	return nil, ErrSubsiteNotFound
}

func (s *stubCommerceSubsiteRepo) GetLatestApplicationByUserID(_ context.Context, _ int64) (*SubsiteApplication, error) {
	return nil, ErrSubsiteApplicationNotFound
}

type stubSubsiteSettingRepo struct {
	SettingRepository
	values map[string]string
}

func (s *stubSubsiteSettingRepo) GetValue(_ context.Context, key string) (string, error) {
	if v, ok := s.values[key]; ok {
		return v, nil
	}
	return "", ErrSettingNotFound
}

func (s *stubSubsiteSettingRepo) GetMultiple(_ context.Context, keys []string) (map[string]string, error) {
	out := make(map[string]string, len(keys))
	for _, k := range keys {
		if v, ok := s.values[k]; ok {
			out[k] = v
		}
	}
	return out, nil
}

func TestSubsiteMasterSwitchControlsPublicSettingsAndSelfApply(t *testing.T) {
	ctx := context.Background()
	settingValues := map[string]string{
		SubsiteSettingKeySelfApplyEnabled: "true",
	}
	settingRepo := &stubSubsiteSettingRepo{values: settingValues}
	settingSvc := NewSettingService(settingRepo, nil)
	subRepo := newStubCommerceRepo()
	subSvc := NewSubsiteService(subRepo, settingRepo, &config.Config{}, nil)

	// 默认未开启 subsite_enabled 时，公开设置与自助申请均强制关闭，但管理后台原始自助配置保留。
	pubOff, err := settingSvc.GetPublicSettings(ctx)
	require.NoError(t, err)
	require.False(t, pubOff.SubsiteEnabled)
	require.False(t, pubOff.SubsiteSelfApplyEnabled)
	require.False(t, subSvc.IsSubsiteEnabled(ctx))
	require.True(t, subSvc.ResolveSelfApplyConfig(ctx).Enabled)

	statusOff, err := subSvc.GetMySubsiteApplicationStatus(ctx, 5001)
	require.NoError(t, err)
	require.False(t, statusOff.Config.Enabled)
	require.False(t, statusOff.CanApply)
	require.Equal(t, "disabled", statusOff.IneligibleReason)

	_, err = subSvc.SubmitSubsiteApplication(ctx, 5001, "Alpha", "reason", nil)
	require.ErrorIs(t, err, ErrSubsiteSelfApplyDisabled)

	// 显式开启 subsite_enabled 后，公开设置和自助申请资格恢复生效。
	settingValues[SettingKeySubsiteEnabled] = "true"
	pubOn, err := settingSvc.GetPublicSettings(ctx)
	require.NoError(t, err)
	require.True(t, pubOn.SubsiteEnabled)
	require.True(t, pubOn.SubsiteSelfApplyEnabled)
	require.True(t, subSvc.IsSubsiteEnabled(ctx))

	statusOn, err := subSvc.GetMySubsiteApplicationStatus(ctx, 5001)
	require.NoError(t, err)
	require.True(t, statusOn.Config.Enabled)
	require.True(t, statusOn.CanApply)
}

func TestSubsiteTeamConflictPrecheckBlocksStatusAndSubmit(t *testing.T) {
	ctx := context.Background()
	settingRepo := &stubSubsiteSettingRepo{values: map[string]string{
		SettingKeySubsiteEnabled:          "true",
		SubsiteSettingKeySelfApplyEnabled: "true",
	}}
	subRepo := newStubCommerceRepo()
	subRepo.teamConflictUser = map[int64]bool{6001: true}
	subSvc := NewSubsiteService(subRepo, settingRepo, &config.Config{}, nil)

	status, err := subSvc.GetMySubsiteApplicationStatus(ctx, 6001)
	require.NoError(t, err)
	require.False(t, status.CanApply)
	require.Equal(t, "team_conflict", status.IneligibleReason)

	_, err = subSvc.SubmitSubsiteApplication(ctx, 6001, "My Subsite", "want subsite", nil)
	require.ErrorIs(t, err, ErrSubsiteTeamConflict)
}
