import { createContext, useContext, type ReactNode } from "react";
import type {
  AiVipState as AiVipView,
  BunkerFloorState as BunkerFloorView,
  ChipSetResonanceState as ChipSetView,
  ChipOwnedState as ChipView,
  CrewSynergyState as CrewSynergyView,
  CrewMemberState as CrewView,
  ExpeditionCatalogItem as ExpeditionMissionDef,
  RelicNodeState as RelicView,
  TechNodeState as TechView,
} from "./types";
import { TUTORIAL_STEPS, type TutorialStep } from "./utils";

export type BunkerLocale = "zh-CN" | "en";

export function normalizeBunkerLocale(raw?: string | null): BunkerLocale {
  const s = String(raw ?? "").trim().toLowerCase();
  if (s.startsWith("en")) return "en";
  return "zh-CN";
}

export function resolveInitialBunkerLocale(hostLocale?: string): BunkerLocale {
  if (hostLocale) return normalizeBunkerLocale(hostLocale);
  if (typeof window !== "undefined") {
    const qs = new URLSearchParams(window.location.search);
    const q = qs.get("lang") || qs.get("locale");
    if (q) return normalizeBunkerLocale(q);
    try {
      const saved =
        window.localStorage.getItem("locale") ||
        window.localStorage.getItem("app_locale") ||
        window.localStorage.getItem("i18n_locale");
      if (saved) return normalizeBunkerLocale(saved);
    } catch {
      // ignore storage errors
    }
    if (document.documentElement?.lang) {
      return normalizeBunkerLocale(document.documentElement.lang);
    }
  }
  return "zh-CN";
}

const FLOOR_EN: Record<string, { code: string; name: string; subtitle: string; tiers: string[] }> = {
  surface: {
    code: "SURF",
    name: "Street Compute Kiosk",
    subtitle: "Cover facade & brass blast elevator",
    tiers: ["Iron Door", "Timber Kiosk", "Brass Lobby", "Maple Pavilion", "Compute Hall", "Holo Station", "Neon Spire", "Golden Dome", "Compute Landmark", "Legend HQ"],
  },
  m1: {
    code: "M1",
    name: "Live Model Coding Deck",
    subtitle: "Synced to active Sub2API models · AI Squad coding workstations",
    tiers: ["Dual-Screen Desk", "Fiber Hot-Code", "Full-Stack Bench", "Multi-Core Rig", "Squad Studio", "Supercond Pod", "Trillion-Ctx Hall", "Agent Foundry", "Singularity Lab", "Flagship Model HQ"],
  },
  b1: {
    code: "B1",
    name: "Command Operations Hall",
    subtitle: "Cow Boss HQ & dev workstations",
    tiers: ["Brick Startup", "Warm-Wood Desks", "Vaulted Ops", "Brass Dispatch", "Multi-Core Pod", "Geek War Room", "Holo Ops Deck", "Overclock Ctrl", "Flagship Bridge", "Golden Command"],
  },
  b2: {
    code: "B2",
    name: "GPU Liquid-Cool Core",
    subtitle: "Copper steam pipes & dense compute racks",
    tiers: ["Air-Cooled Racks", "Dual Rack Array", "Copper Cooling", "Blue-Glow Pod", "Supercond Ring", "High-Load Wall", "10K-GPU Bay", "Cryo Core", "Stellar Radiator", "Infinite Furnace"],
  },
  b3: {
    code: "B3",
    name: "Tea & Gacha Lounge",
    subtitle: "Iced tea bar, orange cat cafe & capsule machine",
    tiers: ["Noodle Corner", "Iced Tea Bar", "Cat Cafe", "Gacha Arcade", "Timber Lounge", "Retro Arcade", "Starlight Cafe", "Vinyl Lounge", "Luxury Breakroom", "Eternal Chill Hall"],
  },
  b4: {
    code: "B4",
    name: "Deep Crystal Vein",
    subtitle: "Rotary drills & golden compute ore",
    tiers: ["Timber Shaft", "Steam Drill Well", "Gold Ore Zone", "Twin-Rig Pit", "Crystal Refinery", "Resonance Mine", "Deep Rich Vein", "Gilded Vault", "Mantle Extractor", "Origin Crystal Vault"],
  },
  b5: {
    code: "B5",
    name: "Liquid-N2 Overclock Lab",
    subtitle: "Deep cryo blue glow & high-freq tensor benches",
    tiers: ["Cryo Mist Pod", "Sub-Zero Bench", "Blue Resonator", "Supercond Lab", "Ice-Core Array", "Ultra-Cryo Hub", "Quantum Cooler", "Absolute-Zero Bay", "Cryo Supercomputer", "Eternal Overclock Core"],
  },
  b6: {
    code: "B6",
    name: "Model Alchemy Crucible",
    subtitle: "Billion-param tuning & amber alchemy furnace",
    tiers: ["Fine-Tune Bench", "Amber Furnace", "Grad Distillery", "Multimodal Lab", "Weight Forge", "100B Train Bay", "Weight Vault", "Emergence Lab", "Wisdom Foundry", "Grand Alchemy Hall"],
  },
  b7: {
    code: "B7",
    name: "Dark-Matter Vault",
    subtitle: "Amethyst crystal rock & deep energy reserve",
    tiers: ["Amethyst Shaft", "Dark-Energy Well", "Gravity Bay", "Void Crystal Grid", "Antimatter Pod", "Obsidian Safe", "Stardust Cavern", "Hyper-Vein", "Singularity Bank", "Dark-Gold Sanctum"],
  },
  b8: {
    code: "B8",
    name: "Quantum Tensor Sanctum",
    subtitle: "Photonic fabric & qubit arrays",
    tiers: ["Qubit Starter", "Entangled Bay", "Superposition Hall", "Tensor Matrix", "Photonic Ctrl", "Superstring Lab", "Wavefunction Hall", "Quantum Core", "Spacetime Sim", "Infinite Parallel Hall"],
  },
  b9: {
    code: "B9",
    name: "Micro-Dyson Core",
    subtitle: "Solar fusion furnace & boundless power",
    tiers: ["Micro Fusion", "Crimson Well", "Corona Bay", "Mag-Confine", "Molten Reserve", "Dyson Ring", "Supernova Pod", "Binary Furnace", "Stellar Engine", "Micro Dyson Sphere"],
  },
  b10: {
    code: "B10",
    name: "Starport Mothership Bay",
    subtitle: "Deep-space relay & galactic central command",
    tiers: ["Deep-Space Beacon", "Orbital Dock", "Warp Comms", "Starlight Bay", "Jump Relay", "Interstellar Gate", "Galactic Hub", "Civ Lighthouse", "Ark Flagship", "Cosmic Mothership"],
  },
  b11: {
    code: "B11",
    name: "Photonic Supercond Array",
    subtitle: "Era II · Blue-crystal photonic matrix & zero-loss bus",
    tiers: ["Photon Well", "Blue Waveguide", "Lossless Cavity", "All-Optical Core", "Photonic Chain", "Interferometer", "Lattice Hall", "Superfluid Bank", "Azure Compute", "Eternal Photonic Array"],
  },
  b12: {
    code: "B12",
    name: "Antimatter Gravity Well",
    subtitle: "Era II · Mag-confined annihilation furnace",
    tiers: ["Mag-Trap Pit", "Antiproton Tank", "Micro Gravity", "Crimson Core", "Singularity Ring", "Negative-P Hall", "Blackhole Furnace", "Tidal Energy Well", "Terminal Spire", "Antimatter Heart"],
  },
  b13: {
    code: "B13",
    name: "Warp-Space Compute Dome",
    subtitle: "Era III · Folded spacetime & parallel inference sky",
    tiers: ["Warp Observatory", "Folded Ring", "Hyperspace Room", "Star-Dome Ops", "Time-Crystal Vault", "Wormhole Well", "Cross-Dim Bus", "Phase Anchor", "Galactic Warp Dome", "Boundless Sky Dome"],
  },
  b14: {
    code: "B14",
    name: "Superstring Compiler Bay",
    subtitle: "Era IV · 11D string-vibration gilded compiler",
    tiers: ["String Lab", "Hyper Resonator", "Brane Stack", "Gilded Compiler", "Manifold Pod", "Dim-Fold Core", "All-Weight Hall", "Holo Universe", "Oracle Sanctum", "Superstring Engine"],
  },
  b15: {
    code: "B15",
    name: "Eternal Singularity Throne",
    subtitle: "Era V · Universal model consensus throne room",
    tiers: ["Singularity Step", "Star-Ring Council", "Gold Consensus", "Sacred Orrery", "Cosmic Compute", "Eternal Star Dome", "Nexus Throne", "Omniscient Crown", "Celestial Hall", "Eternal Singularity Throne"],
  },
};

