/**
 * Frontend mirror of the backend settlement catalog
 * (backend/internal/service/game_bunker_catalog.go, economy v2 anti-inflation).
 * The backend is authoritative: prices/rewards shown or simulated locally must
 * match what the server charges/grants. `npm run check:economy` parses both
 * catalogs and fails CI on drift — change economy numbers on BOTH sides in the
 * same commit, then run that check.
 */
import type {
  AiVipDef,
  ChipDef,
  CrewDef,
  FloorId,
  FloorMilestoneInfo,
  OverclockState,
  RelicDef,
  RoomThemeKey,
  StationMilestoneState,
  TechDef,
} from "./types";

export const ECONOMY_VERSION = 4;
export const FREE_FINISH_THRESHOLD_SEC = 300;
export const TOKEN_SPEEDUP_PER_100K_SEC = 300;
export const TOKEN_SPEEDUP_DAILY_CAP_SEC = 10800;
export const TOKEN_SPEEDUP_POOL_CAP_SEC = 36000;
export const TICKET_EXCHANGE_DAILY_CAP = 2;
export const TICKET_EXCHANGE_COSTS = [150, 300];
export const CREW_MAX_STARS = 6;
export const CREW_SYNTH_SHARDS_R = 15;
export const CREW_SYNTH_SHARDS_SR = 30;
export const CREW_SYNTH_SHARDS_SSR = 60;
export const STAR_PROMO_BADGES = [0, 0, 2, 5, 10, 18];
export const STAR_XENO_GENES = [0, 0, 0, 0, 60, 160];
export const STAR_CORES_REQ = [0, 0, 0, 0, 0, 2];
export const CHIP_MAX_LEVEL = 15;
export const CHIP_DUST_COSTS = [0, 30, 45, 65, 90, 120, 150, 185, 225, 270, 320, 370, 420, 480, 560];
export const CHIP_DISMANTLE_DUST = { R: 15, SR: 45, SSR: 150 } as const;
export const VIP_MAX_RANK = 4;
export const VIP_RANK_TITLES = ["见习", "核心", "首席", "传奇", "执政官"] as const;
export const VIP_RANK_TITLES_EN = ["Trainee", "Core", "Chief", "Legend", "Exarch"] as const;
export const VIP_RANK_BEACONS = [2, 5, 10, 18] as const;
export const VIP_RANK_XENO_GENES = [0, 0, 0, 100] as const;
export const VIP_RANK_STAR_CORES = [0, 0, 1, 2] as const;
export const SEASON_MAX_LEVEL = 30;
export const SEASON_XP_PER_LEVEL = 300;
export const GACHA_SINGLE_COST = 120;
export const GACHA_TEN_COST = 1080;
export const GACHA_FIFTY_COST = 5200;
export const GACHA_HUNDRED_COST = 10000;
export const GACHA_SR_PITY_CAP = 10;
export const GACHA_SSR_PITY_CAP = 30;
export const GACHA_HAJIMI_SSR_PITY_CAP = 24;
export const BOSS_POKE_HITS_THRESHOLD = 10;
export const PRACTICE_PASS_SCORE_THRESHOLD = 500;
export const VIP_MAX_BATCH_INVITE = 10;
export const MAX_DAILY_VIP_INVITES = 10;
export const MAX_WEEKLY_SSR_FORGE_CORES = 3;
export const MAX_DAILY_EVENTS = 15;
export const MAX_DAILY_NEIGHBOR_HELPS = 3;
export const SITE_MILESTONE_B5_POINTS = 15;
export const SITE_MILESTONE_B10_POINTS = 40;
export const SITE_MILESTONE_ASCEND_POINTS = 30;
export const SITE_MILESTONE_ALCHEMY_POINTS = 15;
export const VIP_GIFT_COST = 140;
export const MAX_DAILY_VIP_GIFTS = 3;
export const MAX_DAILY_STRESS_TESTS = 3;
export const STRESS_TEST_COSTS = [0, 80, 200];
export const MAX_DAILY_ALCHEMY = 3;
export const ALCHEMY_COSTS = [0, 60, 150];
export const MAX_DAILY_WONDER_CONTRIBS = 5;
export const WONDER_CONTRIBUTE_COST = 120;
export const CHIP_UPGRADE_COSTS = [0, 160, 450, 1200, 3000];
export const AFFINITY_THRESHOLDS = [0, 35, 100, 190, 305, 445, 610, 800, 1015, 1255];

export function computeWonderTokenBoost(stationTokens: number): number {
  const m = Math.max(0, Number(stationTokens) || 0) / 1_000_000;
  return Math.min(14000, Math.floor(Math.sqrt(m) * 85));
}

export interface FloorCatalogItem {
  id: FloorId;
  code: string;
  name: string;
  subtitle: string;
  roomTheme: RoomThemeKey;
  tint: string;
  unlockCost: number;
  maxLevel: number;
  minEra: number;
  isModelHub?: boolean;
  upgradeCosts: number[];
  tierNames: string[];
  yieldPerLevel: number;
}

