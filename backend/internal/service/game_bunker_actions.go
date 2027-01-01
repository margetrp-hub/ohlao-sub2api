package service

import (
	"context"
	"fmt"
	"math"
	randv2 "math/rand/v2"
	"sort"
	"strconv"
	"strings"
	"time"

	dbent "github.com/Wei-Shaw/sub2api/ent"
	infraerrors "github.com/Wei-Shaw/sub2api/internal/pkg/errors"
	"github.com/google/uuid"
)

type BunkerGachaRewardItem struct {
	Kind   string `json:"kind"`
	ID     string `json:"id"`
	Name   string `json:"name"`
	Rarity string `json:"rarity"`
	Detail string `json:"detail"`
	IsNew  bool   `json:"isNew,omitempty"`
	Count  int    `json:"count,omitempty"`
}

type BunkerGachaSummary struct {
	TotalCount int `json:"totalCount"`
	SSRCount   int `json:"ssrCount"`
	SRCount    int `json:"srCount"`
	RCount     int `json:"rCount"`
	NewCount   int `json:"newCount"`
}

func bunkerBadRequest(code, msg string) error {
	return infraerrors.BadRequest(code, msg)
}

func bunkerValidateActor(actor BunkerActor) error {
	if strings.TrimSpace(actor.Key) == "" {
		return infraerrors.Unauthorized("unauthorized", "请先登录或启用试玩档案")
	}
	return nil
}

func bunkerActorLocks(actor BunkerActor, extra ...string) []string {
	keys := make([]string, 0, 2+len(extra))
	keys = append(keys, bunkerLockKey(actor.Key))
	if actor.UserID > 0 {
		keys = append(keys, pointsUserLockKey(actor.UserID))
	}
	keys = append(keys, extra...)
	return keys
}

func bunkerSitePointsEligibleTx(ctx context.Context, db *dbent.Client, userID int64, subsiteID *int64) (bool, *int64) {
	if userID <= 0 {
		return false, nil
	}
	if isActiveSubsiteOwnerTx(ctx, db, userID) {
		return false, nil
	}
	effSub, isSubUser, subGameEnabled, err := resolveEffectiveGameSubsiteTx(ctx, db, userID, subsiteID)
	if err != nil {
		return false, nil
	}
	inSubsite := isSubUser || (effSub != nil && *effSub > 0)
	if inSubsite {
		pol, pErr := readLotteryPolicyTx(ctx, db)
		if pErr != nil || !pol.AllowSubsiteUsers || !subGameEnabled {
			return false, effSub
		}
	}
	return true, effSub
}

// bunkerAwardOneTimeSiteMilestoneTx grants a strictly idempotent, one-time Sub2API Site Points
// reward for major bunker milestones (e.g. unlocking B5/B10, first ascension, alchemy mastery).
func bunkerAwardOneTimeSiteMilestoneTx(ctx context.Context, db *dbent.Client, actor BunkerActor, rec *BunkerUserRecord, milestoneKey string, rewardPoints int64, note string) (int64, int64) {
	if rewardPoints <= 0 || sliceContainsString(rec.Blob.Bunker.ClaimedSiteMilestones, milestoneKey) {
		return 0, 0
	}
	eligible, _ := bunkerSitePointsEligibleTx(ctx, db, actor.UserID, actor.SubsiteID)
	if !eligible {
		return 0, 0
	}
	accID, err := pointsUserAccount(ctx, db, actor.UserID, true)
	if err != nil || accID == "" {
		return 0, 0
	}
	ref := fmt.Sprintf("bunker:ms:%s:%d", milestoneKey, actor.UserID)
	var exists bool
	if err := pointsOne(ctx, db, `SELECT EXISTS(SELECT 1 FROM user_points_entries WHERE account_id=$1 AND reference_key=$2)`, []any{accID, ref}, &exists); err != nil {
		return 0, 0
	}
	rec.Blob.Bunker.ClaimedSiteMilestones = append(rec.Blob.Bunker.ClaimedSiteMilestones, milestoneKey)
	awarded := int64(0)
	if !exists {
		if _, err := db.ExecContext(ctx,
			`INSERT INTO user_points_entries(id, account_id, type, points, reference_key, note) VALUES($1, $2, 'quest_reward', $3, $4, $5)`,
			uuid.NewString(), accID, rewardPoints, ref, note,
		); err == nil {
			awarded = rewardPoints
		}
	}
	bal, _ := pointsBalance(ctx, db, accID)
	return awarded, bal
}

func bunkerPickRandomChip(rarities ...string) BunkerChipDef {
	return bunkerPickRandomChipInSet("", rarities...)
}

func bunkerPickRandomChipInSet(setID string, rarities ...string) BunkerChipDef {
	pool := make([]BunkerChipDef, 0, len(BunkerChipCatalog))
	for _, c := range BunkerChipCatalog {
		if setID != "" && c.SetID != setID {
			continue
		}
		for _, r := range rarities {
			if c.Rarity == r {
				pool = append(pool, c)
				break
			}
		}
	}
	if len(pool) == 0 && setID != "" {
		return bunkerPickRandomChipInSet("", rarities...)
	}
	if len(pool) == 0 {
		return BunkerChipCatalog[0]
	}
	return pool[randv2.IntN(len(pool))]
}

func bunkerPickRandomCrew(rarity string) BunkerCrewDef {
	pool := make([]BunkerCrewDef, 0, len(BunkerCrewCatalog))
	for _, c := range BunkerCrewCatalog {
		if c.Rarity == rarity {
			pool = append(pool, c)
		}
	}
	if len(pool) == 0 {
		return BunkerCrewCatalog[0]
	}
	return pool[randv2.IntN(len(pool))]
}

func bunkerGrantChip(b *BunkerCoreState, chipID string) bool {
	rec := b.Chips[chipID]
	if rec == nil || rec.Count <= 0 {
		b.Chips[chipID] = &BunkerChipSave{Count: 1, Level: 1}
		return true
	}
	rec.Count++
	return false
}

func bunkerGrantRandomOwnedCrewShard(b *BunkerCoreState) string {
	if len(b.Crew) == 0 {
		return ""
	}
	keys := make([]string, 0, len(b.Crew))
	for k := range b.Crew {
		keys = append(keys, k)
	}
	sort.Strings(keys)
	cid := keys[randv2.IntN(len(keys))]
	rec := b.Crew[cid]
	if rec == nil {
		return ""
	}
	rec.Shards++
	if def, ok := bunkerFindCrew(cid); ok {
		return def.Name
	}
	return "小马"
}

func (s *UsageService) GetBunkerView(ctx context.Context, actor BunkerActor, stationTokens int64) (*BunkerView, error) {
	if err := bunkerValidateActor(actor); err != nil {
		return nil, err
	}
	now := time.Now()
	tCtx := actor.tokenContext(stationTokens)
	var (
		out          *BunkerView
		needsPersist bool
	)
	err := s.pointsReadTransaction(ctx, func(db *dbent.Client) error {
		rec, err := ensureBunkerProfileTx(ctx, db, actor, now)
		if err != nil {
			return err
		}
		settled := settleCompletedBuildJobsTx(ctx, nil, actor, rec, now)
		synced := syncSub2APIRealtimeProgress(rec, tCtx, now)
		needsPersist = rec.Squished || settled > 0 || synced
		v, err := buildBunkerViewTx(ctx, db, rec, now, tCtx)
		out = v
		return err
	})
	if err != nil {
		return nil, err
	}
	// Persist one-time migrations, settled build jobs (including any site milestones), or newly accrued Sub2API speedup/XP.
	if needsPersist {
		_ = s.pointsTransactionForKeys(ctx, bunkerActorLocks(actor), func(db *dbent.Client) error {
			rec, found, lErr := loadBunkerProfileTx(ctx, db, actor.Key, now.UnixMilli())
			if lErr != nil || !found {
				return lErr
			}
			settled := settleCompletedBuildJobsTx(ctx, db, actor, rec, now)
			synced := syncSub2APIRealtimeProgress(rec, tCtx, now)
			if !rec.Squished && settled == 0 && !synced {
				return nil
			}
			if err := saveBunkerProfileTx(ctx, db, rec, now); err != nil {
				return err
			}
			if v, vErr := buildBunkerViewTx(ctx, db, rec, now, tCtx); vErr == nil {
				out = v
			}
			return nil
		})
	}
	return out, nil
}

func (s *UsageService) GetNeighborBunker(ctx context.Context, actor BunkerActor, targetUserID, targetName string) (*NeighborBunkerView, error) {
	if err := bunkerValidateActor(actor); err != nil {
		return nil, err
	}
	rawTarget := strings.TrimSpace(targetUserID)
	if rawTarget == "" || rawTarget == actor.Key || "u:"+rawTarget == actor.Key {
		return nil, bunkerBadRequest("visit_self", "这就是你自己的算力地堡哦")
	}
	now := time.Now()
	var out *NeighborBunkerView
	err := s.pointsReadTransaction(ctx, func(db *dbent.Client) error {
		v, err := buildNeighborBunkerTx(ctx, db, actor, rawTarget, targetName, now)
		out = v
		return err
	})
	return out, err
}

func buildNeighborBunkerTx(ctx context.Context, db *dbent.Client, actor BunkerActor, rawTarget, targetName string, now time.Time) (*NeighborBunkerView, error) {
	day := bunkerShanghaiDayKey(now)
	visitor, err := ensureBunkerProfileTx(ctx, db, actor, now)
	if err != nil {
		return nil, err
	}
	daily := ensureBunkerDaily(visitor.Blob, day)

	storedKey, err := findStoredNeighborKeyTx(ctx, db, rawTarget)
	if err != nil {
		return nil, err
	}
	var srcName string
	var srcBunker *BunkerCoreState
	if storedKey != "" {
		if targetRec, found, lErr := loadBunkerProfileTx(ctx, db, storedKey, now.UnixMilli()); lErr == nil && found {
			srcName = sanitizeBunkerDisplayName(targetRec.DisplayName, storedKey, targetRec.UserID)
			srcBunker = targetRec.Blob.Bunker
		}
	}
	if srcBunker == nil {
		srcName, srcBunker = synthesizeNeighborBunker(rawTarget, targetName, now.UnixMilli())
	}
	name := strings.TrimSpace(targetName)
	if name == "" || strings.Contains(name, "@") {
		name = srcName
	}
	m, _ := computeBunkerMetrics(srcBunker, now, bunkerShanghaiWeekKey(now), bunkerExtraCtx{})
	return &NeighborBunkerView{
		TargetUserID:        rawTarget,
		Name:                name,
		Era:                 m.Prestige.Era,
		EraTitle:            m.Prestige.EraTitle,
		Prosperity:          m.Prosperity,
		DeepestCode:         m.DeepestCode,
		HourlyYield:         m.HourlyYield,
		AdvisorVIPID:        m.AdvisorVIPID,
		HelpedToday:         sliceContainsString(daily.NeighborHelps, rawTarget),
		HelpsRemainingToday: max(0, BunkerMaxDailyNeighborHelps-len(daily.NeighborHelps)),
		Floors:              m.Floors,
		Crew:                m.Crew,
		VIPs:                m.VIPs,
	}, nil
}

// BunkerCheckin executes bunker daily check-in AND atomically syncs native Sub2API Site Points check-in
// for authenticated users (idempotent once per day via user_points_checkins unique constraint).
func (s *UsageService) BunkerCheckin(ctx context.Context, actor BunkerActor) (map[string]any, error) {
	if err := bunkerValidateActor(actor); err != nil {
		return nil, err
	}
	now := time.Now()
	day := bunkerShanghaiDayKey(now)
	prevDay := bunkerShanghaiPrevDayKey(now)
	var out map[string]any
	err := s.pointsTransactionForKeys(ctx, bunkerActorLocks(actor), func(db *dbent.Client) error {
		rec, err := ensureBunkerProfileTx(ctx, db, actor, now)
		if err != nil {
			return err
		}
		daily := ensureBunkerDaily(rec.Blob, day)
		awardedPoints := int64(0)
		streakBonusMsg := ""
		alreadyDone := daily.Checkin
		if !alreadyDone {
			daily.Checkin = true
			st := &rec.Blob.Bunker.Streak
			if st.LastDay == prevDay {
				st.Current++
			} else {
				st.Current = 1
			}
			if st.Current > st.Best {
				st.Best = st.Current
			}
			st.TotalCheckins++
			st.LastDay = day

			socialMult := 1.0
			if rec.Blob.Bunker.AdvisorVIPID == "doubao" {
				socialMult = 1.25
			}
			basePts := 15 + min(30, (st.Current-1)*3)
			awardedPoints = int64(math.Round(float64(basePts) * socialMult))
			bunkerAddPoints(rec, awardedPoints)
			rec.Blob.Bunker.Gacha.Tickets++
			bunkerAddSeasonXP(rec, 120)

			if st.Current%7 == 0 {
				rec.Blob.Bunker.Gacha.Tickets += 2
				rec.Blob.Bunker.VIPInvites++
				streakBonusMsg = fmt.Sprintf("连续 %d 天额外送 2 扭蛋币与 1 邀请函", st.Current)
			}
			if st.TotalCheckins%30 == 0 {
				st.MonthlyMedals++
				rec.Blob.Bunker.StarCores += 2
				rec.Blob.Bunker.TotalStarCoresEarned += 2
				streakBonusMsg = fmt.Sprintf("累计 %d 天颁授永久全勤勋章（全局 +5%%）与 2 星核", st.TotalCheckins)
			}
			if err := saveBunkerProfileTx(ctx, db, rec, now); err != nil {
				return err
			}
		}

		// Native Site Points check-in linkage for authenticated Sub2API users.
		siteAwarded := int64(0)
		siteBalance := int64(0)
		if eligible, _ := bunkerSitePointsEligibleTx(ctx, db, actor.UserID, actor.SubsiteID); eligible {
			if accID, aErr := pointsUserAccount(ctx, db, actor.UserID, true); aErr == nil && accID != "" {
				_, _, _ = settlePendingConsumptionPointsTx(ctx, db, actor.UserID, accID)
				if ckAwarded, ckErr := pointsCheckin(ctx, db, accID); ckErr == nil && ckAwarded {
					if pol, pErr := pointsPolicy(ctx, db); pErr == nil {
						siteAwarded = pol.CheckInPoints
					}
				}
				if bal, bErr := pointsBalance(ctx, db, accID); bErr == nil {
					siteBalance = bal
				}
			}
		}

		view, err := buildBunkerViewTx(ctx, db, rec, now, actor.tokenContext(0))
		if err != nil {
			return err
		}
		out = map[string]any{
			"awardedPoints":     awardedPoints,
			"alreadyDone":       alreadyDone,
			"streakBonusMsg":    streakBonusMsg,
			"balance":           rec.GamePoints,
			"sitePointsAwarded": siteAwarded,
			"sitePointsBalance": siteBalance,
			"engagement":        view,
		}
		return nil
	})
	return out, err
}

func (s *UsageService) BunkerUnlockFloor(ctx context.Context, actor BunkerActor, floorID string) (map[string]any, error) {
	if err := bunkerValidateActor(actor); err != nil {
		return nil, err
	}
	def, idx, ok := bunkerFindFloor(floorID)
	if !ok {
		return nil, bunkerBadRequest("unknown_floor", "未知楼层")
	}
	now := time.Now()
	nowMs := now.UnixMilli()
	var out map[string]any
	err := s.pointsTransactionForKeys(ctx, bunkerActorLocks(actor), func(db *dbent.Client) error {
		rec, err := ensureBunkerProfileTx(ctx, db, actor, now)
		if err != nil {
			return err
		}
		settleCompletedBuildJobsTx(ctx, db, actor, rec, now)
		cur := rec.Blob.Bunker.Floors[def.ID]
		if cur != nil && cur.Unlocked {
			view, vErr := buildBunkerViewTx(ctx, db, rec, now, actor.tokenContext(0))
			if vErr != nil {
				return vErr
			}
			out = map[string]any{"unlocked": false, "alreadyUnlocked": true, "balance": rec.GamePoints, "engagement": view}
			return nil
		}
		if findActiveBuildJob(rec.Blob, "bunker", "", def.ID) != nil {
			return bunkerBadRequest("already_building", fmt.Sprintf("%s %s 正在施工中", def.Code, def.Name))
		}
		maxCap := realmQueueMaxSlots(rec.Blob, "bunker")
		if countRealmActiveJobs(rec.Blob, "bunker") >= maxCap {
			return bunkerBadRequest("queue_full", fmt.Sprintf("地堡施工队列已满（%d/%d），请等待竣工或使用算力加速", maxCap, maxCap))
		}
		if minEra := bunkerFloorMinEra(def); minEra > rec.Blob.Bunker.Era {
			return bunkerBadRequest("era_locked", fmt.Sprintf("需先飞升至纪元 %d 才可掘进「%s %s」", minEra, def.Code, def.Name))
		}
		if idx > 0 {
			prev := BunkerFloorCatalog[idx-1]
			if pf := rec.Blob.Bunker.Floors[prev.ID]; pf == nil || !pf.Unlocked {
				return bunkerBadRequest("previous_floor_locked", fmt.Sprintf("请先开挖上一层「%s %s」", prev.Code, prev.Name))
			}
		}
		_, bonuses := computeBunkerMetrics(rec.Blob.Bunker, now, bunkerShanghaiWeekKey(now), bunkerExtraCtx{})
		cost := int64(0)
		if def.UnlockCost > 0 {
			cost = bunkerMax64(int64(10), int64(math.Round(float64(def.UnlockCost)*bonuses.EraCostMult*(1.0-bonuses.DrillingDiscount))))
		}
		if rec.GamePoints < cost {
			return bunkerBadRequest("insufficient_points", fmt.Sprintf("词元币不足，开挖 %s 需要 %d 词元币", def.Code, cost))
		}
		rec.GamePoints -= cost
		durSec := bunkerFloorBuildDurationSec(idx, 1, true, bunkerBuildSpeedBonusPct(rec.Blob.Bunker))
		job := BuildJobSave{
			ID:          fmt.Sprintf("bld_b_%s_%d", def.ID, nowMs),
			Realm:       "bunker",
			Kind:        "unlock",
			TargetID:    def.ID,
			TargetName:  fmt.Sprintf("%s %s", def.Code, def.Name),
			TargetLevel: 1,
			StartedAt:   nowMs,
			EndsAt:      nowMs + int64(durSec)*1000,
			TotalSec:    durSec,
		}
		rec.Blob.BuildQueue = append(rec.Blob.BuildQueue, job)
		if err := saveBunkerProfileTx(ctx, db, rec, now); err != nil {
			return err
		}
		view, err := buildBunkerViewTx(ctx, db, rec, now, actor.tokenContext(0))
		if err != nil {
			return err
		}
		out = map[string]any{
			"unlocked":   false,
			"queued":     true,
			"job":        toBuildJobView(job, nowMs),
			"cost":       cost,
			"balance":    rec.GamePoints,
			"engagement": view,
		}
		return nil
	})
	return out, err
}

