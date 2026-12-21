package service

import (
	"fmt"
	"math"
	"regexp"
	"strings"
	"time"
)

const (
	BunkerMaxDailyEvents          = 15
	BunkerGachaSingleCost         = 60
	BunkerGachaTenCost            = 540
	BunkerSeasonMaxLevel          = 30
	BunkerSeasonXPPerLevel        = 300
	BunkerMaxDailyNeighborHelps   = 3
	BunkerMaxDailyStressTests     = 3
	BunkerVIPGiftCost             = 80
	BunkerMaxDailyVIPGifts        = 3
	BunkerMaxDailyRandomVIPGreets = 6
	BunkerMaxDailyAlchemy         = 3
	BunkerMaxDailyWonderContribs  = 5
	BunkerWonderContributeCost    = 60
)

var (
	bunkerStarShards         = []int{0, 2, 4, 6, 10}
	bunkerStressTestCosts    = []int64{0, 120, 260}
	bunkerAlchemyCosts       = []int64{0, 90, 180}
	bunkerChipUpgradeCosts   = []int64{0, 120, 280, 620, 1300}
	bunkerAffinityThresholds = []int{0, 35, 100, 190, 305, 445, 610, 800, 1015, 1255}
	bunkerShanghaiLoc        = time.FixedZone("Asia/Shanghai", 8*3600)
)

type BunkerDecorDef struct {
	ID         string `json:"id"`
	Label      string `json:"label"`
	Slot       string `json:"slot"`
	Cost       int64  `json:"cost"`
	UnlockHint string `json:"unlockHint"`
}

type BunkerFloorDef struct {
	ID            string   `json:"id"`
	Code          string   `json:"code"`
	Name          string   `json:"name"`
	Subtitle      string   `json:"subtitle"`
	RoomTheme     string   `json:"roomTheme"`
	Tint          string   `json:"tint"`
	UnlockCost    int64    `json:"unlockCost"`
	MaxLevel      int      `json:"maxLevel"`
	UpgradeCosts  []int64  `json:"upgradeCosts"`
	TierNames     []string `json:"tierNames"`
	YieldPerLevel int      `json:"yieldPerLevel"`
}

type BunkerCrewDef struct {
	ID             string `json:"id"`
	Name           string `json:"name"`
	Role           string `json:"role"`
	Rarity         string `json:"rarity"`
	SpriteRow      int    `json:"spriteRow"`
	SpecialtyFloor string `json:"specialtyFloor"`
	SpecialtyBonus int    `json:"specialtyBonus"`
	RecruitCost    int64  `json:"recruitCost"`
	Trait          string `json:"trait"`
}

type BunkerChipDef struct {
	ID                string  `json:"id"`
	Name              string  `json:"name"`
	Rarity            string  `json:"rarity"`
	SetID             string  `json:"setId"`
	SetName           string  `json:"setName"`
	EffectLabel       string  `json:"effectLabel"`
	FloorPct          int     `json:"floorPct"`
	GlobalPct         int     `json:"globalPct"`
	OfflineHoursBonus float64 `json:"offlineHoursBonus"`
	EventPointsBonus  int     `json:"eventPointsBonus"`
	OverclockBonus    float64 `json:"overclockBonus"`
	VIPBonusPct       int     `json:"vipBonusPct"`
	CrewResonancePct  int     `json:"crewResonancePct"`
}

type BunkerChipSetDef struct {
	ID        string `json:"id"`
	Name      string `json:"name"`
	Tier2Desc string `json:"tier2Desc"`
	Tier4Desc string `json:"tier4Desc"`
}

type BunkerCrewSynergyDef struct {
	ID       string    `json:"id"`
	Name     string    `json:"name"`
	CrewIDs  [2]string `json:"crewIds"`
	BonusPct int       `json:"bonusPct"`
	Desc     string    `json:"desc"`
	Banter   [2]string `json:"banter"`
}

type BunkerAlchemyRecipeDef struct {
	ID      string `json:"id"`
	Name    string `json:"name"`
	Rarity  string `json:"rarity"`
	Summary string `json:"summary"`
	Flavor  string `json:"flavor"`
}

type BunkerWonderTierDef struct {
	Tier          int    `json:"tier"`
	Target        int64  `json:"target"`
	MinContrib    int64  `json:"minContrib"`
	Points        int64  `json:"points"`
	Tickets       int    `json:"tickets"`
	StarCores     int    `json:"starCores"`
	YieldPct      int    `json:"yieldPct"`
	RewardSummary string `json:"rewardSummary"`
}

type BunkerTechDef struct {
	ID            string  `json:"id"`
	Name          string  `json:"name"`
	Desc          string  `json:"desc"`
	MaxLevel      int     `json:"maxLevel"`
	BaseCost      int64   `json:"baseCost"`
	CostMult      float64 `json:"costMult"`
	PerLevelLabel string  `json:"perLevelLabel"`
}

type BunkerAISquadDef struct {
	ID             string `json:"id"`
	Name           string `json:"name"`
	Title          string `json:"title"`
	SpriteIndex    int    `json:"spriteIndex"`
	AccentColor    string `json:"accentColor"`
	Quote          string `json:"quote"`
	BondQuote      string `json:"bondQuote"`
	FavDrink       string `json:"favDrink"`
	AdvisorTitle   string `json:"advisorTitle"`
	AdvisorPassive string `json:"advisorPassive"`
	RewardPoints   int64  `json:"rewardPoints"`
	BuffPct        int    `json:"buffPct,omitempty"`
	Tickets        int    `json:"tickets,omitempty"`
	Invites        int    `json:"invites,omitempty"`
	GrantChip      bool   `json:"grantChip,omitempty"`
	RewardSummary  string `json:"rewardSummary"`
}

type BunkerStationMilestoneDef struct {
	ID            string `json:"id"`
	Label         string `json:"label"`
	TargetTokens  int64  `json:"targetTokens"`
	MinProsperity int    `json:"minProsperity"`
	Points        int64  `json:"points"`
	Tickets       int    `json:"tickets"`
	Invites       int    `json:"invites"`
	RewardSummary string `json:"rewardSummary"`
}

type BunkerRelicDef struct {
	ID            string `json:"id"`
	Name          string `json:"name"`
	Desc          string `json:"desc"`
	MaxLevel      int    `json:"maxLevel"`
	BaseCost      int    `json:"baseCost"`
	CostStep      int    `json:"costStep"`
	PerLevelLabel string `json:"perLevelLabel"`
}

type BunkerExpeditionDef struct {
	ID            string  `json:"id"`
	Name          string  `json:"name"`
	DurationSec   int     `json:"durationSec"`
	DurationLabel string  `json:"durationLabel"`
	Points        int64   `json:"points"`
	SeasonXP      int     `json:"seasonXp"`
	Tickets       int     `json:"tickets"`
	Invites       int     `json:"invites"`
	StarCores     int     `json:"starCores"`
	ShardChance   float64 `json:"shardChance"`
	TicketChance  float64 `json:"ticketChance"`
	GrantChip     bool    `json:"grantChip"`
	Summary       string  `json:"summary"`
	Flavor        string  `json:"flavor"`
}