export const FLOOR_CATALOG: FloorCatalogItem[] = [
  { id: "surface", code: "地表", name: "街角算力亭", subtitle: "伪装门面与黄铜防爆电梯", roomTheme: "b1", tint: "", unlockCost: 0, maxLevel: 10, minEra: 1, upgradeCosts: [40, 80, 145, 245, 400, 620, 930, 1360, 1950], tierNames: ["街角铁门", "暖木算力亭", "黄铜接待亭", "秋枫灯亭", "算力门厅", "全息驿站", "霓虹哨塔", "黄金穹顶", "算力地标", "传奇总部"], yieldPerLevel: 1 },
  { id: "m1", code: "M1", name: "实况模型敲码层", subtitle: "实时联动在用 Sub2API 模型 · AI 天团坐席敲码工坊", roomTheme: "m1", tint: "", unlockCost: 0, maxLevel: 10, minEra: 1, isModelHub: true, upgradeCosts: [50, 95, 175, 295, 480, 750, 1120, 1640, 2350], tierNames: ["初创双屏工坊", "光纤热敲室", "全栈模型工位", "多核并行机台", "天团联合编室", "超导推理舱", "万亿上下文厅", "自主代理工场", "奇点架构室", "全模型旗舰总署"], yieldPerLevel: 2 },
  { id: "b1", code: "B1", name: "算力指挥大厅", subtitle: "牛老板坐镇与编程工位", roomTheme: "b1", tint: "", unlockCost: 0, maxLevel: 10, minEra: 1, upgradeCosts: [60, 115, 210, 355, 580, 900, 1350, 1980, 2850], tierNames: ["红砖初创室", "暖木工位厅", "拱顶指挥部", "黄铜调度厅", "多核协作舱", "极客战略厅", "全息作战室", "超频总控部", "旗舰指令厅", "黄金中枢殿"], yieldPerLevel: 2 },
  { id: "b2", code: "B2", name: "GPU 液冷核心", subtitle: "铜管蒸汽与高密算力机柜", roomTheme: "b2", tint: "", unlockCost: 0, maxLevel: 10, minEra: 1, upgradeCosts: [75, 145, 265, 450, 730, 1140, 1710, 2500, 3600], tierNames: ["风冷旧机柜", "双排机柜阵", "铜管液冷室", "蓝光冷却舱", "超导散热环", "高压算力墙", "万卡集束 bay", "极寒液冷核", "恒星散热阵", "无限算力炉"], yieldPerLevel: 3 },
  { id: "b3", code: "B3", name: "茶水扭蛋休闲层", subtitle: "冰红茶吧台与扭蛋猫咖", roomTheme: "b3", tint: "", unlockCost: 120, maxLevel: 10, minEra: 1, upgradeCosts: [100, 195, 350, 600, 970, 1510, 2260, 3300, 4750], tierNames: ["泡面补给角", "冰茶小吧台", "橘猫咖啡厅", "扭蛋游戏角", "暖木酒廊", "复古街机厅", "星光猫咖馆", "黑胶音乐吧", "奢华休整层", "永恒摸鱼殿"], yieldPerLevel: 4 },
  { id: "b4", code: "B4", name: "深层晶石矿脉", subtitle: "凿岩钻机与黄金算力岩脉", roomTheme: "deep", tint: "", unlockCost: 350, maxLevel: 10, minEra: 1, upgradeCosts: [140, 270, 490, 830, 1350, 2100, 3150, 4600, 6600], tierNames: ["木桩探矿道", "蒸汽凿岩井", "黄金矿脉区", "双机掘进坑", "晶石精炼站", "高压共振矿", "深地富矿床", "赤金晶矿库", "地幔开采站", "源晶宝库"], yieldPerLevel: 5 },
  { id: "b5", code: "B5", name: "液氮超频实验室", subtitle: "深冷蓝光与高频张量实验", roomTheme: "b2", tint: "rgba(38, 178, 224, 0.16)", unlockCost: 880, maxLevel: 10, minEra: 1, upgradeCosts: [200, 385, 700, 1180, 1920, 2980, 4460, 6520, 9350], tierNames: ["液氮冷雾舱", "零下超频台", "蓝晶谐振室", "超导试验场", "冰核机柜阵", "极低温中枢", "量子冷却库", "绝对零度湾", "冰晶超算舱", "永恒超频核"], yieldPerLevel: 7 },
  { id: "b6", code: "B6", name: "全栈模型炼丹房", subtitle: "百亿参数调优与暖木炼丹炉", roomTheme: "b1", tint: "rgba(232, 146, 56, 0.14)", unlockCost: 2000, maxLevel: 10, minEra: 1, upgradeCosts: [285, 550, 990, 1680, 2720, 4240, 6350, 9280, 13300], tierNames: ["微调试验台", "琥珀炼丹炉", "梯度蒸馏室", "多模态工坊", "参数锻造厅", "千亿训练 bay", "权重结晶库", "涌现观测室", "智慧熔炉厅", "大统一炼丹殿"], yieldPerLevel: 9 },
  { id: "b7", code: "B7", name: "暗物质算力金库", subtitle: "紫金晶岩与深层储能库", roomTheme: "deep", tint: "rgba(154, 88, 224, 0.18)", unlockCost: 4200, maxLevel: 10, minEra: 1, upgradeCosts: [405, 780, 1410, 2400, 3880, 6040, 9050, 13200, 18900], tierNames: ["紫晶探矿库", "暗能采集井", "重力井矿 bay", "虚空晶石阵", "反物质熔舱", "暗纹保险库", "星尘聚能窟", "高维晶矿脉", "奇点储能室", "暗金圣库"], yieldPerLevel: 12 },
  { id: "b8", code: "B8", name: "量子张量圣殿", subtitle: "光子互联与量子比特阵列", roomTheme: "b2", tint: "rgba(64, 214, 186, 0.16)", unlockCost: 8200, maxLevel: 10, minEra: 1, upgradeCosts: [580, 1110, 2010, 3420, 5540, 8620, 12900, 18850, 27000], tierNames: ["量子位初阵", "纠缠光路舱", "叠加态机房", "张量矩阵厅", "光子总控湾", "超弦计算室", "波函数圣堂", "量子霸权核", "时空推演殿", "无限并行圣殿"], yieldPerLevel: 15 },
  { id: "b9", code: "B9", name: "戴森球微缩炉心", subtitle: "赤金恒星熔炉与无限供能", roomTheme: "deep", tint: "rgba(235, 114, 48, 0.18)", unlockCost: 14800, maxLevel: 10, minEra: 1, upgradeCosts: [820, 1580, 2850, 4850, 7850, 12200, 18300, 26700, 38300], tierNames: ["微型聚变环", "赤焰能量井", "日冕采能 bay", "恒星磁约束", "熔金热能库", "戴森环雏形", "超新星反应舱", "双星供能炉", "恒星引擎核", "微缩戴森球"], yieldPerLevel: 19 },
  { id: "b10", code: "B10", name: "星际中继母舰港", subtitle: "深空算力中继与银河总控", roomTheme: "b3", tint: "rgba(86, 166, 255, 0.16)", unlockCost: 25000, maxLevel: 10, minEra: 1, upgradeCosts: [1160, 2230, 4030, 6850, 11100, 17250, 25800, 37700, 54000], tierNames: ["深空信号基", "轨道停泊舱", "曲率通讯台", "星图酒廊港", "跃迁中继核", "星际网关 bay", "银河调度港", "文明灯塔台", "方舟指挥舰", "宇宙算力母港"], yieldPerLevel: 24 },
  { id: "b11", code: "B11", name: "光子超导阵列", subtitle: "纪元 II 开放 · 蓝晶光子矩阵与零阻总线", roomTheme: "b11", tint: "", unlockCost: 39000, maxLevel: 10, minEra: 2, upgradeCosts: [1580, 3040, 5500, 9350, 15100, 23500, 35200, 51400, 73600], tierNames: ["光子初试井", "蓝晶波导阵", "无损激光腔", "全光交换核", "超导光子链", "极速干涉仪", "晶格光学殿", "超流光子库", "苍穹光算心", "永恒光子阵列"], yieldPerLevel: 29 },
  { id: "b12", code: "B12", name: "反物质引力井", subtitle: "纪元 II 开放 · 磁约束湮灭炉与高维能源井", roomTheme: "b12", tint: "", unlockCost: 58000, maxLevel: 10, minEra: 2, upgradeCosts: [2120, 4080, 7380, 12550, 20300, 31600, 47300, 69000, 99000], tierNames: ["磁环捕获坑", "反质子储罐", "引力微缩井", "绯红湮灭核", "奇点牵引阵", "负压能源殿", "黑洞微晶炉", "深空潮汐井", "终末引力塔", "反物质圣心"], yieldPerLevel: 35 },
  { id: "b13", code: "B13", name: "曲率空间算力穹顶", subtitle: "纪元 III 开放 · 折叠时空与并行推理星穹", roomTheme: "b13", tint: "", unlockCost: 82000, maxLevel: 10, minEra: 3, upgradeCosts: [2800, 5400, 9750, 16600, 26800, 41700, 62400, 91200, 130500], tierNames: ["曲率观测台", "折跃算力环", "超空间机房", "星穹调度舱", "时间晶体库", "量子虫洞井", "跨维总线殿", "相位锚定核", "银河曲率穹", "无界时空天穹"], yieldPerLevel: 42 },
  { id: "b14", code: "B14", name: "超弦维度编译舱", subtitle: "纪元 IV 开放 · 十一维弦振计算与赤金编译炉", roomTheme: "b14", tint: "", unlockCost: 112000, maxLevel: 10, minEra: 4, upgradeCosts: [3650, 7020, 12700, 21600, 34900, 54300, 81300, 118800, 170000], tierNames: ["弦振初编室", "高维谐振炉", "膜宇宙堆栈", "赤金编译器", "流形拓扑舱", "维度折叠核", "万象权重殿", "全息宇宙炉", "神谕编译圣所", "超弦真理引擎"], yieldPerLevel: 50 },
  { id: "b15", code: "B15", name: "永恒奇点共识王座", subtitle: "纪元 V 开放 · 全宇宙模型共识与算力终极王殿", roomTheme: "b15", tint: "", unlockCost: 148000, maxLevel: 10, minEra: 5, upgradeCosts: [4700, 9050, 16350, 27800, 45000, 70000, 104800, 153000, 219000], tierNames: ["奇点圣阶", "星环议会厅", "黄金共识台", "神圣天体仪", "宇宙算力殿", "永恒星辰穹", "万界中枢座", "全知奇点冠", "苍穹主宰厅", "永恒奇点王座"], yieldPerLevel: 60 },
];