func (s *UsageService) BunkerUpgradeFloor(ctx context.Context, actor BunkerActor, floorID string) (map[string]any, error) {
	if err := bunkerValidateActor(actor); err != nil {
		return nil, err
	}
	def, idx, ok := bunkerFindFloor(floorID)
	if !ok {
		return nil, bunkerBadRequest("unknown_floor", "未知楼层")
	}
	now := time.Now()
	nowMs := now.UnixMilli()
	var out map[string]any
	err := s.pointsTransactionForKeys(ctx, bunkerActorLocks(actor), func(db *dbent.Client) error {
		rec, err := ensureBunkerProfileTx(ctx, db, actor, now)
		if err != nil {
			return err
		}
		settleCompletedBuildJobsTx(ctx, db, actor, rec, now)
		cur := rec.Blob.Bunker.Floors[def.ID]
		maxLv := bunkerFloorMaxLevelForEra(def.MaxLevel, rec.Blob.Bunker.Era)
		if cur == nil || !cur.Unlocked {
			return bunkerBadRequest("floor_locked", fmt.Sprintf("请先开挖解锁 %s", def.Code))
		}
		if cur.Level >= maxLv {
			return bunkerBadRequest("floor_max_level", fmt.Sprintf("%s 已升至本纪元上限 Lv.%d", def.Code, maxLv))
		}
		if findActiveBuildJob(rec.Blob, "bunker", "", def.ID) != nil {
			return bunkerBadRequest("already_building", fmt.Sprintf("%s %s 正在升级施工中", def.Code, def.Name))
		}
		maxCap := realmQueueMaxSlots(rec.Blob, "bunker")
		if countRealmActiveJobs(rec.Blob, "bunker") >= maxCap {
			return bunkerBadRequest("queue_full", fmt.Sprintf("地堡施工队列已满（%d/%d），请等待竣工或使用算力加速", maxCap, maxCap))
		}
		_, bonuses := computeBunkerMetrics(rec.Blob.Bunker, now, bunkerShanghaiWeekKey(now), bunkerExtraCtx{})
		rawCost := bunkerFloorUpgradeCostForLevel(def, cur.Level)
		cost := bunkerMax64(int64(10), int64(math.Round(float64(rawCost)*bonuses.EraCostMult*(1.0-bonuses.DrillingDiscount))))
		if rec.GamePoints < cost {
			return bunkerBadRequest("insufficient_points", fmt.Sprintf("词元币不足，升至 Lv.%d 需要 %d 词元币", cur.Level+1, cost))
		}
		rec.GamePoints -= cost
		targetLv := cur.Level + 1
		durSec := bunkerFloorBuildDurationSec(idx, targetLv, false, bunkerBuildSpeedBonusPct(rec.Blob.Bunker))
		job := BuildJobSave{
			ID:          fmt.Sprintf("bld_b_%s_%d", def.ID, nowMs),
			Realm:       "bunker",
			Kind:        "upgrade",
			TargetID:    def.ID,
			TargetName:  fmt.Sprintf("%s %s → Lv.%d", def.Code, def.Name, targetLv),
			TargetLevel: targetLv,
			StartedAt:   nowMs,
			EndsAt:      nowMs + int64(durSec)*1000,
			TotalSec:    durSec,
		}
		rec.Blob.BuildQueue = append(rec.Blob.BuildQueue, job)
		if err := saveBunkerProfileTx(ctx, db, rec, now); err != nil {
			return err
		}
		view, err := buildBunkerViewTx(ctx, db, rec, now, actor.tokenContext(0))
		if err != nil {
			return err
		}
		out = map[string]any{
			"upgraded":   false,
			"queued":     true,
			"job":        toBuildJobView(job, nowMs),
			"floorId":    def.ID,
			"targetLv":   targetLv,
			"cost":       cost,
			"balance":    rec.GamePoints,
			"engagement": view,
		}
		return nil
	})
	return out, err
}

func (s *UsageService) BunkerUpgradeTech(ctx context.Context, actor BunkerActor, techID string) (map[string]any, error) {
	if err := bunkerValidateActor(actor); err != nil {
		return nil, err
	}
	def, ok := bunkerFindTech(techID)
	if !ok {
		return nil, bunkerBadRequest("unknown_tech", "未知地堡科技")
	}
	now := time.Now()
	nowMs := now.UnixMilli()
	var out map[string]any
	err := s.pointsTransactionForKeys(ctx, bunkerActorLocks(actor), func(db *dbent.Client) error {
		rec, err := ensureBunkerProfileTx(ctx, db, actor, now)
		if err != nil {
			return err
		}
		settleCompletedBuildJobsTx(ctx, db, actor, rec, now)
		cur := rec.Blob.Bunker.Tech[def.ID]
		costPtr := bunkerTechNextCost(def, cur)
		if costPtr == nil {
			return bunkerBadRequest("tech_max_level", fmt.Sprintf("%s 已研发至满级", def.Name))
		}
		if findActiveBuildJob(rec.Blob, "bunker", "tech", def.ID) != nil {
			return bunkerBadRequest("already_building", fmt.Sprintf("科技「%s」正在研发中", def.Name))
		}
		maxCap := realmQueueMaxSlots(rec.Blob, "bunker")
		if countRealmActiveJobs(rec.Blob, "bunker") >= maxCap {
			return bunkerBadRequest("queue_full", fmt.Sprintf("地堡施工队列已满（%d/%d），请等待竣工或使用算力加速", maxCap, maxCap))
		}
		cost := *costPtr
		if rec.GamePoints < cost {
			return bunkerBadRequest("insufficient_points", fmt.Sprintf("词元币不足，研发需 %d 词元币", cost))
		}
		rec.GamePoints -= cost
		targetLv := cur + 1
		durSec := bunkerTechBuildDurationSec(targetLv, bunkerBuildSpeedBonusPct(rec.Blob.Bunker))
		job := BuildJobSave{
			ID:          fmt.Sprintf("bld_t_%s_%d", def.ID, nowMs),
			Realm:       "bunker",
			Kind:        "tech",
			TargetID:    def.ID,
			TargetName:  fmt.Sprintf("%s → Lv.%d", def.Name, targetLv),
			TargetLevel: targetLv,
			StartedAt:   nowMs,
			EndsAt:      nowMs + int64(durSec)*1000,
			TotalSec:    durSec,
		}
		rec.Blob.BuildQueue = append(rec.Blob.BuildQueue, job)
		if err := saveBunkerProfileTx(ctx, db, rec, now); err != nil {
			return err
		}
		view, err := buildBunkerViewTx(ctx, db, rec, now, actor.tokenContext(0))
		if err != nil {
			return err
		}
		out = map[string]any{
			"upgraded":   false,
			"queued":     true,
			"job":        toBuildJobView(job, nowMs),
			"techId":     def.ID,
			"targetLv":   targetLv,
			"cost":       cost,
			"balance":    rec.GamePoints,
			"engagement": view,
		}
		return nil
	})
	return out, err
}

func (s *UsageService) BunkerCollectIdleYield(ctx context.Context, actor BunkerActor) (map[string]any, error) {
	if err := bunkerValidateActor(actor); err != nil {
		return nil, err
	}
	now := time.Now()
	var out map[string]any
	err := s.pointsTransactionForKeys(ctx, bunkerActorLocks(actor), func(db *dbent.Client) error {
		rec, err := ensureBunkerProfileTx(ctx, db, actor, now)
		if err != nil {
			return err
		}
		tCtx := actor.tokenContext(0)
		metrics, bonuses := computeBunkerMetrics(rec.Blob.Bunker, now, bunkerShanghaiWeekKey(now), bunkerExtraCtx{
			PersonalWeeklyTokens:   tCtx.PersonalWeeklyTokens,
			PersonalLifetimeTokens: tCtx.PersonalLifetimeTokens,
			StarshipBunkerBonusPct: starshipBunkerBonusPct(rec.Blob.Starship, rec.Blob.Bunker),
		})
		collected := metrics.PendingCollect
		critical := false
		if collected > 0 {
			collected += bonuses.CollectFlatBonus
			if randv2.Float64()*100 < float64(bonuses.CritChancePct) {
				critical = true
				collected = int64(math.Round(float64(collected) * 1.5))
			}
			bunkerAddPoints(rec, collected)
			bunkerAddSeasonXP(rec, 20)
			rec.Blob.Bunker.LastCollectAt = now.UnixMilli()
			if err := saveBunkerProfileTx(ctx, db, rec, now); err != nil {
				return err
			}
		}
		view, err := buildBunkerViewTx(ctx, db, rec, now, tCtx)
		if err != nil {
			return err
		}
		out = map[string]any{
			"collected":  collected,
			"critical":   critical,
			"balance":    rec.GamePoints,
			"engagement": view,
		}
		return nil
	})
	return out, err
}

// BunkerClaimTokenAirdrop converts incremental real Sub2API token consumption into bunker supply crates.
func (s *UsageService) BunkerClaimTokenAirdrop(ctx context.Context, actor BunkerActor) (map[string]any, error) {
	if err := bunkerValidateActor(actor); err != nil {
		return nil, err
	}
	now := time.Now()
	day := bunkerShanghaiDayKey(now)
	var out map[string]any
	err := s.pointsTransactionForKeys(ctx, bunkerActorLocks(actor), func(db *dbent.Client) error {
		rec, err := ensureBunkerProfileTx(ctx, db, actor, now)
		if err != nil {
			return err
		}
		daily := ensureBunkerDaily(rec.Blob, day)
		tCtx := actor.tokenContext(0)
		lifetime := bunkerMax64(int64(0), tCtx.PersonalLifetimeTokens)
		remainingDaily := max(0, BunkerAirdropMaxDailyCrates-daily.AirdropClaimsToday)
		if remainingDaily <= 0 {
			return bunkerBadRequest("airdrop_daily_cap", fmt.Sprintf("今日算力补给箱已领满（%d/%d），明日重置", BunkerAirdropMaxDailyCrates, BunkerAirdropMaxDailyCrates))
		}
		var pendingTokens int64
		isBootstrap := !rec.Blob.Bunker.AirdropBaselineInit
		if isBootstrap {
			pendingTokens = min(lifetime, BunkerAirdropTokensPerCrate*2)
		} else if lifetime > rec.Blob.Bunker.LastAirdropTokens {
			pendingTokens = lifetime - rec.Blob.Bunker.LastAirdropTokens
		}
		crates := min(remainingDaily, int(pendingTokens/BunkerAirdropTokensPerCrate))
		if crates <= 0 {
			need := BunkerAirdropTokensPerCrate - (pendingTokens % BunkerAirdropTokensPerCrate)
			return bunkerBadRequest("airdrop_not_ready", fmt.Sprintf("还差约 %dK 真实 API Token 即可拆开下一个算力补给箱", bunkerMax64(int64(1), need/1000)))
		}

		if isBootstrap {
			rec.Blob.Bunker.AirdropBaselineInit = true
			rec.Blob.Bunker.LastAirdropTokens = lifetime
		} else {
			rec.Blob.Bunker.LastAirdropTokens += int64(crates) * BunkerAirdropTokensPerCrate
			if rec.Blob.Bunker.LastAirdropTokens > lifetime {
				rec.Blob.Bunker.LastAirdropTokens = lifetime
			}
		}
		daily.AirdropClaimsToday += crates

		pts := int64(crates) * BunkerAirdropPointsPerCrate
		tickets := crates / 3
		invites := crates / 6
		shards := 0
		var shardName string
		for i := 0; i < crates && shards < 2; i++ {
			if randv2.Float64() < 0.25 {
				if name := bunkerGrantRandomOwnedCrewShard(rec.Blob.Bunker); name != "" {
					shards++
					shardName = name
				}
			}
		}
		bunkerAddPoints(rec, pts)
		rec.Blob.Bunker.Gacha.Tickets += tickets
		rec.Blob.Bunker.VIPInvites += invites
		bunkerAddSeasonXP(rec, crates*15)

		if err := saveBunkerProfileTx(ctx, db, rec, now); err != nil {
			return err
		}
		view, err := buildBunkerViewTx(ctx, db, rec, now, tCtx)
		if err != nil {
			return err
		}
		extras := []string{}
		if tickets > 0 {
			extras = append(extras, fmt.Sprintf("%d 扭蛋币", tickets))
		}
		if invites > 0 {
			extras = append(extras, fmt.Sprintf("%d 邀请函", invites))
		}
		if shards > 0 {
			extras = append(extras, fmt.Sprintf("%s碎片 +%d", shardName, shards))
		}
		out = map[string]any{
			"claimed":       true,
			"crates":        crates,
			"awardedPoints": pts,
			"tickets":       tickets,
			"invites":       invites,
			"shards":        shards,
			"extraText":     strings.Join(extras, "、"),
			"balance":       rec.GamePoints,
			"engagement":    view,
		}
		return nil
	})
	return out, err
}

// BunkerUpgradeCoreOverdrive provides an endgame sink & cross-era prestige rank once B10 reaches Lv.10.
func (s *UsageService) BunkerUpgradeCoreOverdrive(ctx context.Context, actor BunkerActor) (map[string]any, error) {
	if err := bunkerValidateActor(actor); err != nil {
		return nil, err
	}
	now := time.Now()
	var out map[string]any
	err := s.pointsTransactionForKeys(ctx, bunkerActorLocks(actor), func(db *dbent.Client) error {
		rec, err := ensureBunkerProfileTx(ctx, db, actor, now)
		if err != nil {
			return err
		}
		tCtx := actor.tokenContext(0)
		metrics, _ := computeBunkerMetrics(rec.Blob.Bunker, now, bunkerShanghaiWeekKey(now), bunkerExtraCtx{
			PersonalWeeklyTokens:   tCtx.PersonalWeeklyTokens,
			PersonalLifetimeTokens: tCtx.PersonalLifetimeTokens,
		})
		if !metrics.CoreOverdrive.Unlocked {
			return bunkerBadRequest("overdrive_locked", metrics.CoreOverdrive.UnlockHint)
		}
		if metrics.CoreOverdrive.NextCost == nil {
			return bunkerBadRequest("overdrive_max", fmt.Sprintf("奇点炉心已达最高阶位 +%d", BunkerCoreOverdriveMaxRank))
		}
		cost := *metrics.CoreOverdrive.NextCost
		if rec.GamePoints < cost {
			return bunkerBadRequest("insufficient_points", fmt.Sprintf("积分不足，调谐至 +%d 阶需要 %d 积分", rec.Blob.Bunker.CoreOverdriveRank+1, cost))
		}
		rec.GamePoints -= cost
		rec.Blob.Bunker.CoreOverdriveRank++
		rec.Blob.Bunker.StarCores++
		rec.Blob.Bunker.TotalStarCoresEarned++
		rec.Blob.Bunker.Gacha.Tickets++
		bunkerAddSeasonXP(rec, 40)
		if err := saveBunkerProfileTx(ctx, db, rec, now); err != nil {
			return err
		}
		view, err := buildBunkerViewTx(ctx, db, rec, now, tCtx)
		if err != nil {
			return err
		}
		out = map[string]any{
			"upgraded":   true,
			"newRank":    rec.Blob.Bunker.CoreOverdriveRank,
			"cost":       cost,
			"balance":    rec.GamePoints,
			"engagement": view,
		}
		return nil
	})
	return out, err
}

func (s *UsageService) BunkerHandleEvent(ctx context.Context, actor BunkerActor, kind string) (map[string]any, error) {
	if err := bunkerValidateActor(actor); err != nil {
		return nil, err
	}
	spec, ok := BunkerEventRewards[kind]
	if !ok {
		return nil, bunkerBadRequest("unknown_event", "未知地堡事件类型")
	}
	now := time.Now()
	day := bunkerShanghaiDayKey(now)
	var out map[string]any
	err := s.pointsTransactionForKeys(ctx, bunkerActorLocks(actor), func(db *dbent.Client) error {
		rec, err := ensureBunkerProfileTx(ctx, db, actor, now)
		if err != nil {
			return err
		}
		daily := ensureBunkerDaily(rec.Blob, day)
		_, bonuses := computeBunkerMetrics(rec.Blob.Bunker, now, bunkerShanghaiWeekKey(now), bunkerExtraCtx{})
		awarded := int64(0)
		critical := false
		extraDrop := ""
		reachedLimit := daily.EventsHandled >= BunkerMaxDailyEvents
		if !reachedLimit {
			daily.EventsHandled++
			awarded = int64(math.Round(float64(spec.Points+int64(bonuses.EventPointsBonus)) * bonuses.FeverMult))
			if randv2.Float64()*100 < float64(bonuses.CritChancePct) {
				critical = true
				awarded = int64(math.Round(float64(awarded) * 1.5))
			}
			if spec.TicketChance > 0 && randv2.Float64() < spec.TicketChance {
				rec.Blob.Bunker.Gacha.Tickets++
				extraDrop = "扭蛋币 +1"
			} else if spec.ShardChance > 0 && randv2.Float64() < spec.ShardChance {
				if cname := bunkerGrantRandomOwnedCrewShard(rec.Blob.Bunker); cname != "" {
					extraDrop = cname + "碎片 +1"
				}
			}
			bunkerAddPoints(rec, awarded)
			bunkerAddSeasonXP(rec, 8)
			rec.Blob.Bunker.Stats.EventsTotal++
			if err := saveBunkerProfileTx(ctx, db, rec, now); err != nil {
				return err
			}
		}
		view, err := buildBunkerViewTx(ctx, db, rec, now, actor.tokenContext(0))
		if err != nil {
			return err
		}
		out = map[string]any{
			"kind":               kind,
			"label":              spec.Label,
			"awardedPoints":      awarded,
			"critical":           critical,
			"extraDrop":          extraDrop,
			"reachedLimit":       reachedLimit,
			"eventsHandledToday": daily.EventsHandled,
			"maxDailyEvents":     BunkerMaxDailyEvents,
			"balance":            rec.GamePoints,
			"engagement":         view,
		}
		return nil
	})
	return out, err
}

func (s *UsageService) BunkerStartExpedition(ctx context.Context, actor BunkerActor, missionID, crewID string) (map[string]any, error) {
	if err := bunkerValidateActor(actor); err != nil {
		return nil, err
	}
	mission, ok := bunkerFindExpedition(missionID)
	if !ok {
		return nil, bunkerBadRequest("unknown_expedition", "未知远征路线")
	}
	crewDef, ok := bunkerFindCrew(crewID)
	if !ok {
		return nil, bunkerBadRequest("crew_not_owned", "请派遣已拥有的小马船员")
	}
	now := time.Now()
	var out map[string]any
	err := s.pointsTransactionForKeys(ctx, bunkerActorLocks(actor), func(db *dbent.Client) error {
		rec, err := ensureBunkerProfileTx(ctx, db, actor, now)
		if err != nil {
			return err
		}
		if rec.Blob.Bunker.Crew[crewID] == nil {
			return bunkerBadRequest("crew_not_owned", "请派遣已拥有的小马船员")
		}
		metrics, bonuses := computeBunkerMetrics(rec.Blob.Bunker, now, bunkerShanghaiWeekKey(now), bunkerExtraCtx{})
		if len(rec.Blob.Bunker.Expeditions) >= metrics.Expeditions.MaxSlots {
			return bunkerBadRequest("expedition_slots_full", fmt.Sprintf("最多同时派遣 %d 支远征队", metrics.Expeditions.MaxSlots))
		}
		for _, e := range rec.Blob.Bunker.Expeditions {
			if e.CrewID == crewID {
				return bunkerBadRequest("crew_busy", fmt.Sprintf("%s 正在执行远征任务", crewDef.Name))
			}
		}
		durSec := max(60, int(math.Round(float64(mission.DurationSec)*bonuses.ExpDurationMult)))
		nowMs := now.UnixMilli()
		entry := BunkerExpeditionSave{
			ID:        fmt.Sprintf("exp_%s_%04x", strconv.FormatInt(nowMs, 36), randv2.IntN(0xffff)),
			MissionID: mission.ID,
			CrewID:    crewID,
			StartedAt: nowMs,
			EndsAt:    nowMs + int64(durSec)*1000,
		}
		rec.Blob.Bunker.Expeditions = append(rec.Blob.Bunker.Expeditions, entry)
		if err := saveBunkerProfileTx(ctx, db, rec, now); err != nil {
			return err
		}
		view, err := buildBunkerViewTx(ctx, db, rec, now, actor.tokenContext(0))
		if err != nil {
			return err
		}
		out = map[string]any{"started": true, "expedition": entry, "engagement": view}
		return nil
	})
	return out, err
}

