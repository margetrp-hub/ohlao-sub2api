import {
  mountDitherCanvas,
  splitSlotCharacters,
  trackDualSpringIndicator,
  type DitherCanvasHandle,
  type DitherMode,
  type SlotCounterSplitResult,
} from "@ai-design-system/effects";
import { escapeHTML } from "./icons";

export interface SlotCounterOptions {
  decimals?: number;
  prefix?: string;
  suffix?: string;
}

const DIGITS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9];

function buildSlotTokensHtml(split: SlotCounterSplitResult): string {
  return split.tokens
    .map((tok) => {
      if (tok.kind === "digit" && tok.digit !== null) {
        const cells = DIGITS.map((d) => `<span class="ui-slot-counter-cell">${d}</span>`).join("");
        return `<span class="ui-slot-counter-reel" data-slot-key="${escapeHTML(tok.key)}"><span class="ui-slot-counter-strip" style="--ui-slot-digit: ${tok.digit}">${cells}</span></span>`;
      }
      if (tok.kind === "prefix" || tok.kind === "suffix") {
        return `<span class="ui-slot-counter-affix">${escapeHTML(tok.char)}</span>`;
      }
      return `<span class="ui-slot-counter-sep">${escapeHTML(tok.char)}</span>`;
    })
    .join("");
}

/**
 * 渲染 OHLao Craft UI 老虎机数字滚动器（UiSlotCounter HTML 结构，配套 effects.css .ui-slot-counter）。
 */
export function renderSlotCounterHtml(
  slotId: string,
  value: number,
  options: SlotCounterOptions = {},
): string {
  const decimals = options.decimals ?? 0;
  const prefix = options.prefix ?? "";
  const suffix = options.suffix ?? "";
  const split = splitSlotCharacters(value, decimals, prefix, suffix);
  return `
    <span
      class="ui-slot-counter hlm-slot-counter"
      data-slot-id="${escapeHTML(slotId)}"
      data-slot-sig="${escapeHTML(split.formatted)}"
      aria-label="${escapeHTML(split.formatted)}"
    >
      <span class="ui-slot-counter-visual" aria-hidden="true">${buildSlotTokensHtml(split)}</span>
    </span>
  `;
}

/**
 * 增量更新已挂载的 UiSlotCounter；仅在位数结构变化时重建滚轮，否则更新 --ui-slot-digit 触发弹性滚动。
 */
export function syncSlotCounter(
  host: HTMLElement | null | undefined,
  value: number,
  options: SlotCounterOptions = {},
): void {
  if (!host) return;
  const decimals = options.decimals ?? 0;
  const prefix = options.prefix ?? "";
  const suffix = options.suffix ?? "";
  const split = splitSlotCharacters(value, decimals, prefix, suffix);
  if (host.dataset.slotSig === split.formatted) return;

  const visual = host.querySelector<HTMLElement>(".ui-slot-counter-visual");
  if (!visual) return;

  const existingKeys = Array.from(
    visual.querySelectorAll<HTMLElement>("[data-slot-key]"),
  ).map((el) => el.dataset.slotKey ?? "");
  const nextDigitKeys = split.tokens
    .filter((tok) => tok.kind === "digit")
    .map((tok) => tok.key);

  const sameShape =
    existingKeys.length === nextDigitKeys.length &&
    existingKeys.every((key, idx) => key === nextDigitKeys[idx]);

  host.dataset.slotSig = split.formatted;
  host.setAttribute("aria-label", split.formatted);

  if (!sameShape) {
    visual.innerHTML = buildSlotTokensHtml(split);
    return;
  }

  for (const tok of split.tokens) {
    if (tok.kind !== "digit" || tok.digit === null) continue;
    const reel = visual.querySelector<HTMLElement>(`[data-slot-key="${tok.key}"]`);
    const strip = reel?.querySelector<HTMLElement>(".ui-slot-counter-strip");
    if (strip) {
      strip.style.setProperty("--ui-slot-digit", String(tok.digit));
    }
  }
}

/**
 * 绑定双弹簧分段指示器（来自 @ai-design-system/effects trackDualSpringIndicator）。
 */
export function bindDualSpringSegmented(
  host: HTMLElement,
  selector = '[aria-pressed="true"], .is-active',
): () => void {
  host.dataset.uiDualSpring = "true";
  return trackDualSpringIndicator(host, {
    selector,
    leadingStiffness: 380,
    leadingDamping: 29,
    trailingStiffness: 195,
    trailingDamping: 22,
  });
}

/**
 * 绑定指针聚光跟踪（驱动 effects.css .ui-spotlight --ui-spot-x / --ui-spot-y）。
 */
export function bindSpotlightSurface(host: HTMLElement): () => void {
  let rafId = 0;
  let nextX = 50;
  let nextY = 50;

  const flush = () => {
    rafId = 0;
    host.style.setProperty("--ui-spot-x", `${nextX.toFixed(1)}%`);
    host.style.setProperty("--ui-spot-y", `${nextY.toFixed(1)}%`);
  };

  const onMove = (event: PointerEvent) => {
    if (event.pointerType === "touch") return;
    const rect = host.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    nextX = Math.max(0, Math.min(100, ((event.clientX - rect.left) / rect.width) * 100));
    nextY = Math.max(0, Math.min(100, ((event.clientY - rect.top) / rect.height) * 100));
    if (!rafId) {
      rafId = requestAnimationFrame(flush);
    }
  };

  const onLeave = () => {
    nextX = 50;
    nextY = 50;
    if (!rafId) {
      rafId = requestAnimationFrame(flush);
    }
  };

  flush();
  host.addEventListener("pointermove", onMove, { passive: true });
  host.addEventListener("pointerleave", onLeave, { passive: true });

  return () => {
    if (rafId) cancelAnimationFrame(rafId);
    host.removeEventListener("pointermove", onMove);
    host.removeEventListener("pointerleave", onLeave);
  };
}

export interface CraftDitherOptions {
  mode?: DitherMode;
  color?: string;
  intensity?: number;
  paused?: boolean;
  pointerTarget?: HTMLElement | null;
}

/**
 * 挂载设计仓库的 WebGL2 / Canvas2D 自适应点阵物理纹理底图（mountDitherCanvas）。
 */
export function attachCraftDitherBackdrop(
  host: HTMLElement,
  options: CraftDitherOptions = {},
): DitherCanvasHandle | null {
  if (typeof window === "undefined") return null;
  try {
    host.style.position = "absolute";
    host.style.inset = "0";
    host.style.width = "100%";
    host.style.height = "100%";
    host.style.minHeight = "0";
    host.style.pointerEvents = "none";
    const handle = mountDitherCanvas(host, {
      mode: options.mode ?? "halftone",
      color: options.color ?? "#dcc080",
      intensity: options.intensity ?? 0.34,
      paused: options.paused ?? true,
      pointerTarget: options.pointerTarget ?? host,
    });
    const canvas = host.querySelector("canvas");
    if (canvas) {
      canvas.style.cssText =
        "position:absolute;inset:0;width:100%;height:100%;display:block;pointer-events:none;";
    }
    return handle;
  } catch {
    return null;
  }
}