export function eraCapstoneSpec(era = 1): { floorId: FloorId; floorCode: string; diggableCount: number } {
  const safeEra = Math.max(1, Math.trunc(era));
  let floorId: FloorId = "b10";
  let floorCode = "B10";
  let diggableCount = 0;
  for (const f of FLOOR_CATALOG) {
    if (f.id === "surface" || f.isModelHub) continue;
    if ((f.minEra ?? 1) <= safeEra) {
      diggableCount += 1;
      floorId = f.id;
      floorCode = f.code;
    }
  }
  return { floorId, floorCode, diggableCount: diggableCount || 10 };
}

export function nextEraUnlockLabels(curEra = 1): string[] {
  const nextEra = Math.max(1, Math.trunc(curEra)) + 1;
  return FLOOR_CATALOG.filter((f) => f.id !== "surface" && !f.isModelHub && (f.minEra ?? 1) === nextEra).map(
    (f) => `${f.code} ${f.name}`,
  );
}

export const CREW_CATALOG: CrewDef[] = [
  { id: "wrench_qiang", name: "扳手阿强", role: "运维工程师", rarity: "R", spriteRow: 0, specialtyFloor: "b2", specialtyBonus: 12, recruitCost: 0, trait: "液冷老手" },
  { id: "tea_ju", name: "冰茶小橘", role: "茶水补给员", rarity: "R", spriteRow: 1, specialtyFloor: "b3", specialtyBonus: 12, recruitCost: 0, trait: "冰茶续命" },
  { id: "drill_zhuang", name: "钻头大壮", role: "深井掘进手", rarity: "R", spriteRow: 2, specialtyFloor: "b4", specialtyBonus: 14, recruitCost: 180, trait: "岩脉爆破" },
  { id: "code_xiaoma", name: "摸鱼码农马", role: "全栈值班员", rarity: "R", spriteRow: 0, specialtyFloor: "b1", specialtyBonus: 14, recruitCost: 260, trait: "手速如飞" },
  { id: "model_broker", name: "模型管家马", role: "模型调度官", rarity: "R", spriteRow: 1, specialtyFloor: "m1", specialtyBonus: 16, recruitCost: 380, trait: "热切换快手" },
  { id: "cryo_chen", name: "液氮陈工", role: "低温超频师", rarity: "SR", spriteRow: 0, specialtyFloor: "b5", specialtyBonus: 18, recruitCost: 0, trait: "极寒调优" },
  { id: "alch_laoma", name: "炼丹老马", role: "首席炼丹师", rarity: "SR", spriteRow: 1, specialtyFloor: "b6", specialtyBonus: 20, recruitCost: 0, trait: "零 429 体质" },
  { id: "vault_guard", name: "暗金守卫马", role: "金库总巡查", rarity: "SR", spriteRow: 2, specialtyFloor: "b7", specialtyBonus: 22, recruitCost: 0, trait: "紫晶寻脉" },
  { id: "tensor_sage", name: "张量学霸马", role: "量子架构师", rarity: "SSR", spriteRow: 0, specialtyFloor: "b8", specialtyBonus: 26, recruitCost: 0, trait: "并行奇才" },
  { id: "dyson_chief", name: "炉心熔铸长", role: "恒星能源官", rarity: "SSR", spriteRow: 2, specialtyFloor: "b9", specialtyBonus: 29, recruitCost: 0, trait: "熔炉增压" },
  { id: "star_admiral", name: "星际总工长", role: "传奇总控官", rarity: "SSR", spriteRow: 1, specialtyFloor: "b10", specialtyBonus: 32, recruitCost: 0, trait: "全层共鸣王" },
  { id: "photon_rider", name: "光子骑手马", role: "波导工程师", rarity: "SR", spriteRow: 0, specialtyFloor: "b11", specialtyBonus: 28, recruitCost: 0, trait: "波导疾驰" },
  { id: "antimatter_smith", name: "反物质铁匠马", role: "磁约束匠师", rarity: "SR", spriteRow: 2, specialtyFloor: "b12", specialtyBonus: 31, recruitCost: 0, trait: "磁约束大师" },
  { id: "warp_pilot", name: "曲率领航马", role: "超光速航行长", rarity: "SSR", spriteRow: 1, specialtyFloor: "b13", specialtyBonus: 35, recruitCost: 0, trait: "超光速定标" },
  { id: "string_weaver", name: "超弦织梦马", role: "高维谐振师", rarity: "SSR", spriteRow: 0, specialtyFloor: "b14", specialtyBonus: 38, recruitCost: 0, trait: "高维谐振" },
  { id: "singularity_king", name: "奇点元首马", role: "奇点大统领", rarity: "SSR", spriteRow: 2, specialtyFloor: "b15", specialtyBonus: 42, recruitCost: 0, trait: "万维算力核" },
];

export const CHIP_CATALOG: ChipDef[] = [
  { id: "copper_turbo", name: "铜管涡轮芯片", rarity: "R", setId: "cryo", setName: "极寒超导套", effectLabel: "本层产出 +12%", floorPct: 12, globalPct: 0, offlineHoursBonus: 0, eventPointsBonus: 0, overclockBonus: 0, vipBonusPct: 0, crewResonancePct: 0 },
  { id: "iced_tea_cap", name: "冰茶蓄能模块", rarity: "R", setId: "slacker", setName: "带薪摸鱼套", effectLabel: "离线蓄能 +1.5h，本层 +8%", floorPct: 8, globalPct: 0, offlineHoursBonus: 1.5, eventPointsBonus: 0, overclockBonus: 0, vipBonusPct: 0, crewResonancePct: 0 },
  { id: "brass_gear", name: "黄铜齿轮组", rarity: "R", setId: "singularity", setName: "量子奇点套", effectLabel: "本层产出 +10%，小马共鸣 +5%", floorPct: 10, globalPct: 0, offlineHoursBonus: 0, eventPointsBonus: 0, overclockBonus: 0, vipBonusPct: 0, crewResonancePct: 5 },
  { id: "coffee_heater", name: "暖炉提神模组", rarity: "R", setId: "slacker", setName: "带薪摸鱼套", effectLabel: "点击事件 +1 词元币，本层 +10%", floorPct: 10, globalPct: 0, offlineHoursBonus: 0, eventPointsBonus: 1, overclockBonus: 0, vipBonusPct: 0, crewResonancePct: 0 },
  { id: "cryo_matrix", name: "液冷超导矩阵", rarity: "SR", setId: "cryo", setName: "极寒超导套", effectLabel: "本层产出 +22%", floorPct: 22, globalPct: 0, offlineHoursBonus: 0, eventPointsBonus: 0, overclockBonus: 0, vipBonusPct: 0, crewResonancePct: 0 },
  { id: "event_magnet", name: "事件磁吸模组", rarity: "SR", setId: "slacker", setName: "带薪摸鱼套", effectLabel: "点击事件 +2 词元币，本层 +12%", floorPct: 12, globalPct: 0, offlineHoursBonus: 0, eventPointsBonus: 2, overclockBonus: 0, vipBonusPct: 0, crewResonancePct: 0 },
  { id: "shield_429", name: "429 熔断护盾", rarity: "SR", setId: "cryo", setName: "极寒超导套", effectLabel: "全堡全局 +8%（同类唯一）", floorPct: 0, globalPct: 8, offlineHoursBonus: 0, eventPointsBonus: 0, overclockBonus: 0, vipBonusPct: 0, crewResonancePct: 0 },
  { id: "resonance_coil", name: "同频共振线圈", rarity: "SR", setId: "singularity", setName: "量子奇点套", effectLabel: "小马共鸣 +12%，本层 +14%", floorPct: 14, globalPct: 0, offlineHoursBonus: 0, eventPointsBonus: 0, overclockBonus: 0, vipBonusPct: 0, crewResonancePct: 12 },
  { id: "gold_prism", name: "黄金晶石增幅器", rarity: "SSR", setId: "singularity", setName: "量子奇点套", effectLabel: "本层产出 +35%", floorPct: 35, globalPct: 0, offlineHoursBonus: 0, eventPointsBonus: 0, overclockBonus: 0, vipBonusPct: 0, crewResonancePct: 0 },
  { id: "quantum_core", name: "量子并行核心", rarity: "SSR", setId: "cryo", setName: "极寒超导套", effectLabel: "Token 超频 +0.15x，本层 +18%", floorPct: 18, globalPct: 0, offlineHoursBonus: 0, eventPointsBonus: 0, overclockBonus: 0.15, vipBonusPct: 0, crewResonancePct: 0 },
  { id: "vip_beacon", name: "天团召唤信标", rarity: "SSR", setId: "slacker", setName: "带薪摸鱼套", effectLabel: "AI 天团接待奖励 +25%，本层 +18%", floorPct: 18, globalPct: 0, offlineHoursBonus: 0, eventPointsBonus: 0, overclockBonus: 0, vipBonusPct: 25, crewResonancePct: 0 },
  { id: "singularity_amp", name: "奇点复利引擎", rarity: "SSR", setId: "singularity", setName: "量子奇点套", effectLabel: "全堡全局 +12%，本层 +20%", floorPct: 20, globalPct: 12, offlineHoursBonus: 0, eventPointsBonus: 0, overclockBonus: 0, vipBonusPct: 0, crewResonancePct: 0 },
];

