<template>
  <Teleport to="body">
    <div
      ref="dockRef"
      class="ai-troupe-dock"
      :class="{
        'is-collapsed': collapsed,
        'is-dragging': isDragging,
        'is-overclock': isCurrentOverclock,
        'is-matrix': matrixMode,
        'is-controls-open': controlsVisible || pickerOpen,
      }"
      :style="dockStyle"
      @pointerenter="onDockEnter"
      @pointerleave="onDockLeave"
    >
      <!-- 收起态：圆润悬浮小胶囊，支持拖动与点击一键展开 -->
      <button
        v-if="collapsed"
        type="button"
        class="ai-troupe-collapsed-pill"
        :class="{ 'is-compact': isCompactDock }"
        :aria-label="`呼出 ${currentPersona.name}`"
        :title="`呼出 ${currentPersona.name}（可拖动位置）`"
        @pointerdown="startDrag"
        @click="handleExpandClick"
      >
        <img
          v-if="!avatarFailed"
          :src="avatarUrl"
          :alt="currentPersona.name"
          class="ai-troupe-collapsed-avatar"
          draggable="false"
          @error="avatarFailed = true"
        />
        <span
          v-else
          class="ai-troupe-collapsed-avatar ai-troupe-avatar-fallback is-mini"
          :style="{ '--persona-accent': currentPersona.accent }"
          aria-hidden="true"
        >
          {{ currentPersona.name.slice(0, 1) }}
        </span>
        <span class="ai-troupe-status-dot" :class="`mood-${healthState}`" aria-hidden="true" />
        <span class="ai-troupe-collapsed-text">呼出 {{ currentPersona.name }}</span>
      </button>

      <!-- 展开态：蓬松漫画云朵 + 无边框圆形动态视频 + hover 底部极薄微药丸 -->
      <div v-else class="ai-troupe-expanded">
        <!-- 蓬松漫画云朵气泡（随字数自适应伸缩，安全内边距保证绝不文字出界） -->
        <div
          v-if="bubbleVisible"
          class="ai-troupe-cloud-wrap"
          :class="{ 'is-popping': bubblePopping }"
          :style="cloudWrapStyle"
          @pointerdown="startDrag"
        >
          <!-- 斜贴左上角 -4deg 漫画铭牌贴纸 -->
          <div class="ai-troupe-name-sticker" :style="stickerStyle">
            <span class="ai-troupe-status-dot" :class="`mood-${healthState}`" aria-hidden="true" />
            <span v-if="matrixMode" class="ai-troupe-sticker-text">
              [ SYS // {{ currentPersona.name }} :: HIJACKED ]
            </span>
            <span v-else class="ai-troupe-sticker-text">
              {{ currentPersona.name }} · {{ moodLabel }}
            </span>
          </div>

          <!-- 漫画闪星装饰 -->
          <span class="ai-troupe-sparkle sparkle-a" aria-hidden="true">✦</span>
          <span class="ai-troupe-sparkle sparkle-b" aria-hidden="true">✧</span>

          <!-- 蓬松无框宽肩云朵本体（SVG 背景随宽高自适应 + 100% 居中漫画粗字） -->
          <div class="ai-troupe-cloud-body">
            <svg
              class="ai-troupe-cloud-svg"
              viewBox="0 0 320 160"
              preserveAspectRatio="none"
              aria-hidden="true"
            >
              <path
                class="ai-troupe-cloud-path"
                d="M52 134 C22 136 8 118 10 92 C11 72 20 56 35 47 C36 22 62 12 92 18 C103 20 112 24 119 28 C134 10 176 8 198 24 C204 28 208 29 213 27 C232 14 268 18 282 40 C285 45 288 47 292 49 C308 58 314 78 310 100 C306 122 288 136 262 134 C246 146 216 148 194 138 C174 148 144 148 124 138 C102 148 72 146 52 134 Z"
              />
            </svg>
            <div class="ai-troupe-cloud-inner">
              <p class="ai-troupe-cloud-text" @click.stop="cycleBubbleLine">
                {{ currentLine }}
              </p>
              <button
                v-if="currentBubbleAction && !matrixMode"
                type="button"
                class="ai-troupe-cloud-cta"
                @pointerdown.stop
                @click.stop="handleBubbleAction(currentBubbleAction.to)"
              >
                {{ currentBubbleAction.label }}
              </button>
            </div>
          </div>

          <!-- 底部两颗漂浮圆泡泡尾巴 -->
          <span class="ai-troupe-tail tail-lg" aria-hidden="true" />
          <span class="ai-troupe-tail tail-sm" aria-hidden="true" />
        </div>

        <!-- 无边框悬浮循环动态角色舞台 -->
        <div
          class="ai-troupe-stage"
          :style="{ '--persona-accent': currentPersona.accent }"
          @pointerdown="startDrag"
          @click="handleCharacterClick"
        >
          <span v-if="isCurrentOverclock" class="ai-troupe-overclock-ring" aria-hidden="true" />
          <span v-if="matrixMode" class="ai-troupe-matrix-scan" aria-hidden="true" />
          <div class="ai-troupe-avatar-orb" :class="{ 'is-bouncing': clickBounce }">
            <img
              v-if="!avatarFailed"
              :src="avatarUrl"
              :alt="currentPersona.name"
              class="ai-troupe-video ai-troupe-avatar-base"
              fetchpriority="high"
              decoding="async"
              draggable="false"
              @error="avatarFailed = true"
            />
            <div
              v-else
              class="ai-troupe-video ai-troupe-avatar-base ai-troupe-avatar-fallback"
              :style="{ '--persona-accent': currentPersona.accent }"
              role="img"
              :aria-label="currentPersona.name"
            >
              <span>{{ currentPersona.name.slice(0, 1) }}</span>
            </div>
            <video
              v-if="videoAllowed && !videoFailed"
              :key="activeVideoUrl"
              ref="videoRef"
              class="ai-troupe-video ai-troupe-video-overlay"
              :class="{ 'is-ready': videoReady }"
              :src="activeVideoUrl"
              autoplay
              loop
              muted
              playsinline
              preload="metadata"
              @loadeddata="videoReady = true"
              @canplay="videoReady = true"
              @error="videoFailed = true"
            />
          </div>

          <!-- 平时完全隐藏；仅 hover/触屏激活时在头像正底部轻柔淡出的极薄微药丸 -->
          <div class="ai-troupe-hover-pill" @pointerdown.stop @click.stop>
            <button
              type="button"
              class="ai-troupe-pill-btn"
              title="切换 AI 天团成员"
              @click="togglePicker"
            >
              <span class="ai-troupe-pill-spark" aria-hidden="true">✦</span>
              <span>AI 天团</span>
            </button>
            <span class="ai-troupe-pill-sep" aria-hidden="true" />
            <button
              type="button"
              class="ai-troupe-pill-collapse"
              title="收起看板娘"
              aria-label="收起看板娘"
              @click="collapseDock"
            >
              —
            </button>
          </div>
        </div>

        <!-- 8 位全员选人浮层 -->
        <Transition name="troupe-pop">
          <div
            v-if="pickerOpen"
            class="ai-troupe-picker"
            :class="pickerPlacementClass"
            role="dialog"
            aria-label="选择 AI 天团值班角色"
            @pointerdown.stop
            @click.stop
          >
            <header class="ai-troupe-picker-head">
              <div>
                <p class="ai-troupe-picker-title">AI 天团</p>
                <p class="ai-troupe-picker-sub">
                  {{ pinnedMemberId ? `已固定：${currentPersona.name}` : '8 位成员全站陪伴值班' }}
                </p>
              </div>
              <div class="flex items-center gap-1.5">
                <button
                  type="button"
                  class="ai-troupe-pin-btn"
                  :class="{ 'is-pinned': Boolean(pinnedMemberId) }"
                  :aria-pressed="Boolean(pinnedMemberId)"
                  :aria-label="pinnedMemberId ? '取消固定当前角色' : '固定当前角色'"
                  @click="togglePinCurrentMember"
                >
                  {{ pinnedMemberId ? '已固定' : '固定角色' }}
                </button>
                <button
                  type="button"
                  class="ai-troupe-picker-close"
                  aria-label="关闭选人面板"
                  @click="pickerOpen = false"
                >
                  ✕
                </button>
              </div>
            </header>

            <div class="ai-troupe-picker-grid">
              <button
                v-for="member in AI_TROUPE_PERSONAS"
                :key="member.id"
                type="button"
                class="ai-troupe-member-card"
                :class="{ 'is-active': member.id === selectedId }"
                :style="{ '--member-accent': member.accent }"
                @click="selectMember(member.id)"
              >
                <span
                  v-if="unlockedSecretIds.has(member.id)"
                  class="ai-troupe-member-star"
                  title="已解锁专属彩蛋映像"
                >
                  ✦
                </span>
                <img
                  :src="getMascotAssetUrl(mascotAvatarFile(member.id))"
                  :alt="member.name"
                  class="ai-troupe-member-avatar"
                  loading="lazy"
                  draggable="false"
                />
                <span class="ai-troupe-member-name">{{ member.name }}</span>
              </button>
            </div>

            <footer class="ai-troupe-picker-foot">
              <div class="min-w-0">
                <p class="ai-troupe-picker-role">{{ currentPersona.roleTitle }}</p>
                <p class="ai-troupe-picker-tagline">{{ currentPersona.tagline }}</p>
              </div>
              <!-- 仅当当前角色已独立解锁过隐藏彩蛋时才展示重温入口（未解锁绝不剧透） -->
              <button
                v-if="unlockedSecretIds.has(selectedId)"
                type="button"
                class="ai-troupe-rewatch-btn"
                @click="openSecretTheater(selectedId)"
              >
                ✦ 重温隐藏映像
              </button>
            </footer>
          </div>
        </Transition>
      </div>
    </div>

    <!-- 专属 1080p 隐藏彩蛋放映厅（按需懒加载播放，严格按角色独立解锁） -->
    <Transition name="troupe-fade">
      <div
        v-if="theaterMember"
        class="ai-troupe-theater-backdrop"
        role="dialog"
        aria-modal="true"
        :aria-label="theaterMember.secretTitle"
        @click.self="closeSecretTheater"
      >
        <div class="ai-troupe-theater-modal">
          <header class="ai-troupe-theater-head">
            <div class="flex items-center gap-2.5 min-w-0">
              <img
                :src="getMascotAssetUrl(mascotAvatarFile(theaterMember.id))"
                :alt="theaterMember.name"
                class="h-9 w-9 rounded-full object-cover ring-2 ring-[var(--accent)]"
              />
              <div class="min-w-0">
                <p class="ai-troupe-theater-eyebrow">✦ SECRET ARCHIVE UNLOCKED</p>
                <h3 class="ai-troupe-theater-title truncate">{{ theaterMember.secretTitle }}</h3>
              </div>
            </div>
            <button
              type="button"
              class="ai-troupe-theater-close"
              aria-label="关闭放映厅"
              @click="closeSecretTheater"
            >
              ✕
            </button>
          </header>

          <div class="ai-troupe-theater-video-shell">
            <video
              :key="theaterVideoUrl"
              ref="theaterVideoRef"
              class="ai-troupe-theater-video"
              :src="theaterVideoUrl"
              :poster="getMascotAssetUrl(mascotAvatarFile(theaterMember.id))"
              controls
              autoplay
              playsinline
            />
          </div>

          <footer class="ai-troupe-theater-foot">
            <p class="text-xs opacity-80">{{ theaterMember.secretSubtitle }}</p>
            <div class="flex items-center gap-2 shrink-0">
              <button type="button" class="ai-troupe-theater-action" @click="replaySecretVideo">
                重播
              </button>
              <button type="button" class="ai-troupe-theater-action is-primary" @click="closeSecretTheater">
                收起珍藏
              </button>
            </div>
          </footer>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { getActivePinia } from 'pinia'
import { useRoute, useRouter } from 'vue-router'
import { getMascotAssetUrl } from '@/api/publicTelemetry'
import { usePublicTelemetryHealth } from '@/composables/usePublicTelemetryHealth'
import { useAuthStore } from '@/stores/auth'
import { useSubscriptionStore } from '@/stores/subscriptions'
import { useAITroupePreferences } from '@/composables/useAITroupePreferences'
import {
  AI_TROUPE_PERSONAS,
  AI_TROUPE_SECRET_CLICKS_REQUIRED,
  AI_TROUPE_SECRET_WINDOW_MS,
  AI_TROUPE_TOPUP_EVENT,
  buildLoginWelcomeTip,
  buildLowBalanceTip,
  buildRouteSceneTip,
  buildSubscriptionExpiringTip,
  buildTopUpCelebrationTip,
  findAITroupePersona,
  mascotAvatarFile,
  mascotSecretVideoFile,
  mascotStateVideoFile,
  type AITroupeBubbleAction,
  type AITroupeMemberId,
  type AITroupePersona,
  type AITroupeTopUpDetail,
} from '@/constants/aiTroupePersonas'

const STORAGE_COLLAPSED_KEY = 'ohlao_ai_troupe_collapsed_v1'
const STORAGE_POS_KEY = 'ohlao_ai_troupe_pos_v1'
const STORAGE_UNLOCKED_KEY = 'ohlao_ai_troupe_unlocked_v1'
const SESSION_WELCOMED_PREFIX = 'ohlao_ai_troupe_welcomed_v1:'
const SESSION_LOW_BAL_PREFIX = 'ohlao_ai_troupe_lowbal_v1:'
const SESSION_SUB_EXP_PREFIX = 'ohlao_ai_troupe_subexp_v1:'

const DRAG_THRESHOLD_PX = 5
const EDGE_MARGIN_PX = 16
const ROUTE_TIP_COOLDOWN_MS = 28_000

const { healthState } = usePublicTelemetryHealth()
const activePinia = getActivePinia()
const authStore = activePinia ? useAuthStore() : null
const subscriptionStore = activePinia ? useSubscriptionStore() : null
let route: ReturnType<typeof useRoute> | null = null
let router: ReturnType<typeof useRouter> | null = null
try {
  route = useRoute()
  router = useRouter()
} catch {
  // 兼容未挂载 vue-router 的单测环境
}

const dockRef = ref<HTMLElement | null>(null)
const videoRef = ref<HTMLVideoElement | null>(null)
const theaterVideoRef = ref<HTMLVideoElement | null>(null)

const {
  pinnedMemberId,
  selectedMemberId: sharedSelectedMemberId,
  syncFromStorage: syncPreferencesFromStorage,
  setPinnedMember,
  setSelectedMember,
} = useAITroupePreferences()
syncPreferencesFromStorage()

const selectedId = ref<AITroupeMemberId>(sharedSelectedMemberId.value)
watch(sharedSelectedMemberId, (nextId) => {
  if (nextId && nextId !== selectedId.value) {
    selectedId.value = nextId
    videoFailed.value = false
    videoReady.value = false
    pokeCount = 0
    lastPokeAt = 0
    overclockMemberId.value = null
    customBubbleLine.value = null
    customBubbleAction.value = null
    lineIndex.value = 0
    triggerBubblePop()
  }
})
const isAuthPage = (path?: string) => /^\/(?:login|register|forgot-password|reset-password|email-verify)\/?$/.test(path ?? '')
const isCompactPage = (path?: string) =>
  /^\/(?:admin(?:\/.*)?|subsite-admin(?:\/.*)?|dashboard|usage|keys(?:\/.*)?|purchase|orders|subscriptions|redeem|affiliate|profile|tickets|team|subsite-apply|monitor(?:\/.*)?|available-channels)\/?$/.test(
    path ?? ''
  )
const isPublicReadingPage = (path?: string) =>
  isCompactPage(path) ||
  isAuthPage(path) ||
  /^\/(?:home|docs|catalog|model-plaza|image|video)?\/?$/.test(path ?? '')
const isMobileViewport = () => typeof window !== 'undefined' && window.innerWidth <= 640
const mobileViewport = ref<boolean>(isMobileViewport())
const isCompactDock = computed(() => isCompactPage(route?.path) || isAuthPage(route?.path) || mobileViewport.value)
const collapsed = ref<boolean>(isPublicReadingPage(route?.path) || mobileViewport.value || loadSavedCollapsed())
watch(() => route?.path, (path, previous) => {
  if (isPublicReadingPage(path) || mobileViewport.value) collapsed.value = true
  else if (isPublicReadingPage(previous)) collapsed.value = loadSavedCollapsed()
})
const unlockedSecretIds = ref<Set<AITroupeMemberId>>(loadSavedUnlocked())
const position = ref<{ x: number; y: number } | null>(loadSavedPosition())

const pickerOpen = ref(false)
const controlsVisible = ref(false)
const videoFailed = ref(false)
const avatarFailed = ref(false)
const videoReady = ref(false)
watch(selectedId, () => {
  avatarFailed.value = false
})
const authVideoDelayPassed = ref(false)
let authVideoDelayTimer: ReturnType<typeof setTimeout> | null = null
const isAuthVideoRoute = computed(() => isAuthPage(route?.path))
// 登录/注册页自带主视觉视频，延迟 1.2s 再启动看板娘循环视频避免双视频抢占首帧解码（静态立绘 50ms 瞬显）
const videoAllowed = computed(() => !isAuthVideoRoute.value || authVideoDelayPassed.value)
const clickBounce = ref(false)
const bubbleVisible = ref(true)
const bubblePopping = ref(false)
const lineIndex = ref(0)
const customBubbleLine = ref<string | null>(null)
const customBubbleAction = ref<AITroupeBubbleAction | null>(null)
const overclockMemberId = ref<AITroupeMemberId | null>(null)
const theaterMember = ref<AITroupePersona | null>(null)
const matrixMode = ref<boolean>(
  typeof document !== 'undefined' && document.documentElement.classList.contains('matrix-geek-mode')
)

let lastRouteTipAt = 0
let lastObservedBalance: number | null = null
let customTipResetTimer: ReturnType<typeof setTimeout> | null = null
let pendingExplicitTopUp: { amount: number; expiresAt: number } | null = null
let pendingTopUpFallbackTimer: ReturnType<typeof setTimeout> | null = null
let lastExplicitTopUpCelebration: { amount: number; at: number } | null = null
const EXPLICIT_TOPUP_WINDOW_MS = 20_000

// 隐藏彩蛋静默连击计数（零 UI 提示、按角色严格独立）
let pokeCount = 0
let lastPokeAt = 0
let bounceTimer: ReturnType<typeof setTimeout> | null = null
let bubbleLineTimer: ReturnType<typeof setInterval> | null = null
let hoverLeaveTimer: ReturnType<typeof setTimeout> | null = null

// 自由拖拽状态（绝不调用 setPointerCapture，彻底杜绝吞子按钮 click）
const isDragging = ref(false)
let pointerActive = false
let dragMoved = false
let dragStartClientX = 0
let dragStartClientY = 0
let dragOriginLeft = 0
let dragOriginTop = 0

const currentPersona = computed(() => findAITroupePersona(selectedId.value))
const isCurrentOverclock = computed(() => overclockMemberId.value === selectedId.value)

const avatarUrl = computed(() => getMascotAssetUrl(mascotAvatarFile(selectedId.value)))
const activeVideoUrl = computed(() =>
  getMascotAssetUrl(mascotStateVideoFile(selectedId.value, healthState.value))
)
const theaterVideoUrl = computed(() =>
  theaterMember.value ? getMascotAssetUrl(mascotSecretVideoFile(theaterMember.value.id)) : ''
)

const moodLabel = computed(() => {
  if (isCurrentOverclock.value) return '超频觉醒 ✦'
  if (healthState.value === 'outage') return '备池抢修中'
  if (healthState.value === 'degraded') return '调度护航中'
  return '全绿值班中'
})

const currentBubblePayload = computed<{ text: string; action: AITroupeBubbleAction | null }>(() => {
  if (customBubbleLine.value) {
    return { text: customBubbleLine.value, action: customBubbleAction.value }
  }
  const persona = currentPersona.value
  if (matrixMode.value) {
    const mPool = persona.lines.matrix
    return { text: mPool[lineIndex.value % mPool.length] || '', action: null }
  }
  const basePool = persona.lines[healthState.value] || []
  const promoPool = persona.lines.promoGroups || []
  // 全绿健康值班时自然穿插「顺嘴推荐活动分组 · 去看看」，绝不生硬打扰
  if (healthState.value === 'healthy' && promoPool.length > 0 && lineIndex.value % 3 === 2) {
    const promoText = promoPool[Math.floor(lineIndex.value / 3) % promoPool.length]
    return {
      text: promoText,
      action: { label: '去看看 →', to: '/catalog' },
    }
  }
  return {
    text: basePool.length > 0 ? basePool[lineIndex.value % basePool.length] : '',
    action: null,
  }
})

const currentLine = computed(() => currentBubblePayload.value.text)
const currentBubbleAction = computed(() => currentBubblePayload.value.action)

const stickerStyle = computed(() => {
  if (matrixMode.value) return {}
  return { '--sticker-accent': currentPersona.value.accent }
})

// 按加权字符长度动态计算蓬松云朵目标宽度，短句精致紧凑、长句宽肩舒展，高度随内容自然撑开
const cloudWrapStyle = computed(() => {
  const text = currentLine.value || ''
  let weighted = 0
  for (const ch of text) {
    weighted += ch.charCodeAt(0) > 127 ? 1 : 0.58
  }
  let targetWidth = 240
  if (weighted > 30) targetWidth = 332
  else if (weighted > 22) targetWidth = 304
  else if (weighted > 14) targetWidth = 272
  return { width: `${targetWidth}px` }
})

const dockStyle = computed(() => {
  if (!position.value) {
    if (mobileViewport.value && isAuthPage(route?.path)) {
      return {
        right: '12px',
        bottom: 'max(12px, env(safe-area-inset-bottom))',
      }
    }
    if (isCompactDock.value && collapsed.value) {
      return {
        right: '8px',
        bottom: '12px',
      }
    }
    return {
      right: `${EDGE_MARGIN_PX + 6}px`,
      bottom: `${EDGE_MARGIN_PX + 6}px`,
    }
  }
  return {
    left: `${position.value.x}px`,
    top: `${position.value.y}px`,
    right: 'auto',
    bottom: 'auto',
  }
})

const pickerPlacementClass = computed(() => {
  if (typeof window === 'undefined') return 'place-left place-top'
  const rect = dockRef.value?.getBoundingClientRect()
  const leftSide = rect ? rect.left < window.innerWidth * 0.42 : false
  const topSide = rect ? rect.top < 280 : false
  return [leftSide ? 'place-right' : 'place-left', topSide ? 'place-bottom' : 'place-top']
})

function loadSavedCollapsed(): boolean {
  try {
    return localStorage.getItem(STORAGE_COLLAPSED_KEY) === '1'
  } catch {
    return false
  }
}

function loadSavedPosition(): { x: number; y: number } | null {
  try {
    const raw = localStorage.getItem(STORAGE_POS_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as { x?: unknown; y?: unknown }
    if (typeof parsed.x === 'number' && typeof parsed.y === 'number' && Number.isFinite(parsed.x) && Number.isFinite(parsed.y)) {
      return { x: parsed.x, y: parsed.y }
    }
  } catch {
    // 忽略损坏缓存
  }
  return null
}

function loadSavedUnlocked(): Set<AITroupeMemberId> {
  const set = new Set<AITroupeMemberId>()
  try {
    const raw = localStorage.getItem(STORAGE_UNLOCKED_KEY)
    if (!raw) return set
    const arr = JSON.parse(raw)
    if (Array.isArray(arr)) {
      for (const item of arr) {
        if (typeof item === 'string' && AI_TROUPE_PERSONAS.some((p) => p.id === item)) {
          set.add(item as AITroupeMemberId)
        }
      }
    }
  } catch {
    // 忽略损坏缓存
  }
  return set
}

function persistUnlocked() {
  try {
    localStorage.setItem(STORAGE_UNLOCKED_KEY, JSON.stringify(Array.from(unlockedSecretIds.value)))
  } catch {
    // 忽略存储限制
  }
}

function sanitizeDockPosition(raw: { x: number; y: number }, width: number, height: number): { x: number; y: number } {
  const vw = window.innerWidth
  const vh = window.innerHeight
  const desktop = vw >= 1024
  const minY = desktop ? 76 : EDGE_MARGIN_PX
  const maxX = Math.max(EDGE_MARGIN_PX, vw - width - EDGE_MARGIN_PX)
  const maxY = Math.max(minY, vh - height - EDGE_MARGIN_PX)
  let x = Math.min(Math.max(EDGE_MARGIN_PX, raw.x), maxX)
  let y = Math.min(Math.max(minY, raw.y), maxY)
  // Avoid covering the desktop top bar or sidebar brand/logo header zone.
  if (desktop && raw.y < 72) {
    if (raw.x < 260) {
      x = maxX
      y = maxY
    } else {
      y = minY
    }
  } else if (desktop && x < 248 && y < 140) {
    y = Math.min(148, maxY)
  }
  return { x: Math.round(x), y: Math.round(y) }
}

function clampPositionToViewport() {
  if (typeof window === 'undefined' || !position.value) return
  const el = dockRef.value
  const width = el?.offsetWidth || (collapsed.value ? 136 : 230)
  const height = el?.offsetHeight || (collapsed.value ? 46 : 230)
  const next = sanitizeDockPosition(position.value, width, height)
  if (next.x !== position.value.x || next.y !== position.value.y) {
    position.value = next
    try {
      localStorage.setItem(STORAGE_POS_KEY, JSON.stringify(position.value))
    } catch {
      // 忽略存储限制
    }
  }
}

function startDrag(event: PointerEvent) {
  if (event.button !== 0 && event.pointerType === 'mouse') return
  const el = dockRef.value
  if (!el) return
  const rect = el.getBoundingClientRect()
  pointerActive = true
  dragMoved = false
  dragStartClientX = event.clientX
  dragStartClientY = event.clientY
  dragOriginLeft = rect.left
  dragOriginTop = rect.top
}

function handleWindowPointerMove(event: PointerEvent) {
  if (!pointerActive) return
  const dx = event.clientX - dragStartClientX
  const dy = event.clientY - dragStartClientY
  if (!dragMoved && Math.hypot(dx, dy) > DRAG_THRESHOLD_PX) {
    dragMoved = true
    isDragging.value = true
    pickerOpen.value = false
  }
  if (!dragMoved) return
  const el = dockRef.value
  const width = el?.offsetWidth || 160
  const height = el?.offsetHeight || 160
  const maxX = Math.max(EDGE_MARGIN_PX, window.innerWidth - width - EDGE_MARGIN_PX)
  const maxY = Math.max(EDGE_MARGIN_PX, window.innerHeight - height - EDGE_MARGIN_PX)
  position.value = {
    x: Math.round(Math.min(Math.max(EDGE_MARGIN_PX, dragOriginLeft + dx), maxX)),
    y: Math.round(Math.min(Math.max(EDGE_MARGIN_PX, dragOriginTop + dy), maxY)),
  }
}

function handleWindowPointerUp() {
  if (!pointerActive) return
  pointerActive = false
  if (dragMoved) {
    isDragging.value = false
    clampPositionToViewport()
    if (position.value) {
      try {
        localStorage.setItem(STORAGE_POS_KEY, JSON.stringify(position.value))
      } catch {
        // 忽略存储限制
      }
    }
    // 下一事件循环复位，防止刚松手立即误触发 click
    setTimeout(() => {
      dragMoved = false
    }, 60)
  }
}

function onDockEnter() {
  if (hoverLeaveTimer) {
    clearTimeout(hoverLeaveTimer)
    hoverLeaveTimer = null
  }
  controlsVisible.value = true
}

function onDockLeave() {
  if (pickerOpen.value) return
  hoverLeaveTimer = setTimeout(() => {
    controlsVisible.value = false
  }, 220)
}

function collapseDock() {
  pickerOpen.value = false
  controlsVisible.value = false
  collapsed.value = true
  try {
    localStorage.setItem(STORAGE_COLLAPSED_KEY, '1')
  } catch {
    // 忽略存储限制
  }
  void nextTick(() => {
    requestAnimationFrame(() => clampPositionToViewport())
  })
}

function handleExpandClick() {
  if (dragMoved) return
  collapsed.value = false
  controlsVisible.value = false
  try {
    localStorage.setItem(STORAGE_COLLAPSED_KEY, '0')
  } catch {
    // 忽略存储限制
  }
  void nextTick(() => {
    requestAnimationFrame(() => clampPositionToViewport())
  })
}

function togglePicker() {
  pickerOpen.value = !pickerOpen.value
  if (pickerOpen.value) {
    controlsVisible.value = true
  }
}

function showContextualTip(text: string, action?: AITroupeBubbleAction | null, durationMs = 15_000) {
  customBubbleLine.value = text
  customBubbleAction.value = action ?? null
  triggerBubblePop()
  if (customTipResetTimer) clearTimeout(customTipResetTimer)
  if (durationMs > 0) {
    customTipResetTimer = setTimeout(() => {
      customBubbleLine.value = null
      customBubbleAction.value = null
    }, durationMs)
  }
}

function handleBubbleAction(to: string) {
  if (dragMoved || !to) return
  if (router) {
    void router.push(to)
  } else if (typeof window !== 'undefined') {
    window.location.assign(to)
  }
}

function celebrateExplicitTopUp(amount: number, balance: number) {
  if (matrixMode.value) return
  const now = Date.now()
  if (
    lastExplicitTopUpCelebration &&
    now - lastExplicitTopUpCelebration.at < EXPLICIT_TOPUP_WINDOW_MS &&
    Math.abs(lastExplicitTopUpCelebration.amount - amount) < 0.005
  ) {
    return
  }
  if (pendingTopUpFallbackTimer) {
    clearTimeout(pendingTopUpFallbackTimer)
    pendingTopUpFallbackTimer = null
  }
  pendingExplicitTopUp = null
  lastExplicitTopUpCelebration = { amount, at: now }
  if (Number.isFinite(balance)) {
    lastObservedBalance = balance
  }
  const tip = buildTopUpCelebrationTip(currentPersona.value, amount, Number.isFinite(balance) ? balance : 0)
  showContextualTip(tip.text, tip.action, 18_000)
}

function handleExplicitTopUpEvent(event: Event) {
  const detail = (event as CustomEvent<AITroupeTopUpDetail>).detail
  if (!detail || !Number.isFinite(detail.amount) || detail.amount < 0.01) return
  const now = Date.now()
  if (
    lastExplicitTopUpCelebration &&
    now - lastExplicitTopUpCelebration.at < EXPLICIT_TOPUP_WINDOW_MS &&
    Math.abs(lastExplicitTopUpCelebration.amount - detail.amount) < 0.005
  ) {
    return
  }
  if (typeof detail.newBalance === 'number' && Number.isFinite(detail.newBalance)) {
    celebrateExplicitTopUp(detail.amount, detail.newBalance)
    return
  }
  // 支付/兑换结果已明确到账金额，先登记待匹配队列，等紧随其后的 authStore.refreshUser() 返回最新余额时播报准确金额；
  // 若余额此前已同步过（refreshUser 未产生差值变化），则 600ms 后用当前账户余额兜底播报。
  pendingExplicitTopUp = { amount: detail.amount, expiresAt: now + EXPLICIT_TOPUP_WINDOW_MS }
  if (pendingTopUpFallbackTimer) clearTimeout(pendingTopUpFallbackTimer)
  pendingTopUpFallbackTimer = setTimeout(() => {
    pendingTopUpFallbackTimer = null
    if (!pendingExplicitTopUp || pendingExplicitTopUp.expiresAt < Date.now()) return
    const currentBal = Number(authStore?.user?.balance ?? lastObservedBalance ?? 0)
    celebrateExplicitTopUp(pendingExplicitTopUp.amount, currentBal)
  }, 600)
}

function evaluateUserContextualGreetings() {
  if (!authStore || !authStore.isAuthenticated || !authStore.user || matrixMode.value) return
  const user = authStore.user
  const uid = String(user.id)
  const balance = Number(user.balance ?? 0)
  const hasSub = Boolean(subscriptionStore?.hasActiveSubscriptions)
  const displayName = (user.username || user.email?.split('@')[0] || '').trim()
  const now = Date.now()

  // 1. 实时充值到账庆祝：优先使用支付/兑换回传的精确入账金额；
  // 若无显式来源（例如并发 API 扣费叠加他端入账），仅播报“余额已入账更新 + 当前余额”，避免把净差值误报成充值金额（如充 $10 并发扣 $0.01 被报成 +$9.99）。
  if (lastObservedBalance !== null && Number.isFinite(balance) && balance - lastObservedBalance >= 0.01) {
    lastObservedBalance = balance
    if (pendingExplicitTopUp && pendingExplicitTopUp.expiresAt >= now) {
      celebrateExplicitTopUp(pendingExplicitTopUp.amount, balance)
      return
    }
    if (lastExplicitTopUpCelebration && now - lastExplicitTopUpCelebration.at < EXPLICIT_TOPUP_WINDOW_MS) {
      return
    }
    const tip = buildTopUpCelebrationTip(currentPersona.value, null, balance)
    showContextualTip(tip.text, tip.action, 18_000)
    return
  }
  lastObservedBalance = Number.isFinite(balance) ? balance : 0

  // 2. 低余额预警（优先采用用户自定义预警阈值，否则余额 < $5 且无有效订阅时每次会话轻提醒一次）
  const rawThreshold = user.balance_notify_threshold
  const threshold = typeof rawThreshold === 'number' && rawThreshold > 0 ? rawThreshold : 5
  const isLowBalance = Number.isFinite(balance) && balance < threshold && (!hasSub || balance <= 0.5)
  try {
    const lowKey = `${SESSION_LOW_BAL_PREFIX}${uid}`
    if (isLowBalance && sessionStorage.getItem(lowKey) !== '1') {
      sessionStorage.setItem(lowKey, '1')
      const tip = buildLowBalanceTip(currentPersona.value, balance)
      showContextualTip(tip.text, tip.action, 20_000)
      return
    }
  } catch {
    // 忽略 sessionStorage 受限
  }

  // 3. 首次登录 / 进站按时段欢迎 + 余额播报（每次会话 1 次）
  try {
    const welcomeKey = `${SESSION_WELCOMED_PREFIX}${uid}`
    if (sessionStorage.getItem(welcomeKey) !== '1') {
      sessionStorage.setItem(welcomeKey, '1')
      const tip = buildLoginWelcomeTip(currentPersona.value, displayName, balance, hasSub)
      showContextualTip(tip.text, tip.action, 16_000)
      return
    }
  } catch {
    // 忽略 sessionStorage 受限
  }

  // 4. 有效订阅 72 小时内临期轻提醒（每次会话 1 次）
  const subs = subscriptionStore?.activeSubscriptions ?? []
  if (subs.length > 0) {
    const now = Date.now()
    let minHours = Infinity
    for (const sub of subs) {
      const expRaw = (sub as { expires_at?: string | null }).expires_at
      if (!expRaw) continue
      const expMs = new Date(expRaw).getTime()
      if (!Number.isFinite(expMs) || expMs <= now) continue
      const hours = (expMs - now) / 3_600_000
      if (hours <= 72 && hours < minHours) {
        minHours = hours
      }
    }
    if (minHours <= 72) {
      try {
        const subKey = `${SESSION_SUB_EXP_PREFIX}${uid}`
        if (sessionStorage.getItem(subKey) !== '1') {
          sessionStorage.setItem(subKey, '1')
          const tip = buildSubscriptionExpiringTip(currentPersona.value, minHours)
          showContextualTip(tip.text, tip.action, 18_000)
        }
      } catch {
        // 忽略 sessionStorage 受限
      }
    }
  }
}

function selectMember(id: AITroupeMemberId) {
  if (id !== selectedId.value) {
    selectedId.value = id
    videoFailed.value = false
    videoReady.value = false
    // 铁律：切到新角色必须清零连击计数并退出上一角色的超频状态，绝不直接解锁新角色隐藏视频！
    pokeCount = 0
    lastPokeAt = 0
    overclockMemberId.value = null
    customBubbleLine.value = null
    customBubbleAction.value = null
    lineIndex.value = 0
    triggerBubblePop()
    setSelectedMember(id)
  }
  pickerOpen.value = false
}

function togglePinCurrentMember() {
  if (pinnedMemberId.value) {
    setPinnedMember('')
  } else {
    setPinnedMember(selectedId.value)
  }
}

function triggerBubblePop() {
  bubblePopping.value = true
  setTimeout(() => {
    bubblePopping.value = false
  }, 260)
}

function cycleBubbleLine() {
  if (dragMoved) return
  customBubbleLine.value = null
  customBubbleAction.value = null
  lineIndex.value++
  triggerBubblePop()
}

function handleCharacterClick() {
  if (dragMoved) return
  controlsVisible.value = true

  clickBounce.value = true
  if (bounceTimer) clearTimeout(bounceTimer)
  bounceTimer = setTimeout(() => {
    clickBounce.value = false
  }, 240)

  const now = Date.now()
  if (now - lastPokeAt <= AI_TROUPE_SECRET_WINDOW_MS) {
    pokeCount++
  } else {
    pokeCount = 1
  }
  lastPokeAt = now

  // 全程静默计数，零进度提示；满 20 下才解锁当前角色的专属 1080p 隐藏影片
  if (pokeCount >= AI_TROUPE_SECRET_CLICKS_REQUIRED) {
    pokeCount = 0
    lastPokeAt = 0
    const memberId = selectedId.value
    const nextSet = new Set(unlockedSecretIds.value)
    nextSet.add(memberId)
    unlockedSecretIds.value = nextSet
    persistUnlocked()
    overclockMemberId.value = memberId
    customBubbleLine.value = currentPersona.value.lines.secretUnlocked
    customBubbleAction.value = null
    triggerBubblePop()
    openSecretTheater(memberId)
    return
  }

  // 普通轻点：悄悄换一句人设台词，不透漏任何彩蛋计数
  if (pokeCount % 3 === 1) {
    customBubbleLine.value = null
    customBubbleAction.value = null
    lineIndex.value++
    triggerBubblePop()
  }
}

function openSecretTheater(id: AITroupeMemberId) {
  pickerOpen.value = false
  theaterMember.value = findAITroupePersona(id)
}

function closeSecretTheater() {
  theaterMember.value = null
}

function replaySecretVideo() {
  const el = theaterVideoRef.value
  if (!el) return
  el.currentTime = 0
  void el.play().catch(() => {})
}

function handleWindowClickOutside(event: MouseEvent) {
  if (!pickerOpen.value) return
  const target = event.target as Node | null
  if (dockRef.value && target && !dockRef.value.contains(target)) {
    pickerOpen.value = false
    controlsVisible.value = false
  }
}

function handleWindowKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape') {
    if (theaterMember.value) {
      closeSecretTheater()
      return
    }
    if (pickerOpen.value) {
      pickerOpen.value = false
    }
  }
}

