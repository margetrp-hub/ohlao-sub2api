/**
 * OHLao Craft UI v1.28.0 — Tactile Micro-Interaction & Upgrade FX Overlay
 * - Point-of-click metallic ripple without clipping external badges
 * - Floating micro-delta callouts above clicked upgrade/claim buttons
 * - Curved Bezier flying resource orbs homing into HUD gauges
 * - Cinematic non-blocking obsidian-brass Evolution / Milestone ribbon
 * - 100% GPU-composited, auto-cleaned, prefers-reduced-motion safe, ZERO hover shift
 */

export type FxTone = "gold" | "cyan" | "ok";

function prefersReducedMotion(): boolean {
  return typeof window !== "undefined" && Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)").matches);
}

function escHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function ensureOverlayHost(root: HTMLElement): HTMLElement {
  const vp = root.querySelector<HTMLElement>(".bunker-viewport") ?? root;
  let host = vp.querySelector<HTMLElement>("[data-fx-overlay]");
  if (!host) {
    host = document.createElement("div");
    host.className = "fx-overlay-layer";
    host.setAttribute("data-fx-overlay", "");
    host.setAttribute("aria-hidden", "true");
    vp.appendChild(host);
  }
  return host;
}

const RIPPLE_SELECTOR =
  ".action-btn, .collect-btn, .dock-btn, .square-btn, .airdrop-hud-btn, .fever-hud-btn, .zoom-btn, .spring-seg-btn, .gauge-cell, .alchemy-pill, .alchemy-combo-cell, .realm-btn, .close-btn, .next-goal-bar, .starship-vip-chip, .pillar-mini-card, .micro-pill.is-link, .cult-strip-toggle, .toast-undo-btn";

/**
 * Delegated specular porcelain rim-light tracker (zero per-card listener leak).
 * Returns a cleanup disposer for React useEffect.
 */
export function installCraftSpotlightTracker(root: HTMLElement): () => void {
  let activeCard: HTMLElement | null = null;
  let rafId = 0;
  let lastX = 0;
  let lastY = 0;

  const flush = () => {
    rafId = 0;
    if (!activeCard) return;
    const rect = activeCard.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    activeCard.style.setProperty("--ui-kx", `${(lastX - rect.left).toFixed(1)}px`);
    activeCard.style.setProperty("--ui-ky", `${(lastY - rect.top).toFixed(1)}px`);
  };

  const onPointerMove = (e: PointerEvent) => {
    if (e.pointerType === "touch") return;
    const target = e.target as HTMLElement | null;
    const card = target?.closest<HTMLElement>(".craft-surface") ?? null;
    if (!card) {
      activeCard = null;
      return;
    }
    activeCard = card;
    lastX = e.clientX;
    lastY = e.clientY;
    if (!rafId) rafId = requestAnimationFrame(flush);
  };

  root.addEventListener("pointermove", onPointerMove, { passive: true });
  return () => {
    root.removeEventListener("pointermove", onPointerMove);
    if (rafId) cancelAnimationFrame(rafId);
  };
}

/**
 * Delegated tactile point-of-click ripple system.
 * Uses an isolated inner `.fx-ripple-clip` so buttons with overflow badges (like `.dock-btn`) never clip.
 * Returns a cleanup disposer for React useEffect.
 */
export function installButtonRippleSystem(root: HTMLElement): () => void {
  const onPointerDown = (e: PointerEvent) => {
    if (prefersReducedMotion()) return;
    const target = e.target as HTMLElement | null;
    const btn = target?.closest<HTMLElement>(RIPPLE_SELECTOR);
    if (!btn || (btn as HTMLButtonElement).disabled) return;

    const rect = btn.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    let clip = btn.querySelector<HTMLElement>(":scope > .fx-ripple-clip");
    if (!clip) {
      clip = document.createElement("span");
      clip.className = "fx-ripple-clip";
      clip.setAttribute("aria-hidden", "true");
      btn.appendChild(clip);
    }

    const size = Math.max(rect.width, rect.height) * 1.45;
    const x = e.clientX > 0 ? e.clientX - rect.left : rect.width * 0.5;
    const y = e.clientY > 0 ? e.clientY - rect.top : rect.height * 0.5;
    const isCyan = btn.classList.contains("is-cyan");

    const wave = document.createElement("span");
    wave.className = `fx-ripple-wave${isCyan ? " is-cyan" : ""}`;
    wave.style.width = `${size.toFixed(1)}px`;
    wave.style.height = `${size.toFixed(1)}px`;
    wave.style.left = `${(x - size * 0.5).toFixed(1)}px`;
    wave.style.top = `${(y - size * 0.5).toFixed(1)}px`;
    clip.appendChild(wave);

    window.setTimeout(() => wave.remove(), 520);
  };

  root.addEventListener("pointerdown", onPointerDown, { passive: true });
  return () => {
    root.removeEventListener("pointerdown", onPointerDown);
  };
}

