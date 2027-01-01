package service

import (
	"fmt"
	"math"
	"regexp"
	"strings"
	"time"
)

const (
	BunkerEconomyVersion          = 3
	BunkerMaxDailyEvents          = 15
	BunkerGachaSingleCost         = 120
	BunkerGachaTenCost            = 1080
	BunkerGachaFiftyCost          = 5200
	BunkerGachaHundredCost        = 10000
	BunkerGachaSRPityCap          = 10
	BunkerGachaSSRPityCap         = 30
	BunkerGachaHajimiSSRPityCap   = 24
	BunkerVIPMaxBatchInvite       = 10
	BunkerMaxDailyVIPInvites      = 10
	BunkerMaxWeeklySSRForgeCores  = 3
	BunkerSeasonMaxLevel          = 30
	BunkerSeasonXPPerLevel        = 300
	BunkerMaxDailyNeighborHelps   = 3
	BunkerMaxDailyStressTests     = 3
	BunkerVIPGiftCost             = 140
	BunkerMaxDailyVIPGifts        = 3
	BunkerMaxDailyRandomVIPGreets = 6
	BunkerMaxDailyAlchemy         = 3
	BunkerMaxDailyWonderContribs  = 5
	BunkerWonderContributeCost    = 120
	BunkerAirdropTokensPerCrate   = int64(500_000)
	BunkerAirdropMaxDailyCrates   = 6
	BunkerAirdropPointsPerCrate   = int64(45)
	BunkerCoreOverdriveMaxRank    = 50
	BunkerSiteMilestoneB5Points   = int64(15)
	BunkerSiteMilestoneB10Points  = int64(40)
	BunkerSiteMilestoneAscendPts  = int64(30)
	BunkerSiteMilestoneAlchemyPts = int64(15)
)

var (
	bunkerStarShards         = []int{0, 2, 4, 6, 10}
	bunkerStressTestCosts    = []int64{0, 80, 200}
	bunkerAlchemyCosts       = []int64{0, 60, 150}
	bunkerChipUpgradeCosts   = []int64{0, 160, 450, 1200, 3000}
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
	MinEra        int      `json:"minEra"`
	IsModelHub    bool     `json:"isModelHub,omitempty"`
	UpgradeCosts  []int64  `json:"upgradeCosts"`
	TierNames     []string `json:"tierNames"`
	YieldPerLevel int      `json:"yieldPerLevel"`
}

type BunkerActiveModel struct {
	Model       string   `json:"model"`
	DisplayName string   `json:"displayName"`
	VIPID       string   `json:"vipId"`
	VIPName     string   `json:"vipName"`
	VIPTitle    string   `json:"vipTitle"`
	SpriteIndex int      `json:"spriteIndex"`
	AccentColor string   `json:"accentColor"`
	Family      string   `json:"family"`
	Tokens24h   int64    `json:"tokens24h"`
	Tokens7d    int64    `json:"tokens7d"`
	Requests24h int64    `json:"requests24h"`
	LastUsedAt  int64    `json:"lastUsedAt"`
	ActiveNow   bool     `json:"activeNow"`
	StatusText  string   `json:"statusText"`
	ModelCount  int      `json:"modelCount,omitempty"`
	Models      []string `json:"models,omitempty"`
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
	Hint    string `json:"hint"`
}

type BunkerOverclockTierDef struct {
	Tokens     int64   `json:"tokens"`
	Multiplier float64 `json:"multiplier"`
	Badge      string  `json:"badge"`
}