func (s *UsageService) BunkerClaimExpedition(ctx context.Context, actor BunkerActor, expeditionID string) (map[string]any, error) {
	if err := bunkerValidateActor(actor); err != nil {
		return nil, err
	}
	now := time.Now()
	nowMs := now.UnixMilli()
	var out map[string]any
	err := s.pointsTransactionForKeys(ctx, bunkerActorLocks(actor), func(db *dbent.Client) error {
		rec, err := ensureBunkerProfileTx(ctx, db, actor, now)
		if err != nil {
			return err
		}
		idx := -1
		for i, e := range rec.Blob.Bunker.Expeditions {
			if e.ID == expeditionID {
				idx = i
				break
			}
		}
		if idx < 0 {
			return bunkerBadRequest("expedition_not_found", "未找到该远征记录")
		}
		entry := rec.Blob.Bunker.Expeditions[idx]
		if entry.EndsAt > nowMs {
			return bunkerBadRequest("expedition_not_ready", "远征小队仍在返航途中")
		}
		mission, ok := bunkerFindExpedition(entry.MissionID)
		if !ok {
			mission = BunkerExpeditionCatalog[0]
		}
		crewDef, hasCrewDef := bunkerFindCrew(entry.CrewID)
		crewRec := rec.Blob.Bunker.Crew[entry.CrewID]
		_, bonuses := computeBunkerMetrics(rec.Blob.Bunker, now, bunkerShanghaiWeekKey(now), bunkerExtraCtx{})

		stars := 1
		if crewRec != nil && crewRec.Stars > 1 {
			stars = crewRec.Stars
		}
		greatChance := math.Min(0.75, float64(stars)*0.14)
		greatSuccess := randv2.Float64() < greatChance
		mult := bonuses.ExpRewardMult
		if greatSuccess {
			mult *= 1.5
		}
		pts := int64(math.Round(float64(mission.Points) * mult))
		tickets := mission.Tickets
		if mission.Tickets == 0 && randv2.Float64() < mission.TicketChance {
			tickets++
		}
		if greatSuccess {
			tickets++
		}

		bunkerAddPoints(rec, pts)
		bunkerAddSeasonXP(rec, mission.SeasonXP)
		rec.Blob.Bunker.Gacha.Tickets += tickets
		rec.Blob.Bunker.VIPInvites += mission.Invites
		rec.Blob.Bunker.StarCores += mission.StarCores
		rec.Blob.Bunker.TotalStarCoresEarned += mission.StarCores
		rec.Blob.Bunker.Stats.ExpeditionsDone++

		dustGain := int64(15)
		switch mission.ID {
		case "exp_2h":
			dustGain = 35
		case "exp_8h":
			dustGain = 75
		case "exp_24h":
			dustGain = 140
		}
		if greatSuccess {
			dustGain = int64(math.Round(float64(dustGain) * 1.4))
		}
		rec.Blob.Bunker.Materials.ChipDust += dustGain

		extras := []string{fmt.Sprintf("%d 芯片粉尘", dustGain)}
		if tickets > 0 {
			extras = append(extras, fmt.Sprintf("%d 扭蛋币", tickets))
		}
		if mission.Invites > 0 {
			extras = append(extras, fmt.Sprintf("%d 邀请函", mission.Invites))
		}
		if mission.StarCores > 0 {
			extras = append(extras, fmt.Sprintf("%d 星核", mission.StarCores))
		}
		crewName := "远征队"
		if hasCrewDef {
			crewName = crewDef.Name
		}
		if crewRec != nil && randv2.Float64() < mission.ShardChance {
			addShards := 2
			if mission.ID == "exp_8h" {
				addShards = 3
			} else if mission.ID == "exp_24h" {
				addShards = 5
			}
			if greatSuccess {
				addShards += 2
			}
			crewRec.Shards += addShards
			extras = append(extras, fmt.Sprintf("%s碎片 +%d", crewName, addShards))
		}
		if mission.GrantChip {
			pick := bunkerPickRandomChip("SR", "SSR")
			bunkerGrantChip(rec.Blob.Bunker, pick.ID)
			extras = append(extras, fmt.Sprintf("芯片「%s」", pick.Name))
		}
		rec.Blob.Bunker.Expeditions = append(rec.Blob.Bunker.Expeditions[:idx], rec.Blob.Bunker.Expeditions[idx+1:]...)
		if err := saveBunkerProfileTx(ctx, db, rec, now); err != nil {
			return err
		}
		view, err := buildBunkerViewTx(ctx, db, rec, now, actor.tokenContext(0))
		if err != nil {
			return err
		}
		extraStr := ""
		if len(extras) > 0 {
			extraStr = "与 " + strings.Join(extras, "、")
		}
		out = map[string]any{
			"claimed":       true,
			"greatSuccess":  greatSuccess,
			"awardedPoints": pts,
			"gainedDust":    dustGain,
			"report":        fmt.Sprintf("%s%s，带回 %d 词元币%s", crewName, mission.Flavor, pts, extraStr),
			"engagement":    view,
		}
		return nil
	})
	return out, err
}

func (s *UsageService) BunkerClaimSeasonReward(ctx context.Context, actor BunkerActor, level int) (map[string]any, error) {
	if err := bunkerValidateActor(actor); err != nil {
		return nil, err
	}
	if level < 1 || level > BunkerSeasonMaxLevel {
		return nil, bunkerBadRequest("invalid_season_level", "无效赛季等级")
	}
	now := time.Now()
	var out map[string]any
	err := s.pointsTransactionForKeys(ctx, bunkerActorLocks(actor), func(db *dbent.Client) error {
		rec, err := ensureBunkerProfileTx(ctx, db, actor, now)
		if err != nil {
			return err
		}
		curLv := min(BunkerSeasonMaxLevel, rec.Blob.Bunker.Season.XP/BunkerSeasonXPPerLevel)
		if curLv < level {
			return bunkerBadRequest("season_level_locked", fmt.Sprintf("当前赛季等级 Lv.%d，尚未达成 Lv.%d", curLv, level))
		}
		if sliceContainsInt(rec.Blob.Bunker.Season.ClaimedLevels, level) {
			view, vErr := buildBunkerViewTx(ctx, db, rec, now, actor.tokenContext(0))
			if vErr != nil {
				return vErr
			}
			out = map[string]any{"claimed": false, "alreadyClaimed": true, "engagement": view}
			return nil
		}
		rw := bunkerSeasonRewardForLevel(level)
		rec.Blob.Bunker.Season.ClaimedLevels = append(rec.Blob.Bunker.Season.ClaimedLevels, level)
		bunkerAddPoints(rec, rw.Points)
		rec.Blob.Bunker.Gacha.Tickets += rw.Tickets
		rec.Blob.Bunker.VIPInvites += rw.Invites
		rec.Blob.Bunker.StarCores += rw.StarCores
		rec.Blob.Bunker.TotalStarCoresEarned += rw.StarCores
		if err := saveBunkerProfileTx(ctx, db, rec, now); err != nil {
			return err
		}
		view, err := buildBunkerViewTx(ctx, db, rec, now, actor.tokenContext(0))
		if err != nil {
			return err
		}
		out = map[string]any{"claimed": true, "level": level, "rewardSummary": rw.Summary, "engagement": view}
		return nil
	})
	return out, err
}

func (s *UsageService) BunkerClaimAchievement(ctx context.Context, actor BunkerActor, achievementID string) (map[string]any, error) {
	if err := bunkerValidateActor(actor); err != nil {
		return nil, err
	}
	def, ok := bunkerFindAchievement(achievementID)
	if !ok {
		return nil, bunkerBadRequest("unknown_achievement", "未知成就")
	}
	now := time.Now()
	var out map[string]any
	err := s.pointsTransactionForKeys(ctx, bunkerActorLocks(actor), func(db *dbent.Client) error {
		rec, err := ensureBunkerProfileTx(ctx, db, actor, now)
		if err != nil {
			return err
		}
		if sliceContainsString(rec.Blob.Bunker.ClaimedAchievements, def.ID) {
			view, vErr := buildBunkerViewTx(ctx, db, rec, now, actor.tokenContext(0))
			if vErr != nil {
				return vErr
			}
			out = map[string]any{"claimed": false, "alreadyClaimed": true, "engagement": view}
			return nil
		}
		metrics, _ := computeBunkerMetrics(rec.Blob.Bunker, now, bunkerShanghaiWeekKey(now), bunkerExtraCtx{})
		completed := false
		for _, a := range metrics.Achievements.List {
			if a.ID == def.ID {
				completed = a.Completed
				break
			}
		}
		if !completed {
			return bunkerBadRequest("achievement_locked", "尚未达成该成就目标")
		}
		rec.Blob.Bunker.ClaimedAchievements = append(rec.Blob.Bunker.ClaimedAchievements, def.ID)
		bunkerAddPoints(rec, def.Points)
		rec.Blob.Bunker.Gacha.Tickets += def.Tickets
		rec.Blob.Bunker.StarCores += def.StarCores
		rec.Blob.Bunker.TotalStarCoresEarned += def.StarCores
		bunkerAddSeasonXP(rec, 40)
		if err := saveBunkerProfileTx(ctx, db, rec, now); err != nil {
			return err
		}
		view, err := buildBunkerViewTx(ctx, db, rec, now, actor.tokenContext(0))
		if err != nil {
			return err
		}
		summary := fmt.Sprintf("%d 积分", def.Points)
		if def.Tickets > 0 {
			summary += fmt.Sprintf(" + %d 扭蛋币", def.Tickets)
		}
		if def.StarCores > 0 {
			summary += fmt.Sprintf(" + %d 星核", def.StarCores)
		}
		summary += " + 永久产速 +1%"
		out = map[string]any{"claimed": true, "achievementId": def.ID, "rewardSummary": summary, "engagement": view}
		return nil
	})
	return out, err
}

func (s *UsageService) BunkerAscend(ctx context.Context, actor BunkerActor) (map[string]any, error) {
	if err := bunkerValidateActor(actor); err != nil {
		return nil, err
	}
	now := time.Now()
	var out map[string]any
	err := s.pointsTransactionForKeys(ctx, bunkerActorLocks(actor), func(db *dbent.Client) error {
		rec, err := ensureBunkerProfileTx(ctx, db, actor, now)
		if err != nil {
			return err
		}
		metrics, _ := computeBunkerMetrics(rec.Blob.Bunker, now, bunkerShanghaiWeekKey(now), bunkerExtraCtx{})
		if !metrics.Prestige.CanAscend {
			p := metrics.Prestige
			return bunkerBadRequest("ascend_locked", fmt.Sprintf(
				"飞升需同时达成：开挖本纪元全部 %d 层(%d/%d)、%s 满级(%d/%d)、地下总等级(%d/%d)、繁荣度(%d/%d)",
				p.ReqUnderground, p.UnlockedUnderground, p.ReqUnderground,
				p.ReqCapstoneCode, p.CurCapstoneLevel, p.ReqCapstoneLevel,
				p.CurTotalUndergroundLevel, p.ReqTotalUndergroundLevel,
				metrics.Prosperity, p.ReqProsperity,
			))
		}
		gainCores := metrics.Prestige.AscendRewardCores
		rec.Blob.Bunker.Era++
		rec.Blob.Bunker.StarCores += gainCores
		rec.Blob.Bunker.TotalStarCoresEarned += gainCores
		for _, f := range BunkerFloorCatalog {
			open := f.ID == "surface" || f.ID == "m1" || f.ID == "b1" || f.ID == "b2"
			var prevChips []string
			if old := rec.Blob.Bunker.Floors[f.ID]; old != nil {
				prevChips = old.Chips
			}
			chips := []string{}
			lv := 0
			if open {
				lv = 1
				if len(prevChips) > 0 {
					chips = []string{prevChips[0]}
				}
			}
			rec.Blob.Bunker.Floors[f.ID] = &BunkerFloorSave{Unlocked: open, Level: lv, Chips: chips}
		}
		for _, c := range rec.Blob.Bunker.Crew {
			if c != nil && c.AssignedFloor != "" {
				if f := rec.Blob.Bunker.Floors[c.AssignedFloor]; f == nil || !f.Unlocked {
					c.AssignedFloor = ""
				}
			}
		}
		starterPoints := int64(100 + rec.Blob.Bunker.Relics["relic_drill"]*80)
		rec.GamePoints = starterPoints
		rec.Blob.Bunker.LastCollectAt = now.UnixMilli()
		// Clear any pending bunker floor/tech build jobs upon ascending to a new Era
		keptJobs := make([]BuildJobSave, 0, len(rec.Blob.BuildQueue))
		for _, j := range rec.Blob.BuildQueue {
			if j.Realm != "bunker" {
				keptJobs = append(keptJobs, j)
			}
		}
		rec.Blob.BuildQueue = keptJobs
		bunkerAddSeasonXP(rec, 150)
		siteAwarded := int64(0)
		siteBalance := int64(0)
		if rec.Blob.Bunker.Era >= 2 {
			siteAwarded, siteBalance = bunkerAwardOneTimeSiteMilestoneTx(ctx, db, actor, rec, "first_ascend", BunkerSiteMilestoneAscendPts, "地堡首次完成全 10 层纪元飞升里程碑奖励")
		}
		if err := saveBunkerProfileTx(ctx, db, rec, now); err != nil {
			return err
		}
		view, err := buildBunkerViewTx(ctx, db, rec, now, actor.tokenContext(0))
		if err != nil {
			return err
		}
		out = map[string]any{
			"ascended":          true,
			"newEra":            rec.Blob.Bunker.Era,
			"gainCores":         gainCores,
			"starterPoints":     starterPoints,
			"sitePointsAwarded": siteAwarded,
			"sitePointsBalance": siteBalance,
			"engagement":        view,
		}
		return nil
	})
	return out, err
}

func (s *UsageService) BunkerUpgradeRelic(ctx context.Context, actor BunkerActor, relicID string) (map[string]any, error) {
	if err := bunkerValidateActor(actor); err != nil {
		return nil, err
	}
	def, ok := bunkerFindRelic(relicID)
	if !ok {
		return nil, bunkerBadRequest("unknown_relic", "未知星核圣物")
	}
	now := time.Now()
	var out map[string]any
	err := s.pointsTransactionForKeys(ctx, bunkerActorLocks(actor), func(db *dbent.Client) error {
		rec, err := ensureBunkerProfileTx(ctx, db, actor, now)
		if err != nil {
			return err
		}
		cur := rec.Blob.Bunker.Relics[def.ID]
		costPtr := bunkerRelicNextCost(def, cur)
		if costPtr == nil {
			return bunkerBadRequest("relic_max_level", fmt.Sprintf("%s 已升至满级", def.Name))
		}
		cost := *costPtr
		if rec.Blob.Bunker.StarCores < cost {
			return bunkerBadRequest("insufficient_star_cores", fmt.Sprintf("星核不足，强化需 %d 枚星核", cost))
		}
		rec.Blob.Bunker.StarCores -= cost
		rec.Blob.Bunker.Relics[def.ID] = cur + 1
		bunkerAddSeasonXP(rec, 25)
		if err := saveBunkerProfileTx(ctx, db, rec, now); err != nil {
			return err
		}
		view, err := buildBunkerViewTx(ctx, db, rec, now, actor.tokenContext(0))
		if err != nil {
			return err
		}
		out = map[string]any{"upgraded": true, "relicId": def.ID, "newLevel": cur + 1, "cost": cost, "engagement": view}
		return nil
	})
	return out, err
}

func (s *UsageService) BunkerRecruitCrew(ctx context.Context, actor BunkerActor, crewID string) (map[string]any, error) {
	if err := bunkerValidateActor(actor); err != nil {
		return nil, err
	}
	def, ok := bunkerFindCrew(crewID)
	if !ok {
		return nil, bunkerBadRequest("unknown_crew", "未知小马角色")
	}
	now := time.Now()
	var out map[string]any
	err := s.pointsTransactionForKeys(ctx, bunkerActorLocks(actor), func(db *dbent.Client) error {
		rec, err := ensureBunkerProfileTx(ctx, db, actor, now)
		if err != nil {
			return err
		}
		if rec.Blob.Bunker.Crew[def.ID] != nil {
			return bunkerBadRequest("already_owned", fmt.Sprintf("%s 已在编队中", def.Name))
		}
		if rec.Blob.Bunker.CrewShards == nil {
			rec.Blob.Bunker.CrewShards = map[string]int{}
		}
		synthReq := bunkerCrewSynthShards(def.Rarity)
		curShards := rec.Blob.Bunker.CrewShards[def.ID]
		synthesized := false
		if curShards >= synthReq {
			rem := curShards - synthReq
			delete(rec.Blob.Bunker.CrewShards, def.ID)
			rec.Blob.Bunker.Crew[def.ID] = &BunkerCrewSave{Stars: 1, Shards: rem, AssignedFloor: ""}
			synthesized = true
		} else if def.Rarity == "R" && def.RecruitCost > 0 {
			if rec.GamePoints < def.RecruitCost {
				return bunkerBadRequest("insufficient_points", fmt.Sprintf("词元币不足，招募需 %d 词元币（或集齐 %d 碎片合成）", def.RecruitCost, synthReq))
			}
			rec.GamePoints -= def.RecruitCost
			delete(rec.Blob.Bunker.CrewShards, def.ID)
			rec.Blob.Bunker.Crew[def.ID] = &BunkerCrewSave{Stars: 1, Shards: curShards, AssignedFloor: ""}
		} else {
			return bunkerBadRequest("shards_required", fmt.Sprintf("%s 级小马「%s」仅支持碎片合成（当前 %d/%d 片，可通过扭蛋/远征/工坊获取）", def.Rarity, def.Name, curShards, synthReq))
		}
		bunkerAddSeasonXP(rec, 35)
		if err := saveBunkerProfileTx(ctx, db, rec, now); err != nil {
			return err
		}
		view, err := buildBunkerViewTx(ctx, db, rec, now, actor.tokenContext(0))
		if err != nil {
			return err
		}
		out = map[string]any{"recruited": true, "synthesized": synthesized, "crewId": def.ID, "balance": rec.GamePoints, "engagement": view}
		return nil
	})
	return out, err
}