const ERA_TITLES_EN = [
  "Era I · Brick Startup",
  "Era II · Deep-Blue Supercompute",
  "Era III · Obsidian Quantum",
  "Era IV · Dyson Starport",
  "Era V · Galactic Compute Net",
  "Era VI · Eternal Singularity Empire",
];

const OVERCLOCK_BADGES_EN: Record<string, string> = {
  新晋掘进员: "Rookie Digger",
  算力值班长: "Compute Lead",
  液冷架构师: "Cryo Architect",
  深地算力王: "Deep-Core Baron",
  量子总控官: "Quantum Commander",
  戴森炉心主: "Dyson Core Master",
  星际母港传奇: "Starport Legend",
};

const CREW_EN: Record<string, { name: string; role: string; trait: string }> = {
  wrench_qiang: { name: "Wrench Qiang", role: "Ops Engineer", trait: "Cooling Vet" },
  tea_ju: { name: "Iced-Tea Ju", role: "Barista Supply", trait: "Tea Refill" },
  drill_zhuang: { name: "Drill Zhuang", role: "Deep Digger", trait: "Rock Blaster" },
  code_xiaoma: { name: "Coder Pony", role: "Full-Stack On-Call", trait: "Fast Hands" },
  model_broker: { name: "Model Steward", role: "Model Router", trait: "Hot-Swap Ace" },
  cryo_chen: { name: "Cryo Chen", role: "N2 Overclocker", trait: "Sub-Zero Tune" },
  alch_laoma: { name: "Alchemist Ma", role: "Lead Trainer", trait: "Zero-429 Aura" },
  vault_guard: { name: "Vault Guard", role: "Gold Inspector", trait: "Ore Seeker" },
  tensor_sage: { name: "Tensor Sage", role: "Quantum Architect", trait: "Parallel Genius" },
  dyson_chief: { name: "Dyson Chief", role: "Stellar Energy Lead", trait: "Core Boost" },
  star_admiral: { name: "Star Admiral", role: "Legend Director", trait: "All-Floor Sync" },
  photon_rider: { name: "Photon Rider", role: "Waveguide Engineer", trait: "Waveguide Dash" },
  antimatter_smith: { name: "Antimatter Smith", role: "Mag-Clamp Artisan", trait: "Mag-Clamp Pro" },
  warp_pilot: { name: "Warp Pilot", role: "FTL Navigator", trait: "FTL Calibrator" },
  string_weaver: { name: "String Weaver", role: "Hyper-Resonator", trait: "Hyper-Resonance" },
  singularity_king: { name: "Singularity Monarch", role: "Singularity Sovereign", trait: "Omni-Core Crown" },
};