type BunkerAchievementDef struct {
	ID        string `json:"id"`
	Category  string `json:"category"`
	Name      string `json:"name"`
	Desc      string `json:"desc"`
	Metric    string `json:"metric"`
	Target    int64  `json:"target"`
	Points    int64  `json:"points"`
	Tickets   int    `json:"tickets"`
	StarCores int    `json:"starCores"`
}

type BunkerEventSpec struct {
	Points       int64
	Label        string
	TicketChance float64
	ShardChance  float64
}

var BunkerDecorCatalog = []BunkerDecorDef{
	{ID: "orange_cat", Label: "沙发招财橘猫", Slot: "pet", Cost: 0, UnlockHint: "B3 茶水间常驻店宠"},
	{ID: "lucky_plant", Label: "地堡龟背竹", Slot: "desk", Cost: 20, UnlockHint: "20 积分兑换"},
	{ID: "retro_lamp", Label: "黄铜矿工灯", Slot: "desk", Cost: 35, UnlockHint: "35 积分兑换"},
	{ID: "iced_tea", Label: "冰红茶补给箱", Slot: "desk", Cost: 15, UnlockHint: "15 积分兑换"},
	{ID: "mech_kb", Label: "RGB 机械键盘", Slot: "gear", Cost: 40, UnlockHint: "40 积分兑换"},
	{ID: "gold_trophy", Label: "算力金马杯", Slot: "trophy", Cost: 60, UnlockHint: "60 积分或单局 500 分解锁"},
}

var BunkerFloorCatalog = []BunkerFloorDef{
	{
		ID: "surface", Code: "地表", Name: "街角算力亭", Subtitle: "伪装门面与黄铜防爆电梯",
		RoomTheme: "b1", Tint: "", UnlockCost: 0, MaxLevel: 10,
		UpgradeCosts:  []int64{65, 130, 240, 420, 720, 1200, 1950, 3100, 4900},
		TierNames:     []string{"街角铁门", "暖木算力亭", "黄铜接待亭", "秋枫灯亭", "算力门厅", "全息驿站", "霓虹哨塔", "黄金穹顶", "算力地标", "传奇总部"},
		YieldPerLevel: 2,
	},
	{
		ID: "b1", Code: "B1", Name: "算力指挥大厅", Subtitle: "牛老板坐镇与编程工位",
		RoomTheme: "b1", Tint: "", UnlockCost: 0, MaxLevel: 10,
		UpgradeCosts:  []int64{75, 150, 280, 490, 840, 1400, 2300, 3650, 5800},
		TierNames:     []string{"红砖初创室", "暖木工位厅", "拱顶指挥部", "黄铜调度厅", "多核协作舱", "极客战略厅", "全息作战室", "超频总控部", "旗舰指令厅", "黄金中枢殿"},
		YieldPerLevel: 5,
	},
	{
		ID: "b2", Code: "B2", Name: "GPU 液冷核心", Subtitle: "铜管蒸汽与高密算力机柜",
		RoomTheme: "b2", Tint: "", UnlockCost: 0, MaxLevel: 10,
		UpgradeCosts:  []int64{90, 180, 330, 580, 1000, 1680, 2750, 4400, 7000},
		TierNames:     []string{"风冷旧机柜", "双排机柜阵", "铜管液冷室", "蓝光冷却舱", "超导散热环", "高压算力墙", "万卡集束 bay", "极寒液冷核", "恒星散热阵", "无限算力炉"},
		YieldPerLevel: 8,
	},
	{
		ID: "b3", Code: "B3", Name: "茶水扭蛋休闲层", Subtitle: "冰红茶吧台与扭蛋猫咖",
		RoomTheme: "b3", Tint: "", UnlockCost: 120, MaxLevel: 10,
		UpgradeCosts:  []int64{125, 250, 460, 810, 1380, 2300, 3800, 6100, 9600},
		TierNames:     []string{"泡面补给角", "冰茶小吧台", "橘猫咖啡厅", "扭蛋游戏角", "暖木酒廊", "复古街机厅", "星光猫咖馆", "黑胶音乐吧", "奢华休整层", "永恒摸鱼殿"},
		YieldPerLevel: 12,
	},
	{
		ID: "b4", Code: "B4", Name: "深层晶石矿脉", Subtitle: "凿岩钻机与黄金算力岩脉",
		RoomTheme: "deep", Tint: "", UnlockCost: 380, MaxLevel: 10,
		UpgradeCosts:  []int64{185, 360, 660, 1160, 1980, 3300, 5400, 8700, 13800},
		TierNames:     []string{"木桩探矿道", "蒸汽凿岩井", "黄金矿脉区", "双机掘进坑", "晶石精炼站", "高压共振矿", "深地富矿床", "赤金晶矿库", "地幔开采站", "源晶宝库"},
		YieldPerLevel: 17,
	},
	{
		ID: "b5", Code: "B5", Name: "液氮超频实验室", Subtitle: "深冷蓝光与高频张量实验",
		RoomTheme: "b2", Tint: "rgba(38, 178, 224, 0.16)", UnlockCost: 1050, MaxLevel: 10,
		UpgradeCosts:  []int64{280, 540, 980, 1720, 2950, 4900, 8000, 12800, 20400},
		TierNames:     []string{"液氮冷雾舱", "零下超频台", "蓝晶谐振室", "超导试验场", "冰核机柜阵", "极低温中枢", "量子冷却库", "绝对零度湾", "冰晶超算舱", "永恒超频核"},
		YieldPerLevel: 25,
	},
	{
		ID: "b6", Code: "B6", Name: "全栈模型炼丹房", Subtitle: "百亿参数调优与暖木炼丹炉",
		RoomTheme: "b1", Tint: "rgba(232, 146, 56, 0.14)", UnlockCost: 2600, MaxLevel: 10,
		UpgradeCosts:  []int64{420, 810, 1480, 2600, 4450, 7400, 12000, 19200, 30500},
		TierNames:     []string{"微调试验台", "琥珀炼丹炉", "梯度蒸馏室", "多模态工坊", "参数锻造厅", "千亿训练 bay", "权重结晶库", "涌现观测室", "智慧熔炉厅", "大统一炼丹殿"},
		YieldPerLevel: 36,
	},
	{
		ID: "b7", Code: "B7", Name: "暗物质算力金库", Subtitle: "紫金晶岩与深层储能库",
		RoomTheme: "deep", Tint: "rgba(154, 88, 224, 0.18)", UnlockCost: 6200, MaxLevel: 10,
		UpgradeCosts:  []int64{650, 1250, 2280, 4000, 6800, 11400, 18500, 29600, 47000},
		TierNames:     []string{"紫晶探矿库", "暗能采集井", "重力井矿bay", "虚空晶石阵", "反物质熔舱", "暗纹保险库", "星尘聚能窟", "高维晶矿脉", "奇点储能室", "暗金圣库"},
		YieldPerLevel: 52,
	},
	{
		ID: "b8", Code: "B8", Name: "量子张量圣殿", Subtitle: "光子互联与量子比特阵列",
		RoomTheme: "b2", Tint: "rgba(64, 214, 186, 0.16)", UnlockCost: 14500, MaxLevel: 10,
		UpgradeCosts:  []int64{1000, 1920, 3500, 6150, 10500, 17500, 28500, 45500, 72000},
		TierNames:     []string{"量子位初阵", "纠缠光路舱", "叠加态机房", "张量矩阵厅", "光子总控湾", "超弦计算室", "波函数圣堂", "量子霸权核", "时空推演殿", "无限并行圣殿"},
		YieldPerLevel: 75,
	},
	{
		ID: "b9", Code: "B9", Name: "戴森球微缩炉心", Subtitle: "赤金恒星熔炉与无限供能",
		RoomTheme: "deep", Tint: "rgba(235, 114, 48, 0.18)", UnlockCost: 32000, MaxLevel: 10,
		UpgradeCosts:  []int64{1550, 2980, 5400, 9500, 16200, 27000, 44000, 70000, 110000},
		TierNames:     []string{"微型聚变环", "赤焰能量井", "日冕采能 bay", "恒星磁约束", "熔金热能库", "戴森环雏形", "超新星反应舱", "双星供能炉", "恒星引擎核", "微缩戴森球"},
		YieldPerLevel: 110,
	},
	{
		ID: "b10", Code: "B10", Name: "星际中继母舰港", Subtitle: "深空算力中继与银河总控",
		RoomTheme: "b3", Tint: "rgba(86, 166, 255, 0.16)", UnlockCost: 72000, MaxLevel: 10,
		UpgradeCosts:  []int64{2400, 4600, 8400, 14800, 25200, 42000, 68000, 108000, 170000},
		TierNames:     []string{"深空信号基", "轨道停泊舱", "曲率通讯台", "星图酒廊港", "跃迁中继核", "星际网关 bay", "银河调度港", "文明灯塔台", "方舟指挥舰", "宇宙算力母港"},
		YieldPerLevel: 165,
	},
}

