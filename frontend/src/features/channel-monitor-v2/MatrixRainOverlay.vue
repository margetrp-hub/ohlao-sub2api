<template>
  <Teleport to="body">
    <!-- 60fps 《黑客帝国》绿色片假名 + 01 代码雨背景画布 -->
    <canvas
      v-if="active"
      ref="canvasRef"
      class="matrix-rain-canvas"
      aria-hidden="true"
    />

    <!-- CRT 暗扫描线与信号晕影层 -->
    <div v-if="active" class="matrix-crt-layer" aria-hidden="true" />

    <!-- 激活瞬间“系统被黑客接管”故障闪屏（480ms） -->
    <Transition name="matrix-breach">
      <div v-if="breachFlash" class="matrix-breach-flash" aria-live="polite">
        <div class="matrix-breach-terminal">
          <p class="matrix-breach-line">&gt; INTRUSION DETECTED // PORT 443</p>
          <p class="matrix-breach-title">SYSTEM BREACHED :: MATRIX OVERRIDE</p>
          <p class="matrix-breach-sub">[ ROOT SHELL ATTACHED · TELEMETRY HIJACKED ]</p>
        </div>
      </div>
    </Transition>

    <!-- 顶部极克制的黑客接管状态提示条（含一键恢复） -->
    <Transition name="matrix-bar">
      <div v-if="active" class="matrix-hijack-bar" role="status">
        <span class="matrix-hijack-dot" aria-hidden="true" />
        <span class="matrix-hijack-code">&gt; SYSTEM OVERRIDE // MATRIX PROTOCOL ACTIVE</span>
        <span class="matrix-hijack-hint hidden sm:inline">信号已被暗网矩阵接管</span>
        <button type="button" class="matrix-hijack-exit" @click="deactivate">
          [ ESC ] 恢复正常
        </button>
      </div>
    </Transition>
  </Teleport>
</template>

<script setup lang="ts">
import { nextTick, onBeforeUnmount, onMounted, ref } from 'vue'

const KONAMI_SEQUENCE = [
  'ArrowUp',
  'ArrowUp',
  'ArrowDown',
  'ArrowDown',
  'ArrowLeft',
  'ArrowRight',
  'ArrowLeft',
  'ArrowRight',
  'b',
  'a',
]

const MATRIX_GLYPHS =
  'アイウエオカキクケコサシスセソタチツテトナニヌネノハヒフヘホマミムメモヤユヨラリルレロワヲン0123456789ABCDEF$#@*+='

const emit = defineEmits<{
  (e: 'change', active: boolean): void
}>()

const active = ref(false)
const breachFlash = ref(false)
const canvasRef = ref<HTMLCanvasElement | null>(null)

let sequencePos = 0
let rafId: number | null = null
let breachTimer: ReturnType<typeof setTimeout> | null = null
let drops: number[] = []
let speeds: number[] = []
let fontSize = 15

function isInputFocused(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  const tag = target.tagName
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable
}

function broadcastMatrixState(nextActive: boolean) {
  if (typeof document !== 'undefined') {
    document.documentElement.classList.toggle('matrix-geek-mode', nextActive)
  }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('ohlao-matrix-mode-change', { detail: { active: nextActive } }))
  }
  emit('change', nextActive)
}