/**
 * Spawns a crisp floating delta pill (e.g. "Lv.1 -> Lv.2  +16/时") above the anchor element or viewport coords.
 */
export function spawnFloatingDelta(
  root: HTMLElement,
  anchor: HTMLElement | { x: number; y: number } | null,
  text: string,
  tone: FxTone = "gold",
): void {
  if (!text) return;
  const vp = root.querySelector<HTMLElement>(".bunker-viewport") ?? root;
  const vpRect = vp.getBoundingClientRect();
  const host = ensureOverlayHost(root);

  let cx = vpRect.width * 0.5;
  let cy = vpRect.height * 0.45;
  if (anchor instanceof HTMLElement) {
    const r = anchor.getBoundingClientRect();
    if (r.width > 0 || r.height > 0) {
      cx = r.left - vpRect.left + r.width * 0.5;
      const topY = r.top - vpRect.top;
      cy = topY < 76 ? r.bottom - vpRect.top + 28 : topY - 10;
    }
  } else if (anchor) {
    cx = anchor.x;
    cy = anchor.y < 76 ? anchor.y + 44 : anchor.y - 14;
  }

  cx = Math.max(92, Math.min(vpRect.width - 92, cx));
  cy = Math.max(58, Math.min(vpRect.height - 64, cy));

  const pill = document.createElement("div");
  pill.className = `fx-delta-pill is-${tone}`;
  pill.textContent = text;
  pill.style.left = `${cx.toFixed(1)}px`;
  pill.style.top = `${cy.toFixed(1)}px`;
  host.appendChild(pill);

  window.setTimeout(() => pill.remove(), prefersReducedMotion() ? 650 : 1250);
}

/**
 * Launches glowing curved-arc energy orbs from a click source into a HUD counter gauge.
 */