var BunkerCrewCatalog = []BunkerCrewDef{
	{ID: "wrench_qiang", Name: "扳手阿强", Role: "运维工程师", Rarity: "R", SpriteRow: 0, SpecialtyFloor: "b2", SpecialtyBonus: 25, RecruitCost: 0, Trait: "液冷老手"},
	{ID: "tea_ju", Name: "冰茶小橘", Role: "茶水补给员", Rarity: "R", SpriteRow: 1, SpecialtyFloor: "b3", SpecialtyBonus: 25, RecruitCost: 0, Trait: "冰茶续命"},
	{ID: "drill_zhuang", Name: "钻头大壮", Role: "深井掘进手", Rarity: "R", SpriteRow: 2, SpecialtyFloor: "b4", SpecialtyBonus: 25, RecruitCost: 140, Trait: "岩脉爆破"},
	{ID: "code_xiaoma", Name: "摸鱼码农马", Role: "全栈值班员", Rarity: "R", SpriteRow: 0, SpecialtyFloor: "b1", SpecialtyBonus: 28, RecruitCost: 180, Trait: "手速如飞"},
	{ID: "cryo_chen", Name: "液氮陈工", Role: "低温超频师", Rarity: "SR", SpriteRow: 0, SpecialtyFloor: "b5", SpecialtyBonus: 36, RecruitCost: 420, Trait: "极寒调优"},
	{ID: "alch_laoma", Name: "炼丹老马", Role: "首席炼丹师", Rarity: "SR", SpriteRow: 1, SpecialtyFloor: "b6", SpecialtyBonus: 38, RecruitCost: 720, Trait: "零 429 体质"},
	{ID: "vault_guard", Name: "暗金守卫马", Role: "金库总巡查", Rarity: "SR", SpriteRow: 2, SpecialtyFloor: "b7", SpecialtyBonus: 40, RecruitCost: 1200, Trait: "紫晶寻脉"},
	{ID: "tensor_sage", Name: "张量学霸马", Role: "量子架构师", Rarity: "SSR", SpriteRow: 0, SpecialtyFloor: "b8", SpecialtyBonus: 48, RecruitCost: 2400, Trait: "并行奇才"},
	{ID: "dyson_chief", Name: "炉心熔铸长", Role: "恒星能源官", Rarity: "SSR", SpriteRow: 2, SpecialtyFloor: "b9", SpecialtyBonus: 52, RecruitCost: 4200, Trait: "熔炉增压"},
	{ID: "star_admiral", Name: "星际总工长", Role: "传奇总控官", Rarity: "SSR", SpriteRow: 1, SpecialtyFloor: "b10", SpecialtyBonus: 58, RecruitCost: 7200, Trait: "全层共鸣王"},
}

var BunkerChipCatalog = []BunkerChipDef{
	{ID: "copper_turbo", Name: "铜管涡轮芯片", Rarity: "R", SetID: "cryo", SetName: "极寒超导套", EffectLabel: "本层产出 +20%", FloorPct: 20},
	{ID: "iced_tea_cap", Name: "冰茶蓄能模块", Rarity: "R", SetID: "slacker", SetName: "带薪摸鱼套", EffectLabel: "离线蓄能 +2h，本层 +10%", FloorPct: 10, OfflineHoursBonus: 2},
	{ID: "brass_gear", Name: "黄铜齿轮组", Rarity: "R", SetID: "singularity", SetName: "量子奇点套", EffectLabel: "本层产出 +18%，小马共鸣 +8%", FloorPct: 18, CrewResonancePct: 8},
	{ID: "coffee_heater", Name: "暖炉提神模组", Rarity: "R", SetID: "slacker", SetName: "带薪摸鱼套", EffectLabel: "点击事件 +2 积分，本层 +14%", FloorPct: 14, EventPointsBonus: 2},
	{ID: "cryo_matrix", Name: "液冷超导矩阵", Rarity: "SR", SetID: "cryo", SetName: "极寒超导套", EffectLabel: "本层产出 +40%", FloorPct: 40},
	{ID: "event_magnet", Name: "事件磁吸模组", Rarity: "SR", SetID: "slacker", SetName: "带薪摸鱼套", EffectLabel: "点击事件 +4 积分，本层 +18%", FloorPct: 18, EventPointsBonus: 4},
	{ID: "shield_429", Name: "429 熔断护盾", Rarity: "SR", SetID: "cryo", SetName: "极寒超导套", EffectLabel: "全堡所有楼层全局 +15%", GlobalPct: 15},
	{ID: "resonance_coil", Name: "同频共振线圈", Rarity: "SR", SetID: "singularity", SetName: "量子奇点套", EffectLabel: "小马共鸣 +25%，本层 +22%", FloorPct: 22, CrewResonancePct: 25},
	{ID: "gold_prism", Name: "黄金晶石增幅器", Rarity: "SSR", SetID: "singularity", SetName: "量子奇点套", EffectLabel: "本层产出 +65%", FloorPct: 65},
	{ID: "quantum_core", Name: "量子并行核心", Rarity: "SSR", SetID: "cryo", SetName: "极寒超导套", EffectLabel: "Token 超频 +0.25x，本层 +30%", FloorPct: 30, OverclockBonus: 0.25},
	{ID: "vip_beacon", Name: "天团召唤信标", Rarity: "SSR", SetID: "slacker", SetName: "带薪摸鱼套", EffectLabel: "AI 天团接待奖励 +50%，本层 +30%", FloorPct: 30, VIPBonusPct: 50},
	{ID: "singularity_amp", Name: "奇点复利引擎", Rarity: "SSR", SetID: "singularity", SetName: "量子奇点套", EffectLabel: "全堡全局 +25%，本层 +35%", FloorPct: 35, GlobalPct: 25},
}