func (s *UsageService) BunkerAssignCrew(ctx context.Context, actor BunkerActor, crewID, floorID string) (map[string]any, error) {
	if err := bunkerValidateActor(actor); err != nil {
		return nil, err
	}
	def, ok := bunkerFindCrew(crewID)
	if !ok {
		return nil, bunkerBadRequest("unknown_crew", "未知小马角色")
	}
	now := time.Now()
	var out map[string]any
	err := s.pointsTransactionForKeys(ctx, bunkerActorLocks(actor), func(db *dbent.Client) error {
		rec, err := ensureBunkerProfileTx(ctx, db, actor, now)
		if err != nil {
			return err
		}
		crewRec := rec.Blob.Bunker.Crew[def.ID]
		if crewRec == nil {
			return bunkerBadRequest("crew_not_owned", "尚未招募该小马")
		}
		if floorID == "" {
			crewRec.AssignedFloor = ""
			if err := saveBunkerProfileTx(ctx, db, rec, now); err != nil {
				return err
			}
			view, err := buildBunkerViewTx(ctx, db, rec, now, actor.tokenContext(0))
			if err != nil {
				return err
			}
			out = map[string]any{"assigned": true, "crewId": def.ID, "floorId": "", "engagement": view}
			return nil
		}
		fdef, _, fOK := bunkerFindFloor(floorID)
		fState := rec.Blob.Bunker.Floors[fdef.ID]
		if !fOK || fdef.ID == "surface" || fState == nil || !fState.Unlocked {
			return bunkerBadRequest("floor_locked", "目标楼层未解锁")
		}
		maxSlots := bunkerSlotsForLevel(fState.Level)
		otherKeys := make([]string, 0)
		for cid, r := range rec.Blob.Bunker.Crew {
			if cid != def.ID && r != nil && r.AssignedFloor == fdef.ID {
				otherKeys = append(otherKeys, cid)
			}
		}
		sort.Strings(otherKeys)
		if len(otherKeys) >= maxSlots {
			rec.Blob.Bunker.Crew[otherKeys[0]].AssignedFloor = ""
		}
		crewRec.AssignedFloor = fdef.ID
		if err := saveBunkerProfileTx(ctx, db, rec, now); err != nil {
			return err
		}
		view, err := buildBunkerViewTx(ctx, db, rec, now, actor.tokenContext(0))
		if err != nil {
			return err
		}
		out = map[string]any{"assigned": true, "crewId": def.ID, "floorId": fdef.ID, "engagement": view}
		return nil
	})
	return out, err
}

func bunkerAutoAssignCrewForCore(b *BunkerCoreState) (assignedCount int, activeSynergies int) {
	if b == nil {
		return 0, 0
	}
	type floorSlotInfo struct {
		id       string
		maxSlots int
		used     int
		score    int
	}
	floorsByID := map[string]*floorSlotInfo{}
	floorOrder := make([]*floorSlotInfo, 0, len(BunkerFloorCatalog))
	for _, fdef := range BunkerFloorCatalog {
		if fdef.ID == "surface" {
			continue
		}
		fs := b.Floors[fdef.ID]
		if fs == nil || !fs.Unlocked {
			continue
		}
		info := &floorSlotInfo{
			id:       fdef.ID,
			maxSlots: bunkerSlotsForLevel(fs.Level),
			score:    fdef.YieldPerLevel * max(1, fs.Level),
		}
		floorsByID[fdef.ID] = info
		floorOrder = append(floorOrder, info)
	}
	if len(floorOrder) == 0 {
		return 0, 0
	}
	sort.Slice(floorOrder, func(i, j int) bool {
		if floorOrder[i].score != floorOrder[j].score {
			return floorOrder[i].score > floorOrder[j].score
		}
		return floorOrder[i].id > floorOrder[j].id
	})

	for _, cRec := range b.Crew {
		if cRec != nil {
			cRec.AssignedFloor = ""
		}
	}
	placed := map[string]bool{}

	// Pass 1: Place owned Synergy Pairs together on their best specialty floor with >= 2 open slots.
	for i := len(BunkerCrewSynergyCatalog) - 1; i >= 0; i-- {
		syn := BunkerCrewSynergyCatalog[i]
		idA, idB := syn.CrewIDs[0], syn.CrewIDs[1]
		if b.Crew[idA] == nil || b.Crew[idB] == nil || placed[idA] || placed[idB] {
			continue
		}
		defA, okA := bunkerFindCrew(idA)
		defB, okB := bunkerFindCrew(idB)
		if !okA || !okB {
			continue
		}
		var best *floorSlotInfo
		for _, candidateID := range []string{defA.SpecialtyFloor, defB.SpecialtyFloor} {
			fi := floorsByID[candidateID]
			if fi != nil && fi.maxSlots-fi.used >= 2 {
				if best == nil || fi.score > best.score {
					best = fi
				}
			}
		}
		if best == nil {
			for _, fi := range floorOrder {
				if fi.maxSlots-fi.used >= 2 {
					best = fi
					break
				}
			}
		}
		if best != nil {
			b.Crew[idA].AssignedFloor = best.id
			b.Crew[idB].AssignedFloor = best.id
			best.used += 2
			placed[idA] = true
			placed[idB] = true
			assignedCount += 2
			activeSynergies++
		}
	}

	// Collect remaining unassigned owned crew sorted by star/specialty strength.
	remaining := make([]BunkerCrewDef, 0, len(BunkerCrewCatalog))
	for _, cdef := range BunkerCrewCatalog {
		if b.Crew[cdef.ID] != nil && !placed[cdef.ID] {
			remaining = append(remaining, cdef)
		}
	}
	sort.Slice(remaining, func(i, j int) bool {
		si := b.Crew[remaining[i].ID].Stars
		sj := b.Crew[remaining[j].ID].Stars
		if si != sj {
			return si > sj
		}
		return remaining[i].SpecialtyBonus > remaining[j].SpecialtyBonus
	})

	// Pass 2: Match specialty floor if open.
	stillLeft := make([]BunkerCrewDef, 0, len(remaining))
	for _, cdef := range remaining {
		if fi := floorsByID[cdef.SpecialtyFloor]; fi != nil && fi.used < fi.maxSlots {
			b.Crew[cdef.ID].AssignedFloor = fi.id
			fi.used++
			placed[cdef.ID] = true
			assignedCount++
		} else {
			stillLeft = append(stillLeft, cdef)
		}
	}

	// Pass 3: Fill highest-yield open floor slots.
	for _, cdef := range stillLeft {
		for _, fi := range floorOrder {
			if fi.used < fi.maxSlots {
				b.Crew[cdef.ID].AssignedFloor = fi.id
				fi.used++
				placed[cdef.ID] = true
				assignedCount++
				break
			}
		}
	}
	return assignedCount, activeSynergies
}

func (s *UsageService) BunkerAutoAssignCrew(ctx context.Context, actor BunkerActor) (map[string]any, error) {
	if err := bunkerValidateActor(actor); err != nil {
		return nil, err
	}
	now := time.Now()
	var out map[string]any
	err := s.pointsTransactionForKeys(ctx, bunkerActorLocks(actor), func(db *dbent.Client) error {
		rec, err := ensureBunkerProfileTx(ctx, db, actor, now)
		if err != nil {
			return err
		}
		assigned, synergies := bunkerAutoAssignCrewForCore(rec.Blob.Bunker)
		if assigned == 0 {
			return bunkerBadRequest("no_crew_assignable", "暂无可派驻的小马或空余楼层工位")
		}
		if err := saveBunkerProfileTx(ctx, db, rec, now); err != nil {
			return err
		}
		view, err := buildBunkerViewTx(ctx, db, rec, now, actor.tokenContext(0))
		if err != nil {
			return err
		}
		out = map[string]any{
			"assigned":        assigned,
			"activeSynergies": synergies,
			"engagement":      view,
		}
		return nil
	})
	return out, err
}

func (s *UsageService) BunkerStarUpCrew(ctx context.Context, actor BunkerActor, crewID string) (map[string]any, error) {
	if err := bunkerValidateActor(actor); err != nil {
		return nil, err
	}
	def, ok := bunkerFindCrew(crewID)
	if !ok {
		return nil, bunkerBadRequest("unknown_crew", "未知小马角色")
	}
	now := time.Now()
	var out map[string]any
	err := s.pointsTransactionForKeys(ctx, bunkerActorLocks(actor), func(db *dbent.Client) error {
		rec, err := ensureBunkerProfileTx(ctx, db, actor, now)
		if err != nil {
			return err
		}
		b := rec.Blob.Bunker
		crewRec := b.Crew[def.ID]
		if crewRec == nil {
			return bunkerBadRequest("crew_not_owned", "尚未拥有该小马")
		}
		if crewRec.Stars >= BunkerCrewMaxStars {
			return bunkerBadRequest("crew_max_star", fmt.Sprintf("%s 已达满星觉醒（6★ EX）", def.Name))
		}
		req := bunkerCrewNextStarReq(crewRec.Stars)
		if req == nil {
			return bunkerBadRequest("crew_max_star", fmt.Sprintf("%s 已达满星觉醒", def.Name))
		}
		if crewRec.Shards < req.Shards {
			return bunkerBadRequest("insufficient_shards", fmt.Sprintf("碎片不足，升至 %d★ 需 %d 片（当前 %d）", crewRec.Stars+1, req.Shards, crewRec.Shards))
		}
		if b.Materials.PromoBadges < req.PromoBadges {
			return bunkerBadRequest("insufficient_promo_badges", fmt.Sprintf("晋升徽章不足，升至 %d★ 需 %d 枚（太空站工坊锻造）", crewRec.Stars+1, req.PromoBadges))
		}
		if b.Materials.XenoGenes < req.XenoGenes {
			return bunkerBadRequest("insufficient_xeno_genes", fmt.Sprintf("星际基因不足，升至 %d★ 需 %d 份（太空站培养 / 星球特产）", crewRec.Stars+1, req.XenoGenes))
		}
		if b.StarCores < req.StarCores {
			return bunkerBadRequest("insufficient_star_cores", fmt.Sprintf("奇点星核不足，6★ 觉醒需 %d 枚星核", req.StarCores))
		}
		crewRec.Shards -= req.Shards
		b.Materials.PromoBadges -= req.PromoBadges
		b.Materials.XenoGenes -= req.XenoGenes
		b.StarCores -= req.StarCores
		crewRec.Stars++
		bunkerAddSeasonXP(rec, 45)
		if err := saveBunkerProfileTx(ctx, db, rec, now); err != nil {
			return err
		}
		view, err := buildBunkerViewTx(ctx, db, rec, now, actor.tokenContext(0))
		if err != nil {
			return err
		}
		out = map[string]any{
			"starred":         true,
			"newStars":        crewRec.Stars,
			"grade":           bunkerCrewGradeForStars(crewRec.Stars),
			"effectiveRarity": bunkerCrewEffectiveRarity(def.Rarity, crewRec.Stars),
			"engagement":      view,
		}
		return nil
	})
	return out, err
}

func (s *UsageService) BunkerEquipChip(ctx context.Context, actor BunkerActor, floorID string, slotIndex int, chipID string) (map[string]any, error) {
	if err := bunkerValidateActor(actor); err != nil {
		return nil, err
	}
	fdef, _, fOK := bunkerFindFloor(floorID)
	if !fOK || fdef.ID == "surface" {
		return nil, bunkerBadRequest("floor_locked", "目标楼层未解锁")
	}
	now := time.Now()
	var out map[string]any
	err := s.pointsTransactionForKeys(ctx, bunkerActorLocks(actor), func(db *dbent.Client) error {
		rec, err := ensureBunkerProfileTx(ctx, db, actor, now)
		if err != nil {
			return err
		}
		fState := rec.Blob.Bunker.Floors[fdef.ID]
		if fState == nil || !fState.Unlocked {
			return bunkerBadRequest("floor_locked", "目标楼层未解锁")
		}
		maxSlots := bunkerSlotsForLevel(fState.Level)
		idx := max(0, min(maxSlots-1, slotIndex))
		chips := append([]string{}, fState.Chips...)
		for len(chips) <= idx {
			chips = append(chips, "")
		}
		if chipID == "" {
			chips[idx] = ""
			compact := make([]string, 0, maxSlots)
			for _, c := range chips {
				if c != "" {
					compact = append(compact, c)
				}
			}
			fState.Chips = compact
			if err := saveBunkerProfileTx(ctx, db, rec, now); err != nil {
				return err
			}
			view, err := buildBunkerViewTx(ctx, db, rec, now, actor.tokenContext(0))
			if err != nil {
				return err
			}
			out = map[string]any{"equipped": true, "chipId": "", "engagement": view}
			return nil
		}
		_, cOK := bunkerFindChip(chipID)
		owned := rec.Blob.Bunker.Chips[chipID]
		if !cOK || owned == nil || owned.Count <= 0 {
			return bunkerBadRequest("chip_not_owned", "尚未拥有该芯片")
		}
		for i := range chips {
			if i != idx && chips[i] == chipID {
				chips[i] = ""
			}
		}
		chips[idx] = chipID
		compact := make([]string, 0, maxSlots)
		for _, c := range chips {
			if c != "" && len(compact) < maxSlots {
				compact = append(compact, c)
			}
		}
		fState.Chips = compact
		if err := saveBunkerProfileTx(ctx, db, rec, now); err != nil {
			return err
		}
		view, err := buildBunkerViewTx(ctx, db, rec, now, actor.tokenContext(0))
		if err != nil {
			return err
		}
		out = map[string]any{"equipped": true, "floorId": fdef.ID, "chipId": chipID, "engagement": view}
		return nil
	})
	return out, err
}

func bunkerAutoEquipChipsForCore(b *BunkerCoreState, targetFloorID string) (changedFloors int, totalEquipped int) {
	if b == nil {
		return 0, 0
	}
	ownedDefs := make([]BunkerChipDef, 0, len(BunkerChipCatalog))
	for _, cdef := range BunkerChipCatalog {
		if cRec := b.Chips[cdef.ID]; cRec != nil && cRec.Count > 0 {
			ownedDefs = append(ownedDefs, cdef)
		}
	}
	if len(ownedDefs) == 0 {
		return 0, 0
	}

	isGlobalUniqueChip := func(c BunkerChipDef) bool {
		return c.GlobalPct > 0 || c.OverclockBonus > 0 || c.VIPBonusPct > 0 || c.CrewResonancePct > 0 || c.OfflineHoursBonus > 0
	}

	type targetFloor struct {
		id       string
		maxSlots int
		yieldWt  int
	}
	targets := make([]targetFloor, 0, len(BunkerFloorCatalog))
	for _, fdef := range BunkerFloorCatalog {
		if fdef.ID == "surface" {
			continue
		}
		fs := b.Floors[fdef.ID]
		if fs == nil || !fs.Unlocked {
			continue
		}
		if targetFloorID != "" && fdef.ID != targetFloorID {
			continue
		}
		targets = append(targets, targetFloor{
			id:       fdef.ID,
			maxSlots: bunkerSlotsForLevel(fs.Level),
			yieldWt:  fdef.YieldPerLevel * max(1, fs.Level),
		})
	}
	if len(targets) == 0 {
		return 0, 0
	}
	// Highest-yield floors pick first so top floor-pct chips land on the strongest strata.
	sort.Slice(targets, func(i, j int) bool {
		if targets[i].yieldWt != targets[j].yieldWt {
			return targets[i].yieldWt > targets[j].yieldWt
		}
		return targets[i].id > targets[j].id
	})

	globalPlaced := map[string]bool{}
	setUniquePlaced := map[string]map[string]bool{}
	markSet := func(setID, chipID string) {
		if setID == "" {
			return
		}
		if setUniquePlaced[setID] == nil {
			setUniquePlaced[setID] = map[string]bool{}
		}
		setUniquePlaced[setID][chipID] = true
	}

	// If optimizing a single floor, seed global/set tracking from OTHER floors to avoid wasting unique slots.
	if targetFloorID != "" {
		for _, fdef := range BunkerFloorCatalog {
			if fdef.ID == "surface" || fdef.ID == targetFloorID {
				continue
			}
			fs := b.Floors[fdef.ID]
			if fs == nil || !fs.Unlocked {
				continue
			}
			for _, cid := range fs.Chips {
				if cdef, ok := bunkerFindChip(cid); ok {
					if isGlobalUniqueChip(cdef) {
						globalPlaced[cid] = true
					}
					markSet(cdef.SetID, cid)
				}
			}
		}
	}

	for _, tf := range targets {
		fs := b.Floors[tf.id]
		if fs == nil {
			continue
		}
		picked := make([]string, 0, tf.maxSlots)
		usedOnFloor := map[string]bool{}
		for slot := 0; slot < tf.maxSlots; slot++ {
			bestID := ""
			bestScore := -1e9
			for _, cdef := range ownedDefs {
				if usedOnFloor[cdef.ID] {
					continue
				}
				cRec := b.Chips[cdef.ID]
				lv := 1
				if cRec != nil && cRec.Level > 0 {
					lv = cRec.Level
				}
				lvMult := 1.0 + float64(lv-1)*0.22
				score := float64(cdef.FloorPct) * lvMult
				switch cdef.Rarity {
				case "SSR":
					score += 14
				case "SR":
					score += 6
				}
				if isGlobalUniqueChip(cdef) && !globalPlaced[cdef.ID] {
					score += float64(cdef.GlobalPct)*2.6 + cdef.OverclockBonus*140 + float64(cdef.CrewResonancePct)*1.2 + float64(cdef.VIPBonusPct)*0.45 + cdef.OfflineHoursBonus*4
				}
				if cdef.EventPointsBonus > 0 {
					score += float64(cdef.EventPointsBonus) * 2.5
				}
				// Reward completing 2pc / 4pc set bonuses with distinct chip IDs
				curSetCount := len(setUniquePlaced[cdef.SetID])
				if !setUniquePlaced[cdef.SetID][cdef.ID] {
					switch curSetCount {
					case 1, 3:
						score += 22
					case 2:
						score += 9
					}
				}
				if score > bestScore {
					bestScore = score
					bestID = cdef.ID
				}
			}
			if bestID == "" {
				break
			}
			picked = append(picked, bestID)
			usedOnFloor[bestID] = true
			if cdef, ok := bunkerFindChip(bestID); ok {
				if isGlobalUniqueChip(cdef) {
					globalPlaced[bestID] = true
				}
				markSet(cdef.SetID, bestID)
			}
		}
		changed := len(picked) != len(fs.Chips)
		if !changed {
			for i := range picked {
				if picked[i] != fs.Chips[i] {
					changed = true
					break
				}
			}
		}
		fs.Chips = picked
		totalEquipped += len(picked)
		if changed {
			changedFloors++
		}
	}
	return changedFloors, totalEquipped
}

func (s *UsageService) BunkerAutoEquipChips(ctx context.Context, actor BunkerActor, floorID string) (map[string]any, error) {
	if err := bunkerValidateActor(actor); err != nil {
		return nil, err
	}
	floorID = strings.TrimSpace(floorID)
	if floorID != "" {
		fdef, _, ok := bunkerFindFloor(floorID)
		if !ok || fdef.ID == "surface" {
			return nil, bunkerBadRequest("floor_locked", "目标楼层不可装备芯片")
		}
		floorID = fdef.ID
	}
	now := time.Now()
	var out map[string]any
	err := s.pointsTransactionForKeys(ctx, bunkerActorLocks(actor), func(db *dbent.Client) error {
		rec, err := ensureBunkerProfileTx(ctx, db, actor, now)
		if err != nil {
			return err
		}
		if floorID != "" {
			fs := rec.Blob.Bunker.Floors[floorID]
			if fs == nil || !fs.Unlocked {
				return bunkerBadRequest("floor_locked", "目标楼层未解锁")
			}
		}
		changedFloors, totalEquipped := bunkerAutoEquipChipsForCore(rec.Blob.Bunker, floorID)
		if totalEquipped == 0 {
			return bunkerBadRequest("no_chips_owned", "暂无可用芯片，请先在 B3 扭蛋机或炼丹炉获取芯片")
		}
		if err := saveBunkerProfileTx(ctx, db, rec, now); err != nil {
			return err
		}
		view, err := buildBunkerViewTx(ctx, db, rec, now, actor.tokenContext(0))
		if err != nil {
			return err
		}
		out = map[string]any{
			"equipped":      true,
			"floorId":       floorID,
			"changedFloors": changedFloors,
			"totalEquipped": totalEquipped,
			"engagement":    view,
		}
		return nil
	})
	return out, err
}