function startRain() {
  const canvas = canvasRef.value
  if (!canvas) return
  const ctx = canvas.getContext('2d')
  if (!ctx) return

  const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

  const resize = () => {
    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    const width = window.innerWidth
    const height = window.innerHeight
    canvas.width = Math.floor(width * dpr)
    canvas.height = Math.floor(height * dpr)
    canvas.style.width = `${width}px`
    canvas.style.height = `${height}px`
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)

    fontSize = width < 640 ? 13 : 15
    const cols = Math.max(12, Math.ceil(width / fontSize))
    drops = Array.from({ length: cols }, () => Math.random() * -40)
    speeds = Array.from({ length: cols }, () => 0.45 + Math.random() * 0.85)
    ctx.fillStyle = '#010703'
    ctx.fillRect(0, 0, width, height)
  }

  resize()
  window.addEventListener('resize', resize)

  let lastFrame = 0
  const draw = (ts: number) => {
    if (!active.value) {
      window.removeEventListener('resize', resize)
      return
    }
    const minInterval = reducedMotion ? 160 : 34
    if (ts - lastFrame >= minInterval) {
      lastFrame = ts
      const width = window.innerWidth
      const height = window.innerHeight
      ctx.fillStyle = 'rgba(1, 8, 3, 0.085)'
      ctx.fillRect(0, 0, width, height)
      ctx.font = `600 ${fontSize}px 'JetBrains Mono', Consolas, monospace`

      for (let i = 0; i < drops.length; i++) {
        const yPx = drops[i] * fontSize
        const xPx = i * fontSize
        if (yPx >= 0 && yPx <= height + fontSize) {
          const ch = MATRIX_GLYPHS.charAt(Math.floor(Math.random() * MATRIX_GLYPHS.length))
          // 字符雨头部带微亮磷光白绿，尾迹自然沉入暗黑绿
          const isHead = Math.random() > 0.86
          ctx.fillStyle = isHead ? '#c8ffd6' : Math.random() > 0.35 ? '#00d946' : '#0b7a31'
          ctx.fillText(ch, xPx, yPx)
        }
        drops[i] += speeds[i]
        if (yPx > height && Math.random() > 0.972) {
          drops[i] = -Math.random() * 14
        }
      }
    }
    rafId = requestAnimationFrame(draw)
  }

  rafId = requestAnimationFrame(draw)
}

function stopRain() {
  if (rafId != null) {
    cancelAnimationFrame(rafId)
    rafId = null
  }
}

function activate() {
  if (active.value) return
  active.value = true
  breachFlash.value = true
  broadcastMatrixState(true)
  if (breachTimer) clearTimeout(breachTimer)
  breachTimer = setTimeout(() => {
    breachFlash.value = false
  }, 620)
  void nextTick(() => {
    startRain()
  })
}

function deactivate() {
  if (!active.value) return
  active.value = false
  breachFlash.value = false
  stopRain()
  broadcastMatrixState(false)
}

function handleKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape' && active.value) {
    deactivate()
    return
  }
  if (isInputFocused(event.target)) return
  const expected = KONAMI_SEQUENCE[sequencePos]
  const pressed = event.key.length === 1 ? event.key.toLowerCase() : event.key
  if (pressed === expected) {
    sequencePos++
    if (sequencePos === KONAMI_SEQUENCE.length) {
      sequencePos = 0
      if (active.value) deactivate()
      else activate()
    }
  } else {
    sequencePos = pressed === KONAMI_SEQUENCE[0] ? 1 : 0
  }
}

defineExpose({ active, activate, deactivate })

onMounted(() => {
  window.addEventListener('keydown', handleKeydown)
})

onBeforeUnmount(() => {
  window.removeEventListener('keydown', handleKeydown)
  if (breachTimer) clearTimeout(breachTimer)
  stopRain()
  if (active.value) {
    broadcastMatrixState(false)
  }
})
</script>

<style>
/* 全局正统《黑客帝国》被黑接管视觉系统（仅在 html.matrix-geek-mode 时生效，退出后零残留） */
.matrix-rain-canvas {
  position: fixed;
  inset: 0;
  z-index: 0;
  pointer-events: none;
  opacity: 0.78;
}

.matrix-crt-layer {
  position: fixed;
  inset: 0;
  z-index: 55;
  pointer-events: none;
  background:
    repeating-linear-gradient(
      to bottom,
      rgba(0, 255, 65, 0.032) 0px,
      rgba(0, 255, 65, 0.032) 1px,
      transparent 1px,
      transparent 3px
    ),
    radial-gradient(circle at 50% 50%, transparent 56%, rgba(0, 8, 2, 0.62) 100%);
}

.matrix-breach-flash {
  position: fixed;
  inset: 0;
  z-index: 140;
  display: grid;
  place-items: center;
  background: rgba(1, 10, 4, 0.92);
  pointer-events: none;
  animation: matrix-glitch-shake 0.45s steps(2, end);
}