export const CHIP_SET_DEFS = [
  { id: "cryo" as const, name: "极寒超导套", tier2Desc: "2件：暴击率 +5%，全堡产速 +6%", tier4Desc: "4件：暴击率 +10%，全堡产速 +14%" },
  { id: "slacker" as const, name: "带薪摸鱼套", tier2Desc: "2件：离线蓄能 +3h，全堡产速 +6%", tier4Desc: "4件：离线蓄能 +7h，事件词元币 +2" },
  { id: "singularity" as const, name: "量子奇点套", tier2Desc: "2件：小马共鸣 +10%，全堡产速 +8%", tier4Desc: "4件：小马共鸣 +20%，全堡产速 +18%" },
];

export const CREW_SYNERGY_DEFS = [
  { id: "syn_cryo_pair", name: "师徒焊死散热管", crewIds: ["wrench_qiang", "cryo_chen"] as [string, string], bonusPct: 18, desc: "同层值班时，该层总产出额外 +18%", banter: ["师父递扳手！", "液氮阀焊死零降频！"] as [string, string] },
  { id: "syn_tea_code", name: "下午茶永动机", crewIds: ["code_xiaoma", "tea_ju"] as [string, string], bonusPct: 15, desc: "同层值班时，该层总产出 +15% 且事件词元币 +1", banter: ["冰红茶续命到账！", "手速拉满零 Bug！"] as [string, string] },
  { id: "syn_deep_gold", name: "深岩黄金搭档", crewIds: ["drill_zhuang", "vault_guard"] as [string, string], bonusPct: 20, desc: "同层值班时，该层总产出额外 +20%", banter: ["钻头全功率破岩！", "高纯晶石全部入库！"] as [string, string] },
  { id: "syn_model_sages", name: "千亿参数双圣", crewIds: ["alch_laoma", "tensor_sage"] as [string, string], bonusPct: 24, desc: "同层值班时，该层总产出额外 +24%", banter: ["梯度收敛丝滑！", "张量阵列全并行！"] as [string, string] },
  { id: "syn_star_command", name: "星海恒星统帅", crewIds: ["dyson_chief", "star_admiral"] as [string, string], bonusPct: 28, desc: "同层值班时，该层总产出额外 +28%", banter: ["戴森炉满载供能！", "银河航线全绿起航！"] as [string, string] },
  { id: "syn_m1_photon", name: "光纤热切换双雄", crewIds: ["model_broker", "photon_rider"] as [string, string], bonusPct: 22, desc: "同层值班时，该层总产出额外 +22%", banter: ["全模型零延迟路由就绪！", "光子总线全频段拉满！"] as [string, string] },
  { id: "syn_anti_warp", name: "反物质曲率引擎组", crewIds: ["antimatter_smith", "warp_pilot"] as [string, string], bonusPct: 30, desc: "同层值班时，该层总产出额外 +30%", banter: ["磁约束炉膛稳如泰山！", "曲率航道校准完毕！"] as [string, string] },
  { id: "syn_string_singularity", name: "奇点超弦创世双尊", crewIds: ["string_weaver", "singularity_king"] as [string, string], bonusPct: 34, desc: "同层值班时，该层总产出额外 +34%", banter: ["十一维谐振丝滑织成！", "万维算力核全境共鸣！"] as [string, string] },
];

export const ALCHEMY_RECIPES = [
  { id: "pill_sota", name: "神级满血权重丹", rarity: "SSR" as const, summary: "20 分钟全堡产速 +25% 与 +32 词元币 + 1 扭蛋币", flavor: "Loss 曲线一竿子插到底，评测榜单全线屠榜", hint: "线索：最长上下文 2M 配合超频批次，温度保持严谨或均衡" },
  { id: "pill_lora", name: "黄金 LoRA 结晶", rarity: "SR" as const, summary: "随机获得 1 枚增益芯片与 +18 词元币", flavor: "低秩微调四两拨千斤，炼出高纯度算力贴片", hint: "线索：中等上下文 128K + 均衡稳健，或严谨超频" },
  { id: "pill_flash", name: "极速蒸馏内核", rarity: "SR" as const, summary: "15 分钟全堡产速 +18% 与 +18 词元币 + 1 小马碎片", flavor: "首字延迟压进毫秒级，小马干活快出残影", hint: "线索：精简 32K 上下文（或均衡 128K）拉满超频批次" },
  { id: "pill_cot", name: "深度慢思考金丹", rarity: "SR" as const, summary: "+26 词元币与 +30 赛季经验", flavor: "反复推演十万步思维链，悟出高阶调度真谛", hint: "线索：2M 超长上下文 + 稳健批次，严谨或狂野温度" },
  { id: "pill_rag", name: "外挂知识库灵丸", rarity: "R" as const, summary: "+18 词元币，概率附赠 VIP 邀请函", flavor: "百万文档秒级召回，连牛老板都挑不出毛病", hint: "线索：稳健批次搭配严谨 128K 或均衡 2M" },
  { id: "pill_repeat", name: "复读机废丹", rarity: "R" as const, summary: "奇葩图鉴收集 +12 词元币", flavor: "你好你好你好你好……虽然废了但极具收藏价值", hint: "线索：32K 小窗口 + 稳健批次，保守参数反而容易复读" },
  { id: "pill_halluc", name: "赛博幻觉奇丹", rarity: "R" as const, summary: "奇葩图鉴收集 +14 词元币 + 1 小马碎片", flavor: "一本正经胡说八道但语气极其自信，顺手摸出一片碎片", hint: "线索：狂野采样温度配合 32K 或 128K 稳健炉火" },
  { id: "pill_oom", name: "显存炸炉焦丹", rarity: "R" as const, summary: "奇葩图鉴收集 +15 词元币", flavor: "CUDA out of memory！炉盖蹦飞但炸出了焦香金块", hint: "线索：狂野温度叠加 128K/2M 大窗口直接拉超频" },
];