var BunkerChipSetCatalog = []BunkerChipSetDef{
	{ID: "cryo", Name: "极寒超导套", Tier2Desc: "2件：暴击率 +15%，全堡产速 +12%", Tier4Desc: "4件：暴击率 +30%，全堡产速 +28%"},
	{ID: "slacker", Name: "带薪摸鱼套", Tier2Desc: "2件：离线蓄能 +6h，全堡产速 +12%", Tier4Desc: "4件：离线蓄能 +14h，事件积分 +4"},
	{ID: "singularity", Name: "量子奇点套", Tier2Desc: "2件：小马共鸣 +20%，全堡产速 +15%", Tier4Desc: "4件：小马共鸣 +40%，全堡产速 +40%"},
}

var BunkerCrewSynergyCatalog = []BunkerCrewSynergyDef{
	{ID: "syn_cryo_pair", Name: "师徒焊死散热管", CrewIDs: [2]string{"wrench_qiang", "cryo_chen"}, BonusPct: 35, Desc: "同层值班时，该层总产出额外 +35%", Banter: [2]string{"师父递扳手！", "液氮阀焊死零降频！"}},
	{ID: "syn_tea_code", Name: "下午茶永动机", CrewIDs: [2]string{"code_xiaoma", "tea_ju"}, BonusPct: 30, Desc: "同层值班时，该层总产出 +30% 且事件积分 +2", Banter: [2]string{"冰红茶续命到账！", "手速拉满零 Bug！"}},
	{ID: "syn_deep_gold", Name: "深岩黄金搭档", CrewIDs: [2]string{"drill_zhuang", "vault_guard"}, BonusPct: 38, Desc: "同层值班时，该层总产出额外 +38%", Banter: [2]string{"钻头全功率破岩！", "高纯晶石全部入库！"}},
	{ID: "syn_model_sages", Name: "千亿参数双圣", CrewIDs: [2]string{"alch_laoma", "tensor_sage"}, BonusPct: 45, Desc: "同层值班时，该层总产出额外 +45%", Banter: [2]string{"梯度收敛丝滑！", "张量阵列全并行！"}},
	{ID: "syn_star_command", Name: "星海恒星统帅", CrewIDs: [2]string{"dyson_chief", "star_admiral"}, BonusPct: 55, Desc: "同层值班时，该层总产出额外 +55%", Banter: [2]string{"戴森炉满载供能！", "银河航线全绿起航！"}},
}

var BunkerAlchemyRecipeCatalog = []BunkerAlchemyRecipeDef{
	{ID: "pill_sota", Name: "神级满血权重丹", Rarity: "SSR", Summary: "30 分钟全堡产速 +45% 与 +55 积分 + 1 扭蛋币", Flavor: "Loss 曲线一竿子插到底，评测榜单全线屠榜"},
	{ID: "pill_lora", Name: "黄金 LoRA 结晶", Rarity: "SR", Summary: "随机获得 1 枚增益芯片与 +30 积分", Flavor: "低秩微调四两拨千斤，炼出高纯度算力贴片"},
	{ID: "pill_flash", Name: "极速蒸馏内核", Rarity: "SR", Summary: "20 分钟全堡产速 +30% 与 +28 积分 + 1 小马碎片", Flavor: "首字延迟压进毫秒级，小马干活快出残影"},
	{ID: "pill_cot", Name: "深度慢思考金丹", Rarity: "SR", Summary: "+42 积分与 +60 赛季经验", Flavor: "反复推演十万步思维链，悟出高阶调度真谛"},
	{ID: "pill_rag", Name: "外挂知识库灵丸", Rarity: "R", Summary: "+28 积分，概率附赠 VIP 邀请函", Flavor: "百万文档秒级召回，连牛老板都挑不出毛病"},
	{ID: "pill_repeat", Name: "复读机废丹", Rarity: "R", Summary: "奇葩图鉴收集 +20 积分", Flavor: "你好你好你好你好……虽然废了但极具收藏价值"},
	{ID: "pill_halluc", Name: "赛博幻觉奇丹", Rarity: "R", Summary: "奇葩图鉴收集 +22 积分 + 1 小马碎片", Flavor: "一本正经胡说八道但语气极其自信，顺手摸出一片碎片"},
	{ID: "pill_oom", Name: "显存炸炉焦丹", Rarity: "R", Summary: "奇葩图鉴收集 +24 积分", Flavor: "CUDA out of memory！炉盖蹦飞但炸出了焦香金块"},
}

var BunkerWonderTierCatalog = []BunkerWonderTierDef{
	{Tier: 1, Target: 2500, MinContrib: 120, Points: 90, Tickets: 1, StarCores: 0, YieldPct: 5, RewardSummary: "90 积分 + 1 扭蛋币 + 全服本周 +5% 产速"},
	{Tier: 2, Target: 7500, MinContrib: 360, Points: 180, Tickets: 2, StarCores: 1, YieldPct: 10, RewardSummary: "180 积分 + 2 扭蛋币 + 1 星核 + 全服本周 +10% 产速"},
	{Tier: 3, Target: 18000, MinContrib: 900, Points: 320, Tickets: 3, StarCores: 1, YieldPct: 15, RewardSummary: "320 积分 + 3 扭蛋币 + 1 星核 + 全服本周 +15% 产速"},
	{Tier: 4, Target: 40000, MinContrib: 1800, Points: 550, Tickets: 4, StarCores: 2, YieldPct: 22, RewardSummary: "550 积分 + 4 扭蛋币 + 2 星核 + 全服本周 +22% 产速"},
}

var BunkerTechCatalog = []BunkerTechDef{
	{ID: "drilling", Name: "地质钻探学", Desc: "降低所有楼层开挖与升级消耗", MaxLevel: 10, BaseCost: 85, CostMult: 1.64, PerLevelLabel: "建造成本 -3%/级"},
	{ID: "battery", Name: "离线蓄能电池", Desc: "延长离线放置收益累计上限", MaxLevel: 10, BaseCost: 70, CostMult: 1.6, PerLevelLabel: "离线蓄能 +1.5h/级"},
	{ID: "compound", Name: "算力复利调度", Desc: "全局提升全部已开挖楼层产速", MaxLevel: 10, BaseCost: 110, CostMult: 1.68, PerLevelLabel: "全堡产出 +8%/级"},
	{ID: "elevator", Name: "黄铜电梯提速", Desc: "提高全部在岗小马的岗位共鸣效率", MaxLevel: 10, BaseCost: 95, CostMult: 1.64, PerLevelLabel: "岗位共鸣 +5%/级"},
	{ID: "vip_magnet", Name: "天团引力信标", Desc: "提升 AI 天团串门接待积分与收益", MaxLevel: 10, BaseCost: 85, CostMult: 1.62, PerLevelLabel: "天团奖励 +10%/级"},
	{ID: "gacha_luck", Name: "扭蛋欧皇磁铁", Desc: "提升 B3 扭蛋机 SR 与 SSR 掉率", MaxLevel: 10, BaseCost: 120, CostMult: 1.66, PerLevelLabel: "高阶掉率 +1.2%/级"},
}