.matrix-breach-terminal {
  padding: 20px 28px;
  border: 1px solid rgba(0, 255, 65, 0.7);
  background: rgba(2, 16, 6, 0.95);
  box-shadow: 0 0 36px rgba(0, 255, 65, 0.32);
  font-family: 'JetBrains Mono', Consolas, monospace;
  text-align: center;
}

.matrix-breach-line {
  margin: 0;
  font-size: 11px;
  color: #35c465;
  letter-spacing: 0.14em;
}

.matrix-breach-title {
  margin: 8px 0 6px;
  font-size: 19px;
  font-weight: 600;
  color: #00ff41;
  letter-spacing: 0.08em;
  text-shadow: 0 0 14px rgba(0, 255, 65, 0.75);
}

.matrix-breach-sub {
  margin: 0;
  font-size: 11px;
  color: #7eff9e;
  letter-spacing: 0.1em;
}

.matrix-hijack-bar {
  position: fixed;
  top: 10px;
  left: 50%;
  transform: translateX(-50%);
  z-index: 95;
  display: inline-flex;
  align-items: center;
  gap: 10px;
  padding: 6px 10px 6px 14px;
  border-radius: 999px;
  border: 1px solid rgba(0, 255, 65, 0.52);
  background: rgba(2, 14, 6, 0.92);
  -webkit-backdrop-filter: blur(10px);backdrop-filter: blur(10px);
  box-shadow: 0 0 24px rgba(0, 255, 65, 0.24);
  font-family: 'JetBrains Mono', Consolas, monospace;
  font-size: 11.5px;
  color: #7eff9e;
  max-width: calc(100vw - 24px);
}

.matrix-hijack-dot {
  width: 7px;
  height: 7px;
  border-radius: 999px;
  background: #00ff41;
  box-shadow: 0 0 10px #00ff41;
  animation: matrix-pulse 1.2s ease-in-out infinite;
  flex-shrink: 0;
}

.matrix-hijack-code {
  font-weight: 700;
  color: #00ff41;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.matrix-hijack-hint {
  color: #36b963;
  font-size: 11px;
}

.matrix-hijack-exit {
  border: 1px solid rgba(0, 255, 65, 0.55);
  background: rgba(0, 255, 65, 0.12);
  color: #9effb8;
  border-radius: 999px;
  padding: 3px 10px;
  font-family: inherit;
  font-size: 11px;
  font-weight: 700;
  cursor: pointer;
  white-space: nowrap;
  transition: background-color 0.15s ease;
}

.matrix-hijack-exit:hover {
  background: rgba(0, 255, 65, 0.24);
}

/* 当 Matrix 模式开启时，统一压低基底亮度、重映射 Pearl 变量为分层暗黑绿，彻底消除白块/突兀色 */
html.matrix-geek-mode {
  --bg: #020804 !important;
  --surface: rgba(3, 14, 7, 0.84) !important;
  --surface-soft: rgba(5, 22, 10, 0.72) !important;
  --border: rgba(0, 255, 65, 0.28) !important;
  --glass-highlight: rgba(0, 255, 65, 0.12) !important;
  --panel-shadow: 0 14px 36px -18px rgba(0, 255, 65, 0.16) !important;
  --text: #8bffab !important;
  --muted: #39a85f !important;
  --accent: #00ff41 !important;
  --accent-soft: rgba(0, 255, 65, 0.14) !important;
  --theme-success: #00ff41 !important;
  --theme-warning: #ffb000 !important;
  --theme-danger: #ff3b4e !important;
  --theme-border: rgba(0, 255, 65, 0.28) !important;
  --theme-surface-soft: rgba(5, 22, 10, 0.75) !important;
  --theme-text-muted: #38a65d !important;
  color-scheme: dark;
}

html.matrix-geek-mode body,
html.matrix-geek-mode #app {
  background: #010703 !important;
  color: #8bffab !important;
}