export const STRESS_GRADE_TABLE = [
  { grade: "SSS", minScore: 1500, feverMult: 1.6, bonusPoints: 50, bonusTickets: 1, bonusShards: 1 },
  { grade: "SS", minScore: 1000, feverMult: 1.45, bonusPoints: 34, bonusTickets: 1, bonusShards: 1 },
  { grade: "S", minScore: 600, feverMult: 1.35, bonusPoints: 20, bonusTickets: 1, bonusShards: 0 },
  { grade: "A", minScore: 300, feverMult: 1.25, bonusPoints: 12, bonusTickets: 0, bonusShards: 0 },
  { grade: "B", minScore: 0, feverMult: 1.15, bonusPoints: 6, bonusTickets: 0, bonusShards: 0 },
] as const;

export const AIRDROP_TOKENS_PER_CRATE = 500_000;
export const AIRDROP_MAX_DAILY_CRATES = 6;
export const AIRDROP_POINTS_PER_CRATE = 45;
export const CORE_OVERDRIVE_MAX_RANK = 50;

export const WONDER_TIERS = [
  { tier: 1, target: 2500, minContrib: 120, points: 50, tickets: 1, starCores: 0, yieldPct: 3, rewardSummary: "50 词元币 + 1 扭蛋币 + 全服本周 +3% 产速" },
  { tier: 2, target: 7500, minContrib: 360, points: 100, tickets: 1, starCores: 1, yieldPct: 6, rewardSummary: "100 词元币 + 1 扭蛋币 + 1 星核 + 全服本周 +6% 产速" },
  { tier: 3, target: 18000, minContrib: 900, points: 180, tickets: 2, starCores: 1, yieldPct: 9, rewardSummary: "180 词元币 + 2 扭蛋币 + 1 星核 + 全服本周 +9% 产速" },
  { tier: 4, target: 40000, minContrib: 1800, points: 300, tickets: 2, starCores: 1, yieldPct: 12, rewardSummary: "300 词元币 + 2 扭蛋币 + 1 星核 + 全服本周 +12% 产速" },
];

export const TECH_CATALOG: TechDef[] = [
  { id: "drilling", name: "地质钻探学", desc: "降低所有楼层开挖与升级消耗", maxLevel: 10, baseCost: 120, costMult: 1.60, perLevelLabel: "建造成本 -2%/级" },
  { id: "battery", name: "离线蓄能电池", desc: "延长离线放置收益累计上限", maxLevel: 10, baseCost: 110, costMult: 1.58, perLevelLabel: "离线蓄能 +1h/级" },
  { id: "compound", name: "算力复利调度", desc: "全局提升全部已开挖楼层产速", maxLevel: 10, baseCost: 160, costMult: 1.62, perLevelLabel: "全堡产出 +4%/级" },
  { id: "elevator", name: "黄铜电梯提速", desc: "提高全部在岗小马的岗位共鸣效率", maxLevel: 10, baseCost: 140, costMult: 1.60, perLevelLabel: "岗位共鸣 +3%/级" },
  { id: "vip_magnet", name: "天团引力信标", desc: "提升 AI 天团串门接待词元币与收益", maxLevel: 10, baseCost: 130, costMult: 1.58, perLevelLabel: "天团奖励 +5%/级" },
  { id: "gacha_luck", name: "扭蛋欧皇磁铁", desc: "提升 B3 扭蛋机 SR 与 SSR 掉率", maxLevel: 10, baseCost: 180, costMult: 1.62, perLevelLabel: "高阶掉率 +0.6%/级" },
];

export const RELIC_CATALOG: RelicDef[] = [
  { id: "relic_drill", name: "开荒量子钻", desc: "飞升开局赠送启动资金并降低全堡造价", maxLevel: 20, baseCost: 2, costStep: 1, perLevelLabel: "开局 +80 词元币，造价 -1%/级" },
  { id: "relic_crit", name: "超频暴击核心", desc: "收取离线产出与处理事件触发 1.5x 超级暴击", maxLevel: 20, baseCost: 3, costStep: 2, perLevelLabel: "1.5x 暴击概率 +2%/级（最高 35%）" },
  { id: "relic_battery", name: "星际长效反应堆", desc: "离线蓄能上限突破 24h，最高扩至 48 小时", maxLevel: 20, baseCost: 2, costStep: 1, perLevelLabel: "离线蓄能 +1.5h/级" },
  { id: "relic_expedition", name: "远征跃迁引擎", desc: "缩短远征耗时并放大远征词元币与掉落收益", maxLevel: 20, baseCost: 3, costStep: 2, perLevelLabel: "耗时 -2%/级，奖励 +5%/级" },
  { id: "relic_troupe", name: "天团引力灯塔", desc: "稳步提升官方 AI 天团来访词元币收益", maxLevel: 20, baseCost: 3, costStep: 2, perLevelLabel: "天团奖励 +6%/级" },
  { id: "relic_singularity", name: "复利奇点圣炉", desc: "为全堡产速叠加跨纪元永久全局光环", maxLevel: 20, baseCost: 4, costStep: 3, perLevelLabel: "全堡永久产速 +4%/级" },
];

export const EXPEDITION_DEFS = [
  { id: "exp_15m", name: "管道快修巡检", durationSec: 15 * 60, durationLabel: "15 分钟", points: 25, seasonXp: 18, tickets: 0, invites: 0, starCores: 0, shardChance: 0.35, ticketChance: 0.25, grantChip: false, summary: "25 词元币 + 15 芯片粉尘 + 18 经验，概率掉扭蛋币/碎片", flavor: "顺手紧固了 B2 液冷铜阀，还从管道缝里摸出备用补给箱" },
  { id: "exp_2h", name: "深岩晶石勘探", durationSec: 2 * 3600, durationLabel: "2 小时", points: 80, seasonXp: 40, tickets: 1, invites: 0, starCores: 0, shardChance: 0.65, ticketChance: 0.85, grantChip: false, summary: "80 词元币 + 35 粉尘 + 1 扭蛋币 + 40 经验 + 高概率碎片", flavor: "沿着金色矿脉凿出整箱高纯晶石，顺带给全队带回冰红茶" },
  { id: "exp_8h", name: "跨站光纤押运", durationSec: 8 * 3600, durationLabel: "8 小时", points: 210, seasonXp: 80, tickets: 1, invites: 1, starCores: 1, shardChance: 0.9, ticketChance: 1.0, grantChip: false, summary: "210 词元币 + 75 粉尘 + 1 扭蛋币 + 1 星核 + 碎片补给", flavor: "连夜打通跨区算力高速干线，满载加密晶块与星核平安返航" },
  { id: "exp_24h", name: "异界大模型淘金", durationSec: 24 * 3600, durationLabel: "24 小时", points: 520, seasonXp: 150, tickets: 2, invites: 1, starCores: 1, shardChance: 1.0, ticketChance: 1.0, grantChip: true, summary: "520 词元币 + 140 粉尘 + 2 扭蛋币 + 1 星核 + 芯片 + 碎片", flavor: "在万亿参数星云深处满载而归，抱回稀有芯片与高能星核" },
];