func (s *UsageService) BunkerClaimAllRewards(ctx context.Context, actor BunkerActor, scope string, stationTokens int64) (map[string]any, error) {
	if err := bunkerValidateActor(actor); err != nil {
		return nil, err
	}
	scope = strings.ToLower(strings.TrimSpace(scope))
	if scope == "" {
		scope = "all"
	}
	now := time.Now()
	nowMs := now.UnixMilli()
	weekKey := bunkerShanghaiWeekKey(now)
	var out map[string]any
	locks := bunkerActorLocks(actor)
	if scope == "all" || scope == "wonder" {
		locks = bunkerActorLocks(actor, "bunker:global:wonder")
	}
	err := s.pointsTransactionForKeys(ctx, locks, func(db *dbent.Client) error {
		rec, err := ensureBunkerProfileTx(ctx, db, actor, now)
		if err != nil {
			return err
		}
		var (
			claimedSeason       int
			claimedAchievements int
			claimedExpeditions  int
			claimedWonder       int
			claimedMilestones   int
			totalPoints         int64
			totalTickets        int
			totalInvites        int
			totalStarCores      int
		)

		// 1. Ready Expeditions
		if scope == "all" || scope == "expeditions" {
			keep := make([]BunkerExpeditionSave, 0, len(rec.Blob.Bunker.Expeditions))
			relicExpLv := rec.Blob.Bunker.Relics["relic_expedition"]
			advisorBonus := 1.0
			if rec.Blob.Bunker.AdvisorVIPID == "xiaoman" {
				advisorBonus = 1.12
			}
			for _, ex := range rec.Blob.Bunker.Expeditions {
				if ex.EndsAt > nowMs {
					keep = append(keep, ex)
					continue
				}
				mission, mOK := bunkerFindExpedition(ex.MissionID)
				if !mOK {
					continue
				}
				stars := 1
				if cr := rec.Blob.Bunker.Crew[ex.CrewID]; cr != nil && cr.Stars > 0 {
					stars = cr.Stars
				}
				greatChance := min(0.50, 0.12+float64(stars)*0.07)
				greatSuccess := randv2.Float64() < greatChance
				mult := (1.0 + float64(relicExpLv)*0.05) * advisorBonus
				if greatSuccess {
					mult *= 1.5
				}
				pts := int64(math.Round(float64(mission.Points) * mult))
				tickets := mission.Tickets
				if tickets == 0 && randv2.Float64() < mission.TicketChance {
					tickets = 1
				}
				if greatSuccess && tickets > 0 {
					tickets++
				}
				bunkerAddPoints(rec, pts)
				bunkerAddSeasonXP(rec, mission.SeasonXP)
				rec.Blob.Bunker.Gacha.Tickets += tickets
				rec.Blob.Bunker.VIPInvites += mission.Invites
				rec.Blob.Bunker.StarCores += mission.StarCores
				rec.Blob.Bunker.TotalStarCoresEarned += mission.StarCores
				rec.Blob.Bunker.Stats.ExpeditionsDone++
				if cr := rec.Blob.Bunker.Crew[ex.CrewID]; cr != nil && randv2.Float64() < mission.ShardChance {
					if greatSuccess {
						cr.Shards += 2
					} else {
						cr.Shards++
					}
				}
				if mission.GrantChip {
					pick := bunkerPickRandomChip("SR", "SSR")
					bunkerGrantChip(rec.Blob.Bunker, pick.ID)
				}
				claimedExpeditions++
				totalPoints += pts
				totalTickets += tickets
				totalInvites += mission.Invites
				totalStarCores += mission.StarCores
			}
			rec.Blob.Bunker.Expeditions = keep
		}

		// 2. Claimable Achievements (claims may add Season XP, so run before Season Pass)
		if scope == "all" || scope == "achievements" {
			metrics, _ := computeBunkerMetrics(rec.Blob.Bunker, now, weekKey, bunkerExtraCtx{})
			for _, a := range metrics.Achievements.List {
				if !a.Claimable || sliceContainsString(rec.Blob.Bunker.ClaimedAchievements, a.ID) {
					continue
				}
				def, ok := bunkerFindAchievement(a.ID)
				if !ok {
					continue
				}
				rec.Blob.Bunker.ClaimedAchievements = append(rec.Blob.Bunker.ClaimedAchievements, def.ID)
				bunkerAddPoints(rec, def.Points)
				rec.Blob.Bunker.Gacha.Tickets += def.Tickets
				rec.Blob.Bunker.StarCores += def.StarCores
				rec.Blob.Bunker.TotalStarCoresEarned += def.StarCores
				bunkerAddSeasonXP(rec, 40)
				claimedAchievements++
				totalPoints += def.Points
				totalTickets += def.Tickets
				totalStarCores += def.StarCores
			}
		}

		// 3. Claimable Monthly Season Pass Tiers
		if scope == "all" || scope == "season" {
			curLv := min(BunkerSeasonMaxLevel, rec.Blob.Bunker.Season.XP/BunkerSeasonXPPerLevel)
			for lv := 1; lv <= curLv; lv++ {
				if sliceContainsInt(rec.Blob.Bunker.Season.ClaimedLevels, lv) {
					continue
				}
				rw := bunkerSeasonRewardForLevel(lv)
				rec.Blob.Bunker.Season.ClaimedLevels = append(rec.Blob.Bunker.Season.ClaimedLevels, lv)
				bunkerAddPoints(rec, rw.Points)
				rec.Blob.Bunker.Gacha.Tickets += rw.Tickets
				rec.Blob.Bunker.VIPInvites += rw.Invites
				rec.Blob.Bunker.StarCores += rw.StarCores
				rec.Blob.Bunker.TotalStarCoresEarned += rw.StarCores
				claimedSeason++
				totalPoints += rw.Points
				totalTickets += rw.Tickets
				totalInvites += rw.Invites
				totalStarCores += rw.StarCores
			}
		}

		// 4. Claimable Weekly Wonder Tiers
		if scope == "all" || scope == "wonder" {
			ww, wErr := loadBunkerWeeklyWonderTx(ctx, db, weekKey)
			if wErr == nil {
				wonderProgress := ww.TotalContributed + bunkerComputeWonderTokenBoost(stationTokens)
				myContrib := ww.Contributors[actor.Key]
				claimed := rec.Blob.Bunker.ClaimedWonderTiers[weekKey]
				for _, wt := range BunkerWonderTierCatalog {
					if wonderProgress < wt.Target || myContrib < wt.MinContrib || sliceContainsInt(claimed, wt.Tier) {
						continue
					}
					claimed = append(claimed, wt.Tier)
					rec.Blob.Bunker.ClaimedWonderTiers[weekKey] = claimed
					bunkerAddPoints(rec, wt.Points)
					rec.Blob.Bunker.Gacha.Tickets += wt.Tickets
					rec.Blob.Bunker.StarCores += wt.StarCores
					rec.Blob.Bunker.TotalStarCoresEarned += wt.StarCores
					bunkerAddSeasonXP(rec, 55)
					claimedWonder++
					totalPoints += wt.Points
					totalTickets += wt.Tickets
					totalStarCores += wt.StarCores
				}
			}
		}

		// 5. Claimable Station Weekly Token Milestones
		if scope == "all" || scope == "milestones" {
			metrics, _ := computeBunkerMetrics(rec.Blob.Bunker, now, weekKey, bunkerExtraCtx{})
			for _, ms := range BunkerStationMilestoneCatalog {
				list := rec.Blob.Bunker.ClaimedMilestones[weekKey]
				if sliceContainsString(list, ms.ID) || stationTokens < ms.TargetTokens || metrics.Prosperity < ms.MinProsperity {
					continue
				}
				rec.Blob.Bunker.ClaimedMilestones[weekKey] = append(list, ms.ID)
				bunkerAddPoints(rec, ms.Points)
				rec.Blob.Bunker.Gacha.Tickets += ms.Tickets
				rec.Blob.Bunker.VIPInvites += ms.Invites
				bunkerAddSeasonXP(rec, 45)
				claimedMilestones++
				totalPoints += ms.Points
				totalTickets += ms.Tickets
				totalInvites += ms.Invites
			}
		}

		claimedCount := claimedSeason + claimedAchievements + claimedExpeditions + claimedWonder + claimedMilestones
		if claimedCount == 0 {
			return bunkerBadRequest("nothing_to_claim", "当前暂无可一键领取的奖励")
		}
		if err := saveBunkerProfileTx(ctx, db, rec, now); err != nil {
			return err
		}
		view, err := buildBunkerViewTx(ctx, db, rec, now, actor.tokenContext(stationTokens))
		if err != nil {
			return err
		}
		parts := []string{}
		if totalPoints > 0 {
			parts = append(parts, fmt.Sprintf("+%d 积分", totalPoints))
		}
		if totalTickets > 0 {
			parts = append(parts, fmt.Sprintf("+%d 扭蛋币", totalTickets))
		}
		if totalStarCores > 0 {
			parts = append(parts, fmt.Sprintf("+%d 星核", totalStarCores))
		}
		if totalInvites > 0 {
			parts = append(parts, fmt.Sprintf("+%d 邀请函", totalInvites))
		}
		out = map[string]any{
			"claimedCount":        claimedCount,
			"claimedSeason":       claimedSeason,
			"claimedAchievements": claimedAchievements,
			"claimedExpeditions":  claimedExpeditions,
			"claimedWonder":       claimedWonder,
			"claimedMilestones":   claimedMilestones,
			"totalPoints":         totalPoints,
			"totalTickets":        totalTickets,
			"totalInvites":        totalInvites,
			"totalStarCores":      totalStarCores,
			"summary":             strings.Join(parts, " · "),
			"engagement":          view,
		}
		return nil
	})
	return out, err
}

func (s *UsageService) BunkerUpgradeChip(ctx context.Context, actor BunkerActor, chipID string) (map[string]any, error) {
	if err := bunkerValidateActor(actor); err != nil {
		return nil, err
	}
	cdef, ok := bunkerFindChip(chipID)
	if !ok {
		return nil, bunkerBadRequest("chip_not_owned", "尚未拥有该芯片")
	}
	now := time.Now()
	var out map[string]any
	err := s.pointsTransactionForKeys(ctx, bunkerActorLocks(actor), func(db *dbent.Client) error {
		rec, err := ensureBunkerProfileTx(ctx, db, actor, now)
		if err != nil {
			return err
		}
		b := rec.Blob.Bunker
		cRec := b.Chips[chipID]
		if cRec == nil || cRec.Count <= 0 {
			return bunkerBadRequest("chip_not_owned", "尚未拥有该芯片")
		}
		if cRec.Level >= BunkerChipMaxLevel {
			return bunkerBadRequest("chip_max_level", fmt.Sprintf("%s 已晋升至 UR 满级（Lv.%d）", cdef.Name, BunkerChipMaxLevel))
		}
		req := bunkerChipNextUpgradeReq(cRec.Level)
		if req == nil {
			return bunkerBadRequest("chip_max_level", fmt.Sprintf("%s 已达满级", cdef.Name))
		}
		if b.Materials.ChipDust < req.Dust {
			return bunkerBadRequest("insufficient_chip_dust", fmt.Sprintf("芯片粉尘不足，强化需 %d 粉尘（分解冗余芯片或远征获取）", req.Dust))
		}
		if req.Duplicates > 0 && cRec.Count-1 < req.Duplicates {
			return bunkerBadRequest("insufficient_duplicates", fmt.Sprintf("突破需额外消耗 %d 枚富余同名芯片（至少保留 1 枚本体，当前富余 %d 枚）", req.Duplicates, max(0, cRec.Count-1)))
		}
		if b.Materials.LatticeCores < req.LatticeCores {
			return bunkerBadRequest("insufficient_lattice_cores", fmt.Sprintf("晶格核心不足，突破需 %d 枚（太空站工坊烧结）", req.LatticeCores))
		}
		if b.Materials.CryoCrystals < req.CryoCrystals {
			return bunkerBadRequest("insufficient_cryo_crystals", fmt.Sprintf("超导冰晶不足，UR 重铸需 %d 份（太空站提纯 / P2 极寒冰卫）", req.CryoCrystals))
		}
		if b.StarCores < req.StarCores {
			return bunkerBadRequest("insufficient_star_cores", fmt.Sprintf("奇点星核不足，UR 重铸需 %d 枚", req.StarCores))
		}
		b.Materials.ChipDust -= req.Dust
		cRec.Count -= req.Duplicates
		b.Materials.LatticeCores -= req.LatticeCores
		b.Materials.CryoCrystals -= req.CryoCrystals
		b.StarCores -= req.StarCores
		cRec.Level++
		bunkerAddSeasonXP(rec, 25)
		if err := saveBunkerProfileTx(ctx, db, rec, now); err != nil {
			return err
		}
		view, err := buildBunkerViewTx(ctx, db, rec, now, actor.tokenContext(0))
		if err != nil {
			return err
		}
		out = map[string]any{
			"upgraded":       true,
			"chipId":         chipID,
			"newLevel":       cRec.Level,
			"grade":          bunkerChipGrade(cdef.Rarity, cRec.Level),
			"isBreakthrough": req.IsBreakthrough,
			"isUr":           cRec.Level >= BunkerChipMaxLevel,
			"chipDust":       b.Materials.ChipDust,
			"engagement":     view,
		}
		return nil
	})
	return out, err
}

func (s *UsageService) BunkerForgeChip(ctx context.Context, actor BunkerActor, chipID string) (map[string]any, error) {
	if err := bunkerValidateActor(actor); err != nil {
		return nil, err
	}
	cdef, ok := bunkerFindChip(chipID)
	if !ok {
		return nil, bunkerBadRequest("unknown_chip", "未知芯片")
	}
	now := time.Now()
	weekKey := bunkerShanghaiWeekKey(now)
	var out map[string]any
	err := s.pointsTransactionForKeys(ctx, bunkerActorLocks(actor), func(db *dbent.Client) error {
		rec, err := ensureBunkerProfileTx(ctx, db, actor, now)
		if err != nil {
			return err
		}
		cRec := rec.Blob.Bunker.Chips[chipID]
		rewardText := ""
		if cdef.Rarity == "SSR" {
			if cRec == nil || cRec.Count < 5 {
				return bunkerBadRequest("insufficient_duplicates", "SSR 芯片熔铸星核需至少持有 5 枚同名芯片（保留 1 枚并熔铸 4 枚富余）")
			}
			if rec.Blob.Bunker.WeeklySSRForgeCores == nil {
				rec.Blob.Bunker.WeeklySSRForgeCores = map[string]int{}
			}
			used := rec.Blob.Bunker.WeeklySSRForgeCores[weekKey]
			if used >= BunkerMaxWeeklySSRForgeCores {
				return bunkerBadRequest("ssr_forge_weekly_cap", fmt.Sprintf("本周 SSR 芯片熔铸星核已达上限（%d/%d），下周一重置", used, BunkerMaxWeeklySSRForgeCores))
			}
			cRec.Count -= 4
			rec.Blob.Bunker.WeeklySSRForgeCores[weekKey] = used + 1
			rec.Blob.Bunker.StarCores++
			rec.Blob.Bunker.TotalStarCoresEarned++
			bunkerAddPoints(rec, 40)
			rewardText = fmt.Sprintf("熔铸 4 枚富余 SSR 芯片，转化为 +1 星核与 +40 积分（本周 %d/%d）", used+1, BunkerMaxWeeklySSRForgeCores)
		} else {
			if cRec == nil || cRec.Count < 3 {
				return bunkerBadRequest("insufficient_duplicates", "需至少持有 3 枚同名芯片（保留 1 枚并熔铸 2 枚富余芯片）")
			}
			cRec.Count -= 2
			targetRarity := "SSR"
			if cdef.Rarity == "R" {
				targetRarity = "SR"
			}
			pick := bunkerPickRandomChipInSet(cdef.SetID, targetRarity)
			bunkerGrantChip(rec.Blob.Bunker, pick.ID)
			rewardText = fmt.Sprintf("成功重铸跃升获得 [%s]「%s」", targetRarity, pick.Name)
		}
		bunkerAddSeasonXP(rec, 10)
		if err := saveBunkerProfileTx(ctx, db, rec, now); err != nil {
			return err
		}
		view, err := buildBunkerViewTx(ctx, db, rec, now, actor.tokenContext(0))
		if err != nil {
			return err
		}
		out = map[string]any{"forged": true, "rewardText": rewardText, "engagement": view}
		return nil
	})
	return out, err
}