type BunkerStressGradeSpec struct {
	Grade        string
	MinScore     int
	FeverMult    float64
	BonusPoints  int64
	BonusTickets int
	BonusShards  int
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
		RoomTheme: "b1", Tint: "", UnlockCost: 0, MaxLevel: 10, MinEra: 1,
		UpgradeCosts:  []int64{40, 80, 145, 245, 400, 620, 930, 1360, 1950},
		TierNames:     []string{"街角铁门", "暖木算力亭", "黄铜接待亭", "秋枫灯亭", "算力门厅", "全息驿站", "霓虹哨塔", "黄金穹顶", "算力地标", "传奇总部"},
		YieldPerLevel: 1,
	},
	{
		ID: "m1", Code: "M1", Name: "实况模型敲码层", Subtitle: "实时联动在用 Sub2API 模型 · AI 天团坐席敲码工坊",
		RoomTheme: "m1", Tint: "", UnlockCost: 0, MaxLevel: 10, MinEra: 1, IsModelHub: true,
		UpgradeCosts:  []int64{50, 95, 175, 295, 480, 750, 1120, 1640, 2350},
		TierNames:     []string{"初创双屏工坊", "光纤热敲室", "全栈模型工位", "多核并行机台", "天团联合编室", "超导推理舱", "万亿上下文厅", "自主代理工场", "奇点架构室", "全模型旗舰总署"},
		YieldPerLevel: 2,
	},
	{
		ID: "b1", Code: "B1", Name: "算力指挥大厅", Subtitle: "牛老板坐镇与编程工位",
		RoomTheme: "b1", Tint: "", UnlockCost: 0, MaxLevel: 10, MinEra: 1,
		UpgradeCosts:  []int64{60, 115, 210, 355, 580, 900, 1350, 1980, 2850},
		TierNames:     []string{"红砖初创室", "暖木工位厅", "拱顶指挥部", "黄铜调度厅", "多核协作舱", "极客战略厅", "全息作战室", "超频总控部", "旗舰指令厅", "黄金中枢殿"},
		YieldPerLevel: 2,
	},
	{
		ID: "b2", Code: "B2", Name: "GPU 液冷核心", Subtitle: "铜管蒸汽与高密算力机柜",
		RoomTheme: "b2", Tint: "", UnlockCost: 0, MaxLevel: 10, MinEra: 1,
		UpgradeCosts:  []int64{75, 145, 265, 450, 730, 1140, 1710, 2500, 3600},
		TierNames:     []string{"风冷旧机柜", "双排机柜阵", "铜管液冷室", "蓝光冷却舱", "超导散热环", "高压算力墙", "万卡集束 bay", "极寒液冷核", "恒星散热阵", "无限算力炉"},
		YieldPerLevel: 3,
	},
	{
		ID: "b3", Code: "B3", Name: "茶水扭蛋休闲层", Subtitle: "冰红茶吧台与扭蛋猫咖",
		RoomTheme: "b3", Tint: "", UnlockCost: 120, MaxLevel: 10, MinEra: 1,
		UpgradeCosts:  []int64{100, 195, 350, 600, 970, 1510, 2260, 3300, 4750},
		TierNames:     []string{"泡面补给角", "冰茶小吧台", "橘猫咖啡厅", "扭蛋游戏角", "暖木酒廊", "复古街机厅", "星光猫咖馆", "黑胶音乐吧", "奢华休整层", "永恒摸鱼殿"},
		YieldPerLevel: 4,
	},
	{
		ID: "b4", Code: "B4", Name: "深层晶石矿脉", Subtitle: "凿岩钻机与黄金算力岩脉",
		RoomTheme: "deep", Tint: "", UnlockCost: 350, MaxLevel: 10, MinEra: 1,
		UpgradeCosts:  []int64{140, 270, 490, 830, 1350, 2100, 3150, 4600, 6600},
		TierNames:     []string{"木桩探矿道", "蒸汽凿岩井", "黄金矿脉区", "双机掘进坑", "晶石精炼站", "高压共振矿", "深地富矿床", "赤金晶矿库", "地幔开采站", "源晶宝库"},
		YieldPerLevel: 5,
	},
	{
		ID: "b5", Code: "B5", Name: "液氮超频实验室", Subtitle: "深冷蓝光与高频张量实验",
		RoomTheme: "b2", Tint: "rgba(38, 178, 224, 0.16)", UnlockCost: 880, MaxLevel: 10, MinEra: 1,
		UpgradeCosts:  []int64{200, 385, 700, 1180, 1920, 2980, 4460, 6520, 9350},
		TierNames:     []string{"液氮冷雾舱", "零下超频台", "蓝晶谐振室", "超导试验场", "冰核机柜阵", "极低温中枢", "量子冷却库", "绝对零度湾", "冰晶超算舱", "永恒超频核"},
		YieldPerLevel: 7,
	},
	{
		ID: "b6", Code: "B6", Name: "全栈模型炼丹房", Subtitle: "百亿参数调优与暖木炼丹炉",
		RoomTheme: "b1", Tint: "rgba(232, 146, 56, 0.14)", UnlockCost: 2000, MaxLevel: 10, MinEra: 1,
		UpgradeCosts:  []int64{285, 550, 990, 1680, 2720, 4240, 6350, 9280, 13300},
		TierNames:     []string{"微调试验台", "琥珀炼丹炉", "梯度蒸馏室", "多模态工坊", "参数锻造厅", "千亿训练 bay", "权重结晶库", "涌现观测室", "智慧熔炉厅", "大统一炼丹殿"},
		YieldPerLevel: 9,
	},
	{
		ID: "b7", Code: "B7", Name: "暗物质算力金库", Subtitle: "紫金晶岩与深层储能库",
		RoomTheme: "deep", Tint: "rgba(154, 88, 224, 0.18)", UnlockCost: 4200, MaxLevel: 10, MinEra: 1,
		UpgradeCosts:  []int64{405, 780, 1410, 2400, 3880, 6040, 9050, 13200, 18900},
		TierNames:     []string{"紫晶探矿库", "暗能采集井", "重力井矿bay", "虚空晶石阵", "反物质熔舱", "暗纹保险库", "星尘聚能窟", "高维晶矿脉", "奇点储能室", "暗金圣库"},
		YieldPerLevel: 12,
	},
	{
		ID: "b8", Code: "B8", Name: "量子张量圣殿", Subtitle: "光子互联与量子比特阵列",
		RoomTheme: "b2", Tint: "rgba(64, 214, 186, 0.16)", UnlockCost: 8200, MaxLevel: 10, MinEra: 1,
		UpgradeCosts:  []int64{580, 1110, 2010, 3420, 5540, 8620, 12900, 18850, 27000},
		TierNames:     []string{"量子位初阵", "纠缠光路舱", "叠加态机房", "张量矩阵厅", "光子总控湾", "超弦计算室", "波函数圣堂", "量子霸权核", "时空推演殿", "无限并行圣殿"},
		YieldPerLevel: 15,
	},
	{
		ID: "b9", Code: "B9", Name: "戴森球微缩炉心", Subtitle: "赤金恒星熔炉与无限供能",
		RoomTheme: "deep", Tint: "rgba(235, 114, 48, 0.18)", UnlockCost: 14800, MaxLevel: 10, MinEra: 1,
		UpgradeCosts:  []int64{820, 1580, 2850, 4850, 7850, 12200, 18300, 26700, 38300},
		TierNames:     []string{"微型聚变环", "赤焰能量井", "日冕采能 bay", "恒星磁约束", "熔金热能库", "戴森环雏形", "超新星反应舱", "双星供能炉", "恒星引擎核", "微缩戴森球"},
		YieldPerLevel: 19,
	},
	{
		ID: "b10", Code: "B10", Name: "星际中继母舰港", Subtitle: "深空算力中继与银河总控",
		RoomTheme: "b3", Tint: "rgba(86, 166, 255, 0.16)", UnlockCost: 25000, MaxLevel: 10, MinEra: 1,
		UpgradeCosts:  []int64{1160, 2230, 4030, 6850, 11100, 17250, 25800, 37700, 54000},
		TierNames:     []string{"深空信号基", "轨道停泊舱", "曲率通讯台", "星图酒廊港", "跃迁中继核", "星际网关 bay", "银河调度港", "文明灯塔台", "方舟指挥舰", "宇宙算力母港"},
		YieldPerLevel: 24,
	},
	{
		ID: "b11", Code: "B11", Name: "光子超导阵列", Subtitle: "纪元 II 开放 · 蓝晶光子矩阵与零阻总线",
		RoomTheme: "b11", Tint: "", UnlockCost: 39000, MaxLevel: 10, MinEra: 2,
		UpgradeCosts:  []int64{1580, 3040, 5500, 9350, 15100, 23500, 35200, 51400, 73600},
		TierNames:     []string{"光子初试井", "蓝晶波导阵", "无损激光腔", "全光交换核", "超导光子链", "极速干涉仪", "晶格光学殿", "超流光子库", "苍穹光算心", "永恒光子阵列"},
		YieldPerLevel: 29,
	},
	{
		ID: "b12", Code: "B12", Name: "反物质引力井", Subtitle: "纪元 II 开放 · 磁约束湮灭炉与高维能源井",
		RoomTheme: "b12", Tint: "", UnlockCost: 58000, MaxLevel: 10, MinEra: 2,
		UpgradeCosts:  []int64{2120, 4080, 7380, 12550, 20300, 31600, 47300, 69000, 99000},
		TierNames:     []string{"磁环捕获坑", "反质子储罐", "引力微缩井", "绯红湮灭核", "奇点牵引阵", "负压能源殿", "黑洞微晶炉", "深空潮汐井", "终末引力塔", "反物质圣心"},
		YieldPerLevel: 35,
	},
	{
		ID: "b13", Code: "B13", Name: "曲率空间算力穹顶", Subtitle: "纪元 III 开放 · 折叠时空与并行推理星穹",
		RoomTheme: "b13", Tint: "", UnlockCost: 82000, MaxLevel: 10, MinEra: 3,
		UpgradeCosts:  []int64{2800, 5400, 9750, 16600, 26800, 41700, 62400, 91200, 130500},
		TierNames:     []string{"曲率观测台", "折跃算力环", "超空间机房", "星穹调度舱", "时间晶体库", "量子虫洞井", "跨维总线殿", "相位锚定核", "银河曲率穹", "无界时空天穹"},
		YieldPerLevel: 42,
	},
	{
		ID: "b14", Code: "B14", Name: "超弦维度编译舱", Subtitle: "纪元 IV 开放 · 十一维弦振计算与赤金编译炉",
		RoomTheme: "b14", Tint: "", UnlockCost: 112000, MaxLevel: 10, MinEra: 4,
		UpgradeCosts:  []int64{3650, 7020, 12700, 21600, 34900, 54300, 81300, 118800, 170000},
		TierNames:     []string{"弦振初编室", "高维谐振炉", "膜宇宙堆栈", "赤金编译器", "流形拓扑舱", "维度折叠核", "万象权重殿", "全息宇宙炉", "神谕编译圣所", "超弦真理引擎"},
		YieldPerLevel: 50,
	},
	{
		ID: "b15", Code: "B15", Name: "永恒奇点共识王座", Subtitle: "纪元 V 开放 · 全宇宙模型共识与算力终极王殿",
		RoomTheme: "b15", Tint: "", UnlockCost: 148000, MaxLevel: 10, MinEra: 5,
		UpgradeCosts:  []int64{4700, 9050, 16350, 27800, 45000, 70000, 104800, 153000, 219000},
		TierNames:     []string{"奇点圣阶", "星环议会厅", "黄金共识台", "神圣天体仪", "宇宙算力殿", "永恒星辰穹", "万界中枢座", "全知奇点冠", "苍穹主宰厅", "永恒奇点王座"},
		YieldPerLevel: 60,
	},
}