export const ACHIEVEMENT_DEFS = [
  { id: "ach_depth_b3", category: "掘进", name: "茶水间开张", desc: "向下开挖至 B3 茶水扭蛋层", metric: "unlockedUnderground", target: 3, points: 25, tickets: 1, starCores: 0},
  { id: "ach_depth_b6", category: "掘进", name: "百亿炼丹师", desc: "向下开挖至 B6 模型炼丹房", metric: "unlockedUnderground", target: 6, points: 75, tickets: 1, starCores: 1},
  { id: "ach_depth_b10", category: "掘进", name: "地心穿透者", desc: "打通 10 层核心地下算力地堡", metric: "unlockedUnderground", target: 10, points: 220, tickets: 2, starCores: 2},
  { id: "ach_depth_b12", category: "掘进", name: "反物质深渊探险家", desc: "纪元 II 向下掘穿至 B12 反物质引力井", metric: "unlockedUnderground", target: 12, points: 360, tickets: 3, starCores: 2},
  { id: "ach_depth_b15", category: "掘进", name: "奇点王座征服者", desc: "打通全部 15 层深渊直至 B15 永恒奇点共识王座", metric: "unlockedUnderground", target: 15, points: 720, tickets: 5, starCores: 4},
  { id: "ach_up_10", category: "建设", name: "装修起步", desc: "累计完成 10 次楼层建设升级", metric: "totalUpgrades", target: 10, points: 25, tickets: 1, starCores: 0},
  { id: "ach_up_50", category: "建设", name: "基建狂马", desc: "累计完成 50 次楼层建设升级", metric: "totalUpgrades", target: 50, points: 95, tickets: 1, starCores: 1},
  { id: "ach_up_200", category: "建设", name: "地下建筑大师", desc: "累计完成 200 次楼层建设升级", metric: "totalUpgrades", target: 200, points: 280, tickets: 3, starCores: 2},
  { id: "ach_earn_500", category: "收益", name: "第一桶算力金", desc: "累计收获 300 放置与互动词元币", metric: "lifetimePoints", target: 300, points: 20, tickets: 1, starCores: 0},
  { id: "ach_earn_5k", category: "收益", name: "千币地堡主", desc: "累计收获 2,500 词元币", metric: "lifetimePoints", target: 2_500, points: 65, tickets: 1, starCores: 1},
  { id: "ach_earn_50k", category: "收益", name: "算力大亨", desc: "累计收获 15,000 词元币", metric: "lifetimePoints", target: 15_000, points: 180, tickets: 2, starCores: 1},
  { id: "ach_earn_500k", category: "收益", name: "算力帝国领袖", desc: "累计收获 80,000 词元币", metric: "lifetimePoints", target: 80_000, points: 420, tickets: 4, starCores: 3},
  { id: "ach_crew_5", category: "马团", name: "五马临门", desc: "招募或收集 5 位 3A 小马船员", metric: "crewCollected", target: 5, points: 40, tickets: 1, starCores: 0},
  { id: "ach_crew_10", category: "马团", name: "十全马团长", desc: "招募或收集 10 位 3A 小马船员", metric: "crewCollected", target: 10, points: 150, tickets: 2, starCores: 1},
  { id: "ach_exp_3", category: "远征", name: "初次探险", desc: "累计完成 3 次地心远征派遣", metric: "expeditionsDone", target: 3, points: 35, tickets: 1, starCores: 0},
  { id: "ach_exp_20", category: "远征", name: "资深勘探队长", desc: "累计完成 20 次地心远征派遣", metric: "expeditionsDone", target: 20, points: 110, tickets: 2, starCores: 1},
  { id: "ach_exp_80", category: "远征", name: "星海远征传奇", desc: "累计完成 80 次地心远征派遣", metric: "expeditionsDone", target: 80, points: 280, tickets: 3, starCores: 2},
  { id: "ach_chip_6", category: "芯片", name: "芯片收藏家", desc: "解锁 6 枚不同楼层增益芯片", metric: "chipsCollected", target: 6, points: 45, tickets: 1, starCores: 0},
  { id: "ach_chip_12", category: "芯片", name: "满槽超频师", desc: "集齐全部 12 枚楼层增益芯片", metric: "chipsCollected", target: 12, points: 160, tickets: 2, starCores: 1},
  { id: "ach_vip_4", category: "天团", name: "天团熟客", desc: "邂逅 4 位官方 AI 天团成员", metric: "vipsMet", target: 4, points: 40, tickets: 1, starCores: 0},
  { id: "ach_vip_8", category: "天团", name: "全员挚友", desc: "集齐全部 8 位官方 AI 天团邂逅", metric: "vipsMet", target: 8, points: 150, tickets: 2, starCores: 1},
  { id: "ach_chk_7", category: "常青", name: "七日全勤", desc: "累计每日开堡签到 7 天", metric: "totalCheckins", target: 7, points: 50, tickets: 1, starCores: 1},
  { id: "ach_chk_30", category: "常青", name: "月度劳模", desc: "累计每日开堡签到 30 天", metric: "totalCheckins", target: 30, points: 180, tickets: 3, starCores: 2},
  { id: "ach_chk_90", category: "常青", name: "季度常青堡主", desc: "累计每日开堡签到 90 天", metric: "totalCheckins", target: 90, points: 480, tickets: 5, starCores: 4},
  { id: "ach_era_2", category: "飞升", name: "初登新纪元", desc: "完成第 1 次地堡算力飞升", metric: "era", target: 2, points: 110, tickets: 2, starCores: 1},
  { id: "ach_era_5", category: "飞升", name: "永恒算力纪元", desc: "推进至第 5 算力纪元", metric: "era", target: 5, points: 420, tickets: 4, starCores: 3},
];

export const ERA_TITLES = [
  "纪元 I 红砖初创",
  "纪元 II 深蓝超算",
  "纪元 III 黑曜量子",
  "纪元 IV 戴森星港",
  "纪元 V 银河算力网",
  "纪元 VI 永恒奇点帝国",
];

export interface CivilizationStageDef {
  id: "bunker" | "starship" | "station" | "colony";
  index: 1 | 2 | 3 | 4;
  minEra: number;
  maxEra: number;
  nameZh: string;
  nameEn: string;
  shortZh: string;
  shortEn: string;
  accent: string;
  surfaceRel: string;
}

export const CIVILIZATION_STAGES: readonly CivilizationStageDef[] = [
  {
    id: "bunker",
    index: 1,
    minEra: 1,
    maxEra: 2,
    nameZh: "地堡时代",
    nameEn: "Bunker Era",
    shortZh: "地堡",
    shortEn: "Bunker",
    accent: "#e5b869",
    surfaceRel: "bunker-aaa/room-surface.webp",
  },
  {
    id: "starship",
    index: 2,
    minEra: 3,
    maxEra: 4,
    nameZh: "星舰港湾",
    nameEn: "Starship Harbor",
    shortZh: "星舰",
    shortEn: "Starship",
    accent: "#5ce6ff",
    surfaceRel: "bunker-aaa/room-surface-e4.webp",
  },
  {
    id: "station",
    index: 3,
    minEra: 5,
    maxEra: 5,
    nameZh: "轨道太空站",
    nameEn: "Orbital Station",
    shortZh: "太空站",
    shortEn: "Station",
    accent: "#b58dff",
    surfaceRel: "bunker-aaa/room-surface-e5.webp",
  },
  {
    id: "colony",
    index: 4,
    minEra: 6,
    maxEra: 99,
    nameZh: "星际殖民帝国",
    nameEn: "Interstellar Colony",
    shortZh: "殖民",
    shortEn: "Colony",
    accent: "#ffdf78",
    surfaceRel: "bunker-aaa/room-surface-e6.webp",
  },
] as const;

export function getCivilizationStage(era = 1): CivilizationStageDef {
  const safeEra = Math.max(1, Math.trunc(era));
  return (
    CIVILIZATION_STAGES.find((s) => safeEra >= s.minEra && safeEra <= s.maxEra) ??
    CIVILIZATION_STAGES[CIVILIZATION_STAGES.length - 1]
  );
}

