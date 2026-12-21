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
)

type BunkerGachaRewardItem struct {
	Kind   string `json:"kind"`
	ID     string `json:"id"`
	Name   string `json:"name"`
	Rarity string `json:"rarity"`
	Detail string `json:"detail"`
	IsNew  bool   `json:"isNew,omitempty"`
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

func bunkerPickRandomChip(rarities ...string) BunkerChipDef {
	pool := make([]BunkerChipDef, 0, len(BunkerChipCatalog))
	for _, c := range BunkerChipCatalog {
		for _, r := range rarities {
			if c.Rarity == r {
				pool = append(pool, c)
				break
			}
		}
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
	var out *BunkerView
	err := s.pointsReadTransaction(ctx, func(db *dbent.Client) error {
		rec, err := ensureBunkerProfileTx(ctx, db, actor, now)
		if err != nil {
			return err
		}
		v, err := buildBunkerViewTx(ctx, db, rec, now, stationTokens)
		out = v
		return err
	})
	return out, err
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
				socialMult = 1.5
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

		view, err := buildBunkerViewTx(ctx, db, rec, now, 0)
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
	day := bunkerShanghaiDayKey(now)
	var out map[string]any
	err := s.pointsTransactionForKeys(ctx, bunkerActorLocks(actor), func(db *dbent.Client) error {
		rec, err := ensureBunkerProfileTx(ctx, db, actor, now)
		if err != nil {
			return err
		}
		daily := ensureBunkerDaily(rec.Blob, day)
		cur := rec.Blob.Bunker.Floors[def.ID]
		if cur != nil && cur.Unlocked {
			view, vErr := buildBunkerViewTx(ctx, db, rec, now, 0)
			if vErr != nil {
				return vErr
			}
			out = map[string]any{"unlocked": false, "alreadyUnlocked": true, "balance": rec.GamePoints, "engagement": view}
			return nil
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
			cost = bunkerMax64(int64(10), int64(math.Round(float64(def.UnlockCost)*(1.0-bonuses.DrillingDiscount))))
		}
		if rec.GamePoints < cost {
			return bunkerBadRequest("insufficient_points", fmt.Sprintf("积分不足，开挖 %s 需要 %d 积分", def.Code, cost))
		}
		rec.GamePoints -= cost
		rec.Blob.Bunker.Floors[def.ID] = &BunkerFloorSave{Unlocked: true, Level: 1, Chips: []string{}}
		rec.Blob.Bunker.Stats.TotalUpgrades++
		questBonus := int64(0)
		if daily.UpgradesToday == 0 {
			questBonus = 10
			bunkerAddPoints(rec, questBonus)
			bunkerAddSeasonXP(rec, 45)
		}
		daily.UpgradesToday++
		bunkerAddSeasonXP(rec, 25)
		if err := saveBunkerProfileTx(ctx, db, rec, now); err != nil {
			return err
		}
		view, err := buildBunkerViewTx(ctx, db, rec, now, 0)
		if err != nil {
			return err
		}
		out = map[string]any{
			"unlocked":   true,
			"cost":       cost,
			"questBonus": questBonus,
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
	def, _, ok := bunkerFindFloor(floorID)
	if !ok {
		return nil, bunkerBadRequest("unknown_floor", "未知楼层")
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
		cur := rec.Blob.Bunker.Floors[def.ID]
		maxLv := bunkerFloorMaxLevelForEra(def.MaxLevel, rec.Blob.Bunker.Era)
		if cur == nil || !cur.Unlocked {
			return bunkerBadRequest("floor_locked", fmt.Sprintf("请先开挖解锁 %s", def.Code))
		}
		if cur.Level >= maxLv {
			return bunkerBadRequest("floor_max_level", fmt.Sprintf("%s 已升至本纪元上限 Lv.%d", def.Code, maxLv))
		}
		_, bonuses := computeBunkerMetrics(rec.Blob.Bunker, now, bunkerShanghaiWeekKey(now), bunkerExtraCtx{})
		rawCost := bunkerFloorUpgradeCostForLevel(def, cur.Level)
		cost := bunkerMax64(int64(10), int64(math.Round(float64(rawCost)*(1.0-bonuses.DrillingDiscount))))
		if rec.GamePoints < cost {
			return bunkerBadRequest("insufficient_points", fmt.Sprintf("积分不足，升至 Lv.%d 需要 %d 积分", cur.Level+1, cost))
		}
		rec.GamePoints -= cost
		cur.Level++
		rec.Blob.Bunker.Stats.TotalUpgrades++
		questBonus := int64(0)
		if daily.UpgradesToday == 0 {
			questBonus = 10
			bunkerAddPoints(rec, questBonus)
			bunkerAddSeasonXP(rec, 45)
		}
		daily.UpgradesToday++
		bunkerAddSeasonXP(rec, 15)
		hitMilestone := cur.Level%5 == 0
		if err := saveBunkerProfileTx(ctx, db, rec, now); err != nil {
			return err
		}
		view, err := buildBunkerViewTx(ctx, db, rec, now, 0)
		if err != nil {
			return err
		}
		tierName := def.TierNames[min(len(def.TierNames)-1, cur.Level-1)]
		out = map[string]any{
			"upgraded":      true,
			"floorId":       def.ID,
			"newLevel":      cur.Level,
			"hitMilestone":  hitMilestone,
			"milestoneMult": bunkerFloorMilestoneMultiplier(cur.Level),
			"tierName":      tierName,
			"cost":          cost,
			"questBonus":    questBonus,
			"balance":       rec.GamePoints,
			"engagement":    view,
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
	var out map[string]any
	err := s.pointsTransactionForKeys(ctx, bunkerActorLocks(actor), func(db *dbent.Client) error {
		rec, err := ensureBunkerProfileTx(ctx, db, actor, now)
		if err != nil {
			return err
		}
		cur := rec.Blob.Bunker.Tech[def.ID]
		costPtr := bunkerTechNextCost(def, cur)
		if costPtr == nil {
			return bunkerBadRequest("tech_max_level", fmt.Sprintf("%s 已研发至满级", def.Name))
		}
		cost := *costPtr
		if rec.GamePoints < cost {
			return bunkerBadRequest("insufficient_points", fmt.Sprintf("积分不足，研发需 %d 积分", cost))
		}
		rec.GamePoints -= cost
		rec.Blob.Bunker.Tech[def.ID] = cur + 1
		bunkerAddSeasonXP(rec, 15)
		if err := saveBunkerProfileTx(ctx, db, rec, now); err != nil {
			return err
		}
		view, err := buildBunkerViewTx(ctx, db, rec, now, 0)
		if err != nil {
			return err
		}
		out = map[string]any{
			"upgraded":   true,
			"techId":     def.ID,
			"newLevel":   cur + 1,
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
		metrics, bonuses := computeBunkerMetrics(rec.Blob.Bunker, now, bunkerShanghaiWeekKey(now), bunkerExtraCtx{})
		collected := metrics.PendingCollect
		critical := false
		if collected > 0 {
			collected += bonuses.CollectFlatBonus
			if randv2.Float64()*100 < float64(bonuses.CritChancePct) {
				critical = true
				collected *= 2
			}
			bunkerAddPoints(rec, collected)
			bunkerAddSeasonXP(rec, 20)
			rec.Blob.Bunker.LastCollectAt = now.UnixMilli()
			if err := saveBunkerProfileTx(ctx, db, rec, now); err != nil {
				return err
			}
		}
		view, err := buildBunkerViewTx(ctx, db, rec, now, 0)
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
				awarded *= 2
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
		view, err := buildBunkerViewTx(ctx, db, rec, now, 0)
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
		view, err := buildBunkerViewTx(ctx, db, rec, now, 0)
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

		extras := []string{}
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
			addShards := 1
			if greatSuccess {
				addShards = 2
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
		view, err := buildBunkerViewTx(ctx, db, rec, now, 0)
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
			"report":        fmt.Sprintf("%s%s，带回 %d 积分%s", crewName, mission.Flavor, pts, extraStr),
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
			view, vErr := buildBunkerViewTx(ctx, db, rec, now, 0)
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
		view, err := buildBunkerViewTx(ctx, db, rec, now, 0)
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
			view, vErr := buildBunkerViewTx(ctx, db, rec, now, 0)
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
		view, err := buildBunkerViewTx(ctx, db, rec, now, 0)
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
		summary += " + 永久产速 +2%"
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
			return bunkerBadRequest("ascend_locked", fmt.Sprintf("需繁荣度达 %d 或开挖至 B%d 才可飞升", metrics.Prestige.ReqProsperity, metrics.Prestige.ReqUnderground))
		}
		gainCores := metrics.Prestige.AscendRewardCores
		rec.Blob.Bunker.Era++
		rec.Blob.Bunker.StarCores += gainCores
		rec.Blob.Bunker.TotalStarCoresEarned += gainCores
		for _, f := range BunkerFloorCatalog {
			open := f.ID == "surface" || f.ID == "b1" || f.ID == "b2"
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
		starterPoints := int64(120 + rec.Blob.Bunker.Relics["relic_drill"]*120)
		rec.GamePoints = starterPoints
		rec.Blob.Bunker.LastCollectAt = now.UnixMilli()
		bunkerAddSeasonXP(rec, 150)
		if err := saveBunkerProfileTx(ctx, db, rec, now); err != nil {
			return err
		}
		view, err := buildBunkerViewTx(ctx, db, rec, now, 0)
		if err != nil {
			return err
		}
		out = map[string]any{
			"ascended":      true,
			"newEra":        rec.Blob.Bunker.Era,
			"gainCores":     gainCores,
			"starterPoints": starterPoints,
			"engagement":    view,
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
		view, err := buildBunkerViewTx(ctx, db, rec, now, 0)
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
		if rec.GamePoints < def.RecruitCost {
			return bunkerBadRequest("insufficient_points", fmt.Sprintf("积分不足，招募需 %d 积分", def.RecruitCost))
		}
		rec.GamePoints -= def.RecruitCost
		rec.Blob.Bunker.Crew[def.ID] = &BunkerCrewSave{Stars: 1, Shards: 0, AssignedFloor: ""}
		bunkerAddSeasonXP(rec, 25)
		if err := saveBunkerProfileTx(ctx, db, rec, now); err != nil {
			return err
		}
		view, err := buildBunkerViewTx(ctx, db, rec, now, 0)
		if err != nil {
			return err
		}
		out = map[string]any{"recruited": true, "crewId": def.ID, "balance": rec.GamePoints, "engagement": view}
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
			view, err := buildBunkerViewTx(ctx, db, rec, now, 0)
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
		view, err := buildBunkerViewTx(ctx, db, rec, now, 0)
		if err != nil {
			return err
		}
		out = map[string]any{"assigned": true, "crewId": def.ID, "floorId": fdef.ID, "engagement": view}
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
		crewRec := rec.Blob.Bunker.Crew[def.ID]
		if crewRec == nil {
			return bunkerBadRequest("crew_not_owned", "尚未拥有该小马")
		}
		if crewRec.Stars >= 5 {
			return bunkerBadRequest("crew_max_star", fmt.Sprintf("%s 已达满星 ★5", def.Name))
		}
		need := bunkerStarShards[crewRec.Stars]
		if crewRec.Shards < need {
			return bunkerBadRequest("insufficient_shards", fmt.Sprintf("碎片不足，升星需 %d 片", need))
		}
		crewRec.Shards -= need
		crewRec.Stars++
		bunkerAddSeasonXP(rec, 30)
		if err := saveBunkerProfileTx(ctx, db, rec, now); err != nil {
			return err
		}
		view, err := buildBunkerViewTx(ctx, db, rec, now, 0)
		if err != nil {
			return err
		}
		out = map[string]any{"starred": true, "newStars": crewRec.Stars, "engagement": view}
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
			view, err := buildBunkerViewTx(ctx, db, rec, now, 0)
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
		view, err := buildBunkerViewTx(ctx, db, rec, now, 0)
		if err != nil {
			return err
		}
		out = map[string]any{"equipped": true, "floorId": fdef.ID, "chipId": chipID, "engagement": view}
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
		cRec := rec.Blob.Bunker.Chips[chipID]
		if cRec == nil || cRec.Count <= 0 {
			return bunkerBadRequest("chip_not_owned", "尚未拥有该芯片")
		}
		if cRec.Level >= 5 {
			return bunkerBadRequest("chip_max_level", fmt.Sprintf("%s 已达满级 Lv.5", cdef.Name))
		}
		cost := bunkerChipUpgradeCosts[cRec.Level]
		if rec.GamePoints < cost {
			return bunkerBadRequest("insufficient_points", fmt.Sprintf("积分不足，强化需 %d 积分", cost))
		}
		rec.GamePoints -= cost
		cRec.Level++
		bunkerAddSeasonXP(rec, 20)
		if err := saveBunkerProfileTx(ctx, db, rec, now); err != nil {
			return err
		}
		view, err := buildBunkerViewTx(ctx, db, rec, now, 0)
		if err != nil {
			return err
		}
		out = map[string]any{"upgraded": true, "chipId": chipID, "newLevel": cRec.Level, "balance": rec.GamePoints, "engagement": view}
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
	var out map[string]any
	err := s.pointsTransactionForKeys(ctx, bunkerActorLocks(actor), func(db *dbent.Client) error {
		rec, err := ensureBunkerProfileTx(ctx, db, actor, now)
		if err != nil {
			return err
		}
		cRec := rec.Blob.Bunker.Chips[chipID]
		if cRec == nil || cRec.Count < 3 {
			return bunkerBadRequest("insufficient_duplicates", "需至少持有 3 枚同名芯片（保留 1 枚并熔铸 2 枚富余芯片）")
		}
		cRec.Count -= 2
		rewardText := ""
		if cdef.Rarity == "SSR" {
			rec.Blob.Bunker.StarCores += 2
			rec.Blob.Bunker.TotalStarCoresEarned += 2
			bunkerAddPoints(rec, 80)
			rewardText = "熔铸溢出传奇能量，转化为 +2 枚星核与 +80 积分"
		} else {
			targetRarity := "SSR"
			if cdef.Rarity == "R" {
				targetRarity = "SR"
			}
			pick := bunkerPickRandomChip(targetRarity)
			bunkerGrantChip(rec.Blob.Bunker, pick.ID)
			rewardText = fmt.Sprintf("成功重铸跃升获得 [%s]「%s」", targetRarity, pick.Name)
		}
		bunkerAddSeasonXP(rec, 25)
		if err := saveBunkerProfileTx(ctx, db, rec, now); err != nil {
			return err
		}
		view, err := buildBunkerViewTx(ctx, db, rec, now, 0)
		if err != nil {
			return err
		}
		out = map[string]any{"forged": true, "rewardText": rewardText, "engagement": view}
		return nil
	})
	return out, err
}

func (s *UsageService) BunkerRollGacha(ctx context.Context, actor BunkerActor, rawCount int) (map[string]any, error) {
	if err := bunkerValidateActor(actor); err != nil {
		return nil, err
	}
	count := 1
	if rawCount == 10 {
		count = 10
	}
	now := time.Now()
	var out map[string]any
	err := s.pointsTransactionForKeys(ctx, bunkerActorLocks(actor), func(db *dbent.Client) error {
		rec, err := ensureBunkerProfileTx(ctx, db, actor, now)
		if err != nil {
			return err
		}
		_, bonuses := computeBunkerMetrics(rec.Blob.Bunker, now, bunkerShanghaiWeekKey(now), bunkerExtraCtx{})
		g := &rec.Blob.Bunker.Gacha
		spentPoints := int64(0)
		spentTickets := 0
		if count == 1 && g.Tickets >= 1 {
			g.Tickets--
			spentTickets = 1
		} else if count == 10 && g.Tickets >= 10 {
			g.Tickets -= 10
			spentTickets = 10
		} else {
			cost := int64(BunkerGachaSingleCost)
			label := "单抽"
			if count == 10 {
				cost = BunkerGachaTenCost
				label = "十连"
			}
			if rec.GamePoints < cost {
				return bunkerBadRequest("insufficient_points", fmt.Sprintf("积分不足，%s需 %d 积分", label, cost))
			}
			rec.GamePoints -= cost
			spentPoints = cost
		}

		rewards := make([]BunkerGachaRewardItem, 0, count)
		for i := 0; i < count; i++ {
			g.TotalRolls++
			g.PitySr++
			g.PitySsr++
			roll := randv2.Float64()
			rarity := "R"
			if g.PitySsr >= bonuses.SSRPityCap || roll < 0.08+bonuses.TechGachaLuck*0.4 {
				rarity = "SSR"
				g.PitySsr = 0
				g.PitySr = 0
			} else if g.PitySr >= 10 || roll < 0.34+bonuses.TechGachaLuck {
				rarity = "SR"
				g.PitySr = 0
			}
			catRoll := randv2.Float64()
			switch {
			case catRoll < 0.44:
				pick := bunkerPickRandomCrew(rarity)
				if rec.Blob.Bunker.Crew[pick.ID] == nil {
					rec.Blob.Bunker.Crew[pick.ID] = &BunkerCrewSave{Stars: 1, Shards: 0, AssignedFloor: ""}
					rewards = append(rewards, BunkerGachaRewardItem{
						Kind: "crew", ID: pick.ID, Name: pick.Name, Rarity: pick.Rarity,
						Detail: "新入队 " + pick.Role, IsNew: true,
					})
				} else {
					addShards := 1
					if rarity == "SSR" {
						addShards = 3
					} else if rarity == "SR" {
						addShards = 2
					}
					rec.Blob.Bunker.Crew[pick.ID].Shards += addShards
					rewards = append(rewards, BunkerGachaRewardItem{
						Kind: "shard", ID: pick.ID, Name: pick.Name + " 碎片", Rarity: pick.Rarity,
						Detail: fmt.Sprintf("+%d 升星碎片", addShards),
					})
				}
			case catRoll < 0.84:
				pick := bunkerPickRandomChip(rarity)
				isNew := bunkerGrantChip(rec.Blob.Bunker, pick.ID)
				rewards = append(rewards, BunkerGachaRewardItem{
					Kind: "chip", ID: pick.ID, Name: pick.Name, Rarity: pick.Rarity,
					Detail: pick.EffectLabel, IsNew: isNew,
				})
			default:
				rec.Blob.Bunker.VIPInvites++
				pts := int64(10)
				if rarity == "SSR" {
					pts = 32
				} else if rarity == "SR" {
					pts = 18
				}
				bunkerAddPoints(rec, pts)
				rewards = append(rewards, BunkerGachaRewardItem{
					Kind: "invite", ID: "vip_invite", Name: "AI 天团邀请函", Rarity: rarity,
					Detail: fmt.Sprintf("+1 邀请函与 +%d 积分", pts),
				})
			}
		}
		bunkerAddSeasonXP(rec, count*8)
		if err := saveBunkerProfileTx(ctx, db, rec, now); err != nil {
			return err
		}
		view, err := buildBunkerViewTx(ctx, db, rec, now, 0)
		if err != nil {
			return err
		}
		out = map[string]any{
			"count":        count,
			"spentPoints":  spentPoints,
			"spentTickets": spentTickets,
			"rewards":      rewards,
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
	if count > 50 {
		count = 50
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
			actual = count
			if actual > rec.Blob.Bunker.VIPInvites {
				actual = rec.Blob.Bunker.VIPInvites
			}
			rec.Blob.Bunker.VIPInvites -= actual
		} else {
			if daily.RandomVIPGreets >= BunkerMaxDailyRandomVIPGreets {
				return bunkerBadRequest("vip_greet_daily_cap", fmt.Sprintf("今日偶遇接待已达上限（%d/%d），可使用邀请函继续接待", BunkerMaxDailyRandomVIPGreets, BunkerMaxDailyRandomVIPGreets))
			}
			daily.RandomVIPGreets++
		}
		_, bonuses := computeBunkerMetrics(rec.Blob.Bunker, now, bunkerShanghaiWeekKey(now), bunkerExtraCtx{})
		favMult := 1.0
		seasonXP := 25
		affAdd := 20
		if isFavoriteModel {
			favMult = 1.5
			seasonXP = 35
			affAdd = 40
		}
		mult := (1.0 + float64(bonuses.VIPBonusPct)/100.0) * favMult
		pts := int64(math.Round(float64(def.RewardPoints)*mult)) * int64(actual)
		bunkerAddPoints(rec, pts)
		bunkerAddSeasonXP(rec, seasonXP*actual)
		rec.Blob.Bunker.VIPsMet[def.ID] += actual
		rec.Blob.Bunker.VIPAffinity[def.ID] += affAdd * actual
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
			buffedPct := int(math.Round(float64(def.BuffPct) * (1.0 + float64(rec.Blob.Bunker.Relics["relic_troupe"])*0.1)))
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
		view, err := buildBunkerViewTx(ctx, db, rec, now, 0)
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
			return bunkerBadRequest("insufficient_points", fmt.Sprintf("积分不足，调制「%s」需 %d 积分", def.FavDrink, BunkerVIPGiftCost))
		}
		rec.GamePoints -= BunkerVIPGiftCost
		daily.VIPGiftCount++
		rec.Blob.Bunker.VIPAffinity[def.ID] += 25
		totalXP := rec.Blob.Bunker.VIPAffinity[def.ID] + rec.Blob.Bunker.VIPsMet[def.ID]*10
		lv, _ := bunkerAffinityProgressForXP(totalXP)
		bunkerAddSeasonXP(rec, 20)
		if err := saveBunkerProfileTx(ctx, db, rec, now); err != nil {
			return err
		}
		view, err := buildBunkerViewTx(ctx, db, rec, now, 0)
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
			view, err := buildBunkerViewTx(ctx, db, rec, now, 0)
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
		view, err := buildBunkerViewTx(ctx, db, rec, now, 0)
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
			view, vErr := buildBunkerViewTx(ctx, db, rec, now, stationTokens)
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
		view, err := buildBunkerViewTx(ctx, db, rec, now, stationTokens)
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
		base := bunkerMax64(rec.Blob.Bunker.FeverUntil, now.UnixMilli())
		rec.Blob.Bunker.FeverUntil = base + 10*60*1000
		if err := saveBunkerProfileTx(ctx, db, rec, now); err != nil {
			return err
		}
		view, err := buildBunkerViewTx(ctx, db, rec, now, 0)
		if err != nil {
			return err
		}
		out = map[string]any{
			"started":       true,
			"cost":          cost,
			"awardedPoints": rewardPts,
			"feverUntil":    rec.Blob.Bunker.FeverUntil,
			"engagement":    view,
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
		daily := ensureBunkerDaily(rec.Blob, day)
		cnt := daily.AlchemyCount
		if cnt >= BunkerMaxDailyAlchemy {
			return bunkerBadRequest("alchemy_daily_cap", fmt.Sprintf("今日炼丹炉已达热量上限（%d/%d），明日再来开炉", BunkerMaxDailyAlchemy, BunkerMaxDailyAlchemy))
		}
		cost := bunkerAlchemyCosts[min(cnt, len(bunkerAlchemyCosts)-1)]
		if cost > 0 && rec.GamePoints < cost {
			return bunkerBadRequest("insufficient_points", fmt.Sprintf("积分不足，开炉炼丹需 %d 积分", cost))
		}
		if cost > 0 {
			rec.GamePoints -= cost
		}
		daily.AlchemyCount = cnt + 1

		roll := randv2.Float64()
		recipeID := "pill_rag"
		switch {
		case roll < 0.14:
			recipeID = "pill_sota"
		case roll < 0.48:
			if temp == "strict" && ctxMode == "2m" {
				recipeID = "pill_cot"
			} else if batch == "overclock" {
				recipeID = "pill_flash"
			} else {
				recipeID = "pill_lora"
			}
		default:
			if temp == "wild" {
				if randv2.Float64() < 0.55 {
					recipeID = "pill_halluc"
				} else {
					recipeID = "pill_oom"
				}
			} else if batch == "overclock" {
				if randv2.Float64() < 0.5 {
					recipeID = "pill_oom"
				} else {
					recipeID = "pill_repeat"
				}
			} else {
				if randv2.Float64() < 0.55 {
					recipeID = "pill_rag"
				} else {
					recipeID = "pill_repeat"
				}
			}
		}

		recipe, ok := bunkerFindRecipe(recipeID)
		if !ok {
			recipe = BunkerAlchemyRecipeCatalog[0]
		}
		isNew := rec.Blob.Bunker.AlchemyCodex[recipe.ID] == 0
		rec.Blob.Bunker.AlchemyCodex[recipe.ID]++

		awarded := int64(20)
		extraText := ""
		switch recipe.ID {
		case "pill_sota":
			awarded = 55
			rec.Blob.Bunker.Gacha.Tickets++
			rec.Blob.Bunker.AlchemyBuffPct = 45
			rec.Blob.Bunker.AlchemyBuffUntil = now.UnixMilli() + 30*60*1000
			extraText = "全堡产速 +45%（30分钟）+ 1 扭蛋币"
		case "pill_lora":
			awarded = 30
			pick := bunkerPickRandomChip("R", "SR")
			bunkerGrantChip(rec.Blob.Bunker, pick.ID)
			extraText = fmt.Sprintf("出炉芯片「%s」", pick.Name)
		case "pill_flash":
			awarded = 28
			rec.Blob.Bunker.AlchemyBuffPct = 30
			rec.Blob.Bunker.AlchemyBuffUntil = now.UnixMilli() + 20*60*1000
			bunkerGrantRandomOwnedCrewShard(rec.Blob.Bunker)
			extraText = "全堡产速 +30%（20分钟）+ 1 小马碎片"
		case "pill_cot":
			awarded = 42
			bunkerAddSeasonXP(rec, 35)
			extraText = "额外 +35 赛季经验"
		case "pill_rag":
			awarded = 28
			if randv2.Float64() < 0.35 {
				rec.Blob.Bunker.VIPInvites++
				extraText = "附赠 1 张 VIP 邀请函"
			}
		case "pill_halluc":
			awarded = 22
			bunkerGrantRandomOwnedCrewShard(rec.Blob.Bunker)
			extraText = "意外摸出 1 片小马碎片"
		case "pill_oom":
			awarded = 24
			extraText = "炉盖蹦飞震落金块"
		}
		bunkerAddPoints(rec, awarded)
		bunkerAddSeasonXP(rec, 20)
		if err := saveBunkerProfileTx(ctx, db, rec, now); err != nil {
			return err
		}
		view, err := buildBunkerViewTx(ctx, db, rec, now, 0)
		if err != nil {
			return err
		}
		out = map[string]any{
			"brewed":        true,
			"recipe":        recipe,
			"isNew":         isNew,
			"awardedPoints": awarded,
			"extraText":     extraText,
			"engagement":    view,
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
			mult = 1.5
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
		view, err := buildBunkerViewTx(ctx, db, visitor, now, 0)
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

func (s *UsageService) BunkerContributeWonder(ctx context.Context, actor BunkerActor, stationTokens int64) (map[string]any, error) {
	if err := bunkerValidateActor(actor); err != nil {
		return nil, err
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
		if daily.WonderContribCount >= BunkerMaxDailyWonderContribs {
			return bunkerBadRequest("wonder_daily_cap", fmt.Sprintf("今日奇观共建投料已达上限（%d/%d），明日继续共建", BunkerMaxDailyWonderContribs, BunkerMaxDailyWonderContribs))
		}
		if rec.GamePoints < BunkerWonderContributeCost {
			return bunkerBadRequest("insufficient_points", fmt.Sprintf("积分不足，每次共建投料需 %d 积分", BunkerWonderContributeCost))
		}
		rec.GamePoints -= BunkerWonderContributeCost
		daily.WonderContribCount++

		ww, err := loadBunkerWeeklyWonderTx(ctx, db, weekKey)
		if err != nil {
			return err
		}
		ww.TotalContributed += BunkerWonderContributeCost
		ww.Contributors[actor.Key] += BunkerWonderContributeCost
		if err := saveBunkerWeeklyWonderTx(ctx, db, ww); err != nil {
			return err
		}

		shardName := ""
		if randv2.Float64() < 0.4 {
			shardName = bunkerGrantRandomOwnedCrewShard(rec.Blob.Bunker)
		}
		bunkerAddSeasonXP(rec, 15)
		if err := saveBunkerProfileTx(ctx, db, rec, now); err != nil {
			return err
		}
		view, err := buildBunkerViewTx(ctx, db, rec, now, stationTokens)
		if err != nil {
			return err
		}
		out = map[string]any{
			"contributed": BunkerWonderContributeCost,
			"shardName":   shardName,
			"engagement":  view,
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
			view, vErr := buildBunkerViewTx(ctx, db, rec, now, stationTokens)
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
		view, err := buildBunkerViewTx(ctx, db, rec, now, stationTokens)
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

		view, err := buildBunkerViewTx(ctx, db, rec, now, 0)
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

		view, err := buildBunkerViewTx(ctx, db, rec, now, 0)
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
						fmt.Sprintf("摸鱼手速达标奖励（单局 %d 分）", pts),
						PracticeQuestRewardPoints, map[string]any{"score": pts},
					); qErr == nil {
						siteAwarded = sa
						siteBalance = sb
					}
				}
			}
		}

		view, err := buildBunkerViewTx(ctx, db, rec, now, 0)
		if err != nil {
			return err
		}
		out = map[string]any{
			"score":             pts,
			"isNewRecord":       isNewRecord,
			"awardedPoints":     awarded,
			"alreadyDone":       alreadyDone,
			"unlockedItems":     unlockedItems,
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
		view, err := buildBunkerViewTx(ctx, db, rec, now, 0)
		if err != nil {
			return err
		}
		out = map[string]any{"action": action, "itemId": item.ID, "balance": rec.GamePoints, "engagement": view}
		return nil
	})
	return out, err
}