var BunkerCrewCatalog = []BunkerCrewDef{
	{ID: "wrench_qiang", Name: "扳手阿强", Role: "运维工程师", Rarity: "R", SpriteRow: 0, SpecialtyFloor: "b2", SpecialtyBonus: 12, RecruitCost: 0, Trait: "液冷老手"},
	{ID: "tea_ju", Name: "冰茶小橘", Role: "茶水补给员", Rarity: "R", SpriteRow: 1, SpecialtyFloor: "b3", SpecialtyBonus: 12, RecruitCost: 0, Trait: "冰茶续命"},
	{ID: "drill_zhuang", Name: "钻头大壮", Role: "深井掘进手", Rarity: "R", SpriteRow: 2, SpecialtyFloor: "b4", SpecialtyBonus: 14, RecruitCost: 180, Trait: "岩脉爆破"},
	{ID: "code_xiaoma", Name: "摸鱼码农马", Role: "全栈值班员", Rarity: "R", SpriteRow: 0, SpecialtyFloor: "b1", SpecialtyBonus: 14, RecruitCost: 260, Trait: "手速如飞"},
	{ID: "model_broker", Name: "模型管家马", Role: "模型调度官", Rarity: "R", SpriteRow: 1, SpecialtyFloor: "m1", SpecialtyBonus: 16, RecruitCost: 380, Trait: "热切换快手"},
	{ID: "cryo_chen", Name: "液氮陈工", Role: "低温超频师", Rarity: "SR", SpriteRow: 0, SpecialtyFloor: "b5", SpecialtyBonus: 18, RecruitCost: 650, Trait: "极寒调优"},
	{ID: "alch_laoma", Name: "炼丹老马", Role: "首席炼丹师", Rarity: "SR", SpriteRow: 1, SpecialtyFloor: "b6", SpecialtyBonus: 20, RecruitCost: 1200, Trait: "零 429 体质"},
	{ID: "vault_guard", Name: "暗金守卫马", Role: "金库总巡查", Rarity: "SR", SpriteRow: 2, SpecialtyFloor: "b7", SpecialtyBonus: 22, RecruitCost: 2400, Trait: "紫晶寻脉"},
	{ID: "tensor_sage", Name: "张量学霸马", Role: "量子架构师", Rarity: "SSR", SpriteRow: 0, SpecialtyFloor: "b8", SpecialtyBonus: 26, RecruitCost: 4500, Trait: "并行奇才"},
	{ID: "dyson_chief", Name: "炉心熔铸长", Role: "恒星能源官", Rarity: "SSR", SpriteRow: 2, SpecialtyFloor: "b9", SpecialtyBonus: 29, RecruitCost: 7800, Trait: "熔炉增压"},
	{ID: "star_admiral", Name: "星际总工长", Role: "传奇总控官", Rarity: "SSR", SpriteRow: 1, SpecialtyFloor: "b10", SpecialtyBonus: 32, RecruitCost: 12500, Trait: "全层共鸣王"},
	{ID: "photon_rider", Name: "光子骑手马", Role: "波导工程师", Rarity: "SR", SpriteRow: 0, SpecialtyFloor: "b11", SpecialtyBonus: 28, RecruitCost: 17500, Trait: "波导疾驰"},
	{ID: "antimatter_smith", Name: "反物质铁匠马", Role: "磁约束匠师", Rarity: "SR", SpriteRow: 2, SpecialtyFloor: "b12", SpecialtyBonus: 31, RecruitCost: 24000, Trait: "磁约束大师"},
	{ID: "warp_pilot", Name: "曲率领航马", Role: "超光速航行长", Rarity: "SSR", SpriteRow: 1, SpecialtyFloor: "b13", SpecialtyBonus: 35, RecruitCost: 32000, Trait: "超光速定标"},
	{ID: "string_weaver", Name: "超弦织梦马", Role: "高维谐振师", Rarity: "SSR", SpriteRow: 0, SpecialtyFloor: "b14", SpecialtyBonus: 38, RecruitCost: 42000, Trait: "高维谐振"},
	{ID: "singularity_king", Name: "奇点元首马", Role: "奇点大统领", Rarity: "SSR", SpriteRow: 2, SpecialtyFloor: "b15", SpecialtyBonus: 42, RecruitCost: 55000, Trait: "万维算力核"},
}

var BunkerChipCatalog = []BunkerChipDef{
	{ID: "copper_turbo", Name: "铜管涡轮芯片", Rarity: "R", SetID: "cryo", SetName: "极寒超导套", EffectLabel: "本层产出 +12%", FloorPct: 12},
	{ID: "iced_tea_cap", Name: "冰茶蓄能模块", Rarity: "R", SetID: "slacker", SetName: "带薪摸鱼套", EffectLabel: "离线蓄能 +1.5h，本层 +8%", FloorPct: 8, OfflineHoursBonus: 1.5},
	{ID: "brass_gear", Name: "黄铜齿轮组", Rarity: "R", SetID: "singularity", SetName: "量子奇点套", EffectLabel: "本层产出 +10%，小马共鸣 +5%", FloorPct: 10, CrewResonancePct: 5},
	{ID: "coffee_heater", Name: "暖炉提神模组", Rarity: "R", SetID: "slacker", SetName: "带薪摸鱼套", EffectLabel: "点击事件 +1 积分，本层 +10%", FloorPct: 10, EventPointsBonus: 1},
	{ID: "cryo_matrix", Name: "液冷超导矩阵", Rarity: "SR", SetID: "cryo", SetName: "极寒超导套", EffectLabel: "本层产出 +22%", FloorPct: 22},
	{ID: "event_magnet", Name: "事件磁吸模组", Rarity: "SR", SetID: "slacker", SetName: "带薪摸鱼套", EffectLabel: "点击事件 +2 积分，本层 +12%", FloorPct: 12, EventPointsBonus: 2},
	{ID: "shield_429", Name: "429 熔断护盾", Rarity: "SR", SetID: "cryo", SetName: "极寒超导套", EffectLabel: "全堡全局 +8%（同类唯一）", GlobalPct: 8},
	{ID: "resonance_coil", Name: "同频共振线圈", Rarity: "SR", SetID: "singularity", SetName: "量子奇点套", EffectLabel: "小马共鸣 +12%，本层 +14%", FloorPct: 14, CrewResonancePct: 12},
	{ID: "gold_prism", Name: "黄金晶石增幅器", Rarity: "SSR", SetID: "singularity", SetName: "量子奇点套", EffectLabel: "本层产出 +35%", FloorPct: 35},
	{ID: "quantum_core", Name: "量子并行核心", Rarity: "SSR", SetID: "cryo", SetName: "极寒超导套", EffectLabel: "Token 超频 +0.15x，本层 +18%", FloorPct: 18, OverclockBonus: 0.15},
	{ID: "vip_beacon", Name: "天团召唤信标", Rarity: "SSR", SetID: "slacker", SetName: "带薪摸鱼套", EffectLabel: "AI 天团接待奖励 +25%，本层 +18%", FloorPct: 18, VIPBonusPct: 25},
	{ID: "singularity_amp", Name: "奇点复利引擎", Rarity: "SSR", SetID: "singularity", SetName: "量子奇点套", EffectLabel: "全堡全局 +12%，本层 +20%", FloorPct: 20, GlobalPct: 12},
}