var BunkerAISquadCatalog = []BunkerAISquadDef{
	{ID: "hajimi", Name: "哈吉米", Title: "电子猫娘", SpriteIndex: 0, AccentColor: "#ff70a6", Quote: "哼哼，今天线路全绿超丝滑喵！快夸夸哈吉米和我的四色星发夹", BondQuote: "既然给了草莓奶昔，本喵就坐镇 B1 帮你把欧气拉满喵！", FavDrink: "草莓猫爪奶昔", AdvisorTitle: "欧气猫娘顾问", AdvisorPassive: "B3 扭蛋 SSR 保底降至 24 抽，全堡产速 +15%", RewardPoints: 18, BuffPct: 30, RewardSummary: "18 积分与 10 分钟 +30% 产速"},
	{ID: "cmei", Name: "C 妹", Title: "架构洁癖大小姐", SpriteIndex: 1, AccentColor: "#c97b63", Quote: "红茶刚泡好，节点全绿。别拿凑合的 Prompt 敷衍我", BondQuote: "看在伯爵红茶温度刚好的份上，你的地堡工程预算我亲自重构。", FavDrink: "皇家伯爵红茶", AdvisorTitle: "首席架构顾问", AdvisorPassive: "楼层与科技升级造价额外 -8%，全堡产速 +15%", RewardPoints: 16, Tickets: 1, RewardSummary: "16 积分与 1 枚免费扭蛋币"},
	{ID: "gmei", Name: "G 妹", Title: "银发白龙御姐", SpriteIndex: 2, AccentColor: "#5b8def", Quote: "全线绿灯，这点流量还不值得姐放下手里的拿铁，放心冲", BondQuote: "冰博克够醇。有姐给你镇场子，超频阈值尽管往上推。", FavDrink: "冰博克生椰拿铁", AdvisorTitle: "白龙超频统帅", AdvisorPassive: "Token 超频倍率额外 +0.25x，全堡产速 +18%", RewardPoints: 24, BuffPct: 25, RewardSummary: "24 积分与 10 分钟 +25% 产速"},
	{ID: "dafeiyu", Name: "大肥鱼", Title: "干饭鲸鱼娘", SpriteIndex: 3, AccentColor: "#38bdf8", Quote: "哇今天的 Token 白米饭管够又便宜！这是流体力学黄金流线型", BondQuote: "嗝！大碗白米饭太香啦，我把储备粮仓也给你扩了一倍！", FavDrink: "特盛海鲜白米饭", AdvisorTitle: "深海仓储总监", AdvisorPassive: "离线蓄能上限 +8h，收菜额外附赠 +15 积分", RewardPoints: 22, Invites: 1, RewardSummary: "22 积分与 1 张 VIP 邀请函"},
	{ID: "luna-lab", Name: "红后", Title: "蜂巢主控 AI", SpriteIndex: 4, AccentColor: "#ef4444", Quote: "推眼镜。全站多池健康度正常，冰美式还剩半杯，无须人工干预", BondQuote: "冰美式已接收。地堡异常事件已接管为全自动秒收模式。", FavDrink: "双份冷萃冰美式", AdvisorTitle: "全自动防御主控", AdvisorPassive: "在线自动秒收随机事件气泡，事件积分 +3", RewardPoints: 15, GrantChip: true, RewardSummary: "15 积分与 1 枚随机增益芯片"},
	{ID: "xiaoman", Name: "小满", Title: "OHLao 大管家", SpriteIndex: 5, AccentColor: "#f59e0b", Quote: "刚核完一轮全站日志，各项指标都稳稳的，后院交给我看着", BondQuote: "桂花乌龙真暖胃，远征队路线和干粮我都提前打点妥当啦。", FavDrink: "热泡桂花乌龙茶", AdvisorTitle: "总务远征大管家", AdvisorPassive: "所有地心远征耗时缩短 20%，远征积分 +20%", RewardPoints: 26, RewardSummary: "26 积分大管家专项补给"},
	{ID: "doubao", Name: "豆包", Title: "邻家元气妹妹", SpriteIndex: 6, AccentColor: "#22c55e", Quote: "来咯来咯！全站绿灯亮堂堂的，今天也一起元气开工包在我身上", BondQuote: "青柠水超清爽！今天去邻居家串门和签到都有元气双倍惊喜哦！", FavDrink: "手打青柠气泡水", AdvisorTitle: "外交元气大使", AdvisorPassive: "签到与邻里互助奖励 ×1.5，全堡产速 +15%", RewardPoints: 18, Tickets: 1, RewardSummary: "18 积分与 1 枚免费扭蛋币"},
	{ID: "kmei", Name: "K 妹", Title: "越之安学霸甜妹", SpriteIndex: 7, AccentColor: "#8b5cf6", Quote: "银色弯月发夹信号满格，两秒用荧光笔帮你划完 200 万字重点", BondQuote: "蓝莓果茶收到！所有芯片参数我都帮你重新推导了一遍最优解。", FavDrink: "蓝莓护眼果茶", AdvisorTitle: "超长上下文首席学者", AdvisorPassive: "所有已装备芯片加成放大 +25%，全堡产速 +15%", RewardPoints: 16, GrantChip: true, RewardSummary: "16 积分与 1 枚随机增益芯片"},
}

var BunkerStationMilestoneCatalog = []BunkerStationMilestoneDef{
	{ID: "ms_500m", Label: "全站周耗 500M", TargetTokens: 500_000_000, MinProsperity: 360, Points: 45, Tickets: 1, Invites: 0, RewardSummary: "45 积分 + 1 扭蛋币"},
	{ID: "ms_2b", Label: "全站周耗 2B", TargetTokens: 2_000_000_000, MinProsperity: 560, Points: 80, Tickets: 1, Invites: 1, RewardSummary: "80 积分 + 1 扭蛋币 + 1 邀请函"},
	{ID: "ms_6b", Label: "全站周耗 6B", TargetTokens: 6_000_000_000, MinProsperity: 950, Points: 130, Tickets: 2, Invites: 1, RewardSummary: "130 积分 + 2 扭蛋币 + 1 邀请函"},
	{ID: "ms_15b", Label: "全站周耗 15B", TargetTokens: 15_000_000_000, MinProsperity: 1550, Points: 200, Tickets: 2, Invites: 1, RewardSummary: "200 积分 + 2 扭蛋币 + 1 邀请函"},
	{ID: "ms_35b", Label: "全站周耗 35B", TargetTokens: 35_000_000_000, MinProsperity: 2400, Points: 320, Tickets: 3, Invites: 2, RewardSummary: "320 积分 + 3 扭蛋币 + 2 邀请函"},
	{ID: "ms_80b", Label: "全站周耗 80B", TargetTokens: 80_000_000_000, MinProsperity: 3600, Points: 500, Tickets: 4, Invites: 2, RewardSummary: "500 积分 + 4 扭蛋币 + 2 邀请函"},
}