// BunkerForgeChipsBatch performs a cascading one-click R -> SR -> SSR (and optional SSR -> StarCore)
// chip forge either across the entire inventory (setID == "") or scoped to a single chip set.
func (s *UsageService) BunkerForgeChipsBatch(ctx context.Context, actor BunkerActor, setID string, includeSSR bool) (map[string]any, error) {
	if err := bunkerValidateActor(actor); err != nil {
		return nil, err
	}
	setID = strings.TrimSpace(setID)
	setName := ""
	if setID != "" {
		found := false
		for _, cs := range BunkerChipSetCatalog {
			if cs.ID == setID {
				found = true
				setName = cs.Name
				break
			}
		}
		if !found {
			return nil, bunkerBadRequest("unknown_chip_set", "未知芯片套装")
		}
	}
	now := time.Now()
	weekKey := bunkerShanghaiWeekKey(now)
	var out map[string]any
	err := s.pointsTransactionForKeys(ctx, bunkerActorLocks(actor), func(db *dbent.Client) error {
		rec, err := ensureBunkerProfileTx(ctx, db, actor, now)
		if err != nil {
			return err
		}
		if rec.Blob.Bunker.WeeklySSRForgeCores == nil {
			rec.Blob.Bunker.WeeklySSRForgeCores = map[string]int{}
		}
		rForged := 0
		srForged := 0
		ssrForged := 0
		gainedSR := 0
		gainedSSR := 0
		gainedCores := 0
		gainedPts := int64(0)
		newNames := make([]string, 0, 4)

		// Pass 1: R -> SR (preserving >=1 copy of every chip)
		for _, def := range BunkerChipCatalog {
			if def.Rarity != "R" || (setID != "" && def.SetID != setID) {
				continue
			}
			cRec := rec.Blob.Bunker.Chips[def.ID]
			if cRec == nil || cRec.Count < 3 {
				continue
			}
			pairs := (cRec.Count - 1) / 2
			cRec.Count -= pairs * 2
			rForged += pairs
			targetSet := setID
			if targetSet == "" {
				targetSet = def.SetID
			}
			for i := 0; i < pairs; i++ {
				pick := bunkerPickRandomChipInSet(targetSet, "SR")
				if bunkerGrantChip(rec.Blob.Bunker, pick.ID) {
					newNames = append(newNames, pick.Name)
				}
				gainedSR++
			}
		}

		// Pass 2: SR -> SSR (cascading newly forged SR pairs too!)
		for _, def := range BunkerChipCatalog {
			if def.Rarity != "SR" || (setID != "" && def.SetID != setID) {
				continue
			}
			cRec := rec.Blob.Bunker.Chips[def.ID]
			if cRec == nil || cRec.Count < 3 {
				continue
			}
			pairs := (cRec.Count - 1) / 2
			cRec.Count -= pairs * 2
			srForged += pairs
			targetSet := setID
			if targetSet == "" {
				targetSet = def.SetID
			}
			for i := 0; i < pairs; i++ {
				pick := bunkerPickRandomChipInSet(targetSet, "SSR")
				if bunkerGrantChip(rec.Blob.Bunker, pick.ID) {
					newNames = append(newNames, pick.Name)
				}
				gainedSSR++
			}
		}

		// Pass 3: Optional SSR surplus -> Star Cores + Points (4 surplus -> 1 core, capped weekly to prevent gacha core printing)
		if includeSSR {
			remainWeekly := max(0, BunkerMaxWeeklySSRForgeCores-rec.Blob.Bunker.WeeklySSRForgeCores[weekKey])
			for _, def := range BunkerChipCatalog {
				if remainWeekly <= 0 {
					break
				}
				if def.Rarity != "SSR" || (setID != "" && def.SetID != setID) {
					continue
				}
				cRec := rec.Blob.Bunker.Chips[def.ID]
				if cRec == nil || cRec.Count < 5 {
					continue
				}
				pairs := min(remainWeekly, (cRec.Count-1)/4)
				cRec.Count -= pairs * 4
				remainWeekly -= pairs
				rec.Blob.Bunker.WeeklySSRForgeCores[weekKey] += pairs
				ssrForged += pairs
				gainedCores += pairs
				gainedPts += int64(pairs * 40)
			}
		}

		totalForged := rForged + srForged + ssrForged
		if totalForged == 0 {
			scope := "全仓库"
			if setName != "" {
				scope = setName
			}
			return bunkerBadRequest("no_forgeable_chips", fmt.Sprintf("%s暂无可重铸芯片（单种需持有 ≥3 枚才会保留 1 枚并熔铸富余）", scope))
		}
		if gainedCores > 0 {
			rec.Blob.Bunker.StarCores += gainedCores
			rec.Blob.Bunker.TotalStarCoresEarned += gainedCores
		}
		if gainedPts > 0 {
			bunkerAddPoints(rec, gainedPts)
		}
		bunkerAddSeasonXP(rec, min(80, totalForged*8))

		if err := saveBunkerProfileTx(ctx, db, rec, now); err != nil {
			return err
		}
		view, err := buildBunkerViewTx(ctx, db, rec, now, actor.tokenContext(0))
		if err != nil {
			return err
		}

		parts := make([]string, 0, 4)
		if gainedSR > 0 {
			parts = append(parts, fmt.Sprintf("SR ×%d", gainedSR))
		}
		if gainedSSR > 0 {
			parts = append(parts, fmt.Sprintf("SSR ×%d", gainedSSR))
		}
		if gainedCores > 0 {
			parts = append(parts, fmt.Sprintf("星核 +%d", gainedCores))
		}
		if gainedPts > 0 {
			parts = append(parts, fmt.Sprintf("积分 +%d", gainedPts))
		}
		prefix := "一键全库重铸"
		if setName != "" {
			prefix = fmt.Sprintf("一键重铸「%s」", setName)
		}
		rewardText := fmt.Sprintf("%s完成（共 %d 次跃升）：%s", prefix, totalForged, strings.Join(parts, " · "))
		out = map[string]any{
			"forged":          true,
			"forgedCount":     totalForged,
			"rForged":         rForged,
			"srForged":        srForged,
			"ssrForged":       ssrForged,
			"gainedSr":        gainedSR,
			"gainedSsr":       gainedSSR,
			"gainedStarCores": gainedCores,
			"gainedPoints":    gainedPts,
			"newChipNames":    newNames,
			"rewardText":      rewardText,
			"engagement":      view,
		}
		return nil
	})
	return out, err
}

func bunkerGachaBatchSpec(rawCount int) (count int, unitCost int64, label string) {
	switch rawCount {
	case 50, 100:
		return 50, BunkerGachaFiftyCost / 50, "50连"
	case 10:
		return 10, BunkerGachaTenCost / 10, "十连"
	default:
		return 1, BunkerGachaSingleCost, "单抽"
	}
}

func bunkerAggregateGachaRewards(raw []BunkerGachaRewardItem) ([]BunkerGachaRewardItem, BunkerGachaSummary) {
	summary := BunkerGachaSummary{TotalCount: len(raw)}
	type aggKey struct {
		kind   string
		id     string
		rarity string
	}
	order := make([]aggKey, 0, len(raw))
	byKey := make(map[aggKey]*BunkerGachaRewardItem, len(raw))
	for _, it := range raw {
		switch it.Rarity {
		case "SSR":
			summary.SSRCount++
		case "SR":
			summary.SRCount++
		default:
			summary.RCount++
		}
		if it.IsNew {
			summary.NewCount++
		}
		k := aggKey{kind: it.Kind, id: it.ID, rarity: it.Rarity}
		if existing, ok := byKey[k]; ok {
			existing.Count++
			if it.IsNew {
				existing.IsNew = true
			}
		} else {
			cp := it
			cp.Count = 1
			byKey[k] = &cp
			order = append(order, k)
		}
	}
	rank := func(r string) int {
		switch r {
		case "SSR":
			return 0
		case "SR":
			return 1
		default:
			return 2
		}
	}
	grouped := make([]BunkerGachaRewardItem, 0, len(order))
	for _, k := range order {
		grouped = append(grouped, *byKey[k])
	}
	sort.SliceStable(grouped, func(i, j int) bool {
		ri, rj := rank(grouped[i].Rarity), rank(grouped[j].Rarity)
		if ri != rj {
			return ri < rj
		}
		if grouped[i].IsNew != grouped[j].IsNew {
			return grouped[i].IsNew
		}
		return grouped[i].Count > grouped[j].Count
	})
	return grouped, summary
}

func (s *UsageService) BunkerRollGacha(ctx context.Context, actor BunkerActor, rawCount int) (map[string]any, error) {
	if err := bunkerValidateActor(actor); err != nil {
		return nil, err
	}
	count, _, label := bunkerGachaBatchSpec(rawCount)
	now := time.Now()
	var out map[string]any
	err := s.pointsTransactionForKeys(ctx, bunkerActorLocks(actor), func(db *dbent.Client) error {
		rec, err := ensureBunkerProfileTx(ctx, db, actor, now)
		if err != nil {
			return err
		}
		_, bonuses := computeBunkerMetrics(rec.Blob.Bunker, now, bunkerShanghaiWeekKey(now), bunkerExtraCtx{})
		g := &rec.Blob.Bunker.Gacha
		if g.Tickets < count {
			return bunkerBadRequest("insufficient_tickets", fmt.Sprintf("扭蛋币不足：%s需 %d 枚扭蛋币（当前持有 %d 枚，可通过签到/远征/航线或每日限量兑换获取）", label, count, g.Tickets))
		}
		g.Tickets -= count
		spentTickets := count
		spentPoints := int64(0)
		if rec.Blob.Bunker.CrewShards == nil {
			rec.Blob.Bunker.CrewShards = map[string]int{}
		}

		rawRewards := make([]BunkerGachaRewardItem, 0, count)
		for i := 0; i < count; i++ {
			g.TotalRolls++
			g.PitySr++
			g.PitySsr++
			roll := randv2.Float64()
			rarity := "R"
			if g.PitySsr >= bonuses.SSRPityCap || roll < 0.045+bonuses.TechGachaLuck*0.3 {
				rarity = "SSR"
				g.PitySsr = 0
				g.PitySr = 0
			} else if g.PitySr >= BunkerGachaSRPityCap || roll < 0.22+bonuses.TechGachaLuck {
				rarity = "SR"
				g.PitySr = 0
			}
			catRoll := randv2.Float64()
			switch {
			case catRoll < 0.48:
				pick := bunkerPickRandomCrew(rarity)
				if rec.Blob.Bunker.Crew[pick.ID] != nil {
					addShards := 5
					if rarity == "SR" {
						addShards = 10
					} else if rarity == "SSR" {
						addShards = 20
					}
					rec.Blob.Bunker.Crew[pick.ID].Shards += addShards
					rawRewards = append(rawRewards, BunkerGachaRewardItem{
						Kind: "shard", ID: pick.ID, Name: pick.Name + " 碎片", Rarity: pick.Rarity,
						Detail: fmt.Sprintf("+%d 升星碎片", addShards),
					})
				} else if rarity == "R" {
					// R crew unlocks directly on first pull for snappy early-game progression
					bonusShards := rec.Blob.Bunker.CrewShards[pick.ID]
					delete(rec.Blob.Bunker.CrewShards, pick.ID)
					rec.Blob.Bunker.Crew[pick.ID] = &BunkerCrewSave{Stars: 1, Shards: bonusShards, AssignedFloor: ""}
					rawRewards = append(rawRewards, BunkerGachaRewardItem{
						Kind: "crew", ID: pick.ID, Name: pick.Name, Rarity: pick.Rarity,
						Detail: "新入队 " + pick.Role, IsNew: true,
					})
				} else {
					// SR (30 shards) & SSR (60 shards) assemble via shard synthesis!
					addShards := 10
					if rarity == "SSR" {
						addShards = 20
					}
					rec.Blob.Bunker.CrewShards[pick.ID] += addShards
					totalShards := rec.Blob.Bunker.CrewShards[pick.ID]
					reqShards := bunkerCrewSynthShards(rarity)
					detail := fmt.Sprintf("合成碎片 +%d（%d/%d）", addShards, totalShards, reqShards)
					if totalShards >= reqShards {
						detail = fmt.Sprintf("碎片 +%d · 已满 %d/%d 可合成！", addShards, totalShards, reqShards)
					}
					rawRewards = append(rawRewards, BunkerGachaRewardItem{
						Kind: "shard", ID: pick.ID, Name: pick.Name + " 碎片", Rarity: pick.Rarity,
						Detail: detail, IsNew: totalShards == addShards,
					})
				}
			case catRoll < 0.96:
				pick := bunkerPickRandomChip(rarity)
				isNew := bunkerGrantChip(rec.Blob.Bunker, pick.ID)
				rawRewards = append(rawRewards, BunkerGachaRewardItem{
					Kind: "chip", ID: pick.ID, Name: pick.Name, Rarity: pick.Rarity,
					Detail: pick.EffectLabel, IsNew: isNew,
				})
			default:
				rec.Blob.Bunker.VIPInvites++
				pts := int64(4)
				switch rarity {
				case "SSR":
					pts = 15
				case "SR":
					pts = 8
				}
				bunkerAddPoints(rec, pts)
				rawRewards = append(rawRewards, BunkerGachaRewardItem{
					Kind: "invite", ID: "vip_invite", Name: "AI 天团邀请函", Rarity: rarity,
					Detail: fmt.Sprintf("+1 邀请函与 +%d 词元币", pts),
				})
			}
		}
		bunkerAddSeasonXP(rec, min(120, count*3))
		if err := saveBunkerProfileTx(ctx, db, rec, now); err != nil {
			return err
		}
		view, err := buildBunkerViewTx(ctx, db, rec, now, actor.tokenContext(0))
		if err != nil {
			return err
		}
		grouped, summary := bunkerAggregateGachaRewards(rawRewards)
		displayRewards := rawRewards
		if count > 10 {
			displayRewards = grouped
		}
		out = map[string]any{
			"count":        count,
			"label":        label,
			"spentPoints":  spentPoints,
			"spentTickets": spentTickets,
			"rewards":      displayRewards,
			"summary":      summary,
			"balance":      rec.GamePoints,
			"engagement":   view,
		}
		return nil
	})
	return out, err
}

func (s *UsageService) BunkerGreetAIVIP(ctx context.Context, actor BunkerActor, vipID string, useInvite, isFavoriteModel bool, count int) (map[string]any, error) {
	if err := bunkerValidateActor(actor); err != nil {
		return nil, err
	}
	def, ok := bunkerFindVIP(vipID)
	if !ok {
		return nil, bunkerBadRequest("unknown_vip", "未知 AI 天团访客")
	}
	if !useInvite || count <= 0 {
		count = 1
	}
	if count > BunkerVIPMaxBatchInvite {
		count = BunkerVIPMaxBatchInvite
	}
	now := time.Now()
	day := bunkerShanghaiDayKey(now)
	var out map[string]any
	err := s.pointsTransactionForKeys(ctx, bunkerActorLocks(actor), func(db *dbent.Client) error {
		rec, err := ensureBunkerProfileTx(ctx, db, actor, now)
		if err != nil {
			return err
		}
		daily := ensureBunkerDaily(rec.Blob, day)
		actual := 1
		if useInvite {
			if rec.Blob.Bunker.VIPInvites < 1 {
				return bunkerBadRequest("no_invites", "VIP 邀请函不足")
			}
			remainDailyInv := max(0, BunkerMaxDailyVIPInvites-daily.VIPInvitesUsed)
			if remainDailyInv <= 0 {
				return bunkerBadRequest("vip_invite_daily_cap", fmt.Sprintf("今日邀请函接待已达上限（%d/%d），明日重置", BunkerMaxDailyVIPInvites, BunkerMaxDailyVIPInvites))
			}
			actual = min(count, min(rec.Blob.Bunker.VIPInvites, remainDailyInv))
			rec.Blob.Bunker.VIPInvites -= actual
			daily.VIPInvitesUsed += actual
		} else {
			if daily.RandomVIPGreets >= BunkerMaxDailyRandomVIPGreets {
				return bunkerBadRequest("vip_greet_daily_cap", fmt.Sprintf("今日偶遇接待已达上限（%d/%d），可使用邀请函继续接待", BunkerMaxDailyRandomVIPGreets, BunkerMaxDailyRandomVIPGreets))
			}
			daily.RandomVIPGreets++
		}
		_, bonuses := computeBunkerMetrics(rec.Blob.Bunker, now, bunkerShanghaiWeekKey(now), bunkerExtraCtx{})
		favMult := 1.0
		seasonXP := 12
		affAdd := 16
		if isFavoriteModel {
			favMult = 1.35
			seasonXP = 18
			affAdd = 28
		}
		mult := (1.0 + float64(min(100, bonuses.VIPBonusPct))/100.0) * favMult
		pts := int64(math.Round(float64(def.RewardPoints)*mult)) * int64(actual)
		bunkerAddPoints(rec, pts)
		bunkerAddSeasonXP(rec, min(150, seasonXP*actual))
		rec.Blob.Bunker.VIPsMet[def.ID] += actual
		rec.Blob.Bunker.VIPAffinity[def.ID] += affAdd * actual
		if rec.Blob.Bunker.VIPCombatXP == nil {
			rec.Blob.Bunker.VIPCombatXP = map[string]int{}
		}
		rec.Blob.Bunker.VIPCombatXP[def.ID] += 15 * actual
		rec.Blob.Bunker.Stats.VIPsTotal += actual

		extra := ""
		switch {
		case def.Tickets > 0:
			totalTickets := def.Tickets * actual
			rec.Blob.Bunker.Gacha.Tickets += totalTickets
			extra = fmt.Sprintf("扭蛋币 +%d", totalTickets)
		case def.Invites > 0:
			if !useInvite {
				rec.Blob.Bunker.VIPInvites += def.Invites
				extra = fmt.Sprintf("VIP 邀请函 +%d", def.Invites)
			} else {
				bonusPts := int64(12 * actual)
				bunkerAddPoints(rec, bonusPts)
				pts += bonusPts
				extra = fmt.Sprintf("粮仓补给 +%d 积分", bonusPts)
			}
		case def.GrantChip:
			var lastChipName string
			for i := 0; i < actual; i++ {
				pick := bunkerPickRandomChip("R", "SR")
				bunkerGrantChip(rec.Blob.Bunker, pick.ID)
				lastChipName = pick.Name
			}
			if actual == 1 {
				extra = fmt.Sprintf("获赠芯片「%s」", lastChipName)
			} else {
				extra = fmt.Sprintf("获赠 %d 枚随机芯片", actual)
			}
		case def.BuffPct > 0:
			buffedPct := min(30, int(math.Round(float64(def.BuffPct)*(1.0+float64(rec.Blob.Bunker.Relics["relic_troupe"])*0.04))))
			rec.Blob.Bunker.ActiveVIPBuffPct = buffedPct
			baseMs := now.UnixMilli()
			if rec.Blob.Bunker.ActiveVIPBuffUntil > baseMs {
				baseMs = rec.Blob.Bunker.ActiveVIPBuffUntil
			}
			addMins := actual * 10
			targetMs := baseMs + int64(addMins)*60*1000
			maxMs := now.UnixMilli() + 12*60*60*1000
			if targetMs > maxMs {
				targetMs = maxMs
			}
			rec.Blob.Bunker.ActiveVIPBuffUntil = targetMs
			remMins := int((targetMs - now.UnixMilli() + 59_999) / 60_000)
			extra = fmt.Sprintf("全堡产速 +%d%%（累计 %d 分钟）", buffedPct, remMins)
		}
		if isFavoriteModel {
			if extra != "" {
				extra += "，主力模型双倍羁绊"
			} else {
				extra = "主力模型共鸣 +50% 积分与双倍羁绊"
			}
		}
		if err := saveBunkerProfileTx(ctx, db, rec, now); err != nil {
			return err
		}
		view, err := buildBunkerViewTx(ctx, db, rec, now, actor.tokenContext(0))
		if err != nil {
			return err
		}
		out = map[string]any{
			"vipId":         def.ID,
			"name":          def.Name,
			"invitedCount":  actual,
			"awardedPoints": pts,
			"extra":         extra,
			"favoriteMatch": isFavoriteModel,
			"balance":       rec.GamePoints,
			"engagement":    view,
		}
		return nil
	})
	return out, err
}

func (s *UsageService) BunkerGiftAIVIP(ctx context.Context, actor BunkerActor, vipID string) (map[string]any, error) {
	if err := bunkerValidateActor(actor); err != nil {
		return nil, err
	}
	def, ok := bunkerFindVIP(vipID)
	if !ok {
		return nil, bunkerBadRequest("unknown_vip", "未知 AI 天团成员")
	}
	now := time.Now()
	day := bunkerShanghaiDayKey(now)
	var out map[string]any
	err := s.pointsTransactionForKeys(ctx, bunkerActorLocks(actor), func(db *dbent.Client) error {
		rec, err := ensureBunkerProfileTx(ctx, db, actor, now)
		if err != nil {
			return err
		}
		daily := ensureBunkerDaily(rec.Blob, day)
		if daily.VIPGiftCount >= BunkerMaxDailyVIPGifts {
			return bunkerBadRequest("vip_gift_daily_cap", fmt.Sprintf("今日特调饮品投喂已达上限（%d/%d），明日再来", BunkerMaxDailyVIPGifts, BunkerMaxDailyVIPGifts))
		}
		if rec.GamePoints < BunkerVIPGiftCost {
			return bunkerBadRequest("insufficient_points", fmt.Sprintf("词元币不足，调制「%s」需 %d 词元币", def.FavDrink, BunkerVIPGiftCost))
		}
		rec.GamePoints -= BunkerVIPGiftCost
		daily.VIPGiftCount++
		rec.Blob.Bunker.VIPAffinity[def.ID] += 25
		if rec.Blob.Bunker.VIPCombatXP == nil {
			rec.Blob.Bunker.VIPCombatXP = map[string]int{}
		}
		rec.Blob.Bunker.VIPCombatXP[def.ID] += 35
		totalXP := rec.Blob.Bunker.VIPAffinity[def.ID] + rec.Blob.Bunker.VIPsMet[def.ID]*10
		lv, _ := bunkerAffinityProgressForXP(totalXP)
		bunkerAddSeasonXP(rec, 20)
		if err := saveBunkerProfileTx(ctx, db, rec, now); err != nil {
			return err
		}
		view, err := buildBunkerViewTx(ctx, db, rec, now, actor.tokenContext(0))
		if err != nil {
			return err
		}
		out = map[string]any{
			"gifted":         true,
			"vipId":          def.ID,
			"favDrink":       def.FavDrink,
			"affinityLevel":  lv,
			"canSignAdvisor": lv >= 3,
			"engagement":     view,
		}
		return nil
	})
	return out, err
}