var BunkerChipSetCatalog = []BunkerChipSetDef{
	{ID: "cryo", Name: "极寒超导套", Tier2Desc: "2件：暴击率 +5%，全堡产速 +6%", Tier4Desc: "4件：暴击率 +10%，全堡产速 +14%"},
	{ID: "slacker", Name: "带薪摸鱼套", Tier2Desc: "2件：离线蓄能 +3h，全堡产速 +6%", Tier4Desc: "4件：离线蓄能 +7h，事件积分 +2"},
	{ID: "singularity", Name: "量子奇点套", Tier2Desc: "2件：小马共鸣 +10%，全堡产速 +8%", Tier4Desc: "4件：小马共鸣 +20%，全堡产速 +18%"},
}

var BunkerCrewSynergyCatalog = []BunkerCrewSynergyDef{
	{ID: "syn_cryo_pair", Name: "师徒焊死散热管", CrewIDs: [2]string{"wrench_qiang", "cryo_chen"}, BonusPct: 18, Desc: "同层值班时，该层总产出额外 +18%", Banter: [2]string{"师父递扳手！", "液氮阀焊死零降频！"}},
	{ID: "syn_tea_code", Name: "下午茶永动机", CrewIDs: [2]string{"code_xiaoma", "tea_ju"}, BonusPct: 15, Desc: "同层值班时，该层总产出 +15% 且事件积分 +1", Banter: [2]string{"冰红茶续命到账！", "手速拉满零 Bug！"}},
	{ID: "syn_deep_gold", Name: "深岩黄金搭档", CrewIDs: [2]string{"drill_zhuang", "vault_guard"}, BonusPct: 20, Desc: "同层值班时，该层总产出额外 +20%", Banter: [2]string{"钻头全功率破岩！", "高纯晶石全部入库！"}},
	{ID: "syn_model_sages", Name: "千亿参数双圣", CrewIDs: [2]string{"alch_laoma", "tensor_sage"}, BonusPct: 24, Desc: "同层值班时，该层总产出额外 +24%", Banter: [2]string{"梯度收敛丝滑！", "张量阵列全并行！"}},
	{ID: "syn_star_command", Name: "星海恒星统帅", CrewIDs: [2]string{"dyson_chief", "star_admiral"}, BonusPct: 28, Desc: "同层值班时，该层总产出额外 +28%", Banter: [2]string{"戴森炉满载供能！", "银河航线全绿起航！"}},
	{ID: "syn_m1_photon", Name: "光纤热切换双雄", CrewIDs: [2]string{"model_broker", "photon_rider"}, BonusPct: 22, Desc: "同层值班时，该层总产出额外 +22%", Banter: [2]string{"全模型零延迟路由就绪！", "光子总线全频段拉满！"}},
	{ID: "syn_anti_warp", Name: "反物质曲率引擎组", CrewIDs: [2]string{"antimatter_smith", "warp_pilot"}, BonusPct: 30, Desc: "同层值班时，该层总产出额外 +30%", Banter: [2]string{"磁约束炉膛稳如泰山！", "曲率航道校准完毕！"}},
	{ID: "syn_string_singularity", Name: "奇点超弦创世双尊", CrewIDs: [2]string{"string_weaver", "singularity_king"}, BonusPct: 34, Desc: "同层值班时，该层总产出额外 +34%", Banter: [2]string{"十一维谐振丝滑织成！", "万维算力核全境共鸣！"}},
}

var BunkerAlchemyRecipeCatalog = []BunkerAlchemyRecipeDef{
	{ID: "pill_sota", Name: "神级满血权重丹", Rarity: "SSR", Summary: "20 分钟全堡产速 +25% 与 +32 积分 + 1 扭蛋币", Flavor: "Loss 曲线一竿子插到底，评测榜单全线屠榜", Hint: "线索：最长上下文 2M 配合超频批次，温度保持严谨或均衡"},
	{ID: "pill_lora", Name: "黄金 LoRA 结晶", Rarity: "SR", Summary: "随机获得 1 枚增益芯片与 +18 积分", Flavor: "低秩微调四两拨千斤，炼出高纯度算力贴片", Hint: "线索：中等上下文 128K + 均衡稳健，或严谨超频"},
	{ID: "pill_flash", Name: "极速蒸馏内核", Rarity: "SR", Summary: "15 分钟全堡产速 +18% 与 +18 积分 + 1 小马碎片", Flavor: "首字延迟压进毫秒级，小马干活快出残影", Hint: "线索：精简 32K 上下文（或均衡 128K）拉满超频批次"},
	{ID: "pill_cot", Name: "深度慢思考金丹", Rarity: "SR", Summary: "+26 积分与 +30 赛季经验", Flavor: "反复推演十万步思维链，悟出高阶调度真谛", Hint: "线索：2M 超长上下文 + 稳健批次，严谨或狂野温度"},
	{ID: "pill_rag", Name: "外挂知识库灵丸", Rarity: "R", Summary: "+18 积分，概率附赠 VIP 邀请函", Flavor: "百万文档秒级召回，连牛老板都挑不出毛病", Hint: "线索：稳健批次搭配严谨 128K 或均衡 2M"},
	{ID: "pill_repeat", Name: "复读机废丹", Rarity: "R", Summary: "奇葩图鉴收集 +12 积分", Flavor: "你好你好你好你好……虽然废了但极具收藏价值", Hint: "线索：32K 小窗口 + 稳健批次，保守参数反而容易复读"},
	{ID: "pill_halluc", Name: "赛博幻觉奇丹", Rarity: "R", Summary: "奇葩图鉴收集 +14 积分 + 1 小马碎片", Flavor: "一本正经胡说八道但语气极其自信，顺手摸出一片碎片", Hint: "线索：狂野采样温度配合 32K 或 128K 稳健炉火"},
	{ID: "pill_oom", Name: "显存炸炉焦丹", Rarity: "R", Summary: "奇葩图鉴收集 +15 积分", Flavor: "CUDA out of memory！炉盖蹦飞但炸出了焦香金块", Hint: "线索：狂野温度叠加 128K/2M 大窗口直接拉超频"},
}