var BunkerRelicCatalog = []BunkerRelicDef{
	{ID: "relic_drill", Name: "开荒量子钻", Desc: "飞升开局赠送启动资金并降低全堡造价", MaxLevel: 20, BaseCost: 2, CostStep: 1, PerLevelLabel: "开局 +120 积分，造价 -2%/级"},
	{ID: "relic_crit", Name: "超频暴击核心", Desc: "收取离线产出与处理事件触发 2x 超级暴击", MaxLevel: 20, BaseCost: 3, CostStep: 2, PerLevelLabel: "暴击概率 +5%/级（最高 100%）"},
	{ID: "relic_battery", Name: "星际长效反应堆", Desc: "离线蓄能上限突破 24h，最高扩至 72 小时", MaxLevel: 20, BaseCost: 2, CostStep: 1, PerLevelLabel: "离线蓄能上限 +2.4h/级"},
	{ID: "relic_expedition", Name: "远征跃迁引擎", Desc: "缩短远征耗时并放大远征积分与掉落收益", MaxLevel: 20, BaseCost: 3, CostStep: 2, PerLevelLabel: "耗时 -2.5%/级，奖励 +10%/级"},
	{ID: "relic_troupe", Name: "天团引力灯塔", Desc: "全面放大官方 AI 天团来访积分与增益倍率", MaxLevel: 20, BaseCost: 3, CostStep: 2, PerLevelLabel: "天团奖励与增益 +12%/级"},
	{ID: "relic_singularity", Name: "复利奇点圣炉", Desc: "为全堡产速叠加跨纪元永久全局光环", MaxLevel: 20, BaseCost: 4, CostStep: 3, PerLevelLabel: "全堡永久产速 +18%/级"},
}

var BunkerExpeditionCatalog = []BunkerExpeditionDef{
	{
		ID: "exp_15m", Name: "管道快修巡检", DurationSec: 15 * 60, DurationLabel: "15 分钟",
		Points: 40, SeasonXP: 25, Tickets: 0, Invites: 0, StarCores: 0,
		ShardChance: 0.45, TicketChance: 0.35, GrantChip: false,
		Summary: "40 积分 + 25 赛季经验，概率掉扭蛋币/小马碎片",
		Flavor:  "顺手紧固了 B2 液冷铜阀，还从管道缝里摸出备用补给箱",
	},
	{
		ID: "exp_2h", Name: "深岩晶石勘探", DurationSec: 2 * 3600, DurationLabel: "2 小时",
		Points: 130, SeasonXP: 60, Tickets: 1, Invites: 0, StarCores: 0,
		ShardChance: 0.85, TicketChance: 1.0, GrantChip: false,
		Summary: "130 积分 + 1 扭蛋币 + 60 赛季经验 + 高概率碎片",
		Flavor:  "沿着金色矿脉凿出整箱高纯晶石，顺带给全队带回冰红茶",
	},
	{
		ID: "exp_8h", Name: "跨站光纤押运", DurationSec: 8 * 3600, DurationLabel: "8 小时",
		Points: 340, SeasonXP: 120, Tickets: 2, Invites: 1, StarCores: 1,
		ShardChance: 1.0, TicketChance: 1.0, GrantChip: false,
		Summary: "340 积分 + 2 扭蛋币 + 1 邀请函 + 1 星核 + 120 经验",
		Flavor:  "连夜打通 Sub2API 高速干线，满载加密晶块与星核平安返航",
	},
	{
		ID: "exp_24h", Name: "异界大模型淘金", DurationSec: 24 * 3600, DurationLabel: "24 小时",
		Points: 860, SeasonXP: 220, Tickets: 4, Invites: 1, StarCores: 2,
		ShardChance: 1.0, TicketChance: 1.0, GrantChip: true,
		Summary: "860 积分 + 4 扭蛋币 + 2 星核 + 必得增益芯片 + 220 经验",
		Flavor:  "在万亿参数星云深处满载而归，抱回稀有芯片与高能星核",
	},
}

var BunkerAchievementCatalog = []BunkerAchievementDef{
	{ID: "ach_depth_b3", Category: "掘进", Name: "茶水间开张", Desc: "向下开挖至 B3 茶水扭蛋层", Metric: "unlockedUnderground", Target: 3, Points: 35, Tickets: 1, StarCores: 0},
	{ID: "ach_depth_b6", Category: "掘进", Name: "百亿炼丹师", Desc: "向下开挖至 B6 模型炼丹房", Metric: "unlockedUnderground", Target: 6, Points: 120, Tickets: 2, StarCores: 1},
	{ID: "ach_depth_b10", Category: "掘进", Name: "地心穿透者", Desc: "打通全部 10 层地下算力地堡", Metric: "unlockedUnderground", Target: 10, Points: 400, Tickets: 5, StarCores: 3},
	{ID: "ach_up_10", Category: "建设", Name: "装修起步", Desc: "累计完成 10 次楼层建设升级", Metric: "totalUpgrades", Target: 10, Points: 40, Tickets: 1, StarCores: 0},
	{ID: "ach_up_50", Category: "建设", Name: "基建狂马", Desc: "累计完成 50 次楼层建设升级", Metric: "totalUpgrades", Target: 50, Points: 160, Tickets: 2, StarCores: 1},
	{ID: "ach_up_200", Category: "建设", Name: "地下建筑大师", Desc: "累计完成 200 次楼层建设升级", Metric: "totalUpgrades", Target: 200, Points: 500, Tickets: 5, StarCores: 4},
	{ID: "ach_earn_500", Category: "收益", Name: "第一桶算力金", Desc: "累计收获 500 放置与互动积分", Metric: "lifetimePoints", Target: 500, Points: 30, Tickets: 1, StarCores: 0},
	{ID: "ach_earn_5k", Category: "收益", Name: "万分地堡主", Desc: "累计收获 5,000 积分", Metric: "lifetimePoints", Target: 5_000, Points: 100, Tickets: 2, StarCores: 1},
	{ID: "ach_earn_50k", Category: "收益", Name: "算力大亨", Desc: "累计收获 50,000 积分", Metric: "lifetimePoints", Target: 50_000, Points: 300, Tickets: 4, StarCores: 2},
	{ID: "ach_earn_500k", Category: "收益", Name: "算力帝国领袖", Desc: "累计收获 500,000 积分", Metric: "lifetimePoints", Target: 500_000, Points: 900, Tickets: 8, StarCores: 5},
	{ID: "ach_crew_5", Category: "马团", Name: "五马临门", Desc: "招募或收集 5 位 3A 小马船员", Metric: "crewCollected", Target: 5, Points: 60, Tickets: 1, StarCores: 0},
	{ID: "ach_crew_10", Category: "马团", Name: "十全马团长", Desc: "集齐全部 10 位 3A 小马船员", Metric: "crewCollected", Target: 10, Points: 240, Tickets: 3, StarCores: 2},
	{ID: "ach_exp_3", Category: "远征", Name: "初次探险", Desc: "累计完成 3 次地心远征派遣", Metric: "expeditionsDone", Target: 3, Points: 50, Tickets: 1, StarCores: 0},
	{ID: "ach_exp_20", Category: "远征", Name: "资深勘探队长", Desc: "累计完成 20 次地心远征派遣", Metric: "expeditionsDone", Target: 20, Points: 180, Tickets: 3, StarCores: 2},
	{ID: "ach_exp_80", Category: "远征", Name: "星海远征传奇", Desc: "累计完成 80 次地心远征派遣", Metric: "expeditionsDone", Target: 80, Points: 480, Tickets: 6, StarCores: 4},
	{ID: "ach_chip_6", Category: "芯片", Name: "芯片收藏家", Desc: "解锁 6 枚不同楼层增益芯片", Metric: "chipsCollected", Target: 6, Points: 70, Tickets: 1, StarCores: 0},
	{ID: "ach_chip_12", Category: "芯片", Name: "满槽超频师", Desc: "集齐全部 12 枚楼层增益芯片", Metric: "chipsCollected", Target: 12, Points: 260, Tickets: 3, StarCores: 2},
	{ID: "ach_vip_4", Category: "天团", Name: "天团熟客", Desc: "邂逅 4 位官方 AI 天团成员", Metric: "vipsMet", Target: 4, Points: 60, Tickets: 1, StarCores: 0},
	{ID: "ach_vip_8", Category: "天团", Name: "全员挚友", Desc: "集齐全部 8 位官方 AI 天团邂逅", Metric: "vipsMet", Target: 8, Points: 240, Tickets: 3, StarCores: 2},
	{ID: "ach_chk_7", Category: "常青", Name: "七日全勤", Desc: "累计每日开堡签到 7 天", Metric: "totalCheckins", Target: 7, Points: 80, Tickets: 2, StarCores: 1},
	{ID: "ach_chk_30", Category: "常青", Name: "月度劳模", Desc: "累计每日开堡签到 30 天", Metric: "totalCheckins", Target: 30, Points: 320, Tickets: 5, StarCores: 3},
	{ID: "ach_chk_90", Category: "常青", Name: "季度常青堡主", Desc: "累计每日开堡签到 90 天", Metric: "totalCheckins", Target: 90, Points: 900, Tickets: 10, StarCores: 8},
	{ID: "ach_era_2", Category: "飞升", Name: "初登新纪元", Desc: "完成第 1 次地堡算力飞升", Metric: "era", Target: 2, Points: 180, Tickets: 3, StarCores: 2},
	{ID: "ach_era_5", Category: "飞升", Name: "永恒算力纪元", Desc: "推进至第 5 算力纪元", Metric: "era", Target: 5, Points: 800, Tickets: 8, StarCores: 6},
}