html.matrix-geek-mode .pearl-main,
html.matrix-geek-mode main,
html.matrix-geek-mode .channel-status-cards-page {
  position: relative;
  z-index: 2;
  background: transparent !important;
}

html.matrix-geek-mode .channel-status-cards-page .pearl-service-shell,
html.matrix-geek-mode .channel-status-cards-page .monitor-overview-ribbon,
html.matrix-geek-mode .channel-status-cards-page .pearl-monitor-card,
html.matrix-geek-mode .channel-status-cards-page .pearl-telemetry-panel,
html.matrix-geek-mode .channel-status-cards-page .monitor-history-legend {
  background: rgba(2, 13, 6, 0.84) !important;
  border-color: rgba(0, 255, 65, 0.3) !important;
  -webkit-backdrop-filter: blur(8px);
  backdrop-filter: blur(8px);
  box-shadow: 0 0 24px -12px rgba(0, 255, 65, 0.22), inset 0 1px 0 rgba(0, 255, 65, 0.1) !important;
}

html.matrix-geek-mode .channel-status-cards-page h1,
html.matrix-geek-mode .channel-status-cards-page h2,
html.matrix-geek-mode .channel-status-cards-page h3,
html.matrix-geek-mode .channel-status-cards-page strong,
html.matrix-geek-mode .channel-status-cards-page .metric-value,
html.matrix-geek-mode .channel-status-cards-page .monitor-observed-value {
  color: #9effb8 !important;
  font-family: 'JetBrains Mono', Consolas, monospace !important;
  text-shadow: 0 0 8px rgba(0, 255, 65, 0.25);
}

html.matrix-geek-mode .channel-status-cards-page .text-gray-900,
html.matrix-geek-mode .channel-status-cards-page .text-gray-700,
html.matrix-geek-mode .channel-status-cards-page .dark\:text-white,
html.matrix-geek-mode .channel-status-cards-page .dark\:text-gray-200 {
  color: #8bffab !important;
}

html.matrix-geek-mode .channel-status-cards-page .text-gray-500,
html.matrix-geek-mode .channel-status-cards-page .text-gray-400,
html.matrix-geek-mode .channel-status-cards-page .dark\:text-gray-400 {
  color: #36a85d !important;
}

html.matrix-geek-mode .channel-status-cards-page .monitor-rate-panel,
html.matrix-geek-mode .channel-status-cards-page .monitor-timeline-box,
html.matrix-geek-mode .channel-status-cards-page .telemetry-sub-card {
  background: rgba(4, 20, 9, 0.72) !important;
  border-color: rgba(0, 255, 65, 0.22) !important;
}

html.matrix-geek-mode .channel-status-cards-page .tabs,
html.matrix-geek-mode .channel-status-cards-page .btn-secondary {
  background: rgba(3, 18, 8, 0.85) !important;
  border-color: rgba(0, 255, 65, 0.35) !important;
  color: #8bffab !important;
}

html.matrix-geek-mode .channel-status-cards-page .tab-active {
  background: rgba(0, 255, 65, 0.2) !important;
  color: #00ff41 !important;
}

.matrix-breach-enter-active,
.matrix-breach-leave-active {
  transition: opacity 0.22s ease;
}

.matrix-breach-enter-from,
.matrix-breach-leave-to {
  opacity: 0;
}

.matrix-bar-enter-active,
.matrix-bar-leave-active {
  transition: opacity 0.2s ease, transform 0.2s ease;
}

.matrix-bar-enter-from,
.matrix-bar-leave-to {
  opacity: 0;
  transform: translateX(-50%) translateY(-10px);
}

@keyframes matrix-glitch-shake {
  0% { transform: translate(0, 0); filter: hue-rotate(0deg); }
  25% { transform: translate(-3px, 2px); filter: contrast(1.4); }
  50% { transform: translate(3px, -2px); filter: brightness(1.25); }
  75% { transform: translate(-2px, -1px); }
  100% { transform: translate(0, 0); }
}

@keyframes matrix-pulse {
  0%, 100% { opacity: 0.45; }
  50% { opacity: 1; }
}
</style>