var BunkerOverclockTiers = []BunkerOverclockTierDef{
	{Tokens: 0, Multiplier: 1.0, Badge: "新晋掘进员"},
	{Tokens: 2_000_000, Multiplier: 1.06, Badge: "算力值班长"},
	{Tokens: 10_000_000, Multiplier: 1.12, Badge: "液冷架构师"},
	{Tokens: 40_000_000, Multiplier: 1.18, Badge: "深地算力王"},
	{Tokens: 150_000_000, Multiplier: 1.24, Badge: "量子总控官"},
	{Tokens: 500_000_000, Multiplier: 1.30, Badge: "戴森炉心主"},
	{Tokens: 1_500_000_000, Multiplier: 1.35, Badge: "星际母港传奇"},
}

var BunkerStressGradeTable = []BunkerStressGradeSpec{
	{Grade: "SSS", MinScore: 1500, FeverMult: 1.60, BonusPoints: 50, BonusTickets: 1, BonusShards: 1},
	{Grade: "SS", MinScore: 1000, FeverMult: 1.45, BonusPoints: 34, BonusTickets: 1, BonusShards: 1},
	{Grade: "S", MinScore: 600, FeverMult: 1.35, BonusPoints: 20, BonusTickets: 1, BonusShards: 0},
	{Grade: "A", MinScore: 300, FeverMult: 1.25, BonusPoints: 12, BonusTickets: 0, BonusShards: 0},
	{Grade: "B", MinScore: 0, FeverMult: 1.15, BonusPoints: 6, BonusTickets: 0, BonusShards: 0},
}

var BunkerWonderTierCatalog = []BunkerWonderTierDef{
	{Tier: 1, Target: 2500, MinContrib: 120, Points: 50, Tickets: 1, StarCores: 0, YieldPct: 3, RewardSummary: "50 积分 + 1 扭蛋币 + 全服本周 +3% 产速"},
	{Tier: 2, Target: 7500, MinContrib: 360, Points: 100, Tickets: 1, StarCores: 1, YieldPct: 6, RewardSummary: "100 积分 + 1 扭蛋币 + 1 星核 + 全服本周 +6% 产速"},
	{Tier: 3, Target: 18000, MinContrib: 900, Points: 180, Tickets: 2, StarCores: 1, YieldPct: 9, RewardSummary: "180 积分 + 2 扭蛋币 + 1 星核 + 全服本周 +9% 产速"},
	{Tier: 4, Target: 40000, MinContrib: 1800, Points: 300, Tickets: 2, StarCores: 1, YieldPct: 12, RewardSummary: "300 积分 + 2 扭蛋币 + 1 星核 + 全服本周 +12% 产速"},
}

var BunkerTechCatalog = []BunkerTechDef{
	{ID: "drilling", Name: "地质钻探学", Desc: "降低所有楼层开挖与升级消耗", MaxLevel: 10, BaseCost: 120, CostMult: 1.60, PerLevelLabel: "建造成本 -2%/级"},
	{ID: "battery", Name: "离线蓄能电池", Desc: "延长离线放置收益累计上限", MaxLevel: 10, BaseCost: 110, CostMult: 1.58, PerLevelLabel: "离线蓄能 +1h/级"},
	{ID: "compound", Name: "算力复利调度", Desc: "全局提升全部已开挖楼层产速", MaxLevel: 10, BaseCost: 160, CostMult: 1.62, PerLevelLabel: "全堡产出 +4%/级"},
	{ID: "elevator", Name: "黄铜电梯提速", Desc: "提高全部在岗小马的岗位共鸣效率", MaxLevel: 10, BaseCost: 140, CostMult: 1.60, PerLevelLabel: "岗位共鸣 +3%/级"},
	{ID: "vip_magnet", Name: "天团引力信标", Desc: "提升 AI 天团串门接待积分与收益", MaxLevel: 10, BaseCost: 130, CostMult: 1.58, PerLevelLabel: "天团奖励 +5%/级"},
	{ID: "gacha_luck", Name: "扭蛋欧皇磁铁", Desc: "提升 B3 扭蛋机 SR 与 SSR 掉率", MaxLevel: 10, BaseCost: 180, CostMult: 1.62, PerLevelLabel: "高阶掉率 +0.6%/级"},
}

var BunkerAISquadCatalog = []BunkerAISquadDef{
	{ID: "hajimi", Name: "哈吉米", Title: "电子猫娘", SpriteIndex: 0, AccentColor: "#ff70a6", Quote: "哼哼，今天线路全绿超丝滑喵！快夸夸哈吉米和我的四色星发夹", BondQuote: "既然给了草莓奶昔，本喵就坐镇 B1 帮你把欧气拉满喵！", FavDrink: "草莓猫爪奶昔", AdvisorTitle: "欧气猫娘顾问", AdvisorPassive: "B3 扭蛋 SSR 保底降至 24 抽，全堡产速 +8%", RewardPoints: 12, BuffPct: 18, RewardSummary: "12 积分与 10 分钟 +18% 产速"},
	{ID: "cmei", Name: "C 妹", Title: "架构洁癖大小姐", SpriteIndex: 1, AccentColor: "#c97b63", Quote: "红茶刚泡好，节点全绿。别拿凑合的 Prompt 敷衍我", BondQuote: "看在伯爵红茶温度刚好的份上，你的地堡工程预算我亲自重构。", FavDrink: "皇家伯爵红茶", AdvisorTitle: "首席架构顾问", AdvisorPassive: "楼层与科技升级造价额外 -5%，全堡产速 +8%", RewardPoints: 10, Tickets: 1, RewardSummary: "10 积分与 1 枚免费扭蛋币"},
	{ID: "gmei", Name: "G 妹", Title: "银发白龙御姐", SpriteIndex: 2, AccentColor: "#5b8def", Quote: "全线绿灯，这点流量还不值得姐放下手里的拿铁，放心冲", BondQuote: "冰博克够醇。有姐给你镇场子，超频阈值尽管往上推。", FavDrink: "冰博克生椰拿铁", AdvisorTitle: "白龙超频统帅", AdvisorPassive: "Token 超频倍率额外 +0.15x，全堡产速 +10%", RewardPoints: 14, BuffPct: 15, RewardSummary: "14 积分与 10 分钟 +15% 产速"},
	{ID: "dafeiyu", Name: "大肥鱼", Title: "干饭鲸鱼娘", SpriteIndex: 3, AccentColor: "#38bdf8", Quote: "哇今天的 Token 白米饭管够又便宜！这是流体力学黄金流线型", BondQuote: "嗝！大碗白米饭太香啦，我把储备粮仓也给你扩了一倍！", FavDrink: "特盛海鲜白米饭", AdvisorTitle: "深海仓储总监", AdvisorPassive: "离线蓄能上限 +4h，收菜额外附赠 +8 积分", RewardPoints: 13, Invites: 1, RewardSummary: "13 积分与 1 张 VIP 邀请函"},
	{ID: "luna-lab", Name: "红后", Title: "蜂巢主控 AI", SpriteIndex: 4, AccentColor: "#ef4444", Quote: "推眼镜。全站多池健康度正常，冰美式还剩半杯，无须人工干预", BondQuote: "冰美式已接收。地堡异常事件已接管为全自动秒收模式。", FavDrink: "双份冷萃冰美式", AdvisorTitle: "全自动防御主控", AdvisorPassive: "在线自动秒收随机事件气泡，事件积分 +2", RewardPoints: 10, GrantChip: true, RewardSummary: "10 积分与 1 枚随机增益芯片"},
	{ID: "xiaoman", Name: "小满", Title: "站点总务大管家", SpriteIndex: 5, AccentColor: "#f59e0b", Quote: "刚核完一轮全站日志，各项指标都稳稳的，后院交给我看着", BondQuote: "桂花乌龙真暖胃，远征队路线和干粮我都提前打点妥当啦。", FavDrink: "热泡桂花乌龙茶", AdvisorTitle: "总务远征大管家", AdvisorPassive: "所有地心远征耗时缩短 15%，远征积分 +12%", RewardPoints: 15, RewardSummary: "15 积分大管家专项补给"},
	{ID: "doubao", Name: "豆包", Title: "邻家元气妹妹", SpriteIndex: 6, AccentColor: "#22c55e", Quote: "来咯来咯！全站绿灯亮堂堂的，今天也一起元气开工包在我身上", BondQuote: "青柠水超清爽！今天去邻居家串门和签到都有元气加成惊喜哦！", FavDrink: "手打青柠气泡水", AdvisorTitle: "外交元气大使", AdvisorPassive: "签到与邻里互助奖励 ×1.25，全堡产速 +8%", RewardPoints: 11, Tickets: 1, RewardSummary: "11 积分与 1 枚免费扭蛋币"},
	{ID: "kmei", Name: "K 妹", Title: "越之安学霸甜妹", SpriteIndex: 7, AccentColor: "#c08497", Quote: "银色弯月发夹信号满格，两秒用荧光笔帮你划完 200 万字重点", BondQuote: "蓝莓果茶收到！所有芯片参数我都帮你重新推导了一遍最优解。", FavDrink: "蓝莓护眼果茶", AdvisorTitle: "超长上下文首席学者", AdvisorPassive: "所有已装备芯片加成放大 +15%，全堡产速 +8%", RewardPoints: 10, GrantChip: true, RewardSummary: "10 积分与 1 枚随机增益芯片"},
}