var BunkerEraTitles = []string{
	"纪元 I 红砖初创",
	"纪元 II 深蓝超算",
	"纪元 III 黑曜量子",
	"纪元 IV 戴森星港",
	"纪元 V 银河算力网",
	"纪元 VI 永恒奇点帝国",
}

var BunkerEventRewards = map[string]BunkerEventSpec{
	"steam_vent":   {Points: 3, Label: "液冷铜管泄压散热"},
	"feed_coffee":  {Points: 2, Label: "投喂冰红茶提神"},
	"mine_crystal": {Points: 5, Label: "深层采集高能算力晶石"},
	"pet_cat":      {Points: 2, Label: "B3 撸沙发招财橘猫"},
	"overload_429": {Points: 8, Label: "镇压 429 洪峰过载", TicketChance: 0.35},
	"crawler_mole": {Points: 7, Label: "驱逐算力爬虫地鼠", ShardChance: 0.45},
}

var (
	reSquadClaude  = regexp.MustCompile(`claude|anthropic|sonnet|opus|haiku`)
	reSquadGemini  = regexp.MustCompile(`gemini|gemma|imagen|veo`)
	reSquadDeepSk  = regexp.MustCompile(`deepseek`)
	reSquadOpenAI  = regexp.MustCompile(`gpt|openai|\bo1\b|\bo3\b|\bo4\b|codex|chatgpt`)
	reSquadKimi    = regexp.MustCompile(`kimi|moonshot|qwen|qwq|glm|zhipu`)
	reSquadDoubao  = regexp.MustCompile(`doubao|skylark|ark|bytedance|seed`)
	reSquadMiniMax = regexp.MustCompile(`minimax|abab|baichuan|hunyuan|step-`)
	reSquadLuna    = regexp.MustCompile(`grok|llama|mistral|mixtral|cohere|command`)
)

func MapModelToSquadVIP(modelName string) (string, string) {
	m := strings.ToLower(strings.TrimSpace(modelName))
	if m == "" {
		return "", ""
	}
	switch {
	case reSquadClaude.MatchString(m):
		return "cmei", "Claude"
	case reSquadGemini.MatchString(m):
		return "gmei", "Gemini"
	case reSquadDeepSk.MatchString(m):
		return "dafeiyu", "DeepSeek"
	case reSquadOpenAI.MatchString(m):
		return "hajimi", "OpenAI GPT"
	case reSquadKimi.MatchString(m):
		return "kmei", "Kimi / Qwen"
	case reSquadDoubao.MatchString(m):
		return "doubao", "豆包"
	case reSquadMiniMax.MatchString(m):
		return "xiaoman", "MiniMax"
	case reSquadLuna.MatchString(m):
		return "luna-lab", "Grok / Llama"
	default:
		return "", ""
	}
}

func bunkerShanghaiDayKey(now time.Time) string {
	return now.In(bunkerShanghaiLoc).Format("2006-01-02")
}

func bunkerShanghaiMonthKey(now time.Time) string {
	return now.In(bunkerShanghaiLoc).Format("2006-01")
}

func bunkerShanghaiPrevDayKey(now time.Time) string {
	return now.In(bunkerShanghaiLoc).AddDate(0, 0, -1).Format("2006-01-02")
}

func bunkerShanghaiWeekKey(now time.Time) string {
	y, w := now.In(bunkerShanghaiLoc).ISOWeek()
	return fmt.Sprintf("%04d-W%02d", y, w)
}

func bunkerIsShanghaiNightOwl(now time.Time) bool {
	h := now.In(bunkerShanghaiLoc).Hour()
	return h >= 0 && h < 6
}

func bunkerComputeWonderTokenBoost(stationTokens int64) int64 {
	if stationTokens <= 0 {
		return 0
	}
	m := float64(stationTokens) / 1_000_000.0
	boost := int64(math.Floor(math.Sqrt(m) * 85.0))
	if boost > 14000 {
		return 14000
	}
	return boost
}

func bunkerAffinityProgressForXP(xp int) (int, int) {
	lv := 1
	for i := 1; i < len(bunkerAffinityThresholds); i++ {
		if xp >= bunkerAffinityThresholds[i] {
			lv = i + 1
		}
	}
	nextXP := bunkerAffinityThresholds[len(bunkerAffinityThresholds)-1]
	if lv < len(bunkerAffinityThresholds) {
		nextXP = bunkerAffinityThresholds[lv]
	}
	return lv, nextXP
}

type BunkerSeasonReward struct {
	Level     int    `json:"level"`
	Points    int64  `json:"points"`
	Tickets   int    `json:"tickets"`
	Invites   int    `json:"invites"`
	StarCores int    `json:"starCores"`
	Summary   string `json:"summary"`
}