const SYNERGY_EN: Record<string, { name: string; desc: string; banter: [string, string] }> = {
  syn_cryo_pair: {
    name: "Welded Cryo Duo",
    desc: "When assigned to the same floor, +18% extra floor yield",
    banter: ["Pass the wrench, mentor!", "N2 valves welded — zero throttling!"],
  },
  syn_tea_code: {
    name: "Iced-Tea Perpetuum",
    desc: "Same-floor bonus +15% yield & +1 event points",
    banter: ["Iced tea delivery!", "Full speed, zero bugs!"],
  },
  syn_deep_gold: {
    name: "Deep-Rock Gold Team",
    desc: "When assigned to the same floor, +20% extra floor yield",
    banter: ["Drill at max torque!", "Pure crystals vaulted!"],
  },
  syn_model_sages: {
    name: "100B-Param Sages",
    desc: "When assigned to the same floor, +24% extra floor yield",
    banter: ["Loss converging smooth!", "Tensor grid full parallel!"],
  },
  syn_star_command: {
    name: "Stellar Commanders",
    desc: "When assigned to the same floor, +28% extra floor yield",
    banter: ["Dyson core at 100%!", "All galactic lanes green!"],
  },
  syn_m1_photon: {
    name: "Fiber Hot-Swap Duo",
    desc: "When assigned to the same floor, +22% extra floor yield",
    banter: ["Zero-latency routing ready!", "Optical bus maxed out!"],
  },
  syn_anti_warp: {
    name: "Antimatter Warp Crew",
    desc: "When assigned to the same floor, +30% extra floor yield",
    banter: ["Containment rings locked tight!", "Warp lane calibrated!"],
  },
  syn_string_singularity: {
    name: "Singularity String Lords",
    desc: "When assigned to the same floor, +34% extra floor yield",
    banter: ["11D harmonics woven clean!", "Omni-core resonating across all strata!"],
  },
};

const CHIP_SET_EN: Record<string, { name: string; tier2: string; tier4: string }> = {
  cryo: { name: "Cryo Supercond Set", tier2: "2pc: Crit +8%, Global +6%", tier4: "4pc: Crit +16%, Global +14%" },
  slacker: { name: "Paid-Break Set", tier2: "2pc: Offline +3h, Global +6%", tier4: "4pc: Offline +7h, Event +2 pts" },
  singularity: { name: "Quantum Singularity Set", tier2: "2pc: Crew Sync +10%, Global +8%", tier4: "4pc: Crew Sync +20%, Global +18%" },
};

const CHIP_EN: Record<string, { name: string; effect: string }> = {
  copper_turbo: { name: "Copper Turbo Chip", effect: "Floor yield +12%" },
  iced_tea_cap: { name: "Iced-Tea Capacitor", effect: "Offline cap +1.5h, Floor +8%" },
  brass_gear: { name: "Brass Gear Module", effect: "Floor +10%, Crew sync +5%" },
  coffee_heater: { name: "Coffee Heater Mod", effect: "Events +1 pt, Floor +10%" },
  cryo_matrix: { name: "Cryo Supercond Matrix", effect: "Floor yield +22%" },
  event_magnet: { name: "Event Magnet Mod", effect: "Events +2 pts, Floor +12%" },
  shield_429: { name: "429 Circuit Shield", effect: "Global yield +8% (unique)" },
  resonance_coil: { name: "Resonance Coil", effect: "Crew sync +12%, Floor +14%" },
  gold_prism: { name: "Gold Crystal Prism", effect: "Floor yield +35%" },
  quantum_core: { name: "Quantum Parallel Core", effect: "Overclock +0.15x, Floor +18%" },
  vip_beacon: { name: "Squad Summon Beacon", effect: "AI Squad reward +25%, Floor +18%" },
  singularity_amp: { name: "Singularity Compounder", effect: "Global +12%, Floor +20%" },
};

const TECH_EN: Record<string, { name: string; desc: string; eff: (lv: number) => string }> = {
  drilling: { name: "Deep Drilling", desc: "Reduces floor unlock & upgrade costs", eff: (lv) => `Build cost -${lv * 2}%` },
  battery: { name: "Offline Battery", desc: "Extends offline yield accumulation cap", eff: (lv) => `Offline cap +${lv}h` },
  compound: { name: "Compound Scheduler", desc: "Boosts global yield across all unlocked floors", eff: (lv) => `Global yield +${lv * 4}%` },
  elevator: { name: "Brass Lift Overdrive", desc: "Improves assigned crew specialty resonance", eff: (lv) => `Crew sync +${lv * 3}%` },
  vip_magnet: { name: "Squad Gravity Beacon", desc: "Boosts AI Squad visit rewards", eff: (lv) => `Squad reward +${lv * 5}%` },
  gacha_luck: { name: "Gacha Luck Magnet", desc: "Raises B3 Gacha SR & SSR drop rates", eff: (lv) => `High-tier odds +${(lv * 0.6).toFixed(1)}%` },
};

const RELIC_EN: Record<string, { name: string; desc: string; eff: (lv: number) => string }> = {
  relic_drill: { name: "Quantum Starter Drill", desc: "Grants Era start points & lowers build costs", eff: (lv) => `Start +${lv * 80} pts, Cost -${lv}%` },
  relic_crit: { name: "Overclock Crit Core", desc: "Chance for 2x crit on idle collects & events", eff: (lv) => `2x crit chance ${Math.min(60, lv * 3)}%` },
  relic_battery: { name: "Stellar Reactor", desc: "Expands offline cap past 24h up to 48h", eff: (lv) => `Offline cap +${(lv * 1.5).toFixed(1)}h` },
  relic_expedition: { name: "Warp Drive Engine", desc: "Cuts expedition time & boosts expedition loot", eff: (lv) => `Time -${lv * 2}%, Loot +${lv * 5}%` },
  relic_troupe: { name: "Squad Gravity Lighthouse", desc: "Boosts official AI Squad visit rewards", eff: (lv) => `Squad reward +${Math.min(100, lv * 6)}%` },
  relic_singularity: { name: "Singularity Furnace", desc: "Permanent cross-era global yield aura", eff: (lv) => `Global yield +${lv * 4}%` },
};

const VIP_EN: Record<
  string,
  { name: string; title: string; quote: string; bondQuote: string; favDrink: string; favShort: string; advisorTitle: string; advisorPassive: string }