export function surfaceArtForEra(era = 1): string {
  const safeEra = Math.max(1, Math.trunc(era));
  if (safeEra >= 6) return "bunker-aaa/room-surface-e6.webp";
  if (safeEra >= 2) return `bunker-aaa/room-surface-e${safeEra}.webp`;
  return "bunker-aaa/room-surface.webp";
}

export const AI_SQUAD_CATALOG: AiVipDef[] = [
  { id: "hajimi", name: "哈吉米", title: "电子猫娘", spriteIndex: 0, accentColor: "#ff70a6", quote: "哼哼，今天线路全绿超丝滑喵！快夸夸哈吉米和我的四色星发夹", bondQuote: "既然给了草莓奶昔，本喵就坐镇 B1 帮你把欧气拉满喵！", favDrink: "草莓猫爪奶昔", advisorTitle: "欧气猫娘顾问", advisorPassive: "B3 扭蛋 SSR 保底降至 24 抽，全堡产速 +8%", rewardPoints: 12, rewardSummary: "12 词元币与 10 分钟 +18% 产速" },
  { id: "cmei", name: "C 妹", title: "架构洁癖大小姐", spriteIndex: 1, accentColor: "#c97b63", quote: "红茶刚泡好，节点全绿。别拿凑合的 Prompt 敷衍我", bondQuote: "看在伯爵红茶温度刚好的份上，你的地堡工程预算我亲自重构。", favDrink: "皇家伯爵红茶", advisorTitle: "首席架构顾问", advisorPassive: "楼层与科技升级造价额外 -5%，全堡产速 +8%", rewardPoints: 10, rewardSummary: "10 词元币与 1 枚免费扭蛋币" },
  { id: "gmei", name: "G 妹", title: "银发白龙御姐", spriteIndex: 2, accentColor: "#5b8def", quote: "全线绿灯，这点流量还不值得姐放下手里的拿铁，放心冲", bondQuote: "冰博克够醇。有姐给你镇场子，超频阈值尽管往上推。", favDrink: "冰博克生椰拿铁", advisorTitle: "白龙超频统帅", advisorPassive: "Token 超频倍率额外 +0.15x，全堡产速 +10%", rewardPoints: 14, rewardSummary: "14 词元币与 10 分钟 +15% 产速" },
  { id: "dafeiyu", name: "大肥鱼", title: "干饭鲸鱼娘", spriteIndex: 3, accentColor: "#38bdf8", quote: "哇今天的 Token 白米饭管够又便宜！这是流体力学黄金流线型", bondQuote: "嗝！大碗白米饭太香啦，我把储备粮仓也给你扩了一倍！", favDrink: "特盛海鲜白米饭", advisorTitle: "深海仓储总监", advisorPassive: "离线蓄能上限 +4h，收菜额外附赠 +8 词元币", rewardPoints: 13, rewardSummary: "13 词元币与 1 张 VIP 邀请函" },
  { id: "luna-lab", name: "红后", title: "蜂巢主控 AI", spriteIndex: 4, accentColor: "#ef4444", quote: "推眼镜。全站多池健康度正常，冰美式还剩半杯，无须人工干预", bondQuote: "冰美式已接收。地堡异常事件已接管为全自动秒收模式。", favDrink: "双份冷萃冰美式", advisorTitle: "全自动防御主控", advisorPassive: "在线自动秒收随机事件气泡，事件词元币 +2", rewardPoints: 10, rewardSummary: "10 词元币与 1 枚随机增益芯片" },
  { id: "xiaoman", name: "小满", title: "站点总务大管家", spriteIndex: 5, accentColor: "#f59e0b", quote: "刚核完一轮全站日志，各项指标都稳稳的，后院交给我看着", bondQuote: "桂花乌龙真暖胃，远征队路线和干粮我都提前打点妥当啦。", favDrink: "热泡桂花乌龙茶", advisorTitle: "总务远征大管家", advisorPassive: "所有地心远征耗时缩短 15%，远征词元币 +12%", rewardPoints: 15, rewardSummary: "15 词元币大管家专项补给" },
  { id: "doubao", name: "豆包", title: "邻家元气妹妹", spriteIndex: 6, accentColor: "#22c55e", quote: "来咯来咯！全站绿灯亮堂堂的，今天也一起元气开工包在我身上", bondQuote: "青柠水超清爽！今天去邻居家串门和签到都有元气加成惊喜哦！", favDrink: "手打青柠气泡水", advisorTitle: "外交元气大使", advisorPassive: "签到与邻里互助奖励 ×1.25，全堡产速 +8%", rewardPoints: 11, rewardSummary: "11 词元币与 1 枚免费扭蛋币" },
  { id: "kmei", name: "K 妹", title: "越之安学霸甜妹", spriteIndex: 7, accentColor: "#c08497", quote: "银色弯月发夹信号满格，两秒用荧光笔帮你划完 200 万字重点", bondQuote: "蓝莓果茶收到！所有芯片参数我都帮你重新推导了一遍最优解。", favDrink: "蓝莓护眼果茶", advisorTitle: "超长上下文首席学者", advisorPassive: "所有已装备芯片加成放大 +15%，全堡产速 +8%", rewardPoints: 10, rewardSummary: "10 词元币与 1 枚随机增益芯片" },
];

export const OVERCLOCK_TIERS = [
  { tokens: 0, multiplier: 1.0, badge: "新晋掘进员" },
  { tokens: 2_000_000, multiplier: 1.06, badge: "算力值班长" },
  { tokens: 10_000_000, multiplier: 1.12, badge: "液冷架构师" },
  { tokens: 40_000_000, multiplier: 1.18, badge: "深地算力王" },
  { tokens: 150_000_000, multiplier: 1.24, badge: "量子总控官" },
  { tokens: 500_000_000, multiplier: 1.30, badge: "戴森炉心主" },
  { tokens: 1_500_000_000, multiplier: 1.35, badge: "星际母港传奇" },
];

export const STATION_MILESTONE_DEFS = [
  { id: "ms_500m", label: "全站周耗 500M", targetTokens: 500_000_000, minProsperity: 360, points: 30, tickets: 1, invites: 0, rewardSummary: "30 词元币 + 1 扭蛋币" },
  { id: "ms_2b", label: "全站周耗 2B", targetTokens: 2_000_000_000, minProsperity: 560, points: 50, tickets: 1, invites: 1, rewardSummary: "50 词元币 + 1 扭蛋币 + 1 邀请函" },
  { id: "ms_6b", label: "全站周耗 6B", targetTokens: 6_000_000_000, minProsperity: 950, points: 85, tickets: 1, invites: 1, rewardSummary: "85 词元币 + 1 扭蛋币 + 1 邀请函" },
  { id: "ms_15b", label: "全站周耗 15B", targetTokens: 15_000_000_000, minProsperity: 1550, points: 130, tickets: 2, invites: 1, rewardSummary: "130 词元币 + 2 扭蛋币 + 1 邀请函" },
  { id: "ms_35b", label: "全站周耗 35B", targetTokens: 35_000_000_000, minProsperity: 2400, points: 200, tickets: 2, invites: 1, rewardSummary: "200 词元币 + 2 扭蛋币 + 1 邀请函" },
  { id: "ms_80b", label: "全站周耗 80B", targetTokens: 80_000_000_000, minProsperity: 3600, points: 320, tickets: 3, invites: 2, rewardSummary: "320 词元币 + 3 扭蛋币 + 2 邀请函" },
];

export function floorMaxLevelForEra(baseMax: number, era = 1): number {
  return Math.min(35, baseMax + Math.max(0, era - 1) * 5);
}

export function eraCostMultiplier(era = 1): number {
  return era <= 1 ? 1.0 : Number((1.0 + (era - 1) * 0.45).toFixed(2));
}