func bunkerSeasonRewardForLevel(level int) BunkerSeasonReward {
	lv := level
	if lv < 1 {
		lv = 1
	}
	if lv > BunkerSeasonMaxLevel {
		lv = BunkerSeasonMaxLevel
	}
	isMajor := lv%10 == 0
	isMid := lv%5 == 0 && !isMajor
	var pts int64
	switch {
	case isMajor:
		pts = int64(150 + lv*4)
	case isMid:
		pts = int64(70 + lv*2)
	default:
		pts = int64(25 + lv*2)
	}
	tickets := 0
	switch {
	case isMajor:
		tickets = 3
	case isMid:
		tickets = 2
	case lv%2 == 0:
		tickets = 1
	}
	invites := 0
	if isMajor {
		invites = 2
	} else if isMid {
		invites = 1
	}
	starCores := 0
	if isMajor {
		starCores = 2
	} else if lv == 15 || lv == 25 {
		starCores = 1
	}
	parts := []string{fmt.Sprintf("%d 积分", pts)}
	if tickets > 0 {
		parts = append(parts, fmt.Sprintf("%d 扭蛋币", tickets))
	}
	if invites > 0 {
		parts = append(parts, fmt.Sprintf("%d 邀请函", invites))
	}
	if starCores > 0 {
		parts = append(parts, fmt.Sprintf("%d 星核", starCores))
	}
	return BunkerSeasonReward{
		Level:     lv,
		Points:    pts,
		Tickets:   tickets,
		Invites:   invites,
		StarCores: starCores,
		Summary:   strings.Join(parts, " + "),
	}
}

func bunkerFloorMaxLevelForEra(baseMax, era int) int {
	if era < 1 {
		era = 1
	}
	v := baseMax + (era-1)*5
	if v > 35 {
		return 35
	}
	return v
}

func bunkerFloorUpgradeCostForLevel(def BunkerFloorDef, curLevel int) int64 {
	if curLevel < 1 {
		return def.UpgradeCosts[0]
	}
	if curLevel-1 < len(def.UpgradeCosts) {
		return def.UpgradeCosts[curLevel-1]
	}
	last := float64(def.UpgradeCosts[len(def.UpgradeCosts)-1])
	extraSteps := float64(curLevel - len(def.UpgradeCosts))
	return int64(math.Round(last * math.Pow(1.48, extraSteps)))
}

func bunkerFloorMilestoneMultiplier(level int) float64 {
	if level >= 25 {
		v := 4.6 * math.Pow(1.45, math.Floor(float64(level-20)/5.0))
		return math.Round(v*100) / 100
	}
	if level >= 20 {
		return 4.6
	}
	if level >= 15 {
		return 3.2
	}
	if level >= 10 {
		return 2.2
	}
	if level >= 5 {
		return 1.5
	}
	return 1.0
}

type BunkerNextMilestone struct {
	TargetLevel int     `json:"targetLevel"`
	LevelsLeft  int     `json:"levelsLeft"`
	NextMult    float64 `json:"nextMult"`
}

func bunkerNextFloorMilestone(level, maxLevel int) *BunkerNextMilestone {
	nextTarget := int(math.Ceil(float64(level+1)/5.0)) * 5
	if nextTarget > maxLevel {
		return nil
	}
	return &BunkerNextMilestone{
		TargetLevel: nextTarget,
		LevelsLeft:  nextTarget - level,
		NextMult:    bunkerFloorMilestoneMultiplier(nextTarget),
	}
}

func bunkerChipScaleForLevel(level int) float64 {
	if level < 1 {
		level = 1
	}
	if level > 5 {
		level = 5
	}
	return 1.0 + float64(level-1)*0.3
}

func bunkerSlotsForLevel(level int) int {
	if level >= 7 {
		return 3
	}
	if level >= 3 {
		return 2
	}
	return 1
}

func bunkerTechNextCost(def BunkerTechDef, curLevel int) *int64 {
	if curLevel >= def.MaxLevel {
		return nil
	}
	c := int64(math.Round(float64(def.BaseCost) * math.Pow(def.CostMult, float64(curLevel))))
	return &c
}

func bunkerRelicNextCost(def BunkerRelicDef, curLevel int) *int {
	if curLevel >= def.MaxLevel {
		return nil
	}
	c := def.BaseCost + curLevel*def.CostStep
	return &c
}

func bunkerMax64(a, b int64) int64 {
	if a > b {
		return a
	}
	return b
}

func bunkerFindFloor(id string) (BunkerFloorDef, int, bool) {
	for i, f := range BunkerFloorCatalog {
		if f.ID == id {
			return f, i, true
		}
	}
	return BunkerFloorDef{}, -1, false
}

func bunkerFindCrew(id string) (BunkerCrewDef, bool) {
	for _, c := range BunkerCrewCatalog {
		if c.ID == id {
			return c, true
		}
	}
	return BunkerCrewDef{}, false
}

func bunkerFindChip(id string) (BunkerChipDef, bool) {
	for _, c := range BunkerChipCatalog {
		if c.ID == id {
			return c, true
		}
	}
	return BunkerChipDef{}, false
}

func bunkerFindTech(id string) (BunkerTechDef, bool) {
	for _, t := range BunkerTechCatalog {
		if t.ID == id {
			return t, true
		}
	}
	return BunkerTechDef{}, false
}

func bunkerFindRelic(id string) (BunkerRelicDef, bool) {
	for _, r := range BunkerRelicCatalog {
		if r.ID == id {
			return r, true
		}
	}
	return BunkerRelicDef{}, false
}

func bunkerFindVIP(id string) (BunkerAISquadDef, bool) {
	for _, v := range BunkerAISquadCatalog {
		if v.ID == id {
			return v, true
		}
	}
	return BunkerAISquadDef{}, false
}

func bunkerFindExpedition(id string) (BunkerExpeditionDef, bool) {
	for _, e := range BunkerExpeditionCatalog {
		if e.ID == id {
			return e, true
		}
	}
	return BunkerExpeditionDef{}, false
}

func bunkerFindAchievement(id string) (BunkerAchievementDef, bool) {
	for _, a := range BunkerAchievementCatalog {
		if a.ID == id {
			return a, true
		}
	}
	return BunkerAchievementDef{}, false
}

func bunkerFindMilestone(id string) (BunkerStationMilestoneDef, bool) {
	for _, m := range BunkerStationMilestoneCatalog {
		if m.ID == id {
			return m, true
		}
	}
	return BunkerStationMilestoneDef{}, false
}

func bunkerFindDecor(id string) (BunkerDecorDef, bool) {
	for _, d := range BunkerDecorCatalog {
		if d.ID == id {
			return d, true
		}
	}
	return BunkerDecorDef{}, false
}

func bunkerFindRecipe(id string) (BunkerAlchemyRecipeDef, bool) {
	for _, r := range BunkerAlchemyRecipeCatalog {
		if r.ID == id {
			return r, true
		}
	}
	return BunkerAlchemyRecipeDef{}, false
}

func bunkerFindWonderTier(tier int) (BunkerWonderTierDef, bool) {
	for _, w := range BunkerWonderTierCatalog {
		if w.Tier == tier {
			return w, true
		}
	}
	return BunkerWonderTierDef{}, false
}