> = {
  hajimi: {
    name: "Hajimi",
    title: "Cyber Catgirl",
    quote: "Hmph, every route is silky green today, nya! Praise my four-star hairpin!",
    bondQuote: "For this strawberry shake, I'll camp at B1 and max out your gacha luck, nya!",
    favDrink: "Strawberry Paw Shake",
    favShort: "Shake",
    advisorTitle: "Lucky Catgirl Advisor",
    advisorPassive: "B3 Gacha SSR pity drops to 24, Global yield +8%",
  },
  cmei: {
    name: "C-Mei",
    title: "Architecture Perfectionist",
    quote: "Earl Grey is steeped and nodes are green. Don't waste my time with sloppy prompts.",
    bondQuote: "Since the tea temperature is right, I'll refactor your bunker budget myself.",
    favDrink: "Royal Earl Grey",
    favShort: "Tea",
    advisorTitle: "Chief Architect Advisor",
    advisorPassive: "Floor & tech build cost -5%, Global yield +8%",
  },
  gmei: {
    name: "G-Mei",
    title: "Silver Dragon Commander",
    quote: "All lanes green. This traffic barely makes me set down my latte — push harder.",
    bondQuote: "Smooth ice-bock. With me on deck, crank that overclock ceiling as high as you like.",
    favDrink: "Ice-Bock Coconut Latte",
    favShort: "Latte",
    advisorTitle: "Overclock Commander",
    advisorPassive: "Token Overclock +0.15x, Global yield +10%",
  },
  dafeiyu: {
    name: "Big Fish",
    title: "Foodie Whale Girl",
    quote: "Whoa, today's Token rice bowls are cheap and endless! Hydrodynamic perfection!",
    bondQuote: "So full! I expanded your reserve warehouse too so offline points never spill!",
    favDrink: "Deluxe Seafood Rice",
    favShort: "Rice",
    advisorTitle: "Deep-Sea Storage Lead",
    advisorPassive: "Offline cap +4h, bonus +8 pts per collect",
  },
  "luna-lab": {
    name: "Red Queen",
    title: "Hive Control AI",
    quote: "Adjusts glasses. Multi-pool health nominal. Half an iced Americano left — no manual ops needed.",
    bondQuote: "Iced Americano received. Bunker anomalies are now auto-collected instantaneously.",
    favDrink: "Double Cold-Brew",
    favShort: "Brew",
    advisorTitle: "Auto-Defense Control",
    advisorPassive: "Auto-collects live event bubbles, Event +2 pts",
  },
  xiaoman: {
    name: "Xiaoman",
    title: "Site Quartermaster",
    quote: "Just audited the station logs — every metric is rock solid. Leave the back-office to me.",
    bondQuote: "Osmanthus oolong warms the soul. Expedition routes and rations are all packed!",
    favDrink: "Osmanthus Oolong",
    favShort: "Oolong",
    advisorTitle: "Expedition Quartermaster",
    advisorPassive: "Expedition duration -15%, Expedition yield +12%",
  },
  doubao: {
    name: "Doubao",
    title: "Cheerful Neighbor",
    quote: "Here I come! Green lights everywhere — let's kick off another upbeat shift together!",
    bondQuote: "Lime fizz is so crisp! Check-ins and neighbor visits get extra cheer today!",
    favDrink: "Sparkling Lime Fizz",
    favShort: "Fizz",
    advisorTitle: "Diplomacy Ambassador",
    advisorPassive: "Check-in & neighbor help ×1.25, Global yield +8%",
  },
  kmei: {
    name: "K-Mei",
    title: "Long-Context Scholar",
    quote: "Crescent hairpin at full signal — highlighted your 2M-word spec in two seconds!",
    bondQuote: "Blueberry tea received! I re-derived optimal parameters for every equipped chip.",
    favDrink: "Blueberry Eye-Care Tea",
    favShort: "Berry",
    advisorTitle: "Long-Context Scholar",
    advisorPassive: "Equipped chip bonuses +15%, Global yield +8%",
  },
};

const RECIPE_EN: Record<string, { name: string; short: string; summary: string; flavor: string; hint: string }> = {
  pill_sota: { name: "SOTA Full-Weight Pill", short: "SOTA", summary: "20m Global +25%, +32 pts & +1 Ticket", flavor: "Loss curve drops straight to the floor — tops every benchmark.", hint: "Hint: 2M context + Overclock batch with Strict or Balanced temp" },
  pill_lora: { name: "Golden LoRA Crystal", short: "LoRA", summary: "1 random Chip & +18 pts", flavor: "Low-rank magic: tiny footprint, pure compute patch.", hint: "Hint: 128K + Balanced Steady, or Strict Overclock" },
  pill_flash: { name: "Flash Distill Core", short: "Flash", summary: "15m Global +18%, +18 pts & +1 Shard", flavor: "TTFT crushed to milliseconds — ponies blur with speed.", hint: "Hint: 32K (or Balanced 128K) with Overclock batch" },
  pill_cot: { name: "Deep-Thought Elixir", short: "CoT", summary: "+26 pts & +30 Season XP", flavor: "100K reasoning tokens distilled into pure scheduling wisdom.", hint: "Hint: 2M context + Steady batch with Strict or Wild temp" },
  pill_rag: { name: "RAG Knowledge Orb", short: "RAG", summary: "+18 pts, chance for VIP Invite", flavor: "Million-doc recall in milliseconds — even Cow Boss approves.", hint: "Hint: Steady batch with Strict 128K or Balanced 2M" },
  pill_repeat: { name: "Looping Dud Pill", short: "Loop", summary: "Oddity Codex +12 pts", flavor: "Hello hello hello hello... broken, yet weirdly collectible.", hint: "Hint: 32K window + Steady batch conservative settings" },
  pill_halluc: { name: "Cyber Mirage Pill", short: "Mirage", summary: "Oddity Codex +14 pts & +1 Shard", flavor: "Confidently fabricated nonsense, somehow yielding a real shard.", hint: "Hint: Wild temp with 32K or 128K Steady" },
  pill_oom: { name: "CUDA OOM Charred Pill", short: "OOM", summary: "Oddity Codex +15 pts", flavor: "CUDA out of memory! Lid blew off, revealing crispy gold.", hint: "Hint: Wild temp + 128K/2M Overclock batch" },
};

