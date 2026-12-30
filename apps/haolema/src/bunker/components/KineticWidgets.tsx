import {
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type MouseEvent,
  type PointerEvent,
  type ReactNode,
} from "react";
import { useBunkerI18n } from "../i18n";

export interface KineticRingSlice {
  id: string;
  label: string;
  value: number;
  maxValue: number;
  countText: string;
  bonusText: string;
  color: string;
}

export interface WaffleCellItem {
  id: string;
  label: string;
  detail: string;
  statusText: string;
  category: string;
  state: "claimed" | "claimable" | "locked";
  color: string;
  onClick?: (anchorEl: HTMLElement) => void;
}

export interface WaterfallStep {
  id: string;
  label: string;
  value: number;
  formattedValue: string;
  detail: string;
  isTotal?: boolean;
  color: string;
}

export interface MilestoneNode {
  id: string;
  shortLabel: string;
  title: string;
  target: number;
  reward: string;
  status: "claimed" | "claimable" | "locked";
}

export interface SpringSegOption<T extends string> {
  value: T;
  label: ReactNode;
  dataAttr?: Record<string, string>;
  compact?: boolean;
}

const DIGITS = ["0", "1", "2", "3", "4", "5", "6", "7", "8", "9"] as const;

function prefersReducedMotion(): boolean {
  return typeof window !== "undefined" && Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)").matches);
}

/* ============================================================================
   1. RollingNumber — Declarative React 19 Digit Slot-Wheel Odometer (Zero CLS)
   ============================================================================ */
export function RollingNumber({
  value,
  className = "",
  dataAttrs,
}: {
  value: string;
  className?: string;
  dataAttrs?: Record<string, string>;
}) {
  const reduced = prefersReducedMotion();
  const chars = useMemo(() => Array.from(value), [value]);

  if (reduced) {
    return (
      <span className={className} aria-label={value} {...dataAttrs}>
        {value}
      </span>
    );
  }

  return (
    <span className={`${className} ui-rolling-num`.trim()} aria-label={value} {...dataAttrs}>
      {chars.map((ch, idx) => {
        const isDigit = ch >= "0" && ch <= "9";
        if (isDigit) {
          const digit = Number(ch);
          return (
            <span key={`d-${chars.length - idx}`} className="ui-rolling-slot" aria-hidden="true">
              <span
                className="ui-rolling-ribbon"
                style={{ transform: `translate3d(0, ${-digit * 10}%, 0)` }}
              >
                {DIGITS.map((d) => (
                  <span key={d}>{d}</span>
                ))}
              </span>
            </span>
          );
        }
        return (
          <span key={`s-${idx}-${ch}`} className="ui-rolling-static" aria-hidden="true">
            {ch}
          </span>
        );
      })}
    </span>
  );
}

/* ============================================================================
   2. SpringSegmentedControl — React 19 Spring-Gliding Tab Rail
   ============================================================================ */
interface SegRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

const lastSegRects = new Map<string, SegRect>();

