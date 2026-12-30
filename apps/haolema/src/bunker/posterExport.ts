import { createBunkerI18n, type BunkerLocale } from "./i18n";
import type { BrandRuntimeConfig, BunkerAppData, OverclockState } from "./types";

/**
 * Generates an HD 1200x675 dark-obsidian & brushed-brass "Bunker Geek Battle-Report Poster"
 * compositing a live viewport crop of the player's 3A UE5 bunker with key prestige stats.
 */
export function renderBunkerPosterDataUrl(
  sourceCanvas: HTMLCanvasElement,
  data: BunkerAppData,
  overclock: OverclockState,
  totalStationTokensText: string,
  brand?: BrandRuntimeConfig,
  siteName?: string,
  locale: BunkerLocale = "zh-CN",
): string {
  const i18n = createBunkerI18n(locale);
  const isEn = i18n.isEn;
  const emblemText = (brand?.emblem || "OH!").slice(0, 6);
  const titleText = isEn && (!brand?.title || brand.title === "薅乐马算力地堡") ? "Compute Bunker" : (brand?.title || "算力地堡");
  const footerBrand = (siteName || titleText).slice(0, 24);
  const W = 1200;
  const H = 675;
  const off = document.createElement("canvas");
  off.width = W;
  off.height = H;
  const ctx = off.getContext("2d");
  if (!ctx) return "";

  // 1. Deep obsidian-brass radial studio backdrop
  const bg = ctx.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, "#1d140e");
  bg.addColorStop(0.55, "#140e0a");
  bg.addColorStop(1, "#0b0806");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  const glow = ctx.createRadialGradient(W * 0.72, H * 0.25, 20, W * 0.72, H * 0.25, 420);
  glow.addColorStop(0, "rgba(232, 181, 92, 0.16)");
  glow.addColorStop(1, "rgba(0, 0, 0, 0)");
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, W, H);

  // Outer double brushed-brass border
  ctx.strokeStyle = "rgba(217, 164, 78, 0.68)";
  ctx.lineWidth = 2;
  ctx.strokeRect(18, 18, W - 36, H - 36);
  ctx.strokeStyle = "rgba(245, 206, 125, 0.22)";
  ctx.lineWidth = 1;
  ctx.strokeRect(25, 25, W - 50, H - 50);

  // 2. Left Live 3A Bunker Viewport Frame (660 x 565)
  const vx = 44;
  const vy = 55;
  const vw = 660;
  const vh = 565;

  ctx.save();
  ctx.beginPath();
  ctx.roundRect(vx, vy, vw, vh, 12);
  ctx.clip();
  ctx.fillStyle = "#120c08";
  ctx.fillRect(vx, vy, vw, vh);
  if (sourceCanvas.width > 0 && sourceCanvas.height > 0) {
    const srcRatio = sourceCanvas.width / sourceCanvas.height;
    const dstRatio = vw / vh;
    let sx = 0;
    let sy = 0;
    let sw = sourceCanvas.width;
    let sh = sourceCanvas.height;
    if (srcRatio > dstRatio) {
      sw = Math.round(sh * dstRatio);
      sx = Math.round((sourceCanvas.width - sw) * 0.45);
    } else {
      sh = Math.round(sw / dstRatio);
      sy = Math.round((sourceCanvas.height - sh) * 0.25);
    }
    ctx.drawImage(sourceCanvas, sx, sy, sw, sh, vx, vy, vw, vh);
  }
  const vig = ctx.createLinearGradient(0, vy + vh - 110, 0, vy + vh);
  vig.addColorStop(0, "rgba(0,0,0,0)");
  vig.addColorStop(1, "rgba(12,8,6,0.86)");
  ctx.fillStyle = vig;
  ctx.fillRect(vx, vy + vh - 110, vw, 110);

  const eraLabel = i18n.eraTitle(data.bunker.prestige.era, data.bunker.prestige.eraTitle);
  ctx.fillStyle = "#ffe59c";
  ctx.font = "600 18px 'PingFang SC', 'Microsoft YaHei UI', sans-serif";
  ctx.fillText(
    isEn ? `${eraLabel}  |  Depth ${data.bunker.deepestCode}` : `${eraLabel}  |  已掘进至 ${data.bunker.deepestCode}`,
    vx + 20,
    vy + vh - 26,
  );
  ctx.restore();

  ctx.strokeStyle = "#e8b55c";
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.roundRect(vx, vy, vw, vh, 12);
  ctx.stroke();

  // 3. Right Prestige Stats Column
  const rx = 732;
  const rw = W - rx - 44;

  // Brand emblem + title
  ctx.fillStyle = "#e8b55c";
  ctx.beginPath();
  ctx.roundRect(rx, 56, 48, 48, 10);
  ctx.fill();
  ctx.fillStyle = "#1e1208";
  ctx.font = "600 18px 'PingFang SC', 'Microsoft YaHei UI', sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(emblemText, rx + 24, 80);

  ctx.textAlign = "left";
  ctx.fillStyle = "#faecd0";
  ctx.font = "600 26px 'PingFang SC', 'Microsoft YaHei UI', sans-serif";
  ctx.fillText(titleText, rx + 62, 71);
  ctx.fillStyle = "#bfa988";
  ctx.font = "500 14px 'PingFang SC', 'Microsoft YaHei UI', sans-serif";
  ctx.fillText(isEn ? "3A Underground Compute Bunker Report" : "3A 地下算力帝国极客战报", rx + 62, 95);

  // Stat cards grid (2 x 3)
  const b = data.bunker;
  const advisor = b.vips.find((v) => v.id === b.advisorVipId);
  const advText = advisor ? i18n.vipText(advisor) : null;
  const boostedYield = b.overclock ? b.hourlyYield : Math.round(b.hourlyYield * overclock.totalMultiplier);
  const feverSub = b.fever.active
    ? isEn
      ? `Fever ${b.fever.multiplier.toFixed(1)}x Active`
      : `Fever ${b.fever.multiplier.toFixed(1)}x 暴走中`
    : isEn
      ? `Permanent +${b.codex.permanentBonusPct}%`
      : `常驻增益 +${b.codex.permanentBonusPct}%`;
  const cards: Array<[string, string, string]> = isEn
    ? [
        ["Deepest Stratum", b.deepestCode, `Total Lv.${b.totalLevel}${b.coreOverdrive?.rank ? ` · Core +${b.coreOverdrive.rank}` : ""}`],
        ["Prosperity", String(b.prosperity), eraLabel],
        ["Live Hourly Yield", `+${boostedYield}/h`, feverSub],
        ["Token Overclock", `${overclock.totalMultiplier}x`, i18n.overclockBadge(overclock.badgeTitle)],
        ["Chief Advisor", advText ? advText.name : "Open", advText ? advText.advisorTitle : "Sign at Bond Lv.3"],
        ["Codex Collection", `${b.codex.crewCollected + b.codex.chipsCollected + b.codex.vipsMet}/${b.codex.crewTotal + b.codex.chipsTotal + b.codex.vipsTotal}`, `Alchemy ${b.alchemy.discoveredCount}/${b.alchemy.totalRecipes}`],
      ]
    : [
        ["最深掘进层", b.deepestCode, `总建设 Lv.${b.totalLevel}${b.coreOverdrive?.rank ? ` · 超频 +${b.coreOverdrive.rank}` : ""}`],
        ["地堡繁荣度", String(b.prosperity), eraLabel],
        ["实时总产速", `+${boostedYield}/时`, feverSub],
        ["算力超频阶", `${overclock.totalMultiplier}x`, overclock.badgeTitle],
        ["首席驻场顾问", advisor ? advisor.name : "待签约", advisor ? advisor.advisorTitle : "羁绊 Lv.3 可签约"],
        ["图鉴收集率", `${b.codex.crewCollected + b.codex.chipsCollected + b.codex.vipsMet}/${b.codex.crewTotal + b.codex.chipsTotal + b.codex.vipsTotal}`, `炼丹谱 ${b.alchemy.discoveredCount}/${b.alchemy.totalRecipes}`],
      ];

  const cw = (rw - 14) / 2;
  const ch = 104;
  cards.forEach(([label, val, sub], idx) => {
    const col = idx % 2;
    const row = Math.floor(idx / 2);
    const cx = rx + col * (cw + 14);
    const cy = 128 + row * (ch + 14);

    ctx.fillStyle = "rgba(38, 27, 19, 0.88)";
    ctx.beginPath();
    ctx.roundRect(cx, cy, cw, ch, 10);
    ctx.fill();
    ctx.strokeStyle = "rgba(217, 164, 78, 0.42)";
    ctx.lineWidth = 1.2;
    ctx.stroke();

    ctx.fillStyle = "#bfa988";
    ctx.font = "500 13px 'PingFang SC', 'Microsoft YaHei UI', sans-serif";
    ctx.fillText(label, cx + 14, cy + 24);

    ctx.fillStyle = idx === 3 ? "#5ce6ff" : "#f7cf78";
    ctx.font = "600 24px 'PingFang SC', 'Microsoft YaHei UI', sans-serif";
    ctx.fillText(val, cx + 14, cy + 56);

    ctx.fillStyle = "#e8dcc8";
    ctx.font = "400 12px 'PingFang SC', 'Microsoft YaHei UI', sans-serif";
    ctx.fillText(sub, cx + 14, cy + 84);
  });

  // Bottom footer bar
  const fy = 502;
  ctx.fillStyle = "rgba(28, 20, 14, 0.92)";
  ctx.beginPath();
  ctx.roundRect(rx, fy, rw, 118, 10);
  ctx.fill();
  ctx.strokeStyle = "rgba(92, 230, 255, 0.42)";
  ctx.lineWidth = 1.2;
  ctx.stroke();

  ctx.fillStyle = "#8ef0ff";
  ctx.font = "600 15px 'PingFang SC', 'Microsoft YaHei UI', sans-serif";
  ctx.fillText(
    isEn ? `Station 7d Compute Burn: ${totalStationTokensText} Tokens` : `全站近 7 日共燃算力：${totalStationTokensText} Tokens`,
    rx + 16,
    fy + 30,
  );

  ctx.fillStyle = "#faecd0";
  ctx.font = "500 13px 'PingFang SC', 'Microsoft YaHei UI', sans-serif";
  const activeSyn = b.synergies.filter((s) => s.active).map((s) => i18n.synergyText(s).name);
  ctx.fillText(
    activeSyn.length > 0
      ? isEn
        ? `Active Synergies: ${activeSyn.slice(0, 2).join(" / ")}`
        : `激活羁绊：${activeSyn.slice(0, 2).join(" / ")}`
      : isEn
        ? `Best Streak ${b.streak.best}d  |  Star Cores ${b.prestige.starCores}`
        : `累计连签 ${b.streak.best} 天  |  星核 ${b.prestige.starCores} 枚`,
    rx + 16,
    fy + 62,
  );

  ctx.fillStyle = "#bfa988";
  ctx.font = "400 12px 'PingFang SC', 'Microsoft YaHei UI', sans-serif";
  ctx.fillText(
    isEn ? `Report Date: ${data.day}  |  ${footerBrand} 3A Compute Bunker` : `战报生成日期：${data.day}  |  ${footerBrand} 3A Compute Bunker`,
    rx + 16,
    fy + 92,
  );

  return off.toDataURL("image/png");
}