const EXPEDITION_EN: Record<string, { name: string; duration: string; summary: string }> = {
  exp_15m: { name: "Pipe Quick Patrol", duration: "15 min", summary: "25 pts + 18 XP, chance for Ticket/Shard" },
  exp_2h: { name: "Deep Crystal Survey", duration: "2 hr", summary: "80 pts + 1 Ticket + 40 XP + high Shard chance" },
  exp_8h: { name: "Cross-Site Fiber Escort", duration: "8 hr", summary: "210 pts + 1 Ticket + 1 Invite + 1 Core + 80 XP" },
  exp_24h: { name: "Frontier Model Goldrush", duration: "24 hr", summary: "520 pts + 2 Tickets + 1 Core + guaranteed Chip + 150 XP" },
};

const ACH_EN: Record<string, { cat: string; name: string; desc: string }> = {
  ach_depth_b3: { cat: "Dig", name: "Tea Lounge Open", desc: "Excavate down to B3 Tea & Gacha Lounge" },
  ach_depth_b6: { cat: "Dig", name: "100B Alchemist", desc: "Excavate down to B6 Model Alchemy Crucible" },
  ach_depth_b10: { cat: "Dig", name: "Core Piercer", desc: "Complete all 10 core underground strata" },
  ach_depth_b12: { cat: "Dig", name: "Antimatter Explorer", desc: "Excavate down to B12 in Era II" },
  ach_depth_b15: { cat: "Dig", name: "Throne Conqueror", desc: "Excavate all 15 strata to B15 Singularity Throne" },
  ach_up_10: { cat: "Build", name: "First Renovation", desc: "Complete 10 floor upgrades" },
  ach_up_50: { cat: "Build", name: "Infra Maniac", desc: "Complete 50 floor upgrades" },
  ach_up_200: { cat: "Build", name: "Master Architect", desc: "Complete 200 floor upgrades" },
  ach_earn_500: { cat: "Yield", name: "First Pot of Gold", desc: "Earn 300 cumulative Token Coins" },
  ach_earn_5k: { cat: "Yield", name: "Rising Baron", desc: "Earn 2,500 cumulative Token Coins" },
  ach_earn_50k: { cat: "Yield", name: "Compute Tycoon", desc: "Earn 15,000 cumulative Token Coins" },
  ach_earn_500k: { cat: "Yield", name: "Empire Sovereign", desc: "Earn 80,000 cumulative Token Coins" },
  ach_crew_5: { cat: "Crew", name: "Five-Pony Squad", desc: "Recruit or collect 5 3A Pony Crew" },
  ach_crew_10: { cat: "Crew", name: "Ten-Pony Commander", desc: "Recruit or collect 10 3A Pony Crew" },
  ach_exp_3: { cat: "Exp", name: "First Dispatch", desc: "Complete 3 underground expeditions" },
  ach_exp_20: { cat: "Exp", name: "Veteran Scout", desc: "Complete 20 underground expeditions" },
  ach_exp_80: { cat: "Exp", name: "Star-Sea Legend", desc: "Complete 80 underground expeditions" },
  ach_chip_6: { cat: "Chip", name: "Chip Collector", desc: "Unlock 6 unique floor boost chips" },
  ach_chip_12: { cat: "Chip", name: "Full-Slot Overclocker", desc: "Collect all 12 floor boost chips" },
  ach_vip_4: { cat: "Squad", name: "Squad Regular", desc: "Meet 4 official AI Squad visitors" },
  ach_vip_8: { cat: "Squad", name: "All-Squad Bestie", desc: "Meet all 8 official AI Squad visitors" },
  ach_chk_7: { cat: "Streak", name: "7-Day Streak", desc: "Check in 7 cumulative days" },
  ach_chk_30: { cat: "Streak", name: "Monthly MVP", desc: "Check in 30 cumulative days" },
  ach_chk_90: { cat: "Streak", name: "Quarterly Legend", desc: "Check in 90 cumulative days" },
  ach_era_2: { cat: "Ascend", name: "New Era Dawn", desc: "Complete your 1st Era Ascension" },
  ach_era_5: { cat: "Ascend", name: "Eternal Compute Era", desc: "Reach Compute Era V" },
};

const QUEST_EN: Record<string, { label: string; desc: string }> = {
  checkin: { label: "Daily Bunker Check-in", desc: "Streak bonus + 1 Ticket + 120 XP, syncs site check-in points" },
  bunker_upgrade: { label: "Upgrade Any Floor", desc: "Dig or upgrade any stratum (+10 pts + 45 XP)" },
  practice_clear: { label: "429 Stress Drill", desc: "Score 500+ in 30s Stress Drill (+15 bunker pts + site pts)" },
  boss_poke: { label: "Report to Cow Boss", desc: "Tap Cow Boss on B1 10 times (+5 bunker pts + site pts)" },
  kudos_give: { label: "Treat a Neighbor", desc: "Send iced tea kudos to a leaderboard peer (+5 bunker pts + site pts)" },
};

const MILESTONE_EN: Record<string, { label: string; reward: string }> = {
  ms_500m: { label: "Station Weekly 500M", reward: "30 pts + 1 Ticket" },
  ms_2b: { label: "Station Weekly 2B", reward: "50 pts + 1 Ticket + 1 Invite" },
  ms_6b: { label: "Station Weekly 6B", reward: "85 pts + 1 Ticket + 1 Invite" },
  ms_15b: { label: "Station Weekly 15B", reward: "130 pts + 2 Tickets + 1 Invite" },
  ms_35b: { label: "Station Weekly 35B", reward: "200 pts + 2 Tickets + 1 Invite" },
  ms_80b: { label: "Station Weekly 80B", reward: "320 pts + 3 Tickets + 2 Invites" },
};