func (s *UsageService) BunkerSetAdvisorVIP(ctx context.Context, actor BunkerActor, vipID string) (map[string]any, error) {
	if err := bunkerValidateActor(actor); err != nil {
		return nil, err
	}
	now := time.Now()
	var out map[string]any
	err := s.pointsTransactionForKeys(ctx, bunkerActorLocks(actor), func(db *dbent.Client) error {
		rec, err := ensureBunkerProfileTx(ctx, db, actor, now)
		if err != nil {
			return err
		}
		if strings.TrimSpace(vipID) == "" {
			rec.Blob.Bunker.AdvisorVIPID = ""
			if err := saveBunkerProfileTx(ctx, db, rec, now); err != nil {
				return err
			}
			view, err := buildBunkerViewTx(ctx, db, rec, now, actor.tokenContext(0))
			if err != nil {
				return err
			}
			out = map[string]any{"advisorVipId": "", "engagement": view}
			return nil
		}
		def, ok := bunkerFindVIP(vipID)
		if !ok {
			return bunkerBadRequest("unknown_vip", "未知 AI 天团成员")
		}
		totalXP := rec.Blob.Bunker.VIPAffinity[def.ID] + rec.Blob.Bunker.VIPsMet[def.ID]*10
		lv, _ := bunkerAffinityProgressForXP(totalXP)
		if lv < 3 {
			return bunkerBadRequest("affinity_locked", fmt.Sprintf("需与 %s 羁绊达 Lv.3 才可签署首席驻场契约（当前 Lv.%d）", def.Name, lv))
		}
		if rec.Blob.Bunker.AdvisorVIPID == def.ID {
			rec.Blob.Bunker.AdvisorVIPID = ""
		} else {
			rec.Blob.Bunker.AdvisorVIPID = def.ID
		}
		if err := saveBunkerProfileTx(ctx, db, rec, now); err != nil {
			return err
		}
		view, err := buildBunkerViewTx(ctx, db, rec, now, actor.tokenContext(0))
		if err != nil {
			return err
		}
		out = map[string]any{
			"advisorVipId": rec.Blob.Bunker.AdvisorVIPID,
			"advisorName":  def.Name,
			"engagement":   view,
		}
		return nil
	})
	return out, err
}

func (s *UsageService) BunkerClaimStationMilestone(ctx context.Context, actor BunkerActor, tierID string, stationTokens int64) (map[string]any, error) {
	if err := bunkerValidateActor(actor); err != nil {
		return nil, err
	}
	def, ok := bunkerFindMilestone(tierID)
	if !ok {
		return nil, bunkerBadRequest("unknown_milestone", "未知里程碑")
	}
	now := time.Now()
	weekKey := bunkerShanghaiWeekKey(now)
	var out map[string]any
	err := s.pointsTransactionForKeys(ctx, bunkerActorLocks(actor), func(db *dbent.Client) error {
		rec, err := ensureBunkerProfileTx(ctx, db, actor, now)
		if err != nil {
			return err
		}
		list := rec.Blob.Bunker.ClaimedMilestones[weekKey]
		if sliceContainsString(list, def.ID) {
			view, vErr := buildBunkerViewTx(ctx, db, rec, now, actor.tokenContext(stationTokens))
			if vErr != nil {
				return vErr
			}
			out = map[string]any{"claimed": false, "alreadyClaimed": true, "engagement": view}
			return nil
		}
		if stationTokens < def.TargetTokens {
			return bunkerBadRequest("milestone_not_reached", "全站本周 Token 尚未达到该里程碑")
		}
		metrics, _ := computeBunkerMetrics(rec.Blob.Bunker, now, weekKey, bunkerExtraCtx{})
		if metrics.Prosperity < def.MinProsperity {
			return bunkerBadRequest("milestone_prosperity_locked", fmt.Sprintf("需地堡繁荣度达 %d 才可领取该档空投（当前 %d）", def.MinProsperity, metrics.Prosperity))
		}
		rec.Blob.Bunker.ClaimedMilestones[weekKey] = append(list, def.ID)
		bunkerAddPoints(rec, def.Points)
		rec.Blob.Bunker.Gacha.Tickets += def.Tickets
		rec.Blob.Bunker.VIPInvites += def.Invites
		bunkerAddSeasonXP(rec, 45)
		if err := saveBunkerProfileTx(ctx, db, rec, now); err != nil {
			return err
		}
		view, err := buildBunkerViewTx(ctx, db, rec, now, actor.tokenContext(stationTokens))
		if err != nil {
			return err
		}
		out = map[string]any{"claimed": true, "tierId": def.ID, "rewardSummary": def.RewardSummary, "engagement": view}
		return nil
	})
	return out, err
}

func (s *UsageService) BunkerStartStressTest(ctx context.Context, actor BunkerActor) (map[string]any, error) {
	if err := bunkerValidateActor(actor); err != nil {
		return nil, err
	}
	now := time.Now()
	day := bunkerShanghaiDayKey(now)
	var out map[string]any
	err := s.pointsTransactionForKeys(ctx, bunkerActorLocks(actor), func(db *dbent.Client) error {
		rec, err := ensureBunkerProfileTx(ctx, db, actor, now)
		if err != nil {
			return err
		}
		daily := ensureBunkerDaily(rec.Blob, day)
		cnt := daily.StressTestCount
		if cnt >= BunkerMaxDailyStressTests {
			return bunkerBadRequest("stress_daily_cap", fmt.Sprintf("今日极限压力测试已达上限（%d/%d），明日重置", BunkerMaxDailyStressTests, BunkerMaxDailyStressTests))
		}
		cost := bunkerStressTestCosts[min(cnt, len(bunkerStressTestCosts)-1)]
		if cost > 0 && rec.GamePoints < cost {
			return bunkerBadRequest("insufficient_points", fmt.Sprintf("积分不足，再次拉闸压力测试需 %d 积分", cost))
		}
		if cost > 0 {
			rec.GamePoints -= cost
		}
		daily.StressTestCount = cnt + 1
		rewardPts := int64(15)
		bunkerAddPoints(rec, rewardPts)
		bunkerAddSeasonXP(rec, 25)
		nowMs := now.UnixMilli()
		base := bunkerMax64(rec.Blob.Bunker.FeverUntil, nowMs)
		rec.Blob.Bunker.FeverUntil = base + 10*60*1000
		if rec.Blob.Bunker.FeverMultiplier < 1.15 || rec.Blob.Bunker.FeverUntil <= nowMs {
			rec.Blob.Bunker.FeverMultiplier = 1.15
		}
		rec.Blob.Bunker.FeverDrillPending = true
		rec.Blob.Bunker.FeverDrillExpiresAt = nowMs + 2*60*1000
		if err := saveBunkerProfileTx(ctx, db, rec, now); err != nil {
			return err
		}
		view, err := buildBunkerViewTx(ctx, db, rec, now, actor.tokenContext(0))
		if err != nil {
			return err
		}
		out = map[string]any{
			"started":         true,
			"cost":            cost,
			"awardedPoints":   rewardPts,
			"feverUntil":      rec.Blob.Bunker.FeverUntil,
			"feverMultiplier": rec.Blob.Bunker.FeverMultiplier,
			"drillPending":    true,
			"engagement":      view,
		}
		return nil
	})
	return out, err
}

func (s *UsageService) BunkerBrewAlchemy(ctx context.Context, actor BunkerActor, temp, ctxMode, batch string) (map[string]any, error) {
	if err := bunkerValidateActor(actor); err != nil {
		return nil, err
	}
	if temp == "" {
		temp = "balanced"
	}
	if ctxMode == "" {
		ctxMode = "128k"
	}
	if batch == "" {
		batch = "steady"
	}
	now := time.Now()
	day := bunkerShanghaiDayKey(now)
	var out map[string]any
	err := s.pointsTransactionForKeys(ctx, bunkerActorLocks(actor), func(db *dbent.Client) error {
		rec, err := ensureBunkerProfileTx(ctx, db, actor, now)
		if err != nil {
			return err
		}
		if b6 := rec.Blob.Bunker.Floors["b6"]; b6 == nil || !b6.Unlocked {
			return bunkerBadRequest("alchemy_locked", "请先向下掘通 B6 全栈模型炼丹房后再开炉炼丹")
		}
		daily := ensureBunkerDaily(rec.Blob, day)
		cnt := daily.AlchemyCount
		discoveredBefore := 0
		for _, r := range BunkerAlchemyRecipeCatalog {
			if rec.Blob.Bunker.AlchemyCodex[r.ID] > 0 {
				discoveredBefore++
			}
		}
		masterActive := discoveredBefore >= len(BunkerAlchemyRecipeCatalog)
		maxDaily := BunkerMaxDailyAlchemy
		if masterActive {
			maxDaily = BunkerMaxDailyAlchemy + 1
		}
		if cnt >= maxDaily {
			return bunkerBadRequest("alchemy_daily_cap", fmt.Sprintf("今日炼丹炉已达热量上限（%d/%d），明日再来开炉", maxDaily, maxDaily))
		}
		cost := bunkerAlchemyCosts[min(cnt, len(bunkerAlchemyCosts)-1)]
		if masterActive && cnt <= 1 {
			cost = 0
		}
		if cost > 0 && rec.GamePoints < cost {
			return bunkerBadRequest("insufficient_points", fmt.Sprintf("积分不足，开炉炼丹需 %d 积分", cost))
		}
		if cost > 0 {
			rec.GamePoints -= cost
		}
		daily.AlchemyCount = cnt + 1

		primaryID, highSota := bunkerAlchemyPrimaryFormula(temp, ctxMode, batch)
		recipeID := primaryID
		roll := randv2.Float64()
		if highSota {
			if roll < 0.55 {
				recipeID = "pill_sota"
			}
		} else if roll < 0.08 {
			recipeID = "pill_sota"
		}

		recipe, ok := bunkerFindRecipe(recipeID)
		if !ok {
			recipe = BunkerAlchemyRecipeCatalog[0]
		}
		isNew := rec.Blob.Bunker.AlchemyCodex[recipe.ID] == 0
		rec.Blob.Bunker.AlchemyCodex[recipe.ID]++
		if rec.Blob.Bunker.AlchemyCombos == nil {
			rec.Blob.Bunker.AlchemyCombos = map[string]string{}
		}
		comboKey := temp + ":" + ctxMode + ":" + batch
		isNewCombo := rec.Blob.Bunker.AlchemyCombos[comboKey] == ""
		rec.Blob.Bunker.AlchemyCombos[comboKey] = recipe.ID

		discoveredAfter := 0
		for _, r := range BunkerAlchemyRecipeCatalog {
			if rec.Blob.Bunker.AlchemyCodex[r.ID] > 0 {
				discoveredAfter++
			}
		}

		awarded := int64(12)
		extraText := ""
		switch recipe.ID {
		case "pill_sota":
			awarded = 32
			rec.Blob.Bunker.Gacha.Tickets++
			rec.Blob.Bunker.AlchemyBuffPct = 25
			rec.Blob.Bunker.AlchemyBuffUntil = now.UnixMilli() + 20*60*1000
			extraText = "全堡产速 +25%（20分钟）+ 1 扭蛋币"
		case "pill_lora":
			awarded = 18
			pick := bunkerPickRandomChip("R", "SR")
			bunkerGrantChip(rec.Blob.Bunker, pick.ID)
			extraText = fmt.Sprintf("出炉芯片「%s」", pick.Name)
		case "pill_flash":
			awarded = 18
			rec.Blob.Bunker.AlchemyBuffPct = 18
			rec.Blob.Bunker.AlchemyBuffUntil = now.UnixMilli() + 15*60*1000
			bunkerGrantRandomOwnedCrewShard(rec.Blob.Bunker)
			extraText = "全堡产速 +18%（15分钟）+ 1 小马碎片"
		case "pill_cot":
			awarded = 26
			bunkerAddSeasonXP(rec, 30)
			extraText = "额外 +30 赛季经验"
		case "pill_rag":
			awarded = 18
			if randv2.Float64() < 0.25 {
				rec.Blob.Bunker.VIPInvites++
				extraText = "附赠 1 张 VIP 邀请函"
			}
		case "pill_halluc":
			awarded = 14
			bunkerGrantRandomOwnedCrewShard(rec.Blob.Bunker)
			extraText = "意外摸出 1 片小马碎片"
		case "pill_oom":
			awarded = 15
			extraText = "炉盖蹦飞震落金块"
		}
		bunkerAddPoints(rec, awarded)
		bunkerAddSeasonXP(rec, 15)
		siteAwarded := int64(0)
		siteBalance := int64(0)
		if discoveredAfter >= len(BunkerAlchemyRecipeCatalog) {
			siteAwarded, siteBalance = bunkerAwardOneTimeSiteMilestoneTx(ctx, db, actor, rec, "alchemy_master", BunkerSiteMilestoneAlchemyPts, "地堡 B6 炼丹炉集齐全部 8 种丹方大宗师奖励")
		}
		if err := saveBunkerProfileTx(ctx, db, rec, now); err != nil {
			return err
		}
		view, err := buildBunkerViewTx(ctx, db, rec, now, actor.tokenContext(0))
		if err != nil {
			return err
		}
		out = map[string]any{
			"brewed":            true,
			"recipe":            recipe,
			"isNew":             isNew,
			"isNewCombo":        isNewCombo,
			"comboKey":          comboKey,
			"awardedPoints":     awarded,
			"extraText":         extraText,
			"sitePointsAwarded": siteAwarded,
			"sitePointsBalance": siteBalance,
			"engagement":        view,
		}
		return nil
	})
	return out, err
}

func (s *UsageService) BunkerHelpNeighbor(ctx context.Context, actor BunkerActor, targetUserID, targetName string) (map[string]any, error) {
	if err := bunkerValidateActor(actor); err != nil {
		return nil, err
	}
	rawTarget := strings.TrimSpace(targetUserID)
	if rawTarget == "" || rawTarget == actor.Key || "u:"+rawTarget == actor.Key {
		return nil, bunkerBadRequest("invalid_target", "不能互助自己的地堡")
	}
	now := time.Now()
	day := bunkerShanghaiDayKey(now)
	lockKeys := bunkerActorLocks(actor, "bunker:global:kudos", bunkerLockKey(rawTarget))
	if !strings.HasPrefix(rawTarget, "u:") && !strings.HasPrefix(rawTarget, "g:") {
		lockKeys = append(lockKeys, bunkerLockKey("u:"+rawTarget), bunkerLockKey("g:"+rawTarget))
	}
	var out map[string]any
	err := s.pointsTransactionForKeys(ctx, lockKeys, func(db *dbent.Client) error {
		visitor, err := ensureBunkerProfileTx(ctx, db, actor, now)
		if err != nil {
			return err
		}
		daily := ensureBunkerDaily(visitor.Blob, day)
		if sliceContainsString(daily.NeighborHelps, rawTarget) {
			return bunkerBadRequest("already_helped_target", "今天已经给这位邻居投喂过补给啦")
		}
		if len(daily.NeighborHelps) >= BunkerMaxDailyNeighborHelps {
			return bunkerBadRequest("help_daily_cap", fmt.Sprintf("今日邻里互助次数已满（%d/%d）", BunkerMaxDailyNeighborHelps, BunkerMaxDailyNeighborHelps))
		}
		daily.NeighborHelps = append(daily.NeighborHelps, rawTarget)
		mult := 1.0
		if visitor.Blob.Bunker.AdvisorVIPID == "doubao" {
			mult = 1.25
		}
		pts := int64(math.Round(18.0 * mult))
		gotTicket := false
		if randv2.Float64() < 0.35 {
			visitor.Blob.Bunker.Gacha.Tickets++
			gotTicket = true
		}
		bunkerAddPoints(visitor, pts)
		bunkerAddSeasonXP(visitor, 20)
		if err := saveBunkerProfileTx(ctx, db, visitor, now); err != nil {
			return err
		}

		kudosMap, err := loadBunkerStationKudosTx(ctx, db)
		if err != nil {
			return err
		}
		kudosMap[rawTarget]++
		if err := saveBunkerStationKudosTx(ctx, db, kudosMap); err != nil {
			return err
		}

		storedKey, err := findStoredNeighborKeyTx(ctx, db, rawTarget)
		if err != nil {
			return err
		}
		if storedKey != "" && storedKey != visitor.ActorKey {
			if targetRec, found, lErr := loadBunkerProfileTx(ctx, db, storedKey, now.UnixMilli()); lErr == nil && found {
				bunkerAddPoints(targetRec, 15)
				logLine := fmt.Sprintf("%s 串门帮忙紧固液冷阀并投喂冰红茶，留下 +15 积分", visitor.DisplayName)
				targetRec.Blob.Bunker.NeighborLogs = append([]string{logLine}, targetRec.Blob.Bunker.NeighborLogs...)
				if len(targetRec.Blob.Bunker.NeighborLogs) > 8 {
					targetRec.Blob.Bunker.NeighborLogs = targetRec.Blob.Bunker.NeighborLogs[:8]
				}
				if err := saveBunkerProfileTx(ctx, db, targetRec, now); err != nil {
					return err
				}
			}
		}

		neighbor, err := buildNeighborBunkerTx(ctx, db, actor, rawTarget, targetName, now)
		if err != nil {
			return err
		}
		view, err := buildBunkerViewTx(ctx, db, visitor, now, actor.tokenContext(0))
		if err != nil {
			return err
		}
		out = map[string]any{
			"helped":              true,
			"awardedPoints":       pts,
			"gotTicket":           gotTicket,
			"helpsRemainingToday": max(0, BunkerMaxDailyNeighborHelps-len(daily.NeighborHelps)),
			"neighbor":            neighbor,
			"engagement":          view,
		}
		return nil
	})
	return out, err
}