function handleMatrixModeEvent(event: Event) {
  const detail = (event as CustomEvent<{ active?: boolean }>).detail
  matrixMode.value = Boolean(detail?.active ?? document.documentElement.classList.contains('matrix-geek-mode'))
  customBubbleLine.value = null
  customBubbleAction.value = null
  triggerBubblePop()
}

// The dock is teleported and can be dragged. Reserve only the part that crosses the return button.
let dockObserver: ResizeObserver | undefined
function updateDockClearance() {
  const rect = dockRef.value?.getBoundingClientRect()
  if (!rect) return
  const edge = 76 // 20px inset, 42px button and breathing room
  const overlaps = rect.right > window.innerWidth - edge && rect.bottom > window.innerHeight - edge
  const gap = collapsed.value ? 12 : 24
  const inset = overlaps ? Math.ceil(window.innerHeight - rect.top + gap) : 0
  document.documentElement.style.setProperty('--ai-troupe-clearance', `${inset}px`)
}
watch(position, updateDockClearance, { flush: 'post' })

function handleWindowResize() {
  const wasMobile = mobileViewport.value
  mobileViewport.value = isMobileViewport()
  if (!wasMobile && mobileViewport.value) {
    collapsed.value = true
  }
  clampPositionToViewport()
  updateDockClearance()
}