const TUTORIAL_EN: TutorialStep[] = [
  {
    title: "Welcome to 3A Compute Bunker",
    body: "You are the Director of this underground compute bunker! Floors generate Token Coins (TC) 24/7 for digging B1–B15, training Pony Crew, launching your Starship & Space Station, and conquering planets. Token Coins stay strictly separate from real wallet balance.",
    tip: "Desktop: scroll or drag to explore. Mobile: single-finger pan & pinch to zoom.",
    position: "bottom",
  },
  {
    title: "Claim Your First Offline Yield",
    body: "Your bunker accumulates TC offline (up to 48h with Tech & Relics). Tap the highlighted 'Collect' button at the top-right to claim your yield right away!",
    tip: "Tap live bubbles (iced tea, liquid-cool vents, orange cat, crystals) inside the scene for bonus TC.",
    target: "[data-collect-idle]",
    position: "top",
  },
  {
    title: "Instant Build, 5-Lv Milestones & Eras",
    body: "Open 'Build' below to dig strata (B1–B15) and research 6 bunker technologies with zero wait time. Every 5 levels triggers a milestone boost; Ascend into new Eras to evolve the surface hub and unlock deeper strata!",
    tip: "Click any floor directly on the canvas to open its quick Inspector, upgrade, and equip boost chips.",
    target: '[data-dock="build"]',
    position: "bottom",
  },
  {
    title: "Lv.60 Training, 6★ EX, UR Chips & Squad",
    body: "Open 'Grow' below to train Pony Crew up to Lv.60 using cross-realm currencies, synthesize SR/SSR shards to 6★ EX, dismantle surplus chips to forge Lv.15 UR gear, and level up AI Squad combat rank via real Sub2API calls.",
    tip: "Tap any material chip or missing-material pill to jump straight to its source realm; B3 Gacha is ticket-only (10 SR / 30 SSR pity).",
    target: '[data-dock="crew"]',
    position: "bottom",
  },
  {
    title: "4-Realm Collect All & Token Boost Pool",
    body: "Unlock Starship (StarDust), Space Station (Orbit Alloy & Foundry), and Galaxy Colonies (Helium-3 & 7×5 city-building). Harvest all realms in one tap, and spend your Sub2API Token speedup pool to accelerate Foundry, Voyages & Expeditions!",
    tip: "Press hotkeys 1–6 to open panels, or [ / ] to warp smoothly between all 4 realms.",
    target: '[data-dock="quests"]',
    position: "bottom",
  },
];

export function fmtDurationLocale(sec: number, locale: BunkerLocale): string {
  const s = Math.max(0, Math.ceil(sec));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  if (locale === "en") {
    if (h > 0) return `${h}h ${String(m).padStart(2, "0")}m`;
    return `${m}m ${String(r).padStart(2, "0")}s`;
  }
  if (h > 0) return `${h}时${String(m).padStart(2, "0")}分`;
  return `${m}分${String(r).padStart(2, "0")}秒`;
}

export function localizeEraTitle(era: number, rawTitle: string, locale: BunkerLocale): string {
  if (locale !== "en") return rawTitle;
  const idx = Math.max(0, Math.min(ERA_TITLES_EN.length - 1, (era || 1) - 1));
  return ERA_TITLES_EN[idx];
}

export function localizeVisualTierText(tier: 1 | 2 | 3, locale: BunkerLocale): string {
  if (locale !== "en") return tier === 3 ? "T3 殿堂" : tier === 2 ? "T2 进阶" : "T1 初创";
  return tier === 3 ? "T3 Hall" : tier === 2 ? "T2 Pro" : "T1 Base";
}

export function localizeNextVisualLabel(label: string, locale: BunkerLocale): string {
  if (locale !== "en") return label;
  if (label.includes("T3")) return "T3 Hall Skin";
  if (label.includes("T2")) return "T2 Pro Skin";
  return label;
}

export function localizeOverclockBadge(raw: string, locale: BunkerLocale): string {
  if (locale !== "en") return raw;
  return OVERCLOCK_BADGES_EN[raw] ?? raw;
}

export function localizeStatusText(raw: string, activeNow: boolean, locale: BunkerLocale): string {
  if (locale !== "en") return raw;
  if (activeNow || raw.includes("热敲") || raw.includes("实时")) return "Live Coding";
  if (raw.includes("近期") || raw.includes("待命") || raw.includes("在岗")) return "On Standby";
  return raw;
}

export function localizeModeLabel(mode: string, loadError: string, locale: BunkerLocale): string {
  if (loadError) return locale === "en" ? "Sync failed" : loadError;
  if (locale !== "en") {
    if (mode === "sub2api-embedded" || mode === "sub2api") return "站内实时";
    if (mode === "newapi") return "网关实时";
    if (mode === "demo") return "演示模式";
    return mode;
  }
  if (mode === "sub2api-embedded" || mode === "sub2api") return "Live Sync";
  if (mode === "newapi") return "Gateway Live";
  if (mode === "demo") return "Demo Mode";
  return mode;
}

export function localizeRewardSummary(raw: string, locale: BunkerLocale): string {
  if (locale !== "en" || !raw) return raw;
  return raw
    .replace(/全服本周/g, "Server Weekly")
    .replace(/产速/g, "Yield")
    .replace(/扭蛋币/g, "Tickets")
    .replace(/邀请函/g, "Invites")
    .replace(/星核/g, "Star Cores")
    .replace(/芯片粉尘/g, "Chip Dust")
    .replace(/晋升徽章/g, "Promo Badges")
    .replace(/晶格核心/g, "Lattice Cores")
    .replace(/算力信标/g, "Compute Beacons")
    .replace(/超导冰晶/g, "Cryo Crystals")
    .replace(/星际基因/g, "Xeno Genes")
    .replace(/词元币/g, "TC")
    .replace(/站内积分/g, "Site pts")
    .replace(/积分/g, "TC")
    .replace(/经验/g, "XP")
    .replace(/随机芯片/g, "Random Chip")
    .replace(/小马碎片/g, "Crew Shard");
}