export function SpringSegmentedControl<T extends string>({
  id,
  options,
  value,
  onChange,
  tone = "gold",
}: {
  id: string;
  options: SpringSegOption<T>[];
  value: T;
  onChange: (next: T) => void;
  tone?: "gold" | "cyan";
}) {
  const railRef = useRef<HTMLDivElement | null>(null);
  const thumbRef = useRef<HTMLDivElement | null>(null);

  useLayoutEffect(() => {
    const rail = railRef.current;
    const thumb = thumbRef.current;
    if (!rail || !thumb) return;

    const updateThumb = (allowAnimate: boolean) => {
      const activeBtn = rail.querySelector<HTMLElement>('[data-active="true"]');
      if (!activeBtn) return;
      const target: SegRect = {
        left: activeBtn.offsetLeft,
        top: activeBtn.offsetTop,
        width: activeBtn.offsetWidth,
        height: activeBtn.offsetHeight,
      };
      const prev = lastSegRects.get(id);
      lastSegRects.set(id, target);

      const applyRect = (r: SegRect) => {
        thumb.style.width = `${r.width}px`;
        thumb.style.height = `${r.height}px`;
        thumb.style.transform = `translate3d(${r.left}px, ${r.top}px, 0)`;
      };

      if (rail.scrollWidth > rail.clientWidth + 2) {
        activeBtn.scrollIntoView({ block: "nearest", inline: "center" });
      }

      if (
        allowAnimate &&
        prev &&
        (Math.abs(prev.left - target.left) > 1 ||
          Math.abs(prev.width - target.width) > 1 ||
          Math.abs(prev.top - target.top) > 1)
      ) {
        thumb.style.transition = "none";
        applyRect(prev);
        void thumb.offsetWidth;
        thumb.style.transition = "";
        requestAnimationFrame(() => applyRect(target));
      } else {
        thumb.style.transition = "none";
        applyRect(target);
        requestAnimationFrame(() => {
          thumb.style.transition = "";
        });
      }
    };

    updateThumb(true);
    const onResize = () => updateThumb(false);
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, [id, value, options.length]);

  return (
    <div
      ref={railRef}
      className={`spring-seg${tone === "cyan" ? " is-cyan" : ""}`}
      data-spring-seg={id}
      role="tablist"
    >
      <div ref={thumbRef} className="spring-seg-thumb" aria-hidden="true" />
      {options.map((opt) => {
        const active = opt.value === value;
        return (
          <button
            key={opt.value}
            type="button"
            role="tab"
            aria-selected={active}
            className="spring-seg-btn"
            style={opt.compact ? { height: 26, padding: "0 9px" } : undefined}
            data-active={active ? "true" : "false"}
            onClick={() => onChange(opt.value)}
            {...opt.dataAttr}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}

/* ============================================================================
   3. KineticRing — Declarative Multi-Arc Spring Ring for Codex Collection
   ============================================================================ */
export function KineticRing({
  slices,
  centerTitle,
  centerValue,
  centerSub,
}: {
  slices: KineticRingSlice[];
  centerTitle: string;
  centerValue: string;
  centerSub: string;
}) {
  const [hoveredId, setHoveredId] = useState("");
  const [pinnedId, setPinnedId] = useState("");

  const activeId = hoveredId || pinnedId;
  const radius = 58;
  const cx = 76;
  const cy = 76;
  const circumference = 2 * Math.PI * radius;

  const arcMeta = useMemo(() => {
    const totalMax = Math.max(1, slices.reduce((s, x) => s + Math.max(1, x.maxValue), 0));
    const gap = slices.length > 1 ? 5 : 0;
    let offset = 0;
    return slices.map((sl) => {
      const share = Math.max(1, sl.maxValue) / totalMax;
      const segLen = share * circumference;
      const trackLen = Math.max(4, segLen - gap);
      const fillRatio = sl.maxValue > 0 ? Math.max(0, Math.min(1, sl.value / sl.maxValue)) : 0;
      const fillLen = sl.value > 0 ? Math.max(4, trackLen * fillRatio) : 0;
      const dashOffset = -offset;
      offset += segLen;
      return { sl, trackLen, fillLen, dashOffset };
    });
  }, [slices, circumference]);

  const activeSlice = activeId ? slices.find((s) => s.id === activeId) : undefined;
  const displayTitle = activeSlice ? activeSlice.label : centerTitle;
  const displayVal = activeSlice ? activeSlice.countText : centerValue;
  const displaySub = activeSlice ? activeSlice.bonusText : centerSub;

  const { t } = useBunkerI18n();
  const togglePin = (id: string) => setPinnedId((cur) => (cur === id ? "" : id));

  return (
    <div className="craft-viz-card craft-surface" data-kinetic-ring>
      <div className="ui-kring">
        <div className="ui-kring-visual">
          <svg className="ui-kring-svg" viewBox="0 0 152 152" role="img" aria-label={t("图鉴收藏进度环图", "Codex collection ring")}>
            <g transform={`rotate(-90 ${cx} ${cy})`}>
              {arcMeta.map((a) => {
                const hot = activeId === a.sl.id;
                const dimmed = Boolean(activeId) && !hot;
                return (
                  <g key={a.sl.id}>
                    <circle
                      cx={cx}
                      cy={cy}
                      r={radius}
                      fill="none"
                      stroke="rgba(217, 164, 78, 0.14)"
                      strokeWidth={10}
                      strokeLinecap="round"
                      strokeDasharray={`${a.trackLen.toFixed(2)} ${(circumference - a.trackLen).toFixed(2)}`}
                      strokeDashoffset={a.dashOffset.toFixed(2)}
                    />
                    {a.fillLen > 0 && (
                      <circle
                        className="ui-kring-arc"
                        cx={cx}
                        cy={cy}
                        r={radius}
                        fill="none"
                        stroke={a.sl.color}
                        strokeWidth={hot ? 14 : dimmed ? 9 : 10}
                        strokeLinecap="round"
                        strokeDasharray={`${a.fillLen.toFixed(2)} ${(circumference - a.fillLen).toFixed(2)}`}
                        strokeDashoffset={a.dashOffset.toFixed(2)}
                        style={{
                          opacity: dimmed ? 0.34 : 1,
                          filter: hot ? "drop-shadow(0 0 8px currentColor)" : undefined,
                        }}
                        onPointerEnter={() => setHoveredId(a.sl.id)}
                        onPointerLeave={() => setHoveredId("")}
                        onClick={() => togglePin(a.sl.id)}
                      />
                    )}
                  </g>
                );
              })}
            </g>
          </svg>
          <div className="ui-kring-center">
            <span className="ui-kring-center-lbl">{displayTitle}</span>
            <span className="ui-kring-center-val">{displayVal}</span>
            <span className="ui-kring-center-sub">{displaySub}</span>
          </div>
        </div>
        <ul className="ui-kring-legend">
          {arcMeta.map((a) => {
            const hot = activeId === a.sl.id;
            const dim = Boolean(activeId) && !hot;
            return (
              <li
                key={a.sl.id}
                className="ui-kring-row"
                data-hot={hot ? "true" : "false"}
                data-dim={dim ? "true" : "false"}
                tabIndex={0}
                onPointerEnter={() => setHoveredId(a.sl.id)}
                onPointerLeave={() => setHoveredId("")}
                onClick={() => togglePin(a.sl.id)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    togglePin(a.sl.id);
                  }
                }}
              >
                <span className="ui-kring-row-left">
                  <i className="ui-kring-dot" style={{ background: a.sl.color }} />
                  <span className="ui-kring-row-name">{a.sl.label}</span>
                </span>
                <span className="ui-kring-row-right">
                  <span className="ui-kring-row-cnt">{a.sl.countText}</span>
                  <span className="ui-kring-row-bonus">{a.sl.bonusText}</span>
                </span>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}

/* ============================================================================
   4. MagneticWaffle — Declarative Proximity-Ripple Interactive Matrix
   ============================================================================ */
export function MagneticWaffle({
  id,
  cols,
  title,
  heroValue,
  heroSub,
  cells,
  categories = [],
}: {
  id: string;
  cols: number;
  title: string;
  heroValue: string;
  heroSub: string;
  cells: WaffleCellItem[];
  categories?: Array<{ id: string; label: string; countText: string; color: string }>;
}) {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const [activeCat, setActiveCat] = useState("");
  const reduced = prefersReducedMotion();

  const hoveredCell = hoveredIdx !== null ? cells[hoveredIdx] : undefined;
  const displayTitle = hoveredCell ? hoveredCell.label : title;
  const displayVal = hoveredCell ? hoveredCell.statusText : heroValue;
  const displaySub = hoveredCell ? hoveredCell.detail : heroSub;

  const r0 = hoveredIdx !== null ? Math.floor(hoveredIdx / cols) : -1;
  const c0 = hoveredIdx !== null ? hoveredIdx % cols : -1;

  const handleCellEnter = (e: PointerEvent<HTMLButtonElement>, idx: number) => {
    if (e.pointerType === "touch") return;
    setHoveredIdx(idx);
  };

  return (
    <div className="craft-viz-card craft-surface" data-waffle-root={id}>
      <div className="ui-waffle">
        <div
          className="ui-waffle-grid"
          style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}
          onPointerLeave={() => setHoveredIdx(null)}
        >
          {cells.map((c, idx) => {
            const dim = Boolean(activeCat) && c.category !== activeCat;
            let rippleStyle: CSSProperties = { "--cell-color": c.color } as CSSProperties;
            if (!reduced && hoveredIdx !== null) {
              const r = Math.floor(idx / cols);
              const col = idx % cols;
              const dist = Math.hypot(r - r0, col - c0);
              if (dist < 2.2) {
                const strength = Math.max(0, 1 - dist / 2.2);
                rippleStyle = {
                  ...rippleStyle,
                  transform: `scale(${(1 + strength * 0.14).toFixed(3)})`,
                  filter: `brightness(${(1 + strength * 0.28).toFixed(2)})`,
                };
              }
            }
            return (
              <button
                key={c.id}
                type="button"
                className={`ui-waffle-cell is-${c.state}`}
                data-dim={dim ? "true" : "false"}
                style={rippleStyle}
                title={`${c.label} ${c.detail} (${c.statusText})`}
                aria-label={`${c.label} ${c.statusText}`}
                onPointerEnter={(e) => handleCellEnter(e, idx)}
                onClick={(e: MouseEvent<HTMLButtonElement>) => c.onClick?.(e.currentTarget)}
              />
            );
          })}
        </div>
        <div className="ui-waffle-side">
          <div className="ui-waffle-hero">
            <div style={{ minWidth: 0 }}>
              <div className="ui-waffle-hero-lbl">{displayTitle}</div>
              <div className="ui-waffle-hero-sub">{displaySub}</div>
            </div>
            <div className="ui-waffle-hero-val">{displayVal}</div>
          </div>
          {categories.length > 0 && (
            <div className="ui-waffle-cats">
              {categories.map((cat) => {
                const hot = activeCat === cat.id;
                const dim = Boolean(activeCat) && !hot;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    className="ui-waffle-cat"
                    data-hot={hot ? "true" : "false"}
                    data-dim={dim ? "true" : "false"}
                    onClick={() => setActiveCat((cur) => (cur === cat.id ? "" : cat.id))}
                  >
                    <span className="ui-kring-row-left">
                      <i className="ui-kring-dot" style={{ background: cat.color }} />
                      <span>{cat.label}</span>
                    </span>
                    <span className="ui-waffle-cat-cnt">{cat.countText}</span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

/* ============================================================================
   5. YieldWaterfall — Declarative Hourly Yield Decomposition SVG Chart
   ============================================================================ */
export function YieldWaterfall({
  steps,
  title,
  defaultNote,
}: {
  steps: WaterfallStep[];
  title: string;
  defaultNote: string;
}) {
  const [hoveredId, setHoveredId] = useState("");
  const width = 520;
  const height = 162;
  const pad = { top: 24, right: 12, bottom: 26, left: 12 };
  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;

  const { bars, connectors } = useMemo(() => {
    let running = 0;
    const computed = steps.map((st) => {
      const start = st.isTotal ? 0 : running;
      const end = st.isTotal ? st.value : running + st.value;
      if (!st.isTotal) running = end;
      return { ...st, start, end };
    });

    const maxVal = Math.max(10, ...computed.map((c) => Math.max(c.start, c.end)));
    const sy = (v: number) => pad.top + plotH - (Math.max(0, v) / (maxVal * 1.12)) * plotH;
    const colW = plotW / Math.max(1, computed.length);
    const barW = Math.min(52, colW * 0.56);

    const nextBars = computed.map((item, idx) => {
      const cx = pad.left + idx * colW + colW / 2;
      const yTop = sy(Math.max(item.start, item.end));
      const yBot = sy(Math.min(item.start, item.end));
      const h = Math.max(item.value === 0 ? 3 : 6, yBot - yTop);
      return { ...item, cx, x: cx - barW / 2, y: yTop, width: barW, height: h, colW };
    });

    const nextConnectors = nextBars.slice(0, -1).map((b, i) => ({
      id: `${b.id}-${nextBars[i + 1].id}`,
      x1: b.x + b.width,
      x2: nextBars[i + 1].x,
      y: sy(b.end),
    }));
    return { bars: nextBars, connectors: nextConnectors };
  }, [steps, pad.left, pad.top, plotH, plotW]);

  const activeBar = hoveredId ? bars.find((b) => b.id === hoveredId) : undefined;
  const note = activeBar ? `${activeBar.label} ${activeBar.formattedValue} (${activeBar.detail})` : defaultNote;

  return (
    <div className="craft-viz-card craft-surface" data-wf-root>
      <div className="ui-wf-head">
        <span className="ui-wf-title">{title}</span>
        <span className="ui-wf-note">{note}</span>
      </div>
      <svg className="ui-waterfall-svg" viewBox={`0 0 ${width} ${height}`} role="img" aria-label={title}>
        <line
          x1={pad.left}
          y1={pad.top + plotH}
          x2={width - pad.right}
          y2={pad.top + plotH}
          stroke="rgba(217, 164, 78, 0.24)"
          strokeWidth={1}
        />
        {connectors.map((cn) => (
          <line
            key={cn.id}
            x1={cn.x1}
            y1={cn.y}
            x2={cn.x2}
            y2={cn.y}
            stroke="rgba(217, 164, 78, 0.3)"
            strokeWidth={1}
            strokeDasharray="3 3"
          />
        ))}
        {bars.map((b) => {
          const hot = hoveredId === b.id;
          const dim = Boolean(hoveredId) && !hot;
          return (
            <g
              key={b.id}
              className="ui-waterfall-bar"
              style={{ opacity: dim ? 0.78 : 1 }}
              onPointerEnter={() => setHoveredId(b.id)}
              onPointerLeave={() => setHoveredId("")}
            >
              <rect
                x={b.cx - b.colW / 2}
                y={pad.top}
                width={b.colW}
                height={plotH + pad.bottom}
                fill="transparent"
              />
              <rect
                className="ui-wf-bar-rect"
                x={b.x}
                y={b.y}
                width={b.width}
                height={b.height}
                rx={5}
                fill={b.color}
                fillOpacity={b.isTotal ? 0.92 : 0.82}
                style={{ opacity: dim ? 0.45 : 1 }}
              />
              <text
                x={b.cx}
                y={Math.max(12, b.y - 6)}
                textAnchor="middle"
                fontSize={11}
                fontWeight={600}
                fill="#f8ecd4"
              >
                {b.formattedValue}
              </text>
              <text x={b.cx} y={height - 7} textAnchor="middle" fontSize={11} fill="#d8c3a2">
                {b.label}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}

/* ============================================================================
   6. MilestoneRail — Declarative Elastic Milestone Vector Rail
   ============================================================================ */
export function MilestoneRail({
  nodes,
  currentVal,
  maxVal,
  summaryLeft,
  summaryRight,
}: {
  nodes: MilestoneNode[];
  currentVal: number;
  maxVal: number;
  summaryLeft: string;
  summaryRight: string;
}) {
  const { t } = useBunkerI18n();
  const [hoveredNode, setHoveredNode] = useState<MilestoneNode | null>(null);

  const fillPct = useMemo(() => {
    const safeMax = Math.max(1, maxVal);
    if (nodes.length === 0) return Math.max(0, Math.min(100, (currentVal / safeMax) * 100));
    const targets = nodes.map((n) => Math.max(1, n.target));
    const stepPct = 100 / nodes.length;
    let prevT = 0;
    for (let i = 0; i < targets.length; i += 1) {
      const t = targets[i];
      if (currentVal <= t) {
        const segRatio = Math.max(0, Math.min(1, (currentVal - prevT) / Math.max(1, t - prevT)));
        return i * stepPct + segRatio * stepPct;
      }
      prevT = t;
    }
    return 100;
  }, [nodes, currentVal, maxVal]);

  const leftText = hoveredNode ? `${hoveredNode.title} ${t("目标", "Target")} ${hoveredNode.shortLabel}` : summaryLeft;
  const rightText = hoveredNode ? hoveredNode.reward : summaryRight;

  return (
    <div className="craft-viz-card craft-surface" data-rail-root>
      <div className="ui-rail-head">
        <span className="ui-rail-left">{leftText}</span>
        <span className="ui-rail-right">{rightText}</span>
      </div>
      <div className="ui-rail-track">
        <div className="ui-rail-base" />
        <div className="ui-rail-fill" style={{ width: `${fillPct.toFixed(1)}%` }} />
        {nodes.map((n, idx) => {
          const pct = nodes.length <= 1 ? 100 : ((idx + 1) / nodes.length) * 100;
          return (
            <button
              key={n.id}
              type="button"
              className={`ui-rail-node is-${n.status}`}
              style={{ left: `${Math.min(97, Math.max(6, pct)).toFixed(1)}%` }}
              aria-label={`${n.title} ${n.reward}`}
              onPointerEnter={() => setHoveredNode(n)}
              onPointerLeave={() => setHoveredNode(null)}
            >
              <span className="ui-rail-dot" />
              <span className="ui-rail-tag">{n.shortLabel}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