watch(activeVideoUrl, () => {
  videoFailed.value = false
})

watch(currentLine, () => {
  void nextTick(() => {
    requestAnimationFrame(() => clampPositionToViewport())
  })
})

if (authStore) {
  watch(
    () => [authStore.isAuthenticated, authStore.user?.id, authStore.user?.balance, subscriptionStore?.activeSubscriptions?.length],
    ([isAuth]) => {
      if (!isAuth) {
        lastObservedBalance = null
        return
      }
      evaluateUserContextualGreetings()
    },
    { immediate: true }
  )
}

if (route) {
  watch(
    () => route!.path,
    (newPath, oldPath) => {
      if (!newPath || newPath === oldPath || matrixMode.value || collapsed.value) return
      const now = Date.now()
      if (now - lastRouteTipAt < ROUTE_TIP_COOLDOWN_MS) return
      if (customBubbleLine.value) return
      const tip = buildRouteSceneTip(currentPersona.value, newPath, Boolean(authStore?.isAuthenticated))
      if (!tip) return
      lastRouteTipAt = now
      showContextualTip(tip.text, tip.action, 14_000)
    }
  )
}

onMounted(() => {
  if (dockRef.value && typeof ResizeObserver !== 'undefined') {
    dockObserver = new ResizeObserver(updateDockClearance)
    dockObserver.observe(dockRef.value)
  }
  updateDockClearance()
  window.addEventListener('pointermove', handleWindowPointerMove, { passive: true })
  window.addEventListener('pointerup', handleWindowPointerUp, { passive: true })
  window.addEventListener('pointercancel', handleWindowPointerUp, { passive: true })
  window.addEventListener('click', handleWindowClickOutside)
  window.addEventListener('keydown', handleWindowKeydown)
  window.addEventListener('resize', handleWindowResize)
  window.addEventListener('ohlao-matrix-mode-change', handleMatrixModeEvent)
  window.addEventListener(AI_TROUPE_TOPUP_EVENT, handleExplicitTopUpEvent)

  void nextTick(() => {
    requestAnimationFrame(() => clampPositionToViewport())
  })

  bubbleLineTimer = setInterval(() => {
    if (!collapsed.value && !customBubbleLine.value && document.visibilityState === 'visible') {
      lineIndex.value++
    }
  }, 16_000)

  if (isAuthVideoRoute.value) {
    authVideoDelayTimer = setTimeout(() => {
      authVideoDelayPassed.value = true
    }, 1200)
  } else {
    authVideoDelayPassed.value = true
  }
})