export function localizeServerMessage(raw: string, locale: BunkerLocale): string {
  if (locale !== "en" || !raw) return raw;
  const exact: Record<string, string> = {
    "芯片已插装生效": "Chip equipped",
    "已卸下芯片": "Chip unequipped",
    "新小马已报到": "New crew member recruited",
    "已调回待命": "Crew set to free patrol",
    "远征小队已出发，返航后即可领取战利品": "Expedition dispatched — claim loot on return",
    "远征战利品已入库": "Expedition loot claimed",
    "已解锁新楼层": "Stratum excavated",
    "楼层升级完成": "Floor upgraded",
    "状态刷新失败": "Sync failed",
    "操作失败": "Action failed",
    "接待失败": "Failed to greet visitor",
    "投喂失败": "Failed to send treat",
    "邀请失败": "Invite failed",
    "飞升失败": "Ascension failed",
    "奇点炉心调谐失败": "Core Overdrive tuning failed",
    "炼丹失败": "Alchemy brew failed",
    "压力测试启动失败": "Stress drill failed to start",
    "暂无可领取的离线产出": "No offline yield ready yet",
    "免费秒完已生效": "Free instant finish completed",
    "免费秒完施工已生效": "Free instant finish completed",
    "算力加速已注入": "Compute speedup applied",
    "兑换成功 +1 扭蛋币": "Exchanged +1 Gacha Ticket",
    "芯片分解完成": "Chip dismantled into Dust",
    "天团位阶突破成功": "AI Squad rank breakthrough complete",
    "工坊产线已启动": "Foundry production started",
    "工坊成品已入库": "Foundry output claimed",
    "太空站外派调度已更新": "Station crew dispatch updated",
  };
  if (exact[raw]) return exact[raw];
  return raw
    .replace(/词元币不足/g, "Insufficient TC")
    .replace(/积分不足/g, "Insufficient TC")
    .replace(/星核不足/g, "Insufficient Star Cores")
    .replace(/芯片粉尘不足/g, "Insufficient Chip Dust")
    .replace(/晋升徽章不足/g, "Insufficient Promo Badges")
    .replace(/晶格核心不足/g, "Insufficient Lattice Cores")
    .replace(/算力信标不足/g, "Insufficient Compute Beacons")
    .replace(/今日已达上限/g, "Daily cap reached")
    .replace(/扭蛋币/g, "Tickets")
    .replace(/邀请函/g, "Invites")
    .replace(/星核/g, "Star Cores")
    .replace(/小马碎片/g, "Crew Shards")
    .replace(/站内积分/g, "Site pts")
    .replace(/词元币/g, "TC")
    .replace(/积分/g, "TC")
    .replace(/级/g, "Lv")
    .replace(/次/g, "x")
    .replace(/枚/g, "");
}

export interface BunkerI18nContextValue {
  locale: BunkerLocale;
  isEn: boolean;
  t: (zh: string, en: string) => string;
  fmtDur: (sec: number) => string;
  floorText: (f: Pick<BunkerFloorView, "id" | "code" | "name" | "subtitle" | "tierName" | "level">) => {
    code: string;
    name: string;
    subtitle: string;
    tierName: string;
  };
  crewText: (c: Pick<CrewView, "id" | "name" | "role" | "trait">) => { name: string; role: string; trait: string };
  synergyText: (s: Pick<CrewSynergyView, "id" | "name" | "desc" | "banter" | "crewIds" | "crewNames">) => {
    name: string;
    desc: string;
    banter: [string, string];
    crewNames: [string, string];
  };
  chipText: (c: { id: string; name: string; setId: string; setName: string; effectLabel: string }) => {
    name: string;
    setName: string;
    effectLabel: string;
  };
  chipSetText: (cs: Pick<ChipSetView, "id" | "name" | "bonusSummary" | "tier2Active" | "tier4Active">) => {
    name: string;
    bonusSummary: string;
  };
  techText: (tc: Pick<TechView, "id" | "name" | "desc" | "level" | "currentEffect">) => {
    name: string;
    desc: string;
    currentEffect: string;
  };
  relicText: (r: Pick<RelicView, "id" | "name" | "desc" | "level" | "currentEffect">) => {
    name: string;
    desc: string;
    currentEffect: string;
  };
  vipText: (v: Pick<AiVipView, "id" | "name" | "title" | "quote" | "bondQuote" | "favDrink" | "advisorTitle" | "advisorPassive">) => {
    name: string;
    title: string;
    quote: string;
    bondQuote: string;
    favDrink: string;
    favShort: string;
    advisorTitle: string;
    advisorPassive: string;
  };
  vipNameById: (id: string, fallback: string) => string;
  crewNameById: (id: string, fallback: string) => string;
  recipeText: (id: string, fallback: { name: string; summary: string; flavor: string; hint?: string }) => {
    name: string;
    short: string;
    summary: string;
    flavor: string;
    hint: string;
  };
  expeditionText: (m: Pick<ExpeditionMissionDef, "id" | "name" | "durationLabel" | "summary">) => {
    name: string;
    durationLabel: string;
    summary: string;
  };
  achievementText: (a: { id: string; category: string; name: string; desc: string }) => {
    category: string;
    name: string;
    desc: string;
  };
  questText: (q: { key: string; label: string; description: string }) => { label: string; description: string };
  milestoneText: (m: { id: string; label: string; rewardSummary: string }) => { label: string; rewardSummary: string };
  eraTitle: (era: number, raw: string) => string;
  overclockBadge: (raw: string) => string;
  visualTierLabel: (tier: 1 | 2 | 3) => string;
  nextVisualLabel: (raw: string) => string;
  statusText: (raw: string, activeNow: boolean) => string;
  rewardSummary: (raw: string) => string;
  serverMsg: (raw: string) => string;
  tutorialSteps: TutorialStep[];
}