export function spawnFlyingOrbs(
  root: HTMLElement,
  from: HTMLElement | { x: number; y: number } | null,
  targetSelector: string,
  count = 6,
  tone: FxTone = "gold",
): void {
  if (prefersReducedMotion()) return;
  const vp = root.querySelector<HTMLElement>(".bunker-viewport") ?? root;
  const vpRect = vp.getBoundingClientRect();
  const targetEl = root.querySelector<HTMLElement>(targetSelector);
  if (!targetEl) return;
  const tRect = targetEl.getBoundingClientRect();
  if (tRect.width <= 0 && tRect.height <= 0) return;

  let sx = vpRect.width * 0.5;
  let sy = vpRect.height * 0.52;
  if (from instanceof HTMLElement) {
    const fr = from.getBoundingClientRect();
    if (fr.width > 0 || fr.height > 0) {
      sx = fr.left - vpRect.left + fr.width * 0.5;
      sy = fr.top - vpRect.top + fr.height * 0.5;
    }
  } else if (from) {
    sx = from.x;
    sy = from.y;
  }

  const tx = tRect.left - vpRect.left + tRect.width * 0.5;
  const ty = tRect.top - vpRect.top + tRect.height * 0.5;
  const host = ensureOverlayHost(root);
  const safeCount = Math.max(2, Math.min(12, count));
  const gaugeHost = targetEl.closest<HTMLElement>(".gauge-strip, .telemetry-card") ?? targetEl;

  let hitTriggered = false;
  for (let i = 0; i < safeCount; i += 1) {
    const orb = document.createElement("span");
    orb.className = `fx-fly-orb is-${tone}`;
    host.appendChild(orb);

    const delay = i * 36;
    const duration = 500 + Math.random() * 140;
    const jitterX = (Math.random() - 0.5) * 44;
    const jitterY = (Math.random() - 0.5) * 28;
    const p0x = sx + jitterX * 0.35;
    const p0y = sy + jitterY * 0.35;
    const ctrlX = (p0x + tx) * 0.5 + (Math.random() - 0.5) * 140;
    const ctrlY = Math.min(p0y, ty) - 42 - Math.random() * 58;
    const startAt = performance.now() + delay;

    const tick = (now: number) => {
      if (now < startAt) {
        orb.style.opacity = "0";
        requestAnimationFrame(tick);
        return;
      }
      const rawT = Math.min(1, (now - startAt) / duration);
      // Cubic ease-in-out for brisk launch + magnetic snap into target
      const t = rawT < 0.5 ? 2 * rawT * rawT : 1 - Math.pow(-2 * rawT + 2, 2) / 2;
      const inv = 1 - t;
      const x = inv * inv * p0x + 2 * inv * t * ctrlX + t * t * tx;
      const y = inv * inv * p0y + 2 * inv * t * ctrlY + t * t * ty;
      const scale = rawT < 0.18 ? 0.55 + (rawT / 0.18) * 0.6 : 1.15 - rawT * 0.45;
      const alpha = rawT > 0.85 ? (1 - rawT) / 0.15 : Math.min(1, rawT * 6);

      orb.style.opacity = alpha.toFixed(2);
      orb.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) scale(${scale.toFixed(2)})`;

      if (rawT < 1) {
        requestAnimationFrame(tick);
      } else {
        orb.remove();
        if (!hitTriggered) {
          hitTriggered = true;
          gaugeHost.classList.remove("is-gauge-hit");
          void gaugeHost.offsetWidth;
          gaugeHost.classList.add("is-gauge-hit");
          window.setTimeout(() => gaugeHost.classList.remove("is-gauge-hit"), 460);
        }
      }
    };
    requestAnimationFrame(tick);
  }
}

let ribbonTimer = 0;

/**
 * Displays a non-blocking obsidian-brass celebratory ribbon on major evolution / milestone / ascension.
 */
export function showEvolutionRibbon(
  root: HTMLElement,
  badge: string,
  title: string,
  subtitle: string,
  tone: FxTone = "gold",
): void {
  const host = ensureOverlayHost(root);
  host.querySelectorAll(".fx-evo-ribbon").forEach((n) => n.remove());
  // Hide any overlapping status toast so the obsidian-brass Evolution Ribbon stands alone cleanly
  const activeToast = root.querySelector<HTMLElement>("[data-toast]");
  if (activeToast) {
    activeToast.hidden = true;
    activeToast.classList.remove("is-leaving");
  }
  if (ribbonTimer) window.clearTimeout(ribbonTimer);

  const el = document.createElement("div");
  el.className = `fx-evo-ribbon is-${tone}`;
  el.innerHTML = `
    <span class="fx-evo-badge">${escHtml(badge)}</span>
    <span class="fx-evo-title">${escHtml(title)}</span>
    ${subtitle ? `<span class="fx-evo-sub">${escHtml(subtitle)}</span>` : ""}
  `;
  host.appendChild(el);

  ribbonTimer = window.setTimeout(() => {
    el.classList.add("is-leaving");
    window.setTimeout(() => el.remove(), 260);
  }, 2100);
}

let warpTimer = 0;

/**
 * Plays a sleek 340ms GPU-composited Realm Warp Curtain & destination emblem sweep
 * when switching between Bunker / Starship / Space Station / Planetary Colony.
 */
export function playRealmWarpTransition(
  root: HTMLElement,
  tone: "gold" | "cyan" | "emerald" | "amber",
  label: string,
  sub?: string,
): void {
  if (prefersReducedMotion()) return;
  const host = ensureOverlayHost(root);
  host.querySelectorAll(".fx-realm-warp").forEach((n) => n.remove());
  if (warpTimer) window.clearTimeout(warpTimer);

  const el = document.createElement("div");
  el.className = `fx-realm-warp is-${tone}`;
  el.innerHTML = `
    <div class="fx-realm-warp-veil"></div>
    <div class="fx-realm-warp-sweep"></div>
    <div class="fx-realm-warp-badge">
      <span class="fx-realm-warp-title">${escHtml(label)}</span>
      ${sub ? `<span class="fx-realm-warp-sub">${escHtml(sub)}</span>` : ""}
    </div>
  `;
  host.appendChild(el);

  warpTimer = window.setTimeout(() => {
    el.remove();
  }, 560);
}

/**
 * Expanding golden/cyan shockwave ring + upward spark burst for Lv.10/20/30/40/50/60 milestones & star-ups.
 */
export function spawnMilestoneBurst(
  root: HTMLElement,
  anchor: HTMLElement | { x: number; y: number } | null,
  label: string,
  tone: FxTone = "gold",
): void {
  spawnFloatingDelta(root, anchor, label, tone);
  if (prefersReducedMotion()) return;
  const vp = root.querySelector<HTMLElement>(".bunker-viewport") ?? root;
  const vpRect = vp.getBoundingClientRect();
  const host = ensureOverlayHost(root);

  let cx = vpRect.width * 0.5;
  let cy = vpRect.height * 0.48;
  if (anchor instanceof HTMLElement) {
    const r = anchor.getBoundingClientRect();
    if (r.width > 0 || r.height > 0) {
      cx = r.left - vpRect.left + r.width * 0.5;
      cy = r.top - vpRect.top + r.height * 0.5;
    }
  } else if (anchor) {
    cx = anchor.x;
    cy = anchor.y;
  }

  const ring = document.createElement("span");
  ring.className = `fx-shockwave-ring is-${tone}`;
  ring.style.left = `${cx.toFixed(1)}px`;
  ring.style.top = `${cy.toFixed(1)}px`;
  host.appendChild(ring);
  window.setTimeout(() => ring.remove(), 620);
}

/**
 * Staggered multi-currency waterfall callouts + flying orbs for 4-Realm One-Click Empire Collect.
 */
export function spawnEmpireWaterfall(
  root: HTMLElement,
  anchor: HTMLElement | { x: number; y: number } | null,
  items: Array<{ text: string; tone: FxTone }>,
): void {
  if (!items.length) return;
  const vp = root.querySelector<HTMLElement>(".bunker-viewport") ?? root;
  const vpRect = vp.getBoundingClientRect();
  let bx = vpRect.width * 0.55;
  let by = 92;
  if (anchor instanceof HTMLElement) {
    const r = anchor.getBoundingClientRect();
    if (r.width > 0 || r.height > 0) {
      bx = r.left - vpRect.left + r.width * 0.5;
      by = r.bottom - vpRect.top + 18;
    }
  } else if (anchor) {
    bx = anchor.x;
    by = Math.max(82, anchor.y + 16);
  }

  items.slice(0, 6).forEach((item, idx) => {
    window.setTimeout(() => {
      spawnFloatingDelta(
        root,
        { x: bx + (idx % 2 === 0 ? -18 : 18), y: by + idx * 24 },
        item.text,
        item.tone,
      );
    }, idx * 95);
  });
  spawnFlyingOrbs(root, anchor, "[data-hud-points]", Math.min(12, 4 + items.length * 2), "gold");
}

/**
 * Briefly spotlights a destination card/button after a Missing-Material 1-click jump.
 */
export function spotlightJumpTarget(root: HTMLElement, selector: string): void {
  window.setTimeout(() => {
    const el = root.querySelector<HTMLElement>(selector);
    if (!el) return;
    el.scrollIntoView({ behavior: prefersReducedMotion() ? "auto" : "smooth", block: "center" });
    el.classList.remove("is-jump-spotlight");
    void el.offsetWidth;
    el.classList.add("is-jump-spotlight");
    window.setTimeout(() => el.classList.remove("is-jump-spotlight"), 2000);
  }, 180);
}