watch(activeVideoUrl, () => {
  videoReady.value = false
})

onBeforeUnmount(() => {
  dockObserver?.disconnect()
  document.documentElement.style.removeProperty('--ai-troupe-clearance')
  window.removeEventListener('pointermove', handleWindowPointerMove)
  window.removeEventListener('pointerup', handleWindowPointerUp)
  window.removeEventListener('pointercancel', handleWindowPointerUp)
  window.removeEventListener('click', handleWindowClickOutside)
  window.removeEventListener('keydown', handleWindowKeydown)
  window.removeEventListener('resize', handleWindowResize)
  window.removeEventListener('ohlao-matrix-mode-change', handleMatrixModeEvent)
  window.removeEventListener(AI_TROUPE_TOPUP_EVENT, handleExplicitTopUpEvent)
  if (pendingTopUpFallbackTimer) clearTimeout(pendingTopUpFallbackTimer)
  if (bounceTimer) clearTimeout(bounceTimer)
  if (bubbleLineTimer) clearInterval(bubbleLineTimer)
  if (hoverLeaveTimer) clearTimeout(hoverLeaveTimer)
  if (customTipResetTimer) clearTimeout(customTipResetTimer)
  if (authVideoDelayTimer) clearTimeout(authVideoDelayTimer)
})
</script>