export function createBunkerI18n(locale: BunkerLocale): BunkerI18nContextValue {
  const isEn = locale === "en";
  return {
    locale,
    isEn,
    t: (zh, en) => (isEn ? en : zh),
    fmtDur: (sec) => fmtDurationLocale(sec, locale),
    floorText: (f) => {
      if (!isEn) return { code: f.code, name: f.name, subtitle: f.subtitle, tierName: f.tierName };
      const e = FLOOR_EN[f.id];
      if (!e) return { code: f.code, name: f.name, subtitle: f.subtitle, tierName: f.tierName };
      const tierIdx = Math.max(0, Math.min(e.tiers.length - 1, (f.level || 1) - 1));
      return { code: e.code, name: e.name, subtitle: e.subtitle, tierName: e.tiers[tierIdx] };
    },
    crewText: (c) => {
      if (!isEn) return { name: c.name, role: c.role, trait: c.trait };
      return CREW_EN[c.id] ?? { name: c.name, role: c.role, trait: c.trait };
    },
    synergyText: (s) => {
      if (!isEn) return { name: s.name, desc: s.desc, banter: s.banter, crewNames: s.crewNames };
      const e = SYNERGY_EN[s.id];
      const n0 = CREW_EN[s.crewIds[0]]?.name ?? s.crewNames[0];
      const n1 = CREW_EN[s.crewIds[1]]?.name ?? s.crewNames[1];
      return {
        name: e?.name ?? s.name,
        desc: e?.desc ?? s.desc,
        banter: e?.banter ?? s.banter,
        crewNames: [n0, n1],
      };
    },
    chipText: (c) => {
      if (!isEn) return { name: c.name, setName: c.setName, effectLabel: c.effectLabel };
      const e = CHIP_EN[c.id];
      const s = CHIP_SET_EN[c.setId];
      return {
        name: e?.name ?? c.name,
        setName: s?.name ?? c.setName,
        effectLabel: e?.effect ?? c.effectLabel,
      };
    },
    chipSetText: (cs) => {
      if (!isEn) return { name: cs.name, bonusSummary: cs.bonusSummary };
      const s = CHIP_SET_EN[cs.id];
      if (!s) return { name: cs.name, bonusSummary: cs.bonusSummary };
      return {
        name: s.name,
        bonusSummary: `${s.tier2} · ${s.tier4}`,
      };
    },
    techText: (tc) => {
      if (!isEn) return { name: tc.name, desc: tc.desc, currentEffect: tc.currentEffect };
      const e = TECH_EN[tc.id];
      if (!e) return { name: tc.name, desc: tc.desc, currentEffect: tc.currentEffect };
      return { name: e.name, desc: e.desc, currentEffect: tc.level > 0 ? e.eff(tc.level) : "Inactive" };
    },
    relicText: (r) => {
      if (!isEn) return { name: r.name, desc: r.desc, currentEffect: r.currentEffect };
      const e = RELIC_EN[r.id];
      if (!e) return { name: r.name, desc: r.desc, currentEffect: r.currentEffect };
      return { name: e.name, desc: e.desc, currentEffect: r.level > 0 ? e.eff(r.level) : "Inactive" };
    },
    vipText: (v) => {
      if (!isEn) {
        return {
          name: v.name,
          title: v.title,
          quote: v.quote,
          bondQuote: v.bondQuote,
          favDrink: v.favDrink,
          favShort: v.favDrink.slice(-2),
          advisorTitle: v.advisorTitle,
          advisorPassive: v.advisorPassive,
        };
      }
      const e = VIP_EN[v.id];
      if (!e) {
        return {
          name: v.name,
          title: v.title,
          quote: v.quote,
          bondQuote: v.bondQuote,
          favDrink: v.favDrink,
          favShort: "Treat",
          advisorTitle: v.advisorTitle,
          advisorPassive: v.advisorPassive,
        };
      }
      return e;
    },
    vipNameById: (id, fallback) => (isEn ? VIP_EN[id]?.name ?? fallback : fallback),
    crewNameById: (id, fallback) => (isEn ? CREW_EN[id]?.name ?? fallback : fallback),
    recipeText: (id, fb) => {
      if (!isEn) return { name: fb.name, short: fb.name.slice(0, 4), summary: fb.summary, flavor: fb.flavor, hint: fb.hint || "" };
      const e = RECIPE_EN[id];
      if (!e) return { name: fb.name, short: fb.name.slice(0, 5), summary: fb.summary, flavor: fb.flavor, hint: fb.hint || "" };
      return e;
    },
    expeditionText: (m) => {
      if (!isEn) return { name: m.name, durationLabel: m.durationLabel, summary: m.summary };
      const e = EXPEDITION_EN[m.id];
      if (!e) return { name: m.name, durationLabel: m.durationLabel, summary: m.summary };
      return { name: e.name, durationLabel: e.duration, summary: e.summary };
    },
    achievementText: (a) => {
      if (!isEn) return { category: a.category, name: a.name, desc: a.desc };
      const e = ACH_EN[a.id];
      if (!e) return { category: a.category, name: a.name, desc: a.desc };
      return { category: e.cat, name: e.name, desc: e.desc };
    },
    questText: (q) => {
      if (!isEn) return { label: q.label, description: q.description };
      const e = QUEST_EN[q.key];
      return e ? { label: e.label, description: e.desc } : { label: q.label, description: q.description };
    },
    milestoneText: (m) => {
      if (!isEn) return { label: m.label, rewardSummary: m.rewardSummary };
      const e = MILESTONE_EN[m.id];
      return e ? { label: e.label, rewardSummary: e.reward } : { label: m.label, rewardSummary: localizeRewardSummary(m.rewardSummary, locale) };
    },
    eraTitle: (era, raw) => localizeEraTitle(era, raw, locale),
    overclockBadge: (raw) => localizeOverclockBadge(raw, locale),
    visualTierLabel: (tier) => localizeVisualTierText(tier, locale),
    nextVisualLabel: (raw) => localizeNextVisualLabel(raw, locale),
    statusText: (raw, activeNow) => localizeStatusText(raw, activeNow, locale),
    rewardSummary: (raw) => localizeRewardSummary(raw, locale),
    serverMsg: (raw) => localizeServerMessage(raw, locale),
    tutorialSteps: isEn ? TUTORIAL_EN : TUTORIAL_STEPS,
  };
}

const DEFAULT_I18N = createBunkerI18n("zh-CN");
const BunkerI18nContext = createContext<BunkerI18nContextValue>(DEFAULT_I18N);

export function BunkerI18nProvider({ locale, children }: { locale: BunkerLocale; children: ReactNode }) {
  const value = createBunkerI18n(locale);
  return <BunkerI18nContext.Provider value={value}>{children}</BunkerI18nContext.Provider>;
}

export function useBunkerI18n(): BunkerI18nContextValue {
  return useContext(BunkerI18nContext);
}