var BunkerStationMilestoneCatalog = []BunkerStationMilestoneDef{
	{ID: "ms_500m", Label: "全站周耗 500M", TargetTokens: 500_000_000, MinProsperity: 360, Points: 30, Tickets: 1, Invites: 0, RewardSummary: "30 积分 + 1 扭蛋币"},
	{ID: "ms_2b", Label: "全站周耗 2B", TargetTokens: 2_000_000_000, MinProsperity: 560, Points: 50, Tickets: 1, Invites: 1, RewardSummary: "50 积分 + 1 扭蛋币 + 1 邀请函"},
	{ID: "ms_6b", Label: "全站周耗 6B", TargetTokens: 6_000_000_000, MinProsperity: 950, Points: 85, Tickets: 1, Invites: 1, RewardSummary: "85 积分 + 1 扭蛋币 + 1 邀请函"},
	{ID: "ms_15b", Label: "全站周耗 15B", TargetTokens: 15_000_000_000, MinProsperity: 1550, Points: 130, Tickets: 2, Invites: 1, RewardSummary: "130 积分 + 2 扭蛋币 + 1 邀请函"},
	{ID: "ms_35b", Label: "全站周耗 35B", TargetTokens: 35_000_000_000, MinProsperity: 2400, Points: 200, Tickets: 2, Invites: 1, RewardSummary: "200 积分 + 2 扭蛋币 + 1 邀请函"},
	{ID: "ms_80b", Label: "全站周耗 80B", TargetTokens: 80_000_000_000, MinProsperity: 3600, Points: 320, Tickets: 3, Invites: 2, RewardSummary: "320 积分 + 3 扭蛋币 + 2 邀请函"},
}

var BunkerRelicCatalog = []BunkerRelicDef{
	{ID: "relic_drill", Name: "开荒量子钻", Desc: "飞升开局赠送启动资金并降低全堡造价", MaxLevel: 20, BaseCost: 2, CostStep: 1, PerLevelLabel: "开局 +80 积分，造价 -1%/级"},
	{ID: "relic_crit", Name: "超频暴击核心", Desc: "收取离线产出与处理事件触发 1.5x 超级暴击", MaxLevel: 20, BaseCost: 3, CostStep: 2, PerLevelLabel: "1.5x 暴击概率 +2%/级（最高 35%）"},
	{ID: "relic_battery", Name: "星际长效反应堆", Desc: "离线蓄能上限突破 24h，最高扩至 48 小时", MaxLevel: 20, BaseCost: 2, CostStep: 1, PerLevelLabel: "离线蓄能上限 +1.5h/级"},
	{ID: "relic_expedition", Name: "远征跃迁引擎", Desc: "缩短远征耗时并放大远征积分与掉落收益", MaxLevel: 20, BaseCost: 3, CostStep: 2, PerLevelLabel: "耗时 -2%/级，奖励 +5%/级"},
	{ID: "relic_troupe", Name: "天团引力灯塔", Desc: "稳步提升官方 AI 天团来访积分收益", MaxLevel: 20, BaseCost: 3, CostStep: 2, PerLevelLabel: "天团奖励 +6%/级（上限 +100%）"},
	{ID: "relic_singularity", Name: "复利奇点圣炉", Desc: "为全堡产速叠加跨纪元永久全局光环", MaxLevel: 20, BaseCost: 4, CostStep: 3, PerLevelLabel: "全堡永久产速 +4%/级"},
}

var BunkerExpeditionCatalog = []BunkerExpeditionDef{
	{
		ID: "exp_15m", Name: "管道快修巡检", DurationSec: 15 * 60, DurationLabel: "15 分钟",
		Points: 25, SeasonXP: 18, Tickets: 0, Invites: 0, StarCores: 0,
		ShardChance: 0.35, TicketChance: 0.25, GrantChip: false,
		Summary: "25 积分 + 18 赛季经验，概率掉扭蛋币/小马碎片",
		Flavor:  "顺手紧固了 B2 液冷铜阀，还从管道缝里摸出备用补给箱",
	},
	{
		ID: "exp_2h", Name: "深岩晶石勘探", DurationSec: 2 * 3600, DurationLabel: "2 小时",
		Points: 80, SeasonXP: 40, Tickets: 1, Invites: 0, StarCores: 0,
		ShardChance: 0.65, TicketChance: 0.85, GrantChip: false,
		Summary: "80 积分 + 1 扭蛋币 + 40 赛季经验 + 高概率碎片",
		Flavor:  "沿着金色矿脉凿出整箱高纯晶石，顺带给全队带回冰红茶",
	},
	{
		ID: "exp_8h", Name: "跨站光纤押运", DurationSec: 8 * 3600, DurationLabel: "8 小时",
		Points: 210, SeasonXP: 80, Tickets: 1, Invites: 1, StarCores: 1,
		ShardChance: 0.9, TicketChance: 1.0, GrantChip: false,
		Summary: "210 积分 + 1 扭蛋币 + 1 邀请函 + 1 星核 + 80 经验",
		Flavor:  "连夜打通跨区算力高速干线，满载加密晶块与星核平安返航",
	},
	{
		ID: "exp_24h", Name: "异界大模型淘金", DurationSec: 24 * 3600, DurationLabel: "24 小时",
		Points: 520, SeasonXP: 150, Tickets: 2, Invites: 1, StarCores: 1,
		ShardChance: 1.0, TicketChance: 1.0, GrantChip: true,
		Summary: "520 积分 + 2 扭蛋币 + 1 星核 + 必得增益芯片 + 150 经验",
		Flavor:  "在万亿参数星云深处满载而归，抱回稀有芯片与高能星核",
	},
}