func (s *UsageService) BunkerContributeWonder(ctx context.Context, actor BunkerActor, stationTokens int64, times ...int) (map[string]any, error) {
	if err := bunkerValidateActor(actor); err != nil {
		return nil, err
	}
	wantTimes := 1
	if len(times) > 0 && times[0] > 1 {
		wantTimes = min(BunkerMaxDailyWonderContribs, times[0])
	}
	now := time.Now()
	day := bunkerShanghaiDayKey(now)
	weekKey := bunkerShanghaiWeekKey(now)
	var out map[string]any
	err := s.pointsTransactionForKeys(ctx, bunkerActorLocks(actor, "bunker:global:wonder"), func(db *dbent.Client) error {
		rec, err := ensureBunkerProfileTx(ctx, db, actor, now)
		if err != nil {
			return err
		}
		daily := ensureBunkerDaily(rec.Blob, day)
		remDaily := BunkerMaxDailyWonderContribs - daily.WonderContribCount
		if remDaily <= 0 {
			return bunkerBadRequest("wonder_daily_cap", fmt.Sprintf("今日奇观共建投料已达上限（%d/%d），明日继续共建", BunkerMaxDailyWonderContribs, BunkerMaxDailyWonderContribs))
		}
		affordable := int(rec.GamePoints / BunkerWonderContributeCost)
		if affordable <= 0 {
			return bunkerBadRequest("insufficient_points", fmt.Sprintf("积分不足，每次共建投料需 %d 积分", BunkerWonderContributeCost))
		}
		actualTimes := min(wantTimes, min(remDaily, affordable))
		totalCost := int64(actualTimes) * BunkerWonderContributeCost
		rec.GamePoints -= totalCost
		daily.WonderContribCount += actualTimes

		ww, err := loadBunkerWeeklyWonderTx(ctx, db, weekKey)
		if err != nil {
			return err
		}
		ww.TotalContributed += totalCost
		ww.Contributors[actor.Key] += totalCost
		if err := saveBunkerWeeklyWonderTx(ctx, db, ww); err != nil {
			return err
		}

		shardName := ""
		shardsGained := 0
		for i := 0; i < actualTimes; i++ {
			if randv2.Float64() < 0.4 {
				if name := bunkerGrantRandomOwnedCrewShard(rec.Blob.Bunker); name != "" {
					shardName = name
					shardsGained++
				}
			}
		}
		bunkerAddSeasonXP(rec, 15*actualTimes)
		if err := saveBunkerProfileTx(ctx, db, rec, now); err != nil {
			return err
		}
		view, err := buildBunkerViewTx(ctx, db, rec, now, actor.tokenContext(stationTokens))
		if err != nil {
			return err
		}
		out = map[string]any{
			"contributed":  totalCost,
			"times":        actualTimes,
			"shardName":    shardName,
			"shardsGained": shardsGained,
			"engagement":   view,
		}
		return nil
	})
	return out, err
}

func (s *UsageService) BunkerClaimWonderTier(ctx context.Context, actor BunkerActor, tier int, stationTokens int64) (map[string]any, error) {
	if err := bunkerValidateActor(actor); err != nil {
		return nil, err
	}
	tDef, ok := bunkerFindWonderTier(tier)
	if !ok {
		return nil, bunkerBadRequest("unknown_wonder_tier", "未知奇观阶段")
	}
	now := time.Now()
	weekKey := bunkerShanghaiWeekKey(now)
	var out map[string]any
	err := s.pointsTransactionForKeys(ctx, bunkerActorLocks(actor, "bunker:global:wonder"), func(db *dbent.Client) error {
		rec, err := ensureBunkerProfileTx(ctx, db, actor, now)
		if err != nil {
			return err
		}
		ww, err := loadBunkerWeeklyWonderTx(ctx, db, weekKey)
		if err != nil {
			return err
		}
		wonderProgress := ww.TotalContributed + bunkerComputeWonderTokenBoost(stationTokens)
		myContrib := ww.Contributors[actor.Key]
		if wonderProgress < tDef.Target {
			return bunkerBadRequest("wonder_locked", "全站奇观共建进度尚未达到该阶段")
		}
		if myContrib < tDef.MinContrib {
			return bunkerBadRequest("wonder_contrib_locked", fmt.Sprintf("需个人累计投料满 %d 才可领取该阶段奇观宝箱（当前 %d）", tDef.MinContrib, myContrib))
		}
		claimed := rec.Blob.Bunker.ClaimedWonderTiers[weekKey]
		if sliceContainsInt(claimed, tDef.Tier) {
			view, vErr := buildBunkerViewTx(ctx, db, rec, now, actor.tokenContext(stationTokens))
			if vErr != nil {
				return vErr
			}
			out = map[string]any{"claimed": false, "alreadyClaimed": true, "engagement": view}
			return nil
		}
		rec.Blob.Bunker.ClaimedWonderTiers[weekKey] = append(claimed, tDef.Tier)
		bunkerAddPoints(rec, tDef.Points)
		rec.Blob.Bunker.Gacha.Tickets += tDef.Tickets
		rec.Blob.Bunker.StarCores += tDef.StarCores
		rec.Blob.Bunker.TotalStarCoresEarned += tDef.StarCores
		bunkerAddSeasonXP(rec, 55)
		if err := saveBunkerProfileTx(ctx, db, rec, now); err != nil {
			return err
		}
		view, err := buildBunkerViewTx(ctx, db, rec, now, actor.tokenContext(stationTokens))
		if err != nil {
			return err
		}
		out = map[string]any{
			"claimed":       true,
			"tier":          tDef.Tier,
			"rewardSummary": tDef.RewardSummary,
			"engagement":    view,
		}
		return nil
	})
	return out, err
}

// BunkerGiveKudos updates bunker kudos + stationKudos AND syncs native Site Points daily kudos quest.
func (s *UsageService) BunkerGiveKudos(ctx context.Context, actor BunkerActor, targetUserID string) (map[string]any, error) {
	if err := bunkerValidateActor(actor); err != nil {
		return nil, err
	}
	target := strings.TrimSpace(targetUserID)
	if target == "" || target == actor.Key || "u:"+target == actor.Key || (actor.UserID > 0 && target == strconv.FormatInt(actor.UserID, 10)) {
		return nil, bunkerBadRequest("invalid_target", "不能给自己送咖啡哦")
	}
	now := time.Now()
	day := bunkerShanghaiDayKey(now)
	var out map[string]any
	err := s.pointsTransactionForKeys(ctx, bunkerActorLocks(actor, "bunker:global:kudos"), func(db *dbent.Client) error {
		rec, err := ensureBunkerProfileTx(ctx, db, actor, now)
		if err != nil {
			return err
		}
		daily := ensureBunkerDaily(rec.Blob, day)
		kudosMap, err := loadBunkerStationKudosTx(ctx, db)
		if err != nil {
			return err
		}
		awarded := int64(0)
		alreadyDone := daily.KudosGive
		if !alreadyDone {
			daily.KudosGive = true
			daily.KudosTarget = bunkerFlexString(target)
			awarded = 5
			bunkerAddPoints(rec, awarded)
			bunkerAddSeasonXP(rec, 35)
			kudosMap[target]++
			if err := saveBunkerStationKudosTx(ctx, db, kudosMap); err != nil {
				return err
			}
			if err := saveBunkerProfileTx(ctx, db, rec, now); err != nil {
				return err
			}
		}

		// Native Site Points daily kudos quest linkage for authenticated Sub2API users.
		siteAwarded := int64(0)
		siteBalance := int64(0)
		if eligible, effSub := bunkerSitePointsEligibleTx(ctx, db, actor.UserID, actor.SubsiteID); eligible {
			rawNum := strings.TrimPrefix(target, "u:")
			if targetUID, pErr := strconv.ParseInt(rawNum, 10, 64); pErr == nil && targetUID > 0 && targetUID != actor.UserID {
				var targetExists bool
				if pointsOne(ctx, db, `SELECT EXISTS(SELECT 1 FROM users WHERE id=$1 AND deleted_at IS NULL)`, []any{targetUID}, &targetExists) == nil && targetExists {
					var subArg any
					if effSub != nil && *effSub > 0 {
						subArg = *effSub
					}
					if tableExistsTx(ctx, db, "user_game_kudos") {
						_, _ = db.ExecContext(ctx,
							`INSERT INTO user_game_kudos(from_user_id, to_user_id, subsite_id, day) VALUES($1, $2, $3, $4::date) ON CONFLICT(from_user_id, day) DO NOTHING`,
							actor.UserID, targetUID, subArg, day,
						)
					}
					if tableExistsTx(ctx, db, "user_game_daily_quests") {
						if sa, _, sb, qErr := claimDailyQuestPointsTx(
							ctx, db, actor.UserID, day, QuestKeyKudosGive,
							fmt.Sprintf("为工位 #%d 送咖啡鼓励", targetUID),
							KudosQuestRewardPoints, map[string]any{"to_user_id": targetUID},
						); qErr == nil {
							siteAwarded = sa
							siteBalance = sb
						}
					}
				}
			}
		}

		view, err := buildBunkerViewTx(ctx, db, rec, now, actor.tokenContext(0))
		if err != nil {
			return err
		}
		targetTotal := kudosMap[target]
		out = map[string]any{
			"awardedPoints":     awarded,
			"alreadyDone":       alreadyDone,
			"targetUserId":      target,
			"targetTotalKudos":  targetTotal,
			"targetKudos":       targetTotal,
			"balance":           rec.GamePoints,
			"sitePointsAwarded": siteAwarded,
			"sitePointsBalance": siteBalance,
			"engagement":        view,
		}
		return nil
	})
	return out, err
}

// BunkerClaimBossEgg updates bunker boss_poke AND syncs native Site Points boss_poke daily quest.
func (s *UsageService) BunkerClaimBossEgg(ctx context.Context, actor BunkerActor, hits int) (map[string]any, error) {
	if err := bunkerValidateActor(actor); err != nil {
		return nil, err
	}
	now := time.Now()
	day := bunkerShanghaiDayKey(now)
	var out map[string]any
	err := s.pointsTransactionForKeys(ctx, bunkerActorLocks(actor), func(db *dbent.Client) error {
		rec, err := ensureBunkerProfileTx(ctx, db, actor, now)
		if err != nil {
			return err
		}
		daily := ensureBunkerDaily(rec.Blob, day)
		awarded := int64(0)
		alreadyDone := daily.BossPoke
		if !alreadyDone && hits >= BossPokeHitsThreshold {
			daily.BossPoke = true
			awarded = 5
			bunkerAddPoints(rec, awarded)
			bunkerAddSeasonXP(rec, 35)
			if err := saveBunkerProfileTx(ctx, db, rec, now); err != nil {
				return err
			}
		}

		siteAwarded := int64(0)
		siteBalance := int64(0)
		if hits >= BossPokeHitsThreshold && hits <= 10000 {
			if eligible, _ := bunkerSitePointsEligibleTx(ctx, db, actor.UserID, actor.SubsiteID); eligible && tableExistsTx(ctx, db, "user_game_daily_quests") {
				if sa, _, sb, qErr := claimDailyQuestPointsTx(
					ctx, db, actor.UserID, day, QuestKeyBossPoke,
					"摸老板解压彩蛋每日奖励",
					BossPokeQuestRewardPoints, map[string]any{"hits": hits},
				); qErr == nil {
					siteAwarded = sa
					siteBalance = sb
				}
			}
		}

		view, err := buildBunkerViewTx(ctx, db, rec, now, actor.tokenContext(0))
		if err != nil {
			return err
		}
		out = map[string]any{
			"awardedPoints":     awarded,
			"alreadyDone":       alreadyDone,
			"balance":           rec.GamePoints,
			"sitePointsAwarded": siteAwarded,
			"sitePointsBalance": siteBalance,
			"engagement":        view,
		}
		return nil
	})
	return out, err
}

// BunkerSubmitPractice updates bunker practice record + decor AND syncs native Site Points practice quest.
func (s *UsageService) BunkerSubmitPractice(ctx context.Context, actor BunkerActor, score int) (map[string]any, error) {
	if err := bunkerValidateActor(actor); err != nil {
		return nil, err
	}
	pts := max(0, min(99999, score))
	now := time.Now()
	day := bunkerShanghaiDayKey(now)
	weekKey := bunkerShanghaiWeekKey(now)
	var out map[string]any
	err := s.pointsTransactionForKeys(ctx, bunkerActorLocks(actor), func(db *dbent.Client) error {
		rec, err := ensureBunkerProfileTx(ctx, db, actor, now)
		if err != nil {
			return err
		}
		daily := ensureBunkerDaily(rec.Blob, day)
		isNewRecord := pts > rec.AllTimeBest
		if isNewRecord {
			rec.AllTimeBest = pts
		}
		if rec.WeekKey != weekKey {
			rec.WeekKey = weekKey
			rec.WeekBest = pts
		} else if pts > rec.WeekBest {
			rec.WeekBest = pts
		}
		awarded := int64(0)
		alreadyDone := daily.PracticeClear
		unlockedItems := []string{}
		if pts >= PracticePassScoreThreshold && !daily.PracticeClear {
			daily.PracticeClear = true
			awarded = 15
			bunkerAddPoints(rec, awarded)
			bunkerAddSeasonXP(rec, 35)
			if !sliceContainsString(rec.Blob.UnlockedDecor, "gold_trophy") {
				rec.Blob.UnlockedDecor = append(rec.Blob.UnlockedDecor, "gold_trophy")
				unlockedItems = append(unlockedItems, "gold_trophy")
			}
		}

		// Settle active 30s Stress Test Drill grade -> upgrade Fever multiplier & award grade loot once per drill.
		nowMs := now.UnixMilli()
		drillSettled := false
		drillGrade := ""
		feverMultOut := rec.Blob.Bunker.FeverMultiplier
		drillBonusPoints := int64(0)
		drillBonusTickets := 0
		drillBonusShards := 0
		if rec.Blob.Bunker.FeverDrillPending && rec.Blob.Bunker.FeverDrillExpiresAt > nowMs {
			rec.Blob.Bunker.FeverDrillPending = false
			rec.Blob.Bunker.FeverDrillExpiresAt = 0
			drillSettled = true
			spec := bunkerStressGradeForScore(pts)
			drillGrade = spec.Grade
			if spec.FeverMult > rec.Blob.Bunker.FeverMultiplier {
				rec.Blob.Bunker.FeverMultiplier = spec.FeverMult
			}
			feverMultOut = rec.Blob.Bunker.FeverMultiplier
			minFeverEnd := nowMs + 10*60*1000
			if rec.Blob.Bunker.FeverUntil < minFeverEnd {
				rec.Blob.Bunker.FeverUntil = minFeverEnd
			}
			drillBonusPoints = spec.BonusPoints
			drillBonusTickets = spec.BonusTickets
			drillBonusShards = spec.BonusShards
			bunkerAddPoints(rec, drillBonusPoints)
			rec.Blob.Bunker.Gacha.Tickets += drillBonusTickets
			for i := 0; i < drillBonusShards; i++ {
				bunkerGrantRandomOwnedCrewShard(rec.Blob.Bunker)
			}
			bunkerAddSeasonXP(rec, 20)
		}

		if err := saveBunkerProfileTx(ctx, db, rec, now); err != nil {
			return err
		}

		siteAwarded := int64(0)
		siteBalance := int64(0)
		if pts <= PracticeMaxScore {
			if eligible, effSub := bunkerSitePointsEligibleTx(ctx, db, actor.UserID, actor.SubsiteID); eligible {
				var subArg any
				if effSub != nil && *effSub > 0 {
					subArg = *effSub
				}
				if tableExistsTx(ctx, db, "user_game_practice_scores") {
					_, _ = db.ExecContext(ctx, `
						INSERT INTO user_game_practice_scores(user_id, subsite_id, week_key, week_best, all_time_best, updated_at)
						VALUES($1, $2, $3, $4, $4, NOW())
						ON CONFLICT(user_id) DO UPDATE SET
							subsite_id = COALESCE(EXCLUDED.subsite_id, user_game_practice_scores.subsite_id),
							week_best = CASE WHEN user_game_practice_scores.week_key = EXCLUDED.week_key THEN GREATEST(user_game_practice_scores.week_best, EXCLUDED.week_best) ELSE EXCLUDED.week_best END,
							week_key = EXCLUDED.week_key,
							all_time_best = GREATEST(user_game_practice_scores.all_time_best, EXCLUDED.all_time_best),
							updated_at = NOW()
					`, actor.UserID, subArg, weekKey, pts)
				}
				if pts >= PracticePassScoreThreshold && tableExistsTx(ctx, db, "user_game_daily_quests") {
					if sa, _, sb, qErr := claimDailyQuestPointsTx(
						ctx, db, actor.UserID, day, QuestKeyPracticeClear,
						fmt.Sprintf("极限压测抢修达标奖励（单局 %d 分）", pts),
						PracticeQuestRewardPoints, map[string]any{"score": pts},
					); qErr == nil {
						siteAwarded = sa
						siteBalance = sb
					}
				}
			}
		}

		view, err := buildBunkerViewTx(ctx, db, rec, now, actor.tokenContext(0))
		if err != nil {
			return err
		}
		out = map[string]any{
			"score":             pts,
			"isNewRecord":       isNewRecord,
			"awardedPoints":     awarded + drillBonusPoints,
			"alreadyDone":       alreadyDone,
			"unlockedItems":     unlockedItems,
			"drillSettled":      drillSettled,
			"grade":             drillGrade,
			"feverMultiplier":   feverMultOut,
			"drillBonusPoints":  drillBonusPoints,
			"drillBonusTickets": drillBonusTickets,
			"drillBonusShards":  drillBonusShards,
			"balance":           rec.GamePoints,
			"sitePointsAwarded": siteAwarded,
			"sitePointsBalance": siteBalance,
			"engagement":        view,
		}
		return nil
	})
	return out, err
}

func (s *UsageService) BunkerUnlockOrEquipDecor(ctx context.Context, actor BunkerActor, itemID, action string) (map[string]any, error) {
	if err := bunkerValidateActor(actor); err != nil {
		return nil, err
	}
	item, ok := bunkerFindDecor(itemID)
	if !ok {
		return nil, bunkerBadRequest("unknown_item", "未知工位装扮")
	}
	if action == "" {
		action = "unlock"
	}
	now := time.Now()
	var out map[string]any
	err := s.pointsTransactionForKeys(ctx, bunkerActorLocks(actor), func(db *dbent.Client) error {
		rec, err := ensureBunkerProfileTx(ctx, db, actor, now)
		if err != nil {
			return err
		}
		if action == "equip" {
			if !sliceContainsString(rec.Blob.UnlockedDecor, item.ID) {
				return bunkerBadRequest("item_locked", "请先解锁该装扮")
			}
			if rec.Blob.EquippedDecor[item.Slot] == item.ID {
				rec.Blob.EquippedDecor[item.Slot] = ""
			} else {
				rec.Blob.EquippedDecor[item.Slot] = item.ID
			}
		} else {
			if !sliceContainsString(rec.Blob.UnlockedDecor, item.ID) {
				if rec.GamePoints < item.Cost {
					return bunkerBadRequest("insufficient_points", "积分不足")
				}
				rec.GamePoints -= item.Cost
				rec.Blob.UnlockedDecor = append(rec.Blob.UnlockedDecor, item.ID)
			}
			rec.Blob.EquippedDecor[item.Slot] = item.ID
			action = "unlock"
		}
		if err := saveBunkerProfileTx(ctx, db, rec, now); err != nil {
			return err
		}
		view, err := buildBunkerViewTx(ctx, db, rec, now, actor.tokenContext(0))
		if err != nil {
			return err
		}
		out = map[string]any{"action": action, "itemId": item.ID, "balance": rec.GamePoints, "engagement": view}
		return nil
	})
	return out, err
}