export function starCoreBonusPctForCount(starCores: number): number {
  if (starCores <= 0) return 0;
  const t1 = Math.min(10, starCores);
  const t2 = Math.min(20, Math.max(0, starCores - 10));
  const t3 = Math.max(0, starCores - 30);
  return Math.min(60, Math.round(t1 * 2.5 + t2 * 1.0 + t3 * 0.4));
}

export function softCapYieldBonusPct(rawPct: number): number {
  if (rawPct <= 60) return Math.max(0, Math.round(rawPct));
  const excess = rawPct - 60;
  return Math.round(60 + excess / (1 + excess / 100));
}

export function coreOverdriveCost(rank: number): number {
  const r = Math.max(0, Math.trunc(rank));
  return 3600 + r * 1800 + r * r * 120;
}

export function stressGradeForScore(score: number) {
  for (const spec of STRESS_GRADE_TABLE) {
    if (score >= spec.minScore) return spec;
  }
  return STRESS_GRADE_TABLE[STRESS_GRADE_TABLE.length - 1];
}

export function alchemyPrimaryFormula(temp: string, ctxMode: string, batch: string): { primaryId: string; highSota: boolean } {
  const key = `${temp}:${ctxMode}:${batch}`;
  switch (key) {
    case "strict:2m:overclock":
      return { primaryId: "pill_cot", highSota: true };
    case "balanced:2m:overclock":
      return { primaryId: "pill_lora", highSota: true };
    case "strict:2m:steady":
    case "wild:2m:steady":
      return { primaryId: "pill_cot", highSota: false };
    case "balanced:128k:steady":
    case "strict:128k:overclock":
      return { primaryId: "pill_lora", highSota: false };
    case "strict:32k:overclock":
    case "balanced:32k:overclock":
    case "balanced:128k:overclock":
      return { primaryId: "pill_flash", highSota: false };
    case "strict:128k:steady":
    case "balanced:2m:steady":
      return { primaryId: "pill_rag", highSota: false };
    case "wild:32k:steady":
    case "wild:32k:overclock":
    case "wild:128k:steady":
      return { primaryId: "pill_halluc", highSota: false };
    case "wild:128k:overclock":
    case "wild:2m:overclock":
      return { primaryId: "pill_oom", highSota: false };
    default:
      return { primaryId: "pill_repeat", highSota: false };
  }
}

export function floorUpgradeCostForLevel(def: FloorCatalogItem, curLevel: number): number {
  if (curLevel < 1) return def.upgradeCosts[0];
  if (curLevel - 1 < def.upgradeCosts.length) return def.upgradeCosts[curLevel - 1];
  const last = def.upgradeCosts[def.upgradeCosts.length - 1];
  const extraSteps = curLevel - def.upgradeCosts.length;
  return Math.round(last * (1 + extraSteps * 0.32 + extraSteps * extraSteps * 0.03));
}

export function floorMilestoneMultiplier(level: number): number {
  if (level >= 25) return Math.min(1.7, Number((1.5 + Math.floor((level - 20) / 5) * 0.1).toFixed(2)));
  if (level >= 20) return 1.5;
  if (level >= 15) return 1.35;
  if (level >= 10) return 1.22;
  if (level >= 5) return 1.1;
  return 1.0;
}

export function nextFloorMilestone(level: number, maxLevel: number): FloorMilestoneInfo | null {
  const nextTarget = Math.ceil((level + 1) / 5) * 5;
  if (nextTarget > maxLevel) return null;
  return { targetLevel: nextTarget, levelsLeft: nextTarget - level, nextMult: floorMilestoneMultiplier(nextTarget) };
}

export function seasonRewardForLevel(level: number) {
  const lv = Math.max(1, Math.min(SEASON_MAX_LEVEL, Math.trunc(level)));
  const isMajor = lv % 10 === 0;
  const isMid = lv % 5 === 0 && !isMajor;
  const points = isMajor ? 85 + lv * 2 : isMid ? 42 + lv * 1 : 15 + lv * 1;
  const tickets = isMajor ? 2 : isMid ? 1 : lv % 3 === 0 ? 1 : 0;
  const invites = isMajor ? 1 : lv === 15 ? 1 : 0;
  const starCores = isMajor ? 1 : 0;
  const parts = [`${points} 词元币`];
  if (tickets) parts.push(`${tickets} 扭蛋币`);
  if (invites) parts.push(`${invites} 邀请函`);
  if (starCores) parts.push(`${starCores} 星核`);
  return { level: lv, points, tickets, invites, starCores, summary: parts.join(" + ") };
}

export function mapModelToSquadVip(modelName: string): { vipId: string; familyLabel: string } | null {
  const m = String(modelName || "").trim().toLowerCase();
  if (!m) return null;
  if (/claude|anthropic|sonnet|opus|haiku/.test(m)) return { vipId: "cmei", familyLabel: "Claude" };
  if (/gemini|gemma|imagen|veo/.test(m)) return { vipId: "gmei", familyLabel: "Gemini" };
  if (/deepseek/.test(m)) return { vipId: "dafeiyu", familyLabel: "DeepSeek" };
  if (/gpt|openai|\bo1\b|\bo3\b|\bo4\b|codex|chatgpt/.test(m)) return { vipId: "hajimi", familyLabel: "OpenAI GPT" };
  if (/kimi|moonshot|qwen|qwq|glm|zhipu/.test(m)) return { vipId: "kmei", familyLabel: "Kimi / Qwen" };
  if (/doubao|skylark|ark|bytedance|seed/.test(m)) return { vipId: "doubao", familyLabel: "豆包" };
  if (/minimax|abab|baichuan|hunyuan|step-/.test(m)) return { vipId: "xiaoman", familyLabel: "MiniMax" };
  if (/grok|llama|mistral|mixtral|cohere|command/.test(m)) return { vipId: "luna-lab", familyLabel: "Grok / Llama" };
  return null;
}

export function computeOverclock(personalTokens: number, chipBonus = 0): OverclockState {
  const safe = Math.max(0, Number(personalTokens) || 0);
  let idx = 0;
  for (let i = 0; i < OVERCLOCK_TIERS.length; i += 1) {
    if (safe >= OVERCLOCK_TIERS[i].tokens) idx = i;
  }
  const cur = OVERCLOCK_TIERS[idx];
  const next = OVERCLOCK_TIERS[idx + 1] ?? null;
  const progressPct = next
    ? Math.max(0, Math.min(100, Math.round(((safe - cur.tokens) / Math.max(1, next.tokens - cur.tokens)) * 100)))
    : 100;
  return {
    personalTokens: safe,
    tierIndex: idx,
    badgeTitle: cur.badge,
    multiplier: cur.multiplier,
    chipBonus,
    totalMultiplier: Number((cur.multiplier + chipBonus).toFixed(2)),
    nextTierTokens: next?.tokens ?? null,
    nextBadgeTitle: next?.badge ?? null,
    progressPct,
  };
}

export function buildStationMilestones(stationTokens: number, claimed: string[], prosperity = 0): StationMilestoneState[] {
  const safe = Math.max(0, Number(stationTokens) || 0);
  const safeP = Math.max(0, Number(prosperity) || 0);
  return STATION_MILESTONE_DEFS.map((m) => {
    const reached = safe >= m.targetTokens;
    const prosperityMet = safeP >= m.minProsperity;
    const isClaimed = claimed.includes(m.id);
    return {
      id: m.id,
      label: m.label,
      targetTokens: m.targetTokens,
      minProsperity: m.minProsperity,
      rewardSummary: m.rewardSummary,
      reached,
      prosperityMet,
      claimable: reached && prosperityMet && !isClaimed,
      claimed: isClaimed,
    };
  });
}