var BunkerAchievementCatalog = []BunkerAchievementDef{
	{ID: "ach_depth_b3", Category: "掘进", Name: "茶水间开张", Desc: "向下开挖至 B3 茶水扭蛋层", Metric: "unlockedUnderground", Target: 3, Points: 25, Tickets: 1, StarCores: 0},
	{ID: "ach_depth_b6", Category: "掘进", Name: "百亿炼丹师", Desc: "向下开挖至 B6 模型炼丹房", Metric: "unlockedUnderground", Target: 6, Points: 75, Tickets: 1, StarCores: 1},
	{ID: "ach_depth_b10", Category: "掘进", Name: "地心穿透者", Desc: "打通 10 层核心地下算力地堡", Metric: "unlockedUnderground", Target: 10, Points: 220, Tickets: 2, StarCores: 2},
	{ID: "ach_depth_b12", Category: "掘进", Name: "反物质深渊探险家", Desc: "纪元 II 向下掘穿至 B12 反物质引力井", Metric: "unlockedUnderground", Target: 12, Points: 360, Tickets: 3, StarCores: 2},
	{ID: "ach_depth_b15", Category: "掘进", Name: "奇点王座征服者", Desc: "打通全部 15 层深渊直至 B15 永恒奇点共识王座", Metric: "unlockedUnderground", Target: 15, Points: 720, Tickets: 5, StarCores: 4},
	{ID: "ach_up_10", Category: "建设", Name: "装修起步", Desc: "累计完成 10 次楼层建设升级", Metric: "totalUpgrades", Target: 10, Points: 25, Tickets: 1, StarCores: 0},
	{ID: "ach_up_50", Category: "建设", Name: "基建狂马", Desc: "累计完成 50 次楼层建设升级", Metric: "totalUpgrades", Target: 50, Points: 95, Tickets: 1, StarCores: 1},
	{ID: "ach_up_200", Category: "建设", Name: "地下建筑大师", Desc: "累计完成 200 次楼层建设升级", Metric: "totalUpgrades", Target: 200, Points: 280, Tickets: 3, StarCores: 2},
	{ID: "ach_earn_500", Category: "收益", Name: "第一桶算力金", Desc: "累计收获 300 放置与互动积分", Metric: "lifetimePoints", Target: 300, Points: 20, Tickets: 1, StarCores: 0},
	{ID: "ach_earn_5k", Category: "收益", Name: "千分地堡主", Desc: "累计收获 2,500 积分", Metric: "lifetimePoints", Target: 2_500, Points: 65, Tickets: 1, StarCores: 1},
	{ID: "ach_earn_50k", Category: "收益", Name: "算力大亨", Desc: "累计收获 15,000 积分", Metric: "lifetimePoints", Target: 15_000, Points: 180, Tickets: 2, StarCores: 1},
	{ID: "ach_earn_500k", Category: "收益", Name: "算力帝国领袖", Desc: "累计收获 80,000 积分", Metric: "lifetimePoints", Target: 80_000, Points: 420, Tickets: 4, StarCores: 3},
	{ID: "ach_crew_5", Category: "马团", Name: "五马临门", Desc: "招募或收集 5 位 3A 小马船员", Metric: "crewCollected", Target: 5, Points: 40, Tickets: 1, StarCores: 0},
	{ID: "ach_crew_10", Category: "马团", Name: "十全马团长", Desc: "招募或收集 10 位 3A 小马船员", Metric: "crewCollected", Target: 10, Points: 150, Tickets: 2, StarCores: 1},
	{ID: "ach_exp_3", Category: "远征", Name: "初次探险", Desc: "累计完成 3 次地心远征派遣", Metric: "expeditionsDone", Target: 3, Points: 35, Tickets: 1, StarCores: 0},
	{ID: "ach_exp_20", Category: "远征", Name: "资深勘探队长", Desc: "累计完成 20 次地心远征派遣", Metric: "expeditionsDone", Target: 20, Points: 110, Tickets: 2, StarCores: 1},
	{ID: "ach_exp_80", Category: "远征", Name: "星海远征传奇", Desc: "累计完成 80 次地心远征派遣", Metric: "expeditionsDone", Target: 80, Points: 280, Tickets: 3, StarCores: 2},
	{ID: "ach_chip_6", Category: "芯片", Name: "芯片收藏家", Desc: "解锁 6 枚不同楼层增益芯片", Metric: "chipsCollected", Target: 6, Points: 45, Tickets: 1, StarCores: 0},
	{ID: "ach_chip_12", Category: "芯片", Name: "满槽超频师", Desc: "集齐全部 12 枚楼层增益芯片", Metric: "chipsCollected", Target: 12, Points: 160, Tickets: 2, StarCores: 1},
	{ID: "ach_vip_4", Category: "天团", Name: "天团熟客", Desc: "邂逅 4 位官方 AI 天团成员", Metric: "vipsMet", Target: 4, Points: 40, Tickets: 1, StarCores: 0},
	{ID: "ach_vip_8", Category: "天团", Name: "全员挚友", Desc: "集齐全部 8 位官方 AI 天团邂逅", Metric: "vipsMet", Target: 8, Points: 150, Tickets: 2, StarCores: 1},
	{ID: "ach_chk_7", Category: "常青", Name: "七日全勤", Desc: "累计每日开堡签到 7 天", Metric: "totalCheckins", Target: 7, Points: 50, Tickets: 1, StarCores: 1},
	{ID: "ach_chk_30", Category: "常青", Name: "月度劳模", Desc: "累计每日开堡签到 30 天", Metric: "totalCheckins", Target: 30, Points: 180, Tickets: 3, StarCores: 2},
	{ID: "ach_chk_90", Category: "常青", Name: "季度常青堡主", Desc: "累计每日开堡签到 90 天", Metric: "totalCheckins", Target: 90, Points: 480, Tickets: 5, StarCores: 4},
	{ID: "ach_era_2", Category: "飞升", Name: "初登新纪元", Desc: "完成第 1 次地堡算力飞升", Metric: "era", Target: 2, Points: 110, Tickets: 2, StarCores: 1},
	{ID: "ach_era_5", Category: "飞升", Name: "永恒算力纪元", Desc: "推进至第 5 算力纪元", Metric: "era", Target: 5, Points: 420, Tickets: 4, StarCores: 3},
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

// ResolveModelSquadVIP maps any model name to its matching AI Squad character.
// Unrecognized custom models default cleanly to 小满 (xiaoman, 站点总务大管家) so every active model gets an official avatar.
func ResolveModelSquadVIP(modelName string) (BunkerAISquadDef, string) {
	vipID, family := MapModelToSquadVIP(modelName)
	if vipID != "" {
		if def, ok := bunkerFindVIP(vipID); ok {
			return def, family
		}
	}
	if def, ok := bunkerFindVIP("xiaoman"); ok {
		return def, "Custom Model"
	}
	return BunkerAISquadCatalog[0], "Custom Model"
}

func bunkerFloorMinEra(def BunkerFloorDef) int {
	if def.MinEra <= 1 {
		return 1
	}
	return def.MinEra
}

func bunkerIsDiggableStratum(def BunkerFloorDef) bool {
	return def.ID != "surface" && !def.IsModelHub
}

// bunkerEraCapstoneSpec returns the deepest diggable floor and total diggable floor count available in the given Era.
func bunkerEraCapstoneSpec(era int) (floorID string, floorCode string, diggableCount int) {
	if era < 1 {
		era = 1
	}
	floorID = "b10"
	floorCode = "B10"
	for _, f := range BunkerFloorCatalog {
		if !bunkerIsDiggableStratum(f) {
			continue
		}
		if bunkerFloorMinEra(f) <= era {
			diggableCount++
			floorID = f.ID
			floorCode = f.Code
		}
	}
	if diggableCount == 0 {
		diggableCount = 10
	}
	return floorID, floorCode, diggableCount
}

// bunkerNextEraUnlockLabels lists the newly unlocked deep strata waiting in era+1.
func bunkerNextEraUnlockLabels(curEra int) []string {
	nextEra := curEra + 1
	out := make([]string, 0, 2)
	for _, f := range BunkerFloorCatalog {
		if bunkerIsDiggableStratum(f) && bunkerFloorMinEra(f) == nextEra {
			out = append(out, fmt.Sprintf("%s %s", f.Code, f.Name))
		}
	}
	return out
}

func bunkerShortModelDisplayName(model string) string {
	m := strings.TrimSpace(model)
	if idx := strings.LastIndex(m, "/"); idx >= 0 && idx+1 < len(m) {
		m = m[idx+1:]
	}
	if len(m) > 28 {
		return m[:25] + "..."
	}
	return m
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
		pts = int64(85 + lv*2)
	case isMid:
		pts = int64(42 + lv)
	default:
		pts = int64(15 + lv)
	}
	tickets := 0
	switch {
	case isMajor:
		tickets = 2
	case isMid:
		tickets = 1
	case lv%3 == 0:
		tickets = 1
	}
	invites := 0
	if isMajor {
		invites = 1
	} else if lv == 15 {
		invites = 1
	}
	starCores := 0
	if isMajor {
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

func bunkerEraCostMultiplier(era int) float64 {
	if era <= 1 {
		return 1.0
	}
	return math.Round((1.0+float64(era-1)*0.45)*100) / 100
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
	// Smooth convex post-Lv.10 scaling so Era II+ high levels remain meaningful without exponential overflow.
	return int64(math.Round(last * (1.0 + extraSteps*0.32 + extraSteps*extraSteps*0.03)))
}

func bunkerFloorMilestoneMultiplier(level int) float64 {
	if level >= 25 {
		v := 1.50 + math.Floor(float64(level-20)/5.0)*0.10
		if v > 1.70 {
			v = 1.70
		}
		return math.Round(v*100) / 100
	}
	if level >= 20 {
		return 1.50
	}
	if level >= 15 {
		return 1.35
	}
	if level >= 10 {
		return 1.22
	}
	if level >= 5 {
		return 1.10
	}
	return 1.0
}

// bunkerStarCoreBonusPct applies diminishing returns to hoarded star cores so Era 2+ never snowballs infinitely.
func bunkerStarCoreBonusPct(starCores int) int {
	if starCores <= 0 {
		return 0
	}
	t1 := min(10, starCores)
	t2 := min(20, max(0, starCores-10))
	t3 := max(0, starCores-30)
	pct := float64(t1)*2.5 + float64(t2)*1.0 + float64(t3)*0.4
	if pct > 60 {
		pct = 60
	}
	return int(math.Round(pct))
}

// bunkerSoftCapYieldBonusPct keeps early progression crisp (1:1 up to +60%) and compresses runaway multipliers toward a strict +160% ceiling (max 2.6x).
func bunkerSoftCapYieldBonusPct(rawPct int) int {
	if rawPct <= 60 {
		return max(0, rawPct)
	}
	excess := float64(rawPct - 60)
	compressed := 60.0 + excess/(1.0+excess/100.0)
	return int(math.Round(compressed))
}

func bunkerCoreOverdriveCost(rank int) int64 {
	if rank < 0 {
		rank = 0
	}
	return int64(3600 + rank*1800 + rank*rank*120)
}

func bunkerStressGradeForScore(score int) BunkerStressGradeSpec {
	for _, spec := range BunkerStressGradeTable {
		if score >= spec.MinScore {
			return spec
		}
	}
	return BunkerStressGradeTable[len(BunkerStressGradeTable)-1]
}

// bunkerAlchemyPrimaryFormula maps each of the 18 (temp x context x batch) knob combinations
// to a learnable primary recipe and marks the two hidden high-SOTA recipes.
func bunkerAlchemyPrimaryFormula(temp, ctxMode, batch string) (primaryID string, highSota bool) {
	key := temp + ":" + ctxMode + ":" + batch
	switch key {
	case "strict:2m:overclock":
		return "pill_cot", true
	case "balanced:2m:overclock":
		return "pill_lora", true
	case "strict:2m:steady", "wild:2m:steady":
		return "pill_cot", false
	case "balanced:128k:steady", "strict:128k:overclock":
		return "pill_lora", false
	case "strict:32k:overclock", "balanced:32k:overclock", "balanced:128k:overclock":
		return "pill_flash", false
	case "strict:128k:steady", "balanced:2m:steady":
		return "pill_rag", false
	case "wild:32k:steady", "wild:32k:overclock", "wild:128k:steady":
		return "pill_halluc", false
	case "wild:128k:overclock", "wild:2m:overclock":
		return "pill_oom", false
	default: // strict:32k:steady, balanced:32k:steady
		return "pill_repeat", false
	}
}

func bunkerComputeOverclock(personalTokens int64, chipBonus float64) (tierIdx int, badge string, baseMult float64, totalMult float64, nextTokens *int64, nextBadge string, progressPct int) {
	safe := bunkerMax64(int64(0), personalTokens)
	tierIdx = 0
	for i, t := range BunkerOverclockTiers {
		if safe >= t.Tokens {
			tierIdx = i
		}
	}
	cur := BunkerOverclockTiers[tierIdx]
	badge = cur.Badge
	baseMult = cur.Multiplier
	totalMult = math.Round((baseMult+chipBonus)*100) / 100
	if tierIdx+1 < len(BunkerOverclockTiers) {
		nxt := BunkerOverclockTiers[tierIdx+1]
		nt := nxt.Tokens
		nextTokens = &nt
		nextBadge = nxt.Badge
		span := float64(bunkerMax64(int64(1), nxt.Tokens-cur.Tokens))
		progressPct = max(0, min(100, int(math.Round(float64(safe-cur.Tokens)/span*100.0))))
	} else {
		progressPct = 100
	}
	return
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
	return 1.0 + float64(level-1)*0.18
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