<style scoped>
.ai-troupe-dock {
  position: fixed;
  z-index: 65;
  user-select: none;
  touch-action: none;
}

.ai-troupe-dock.is-dragging {
  cursor: grabbing;
}

/* 收起态极简悬浮胶囊 */
.ai-troupe-collapsed-pill {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 5px 13px 5px 6px;
  border-radius: 999px;
  border: 1px solid var(--border, rgba(148, 163, 184, 0.35));
  background: color-mix(in srgb, var(--surface, #ffffff) 92%, transparent);
  -webkit-backdrop-filter: blur(8px);
  backdrop-filter: blur(8px);
  contain: layout style;
  transform: translateZ(0);
  box-shadow: 0 10px 26px -12px rgba(15, 23, 42, 0.32), inset 0 1px 0 var(--glass-highlight, rgba(255, 255, 255, 0.5));
  color: var(--text, #0f172a);
  font-size: 12.5px;
  font-weight: 600;
  cursor: pointer;
  transition: transform 0.18s ease, border-color 0.18s ease, box-shadow 0.18s ease;
}

.ai-troupe-collapsed-pill.is-compact {
  position: relative;
  width: 36px;
  height: 36px;
  padding: 3px;
}
.ai-troupe-collapsed-pill.is-compact .ai-troupe-collapsed-avatar {
  width: 28px;
  height: 28px;
}
.ai-troupe-collapsed-pill.is-compact .ai-troupe-collapsed-text { display: none; }
.ai-troupe-collapsed-pill.is-compact .ai-troupe-status-dot {
  position: absolute;
  bottom: 3px;
  right: 3px;
  outline: 2px solid var(--surface, #fff);
}

.ai-troupe-collapsed-pill:hover {
  transform: translateY(-2px);
  border-color: color-mix(in srgb, var(--accent, #16a34a) 45%, var(--border, rgba(148, 163, 184, 0.4)));
}

.ai-troupe-collapsed-avatar {
  width: 30px;
  height: 30px;
  border-radius: 999px;
  object-fit: cover;
  flex-shrink: 0;
}

.ai-troupe-collapsed-text {
  white-space: nowrap;
  letter-spacing: -0.01em;
}

/* 展开态：云朵 + 角色自然上下浮空，零外框 */
.ai-troupe-expanded {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 4px;
}

/* 漫画风蓬松无框云朵（宽肩高容积 + 随字数自适应伸缩） */
.ai-troupe-cloud-wrap {
  position: relative;
  min-width: 228px;
  max-width: min(88vw, 344px);
  padding-top: 10px;
  margin-bottom: 12px;
  cursor: grab;
  transition: width 0.24s cubic-bezier(0.22, 1, 0.36, 1), transform 0.22s cubic-bezier(0.22, 1, 0.36, 1);
}

.ai-troupe-cloud-wrap.is-popping {
  transform: scale(1.035) translateY(-2px);
}

.ai-troupe-name-sticker {
  position: absolute;
  top: 1px;
  left: 24px;
  z-index: 3;
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 2.5px 10px;
  border-radius: 999px;
  transform: rotate(-4deg);
  background: var(--surface, #ffffff);
  border: 1px solid color-mix(in srgb, var(--sticker-accent, var(--accent, #16a34a)) 36%, var(--border, rgba(148, 163, 184, 0.4)));
  box-shadow: 0 5px 14px -8px rgba(15, 23, 42, 0.35);
  color: var(--text, #0f172a);
  font-size: 10.5px;
  font-weight: 700;
  letter-spacing: 0.01em;
  white-space: nowrap;
}

.ai-troupe-status-dot {
  width: 6.5px;
  height: 6.5px;
  border-radius: 999px;
  flex-shrink: 0;
}

.ai-troupe-status-dot.mood-healthy {
  background: #22c55e;
  box-shadow: 0 0 8px rgba(34, 197, 94, 0.55);
}

.ai-troupe-status-dot.mood-degraded {
  background: #f59e0b;
  box-shadow: 0 0 8px rgba(245, 158, 11, 0.55);
}

.ai-troupe-status-dot.mood-outage {
  background: #ef4444;
  box-shadow: 0 0 8px rgba(239, 68, 68, 0.6);
}

.ai-troupe-sparkle {
  position: absolute;
  z-index: 3;
  font-size: 11px;
  color: var(--accent, #16a34a);
  opacity: 0.72;
  pointer-events: none;
  animation: troupe-twinkle 3.2s ease-in-out infinite;
}

.ai-troupe-sparkle.sparkle-a {
  top: 10px;
  right: 20px;
}

.ai-troupe-sparkle.sparkle-b {
  bottom: 12px;
  left: 12px;
  font-size: 9px;
  animation-delay: 1.4s;
}

.ai-troupe-cloud-body {
  position: relative;
  min-height: 106px;
  padding: 36px 38px 32px;
  display: flex;
  align-items: center;
  justify-content: center;
}

.ai-troupe-cloud-svg {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  overflow: visible;
  filter: drop-shadow(0 10px 20px rgba(15, 23, 42, 0.14));
  pointer-events: none;
}

.ai-troupe-cloud-path {
  fill: color-mix(in srgb, var(--surface, #ffffff) 96%, #ffffff);
  stroke: color-mix(in srgb, var(--border, rgba(148, 163, 184, 0.35)) 80%, transparent);
  stroke-width: 1.5;
  transition: fill 0.25s ease, stroke 0.25s ease;
}

.ai-troupe-cloud-inner {
  position: relative;
  z-index: 2;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 5px;
  max-width: 100%;
}

.ai-troupe-cloud-text {
  position: relative;
  z-index: 2;
  margin: 0;
  text-align: center;
  font-family: 'PingFang SC', 'Hiragino Maru Gothic ProN', 'Microsoft YaHei UI', 'Rounded Mplus 1c', system-ui, sans-serif;
  font-size: 12.5px;
  font-weight: 700;
  line-height: 1.5;
  letter-spacing: 0.01em;
  color: var(--text, #0f172a);
  cursor: pointer;
  word-break: break-word;
}

.ai-troupe-cloud-cta {
  border: 1px solid color-mix(in srgb, var(--accent, #16a34a) 38%, var(--border, rgba(148, 163, 184, 0.4)));
  background: color-mix(in srgb, var(--accent, #16a34a) 12%, var(--surface, #ffffff));
  color: var(--accent, #15803d);
  border-radius: 999px;
  padding: 2px 10px;
  font-size: 10.5px;
  font-weight: 700;
  line-height: 1.4;
  cursor: pointer;
  white-space: nowrap;
  transition: transform 0.15s ease, background-color 0.15s ease;
}

.ai-troupe-cloud-cta:hover {
  transform: translateY(-1px);
  background: color-mix(in srgb, var(--accent, #16a34a) 22%, var(--surface, #ffffff));
}

.ai-troupe-tail {
  position: absolute;
  border-radius: 999px;
  background: color-mix(in srgb, var(--surface, #ffffff) 96%, #ffffff);
  border: 1px solid color-mix(in srgb, var(--border, rgba(148, 163, 184, 0.3)) 70%, transparent);
  box-shadow: 0 4px 10px rgba(15, 23, 42, 0.12);
  pointer-events: none;
}

.ai-troupe-tail.tail-lg {
  width: 12px;
  height: 12px;
  left: 50%;
  bottom: -6px;
  transform: translateX(-8px);
}

.ai-troupe-tail.tail-sm {
  width: 7px;
  height: 7px;
  left: 50%;
  bottom: -14px;
  transform: translateX(-2px);
}

/* 角色悬浮舞台（零边框、柔边圆形） */
.ai-troupe-stage {
  position: relative;
  width: 112px;
  height: 112px;
  display: grid;
  place-items: center;
  cursor: pointer;
}

.ai-troupe-avatar-orb {
  position: relative;
  width: 108px;
  height: 108px;
  border-radius: 999px;
  overflow: hidden;
  filter: drop-shadow(0 12px 24px rgba(15, 23, 42, 0.24));
  transition: transform 0.2s cubic-bezier(0.34, 1.56, 0.64, 1), filter 0.2s ease;
}

.ai-troupe-stage:hover .ai-troupe-avatar-orb {
  transform: translateY(-2px) scale(1.03);
}

.ai-troupe-avatar-orb.is-bouncing {
  transform: scale(0.92) translateY(2px);
}

.ai-troupe-video {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
  pointer-events: none;
}

.ai-troupe-avatar-base {
  position: relative;
  z-index: 1;
}

.ai-troupe-avatar-fallback {
  display: grid;
  place-items: center;
  border-radius: 999px;
  background: radial-gradient(
    circle at 32% 28%,
    color-mix(in oklab, var(--persona-accent, #ff70a6) 62%, #ffffff),
    color-mix(in oklab, var(--persona-accent, #ff70a6) 84%, #1e1b4b)
  );
  color: #ffffff;
  font-weight: 600;
  font-size: 36px;
  letter-spacing: -0.02em;
  line-height: 1;
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.35);
}

.ai-troupe-avatar-fallback.is-mini {
  font-size: 13px;
  font-weight: 700;
}

.ai-troupe-video-overlay {
  position: absolute;
  inset: 0;
  z-index: 2;
  opacity: 0;
  transition: opacity 0.28s ease;
  transform: translate3d(0, 0, 0);
}

.ai-troupe-video-overlay.is-ready {
  opacity: 1;
}

.ai-troupe-overclock-ring {
  position: absolute;
  inset: -4px;
  border-radius: 999px;
  background: conic-gradient(from 0deg, var(--persona-accent, #22c55e), #fbbf24, #38bdf8, #f472b6, var(--persona-accent, #22c55e));
  -webkit-mask: radial-gradient(farthest-side, transparent calc(100% - 3px), #000 calc(100% - 2px));
  mask: radial-gradient(farthest-side, transparent calc(100% - 3px), #000 calc(100% - 2px));
  animation: troupe-spin 3.6s linear infinite;
  pointer-events: none;
}

/* 悬停/聚焦时从角色正底部轻柔淡出的极薄 Pearl 微胶囊 */
.ai-troupe-hover-pill {
  position: absolute;
  left: 50%;
  bottom: -6px;
  z-index: 4;
  display: inline-flex;
  align-items: center;
  gap: 2px;
  padding: 2px 4px;
  border-radius: 999px;
  border: 1px solid var(--border, rgba(148, 163, 184, 0.35));
  background: color-mix(in srgb, var(--surface, #ffffff) 88%, transparent);
  -webkit-backdrop-filter: blur(8px);
  backdrop-filter: blur(8px);
  contain: layout style;
  box-shadow: 0 8px 20px -10px rgba(15, 23, 42, 0.35), inset 0 1px 0 var(--glass-highlight, rgba(255, 255, 255, 0.5));
  transform: translateX(-50%) translateY(6px);
  opacity: 0;
  pointer-events: none;
  transition: opacity 0.2s ease, transform 0.2s ease;
}

.ai-troupe-dock.is-controls-open .ai-troupe-hover-pill,
.ai-troupe-stage:hover .ai-troupe-hover-pill {
  opacity: 1;
  transform: translateX(-50%) translateY(0);
  pointer-events: auto;
}

.ai-troupe-pill-btn,
.ai-troupe-pill-collapse {
  border: 0;
  background: transparent;
  color: var(--text, #0f172a);
  font-size: 11px;
  font-weight: 600;
  line-height: 1;
  cursor: pointer;
  border-radius: 999px;
  transition: background-color 0.15s ease, color 0.15s ease;
}

.ai-troupe-pill-btn {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 4px 8px;
  white-space: nowrap;
}

.ai-troupe-pill-spark {
  color: var(--accent, #16a34a);
  font-size: 10px;
}

.ai-troupe-pill-collapse {
  width: 22px;
  height: 22px;
  display: grid;
  place-items: center;
  color: var(--muted, #64748b);
  font-size: 11px;
}

.ai-troupe-pill-btn:hover,
.ai-troupe-pill-collapse:hover {
  background: color-mix(in srgb, var(--accent, #16a34a) 14%, transparent);
  color: var(--accent, #16a34a);
}

.ai-troupe-pill-sep {
  width: 1px;
  height: 12px;
  background: var(--border, rgba(148, 163, 184, 0.35));
}

/* 8 位成员选人浮层 */
.ai-troupe-picker {
  position: absolute;
  z-index: 10;
  width: 284px;
  border-radius: 16px;
  border: 1px solid var(--border, rgba(148, 163, 184, 0.35));
  background: color-mix(in srgb, var(--surface, #ffffff) 96%, transparent);
  -webkit-backdrop-filter: blur(8px);
  backdrop-filter: blur(8px);
  contain: layout style;
  box-shadow: 0 22px 48px -18px rgba(15, 23, 42, 0.35), inset 0 1px 0 var(--glass-highlight, rgba(255, 255, 255, 0.45));
  color: var(--text, #0f172a);
  overflow: hidden;
}

.ai-troupe-picker.place-left {
  right: 122px;
}

.ai-troupe-picker.place-right {
  left: 122px;
}

.ai-troupe-picker.place-top {
  bottom: 0;
}

.ai-troupe-picker.place-bottom {
  top: 0;
}

.ai-troupe-picker-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 12px 14px 10px;
  border-bottom: 1px solid var(--border, rgba(148, 163, 184, 0.22));
}

.ai-troupe-picker-title {
  margin: 0;
  font-size: 13.5px;
  font-weight: 700;
}

.ai-troupe-picker-sub {
  margin: 2px 0 0;
  font-size: 11px;
  color: var(--muted, #64748b);
}

.ai-troupe-picker-close {
  width: 26px;
  height: 26px;
  border-radius: 8px;
  border: 0;
  background: transparent;
  color: var(--muted, #64748b);
  cursor: pointer;
  display: grid;
  place-items: center;
  font-size: 12px;
}

.ai-troupe-picker-close:hover {
  background: var(--surface-soft, rgba(148, 163, 184, 0.14));
  color: var(--text, #0f172a);
}

.ai-troupe-pin-btn {
  padding: 3px 8px;
  border-radius: 999px;
  border: 1px solid var(--border, rgba(148, 163, 184, 0.35));
  background: transparent;
  color: var(--muted, #64748b);
  font-size: 11px;
  font-weight: 600;
  cursor: pointer;
  transition: background-color 0.16s ease, color 0.16s ease, border-color 0.16s ease;
}

.ai-troupe-pin-btn:hover {
  border-color: var(--accent, #16a34a);
  color: var(--text, #0f172a);
}

.ai-troupe-pin-btn.is-pinned {
  border-color: color-mix(in srgb, var(--accent, #16a34a) 45%, transparent);
  background: color-mix(in srgb, var(--accent, #16a34a) 14%, transparent);
  color: var(--accent, #16a34a);
}

.ai-troupe-picker-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 8px;
  padding: 12px;
}

.ai-troupe-member-card {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 5px;
  padding: 8px 4px;
  border-radius: 12px;
  border: 1px solid transparent;
  background: var(--surface-soft, rgba(148, 163, 184, 0.08));
  color: var(--text, #0f172a);
  cursor: pointer;
  transition: transform 0.15s ease, border-color 0.15s ease, background-color 0.15s ease;
}

.ai-troupe-member-card:hover {
  transform: translateY(-1px);
  border-color: color-mix(in srgb, var(--member-accent, var(--accent, #16a34a)) 45%, transparent);
}

.ai-troupe-member-card.is-active {
  border-color: var(--member-accent, var(--accent, #16a34a));
  background: color-mix(in srgb, var(--member-accent, var(--accent, #16a34a)) 14%, var(--surface, #ffffff));
}

.ai-troupe-member-star {
  position: absolute;
  top: 4px;
  right: 5px;
  font-size: 10px;
  color: #f59e0b;
  text-shadow: 0 0 6px rgba(245, 158, 11, 0.5);
}

.ai-troupe-member-avatar {
  width: 42px;
  height: 42px;
  border-radius: 999px;
  object-fit: cover;
}

.ai-troupe-member-name {
  font-size: 11px;
  font-weight: 600;
  white-space: nowrap;
}

.ai-troupe-picker-foot {
  padding: 10px 14px 12px;
  border-top: 1px solid var(--border, rgba(148, 163, 184, 0.22));
  background: color-mix(in srgb, var(--surface-soft, rgba(148, 163, 184, 0.08)) 65%, transparent);
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.ai-troupe-picker-role {
  margin: 0;
  font-size: 11.5px;
  font-weight: 700;
}

.ai-troupe-picker-tagline {
  margin: 2px 0 0;
  font-size: 11px;
  color: var(--muted, #64748b);
  line-height: 1.4;
}

.ai-troupe-rewatch-btn {
  align-self: flex-start;
  border: 1px solid rgba(245, 158, 11, 0.42);
  background: rgba(245, 158, 11, 0.12);
  color: #d97706;
  border-radius: 999px;
  padding: 4px 10px;
  font-size: 11px;
  font-weight: 700;
  cursor: pointer;
  transition: background-color 0.15s ease;
}

.ai-troupe-rewatch-btn:hover {
  background: rgba(245, 158, 11, 0.22);
}

/* 隐藏彩蛋放映厅 Modal */
.ai-troupe-theater-backdrop {
  position: fixed;
  inset: 0;
  z-index: 120;
  display: grid;
  place-items: center;
  padding: 20px;
  background: rgba(2, 6, 23, 0.78);
  -webkit-backdrop-filter: blur(10px);backdrop-filter: blur(10px);
}

.ai-troupe-theater-modal {
  width: min(100%, 760px);
  border-radius: 18px;
  border: 1px solid var(--border, rgba(148, 163, 184, 0.3));
  background: var(--surface, #0f172a);
  color: var(--text, #f8fafc);
  box-shadow: 0 28px 64px -20px rgba(0, 0, 0, 0.65);
  overflow: hidden;
}

.ai-troupe-theater-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 14px 18px;
  border-bottom: 1px solid var(--border, rgba(148, 163, 184, 0.2));
}

.ai-troupe-theater-eyebrow {
  margin: 0;
  font-family: var(--font-mono, monospace);
  font-size: 10px;
  letter-spacing: 0.12em;
  color: var(--accent, #22c55e);
  font-weight: 700;
}

.ai-troupe-theater-title {
  margin: 2px 0 0;
  font-size: 15px;
  font-weight: 700;
}

.ai-troupe-theater-close {
  width: 30px;
  height: 30px;
  border-radius: 9px;
  border: 1px solid var(--border, rgba(148, 163, 184, 0.25));
  background: transparent;
  color: var(--muted, #94a3b8);
  cursor: pointer;
}

.ai-troupe-theater-video-shell {
  background: #020617;
  aspect-ratio: 16 / 9;
  width: 100%;
  display: grid;
  place-items: center;
}

.ai-troupe-theater-video {
  width: 100%;
  height: 100%;
  object-fit: contain;
  display: block;
}

.ai-troupe-theater-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 12px 18px;
  border-top: 1px solid var(--border, rgba(148, 163, 184, 0.2));
}

.ai-troupe-theater-action {
  padding: 6px 14px;
  border-radius: 9px;
  border: 1px solid var(--border, rgba(148, 163, 184, 0.3));
  background: var(--surface-soft, rgba(148, 163, 184, 0.12));
  color: var(--text, #f8fafc);
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
}

.ai-troupe-theater-action.is-primary {
  border-color: var(--accent, #22c55e);
  background: var(--accent, #22c55e);
  color: #ffffff;
}

/* 黑客帝国被接管模式下的看板娘云朵深度适配（彻底消除白底突兀感） */
.ai-troupe-dock.is-matrix .ai-troupe-cloud-svg {
  filter: drop-shadow(0 0 14px rgba(0, 255, 65, 0.28));
}

.ai-troupe-dock.is-matrix .ai-troupe-cloud-path {
  fill: rgba(3, 16, 7, 0.94);
  stroke: rgba(0, 255, 65, 0.75);
  stroke-width: 1.6;
}

.ai-troupe-dock.is-matrix .ai-troupe-cloud-text {
  font-family: var(--font-mono, 'JetBrains Mono', Consolas, monospace);
  font-size: 11.5px;
  color: #8cffaa;
  text-shadow: 0 0 8px rgba(0, 255, 65, 0.42);
}

.ai-troupe-dock.is-matrix .ai-troupe-name-sticker {
  background: rgba(2, 14, 6, 0.96);
  border-color: rgba(0, 255, 65, 0.65);
  color: #00ff41;
  font-family: var(--font-mono, monospace);
  font-size: 10px;
  box-shadow: 0 0 12px rgba(0, 255, 65, 0.25);
}

.ai-troupe-dock.is-matrix .ai-troupe-tail {
  background: rgba(3, 16, 7, 0.95);
  border-color: rgba(0, 255, 65, 0.65);
  box-shadow: 0 0 8px rgba(0, 255, 65, 0.28);
}

.ai-troupe-dock.is-matrix .ai-troupe-sparkle {
  color: #00ff41;
  text-shadow: 0 0 8px #00ff41;
}

.ai-troupe-dock.is-matrix .ai-troupe-avatar-orb {
  filter: drop-shadow(0 0 16px rgba(0, 255, 65, 0.34));
}

.ai-troupe-matrix-scan {
  position: absolute;
  inset: -2px;
  border-radius: 999px;
  border: 1.5px solid rgba(0, 255, 65, 0.6);
  box-shadow: 0 0 16px rgba(0, 255, 65, 0.32), inset 0 0 12px rgba(0, 255, 65, 0.18);
  pointer-events: none;
}

.ai-troupe-dock.is-matrix .ai-troupe-collapsed-pill,
.ai-troupe-dock.is-matrix .ai-troupe-hover-pill,
.ai-troupe-dock.is-matrix .ai-troupe-picker {
  background: rgba(2, 14, 6, 0.92);
  border-color: rgba(0, 255, 65, 0.45);
  color: #8cffaa;
  box-shadow: 0 0 20px rgba(0, 255, 65, 0.2);
}

.troupe-pop-enter-active,
.troupe-pop-leave-active {
  transition: opacity 0.16s ease, transform 0.16s ease;
}

.troupe-pop-enter-from,
.troupe-pop-leave-to {
  opacity: 0;
  transform: scale(0.95) translateY(6px);
}

.troupe-fade-enter-active,
.troupe-fade-leave-active {
  transition: opacity 0.2s ease;
}

.troupe-fade-enter-from,
.troupe-fade-leave-to {
  opacity: 0;
}

@keyframes troupe-spin {
  to {
    transform: rotate(360deg);
  }
}

@keyframes troupe-twinkle {
  0%, 100% {
    opacity: 0.45;
    transform: scale(0.9);
  }
  50% {
    opacity: 0.95;
    transform: scale(1.15);
  }
}

@media (max-width: 640px) {
  .ai-troupe-cloud-wrap {
    max-width: min(86vw, 286px);
  }
  .ai-troupe-cloud-body {
    min-height: 94px;
    padding: 30px 30px 26px;
  }
  .ai-troupe-cloud-text {
    font-size: 11.5px;
  }
  .ai-troupe-stage {
    width: 92px;
    height: 92px;
  }
  .ai-troupe-avatar-orb {
    width: 88px;
    height: 88px;
  }
  .ai-troupe-picker {
    width: 264px;
  }
  .ai-troupe-picker.place-left {
    right: 0;
    bottom: 108px;
  }
  .ai-troupe-picker.place-right {
    left: 0;
    bottom: 108px;
  }
}

@media (prefers-reduced-motion: reduce) {
  .ai-troupe-overclock-ring,
  .ai-troupe-sparkle {
    animation: none;
  }
}
</style>
