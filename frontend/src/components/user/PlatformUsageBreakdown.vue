<template>
  <div
    ref="triggerRef"
    class="group/usage relative text-sm"
    @mouseenter="onHoverEnter"
    @mouseleave="onHoverLeave"
  >
    <div class="flex flex-wrap items-center gap-1.5">
      <span class="text-gray-500 dark:text-gray-400">{{ t('admin.users.today') }}:</span>
      <span class="font-medium text-gray-900 dark:text-white">${{ today.toFixed(4) }}</span>
      <button
        v-if="hasBreakdown"
        type="button"
        :aria-label="t('admin.users.platformBreakdown')"
        :aria-expanded="isPopupVisible"
        class="text-gray-400 dark:text-gray-500"
        @click.stop="toggleBreakdown"
        @keydown.esc="closeBreakdown"
        @blur="closeBreakdown"
      >
        <Icon name="infoCircle" size="xs" />
      </button>
    </div>
    <div class="mt-0.5 flex flex-wrap items-center gap-1.5">
      <span class="text-gray-500 dark:text-gray-400">{{ t('admin.users.total') }}:</span>
      <span class="font-medium text-gray-900 dark:text-white">${{ total.toFixed(4) }}</span>
    </div>

    <Teleport to="body">
      <div
        v-if="hasBreakdown && isPopupVisible"
        class="pointer-events-none fixed z-[100000040] w-64 max-w-[calc(100vw-2rem)] rounded-md bg-gray-900 px-3 py-2 text-xs text-white shadow-xl dark:bg-dark-600"
        :style="popupStyle"
      >
        <div class="mb-1.5 flex items-center justify-between gap-3 border-b border-white/10 pb-1 text-[11px] opacity-80">
          <span>{{ t('admin.users.platformBreakdown') }}</span>
          <span class="font-mono">{{ t('admin.users.today') }} / {{ t('admin.users.total') }}</span>
        </div>
        <div
          v-for="item in sortedBreakdown"
          :key="item.platform"
          class="flex items-center justify-between gap-3 py-0.5"
          :class="{ 'opacity-70 italic': item.isOther }"
        >
          <span class="capitalize">
            {{ item.isOther ? t('admin.users.platformOther') : platformLabel(item.platform) }}
          </span>
          <span class="font-mono">
            ${{ item.today_actual_cost.toFixed(4) }}
            <span class="opacity-50">/</span>
            ${{ item.total_actual_cost.toFixed(4) }}
          </span>
        </div>
      </div>
    </Teleport>
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import Icon from '@/components/icons/Icon.vue'
import type { PlatformUsage } from '@/api/admin/dashboard'

const props = defineProps<{
  today: number
  total: number
  byPlatform?: PlatformUsage[]
}>()

const { t } = useI18n()
const triggerRef = ref<HTMLElement | null>(null)
const showBreakdown = ref(false)
const hovered = ref(false)
const popupCoords = ref({ top: 0, left: 0 })
const isPopupVisible = computed(() => showBreakdown.value || hovered.value)
const popupStyle = computed(() => ({
  top: `${popupCoords.value.top}px`,
  left: `${popupCoords.value.left}px`,
}))

function updatePopupPosition() {
  if (typeof window === 'undefined' || !triggerRef.value) return
  const rect = triggerRef.value.getBoundingClientRect()
  const vw = window.innerWidth || 1280
  const vh = window.innerHeight || 800
  const width = Math.min(256, vw - 32)
  const estHeight = Math.min(240, 48 + sortedBreakdown.value.length * 22)
  let left = rect.right + 8
  if (left + width > vw - 8) {
    left = Math.max(8, rect.left - width - 8)
  }
  let top = rect.top
  if (top + estHeight > vh - 8) {
    top = Math.max(8, vh - estHeight - 8)
  }
  popupCoords.value = { top: Math.round(top), left: Math.round(left) }
}

function onHoverEnter() {
  if (!hasBreakdown.value) return
  hovered.value = true
  updatePopupPosition()
}

function onHoverLeave() {
  hovered.value = false
}

function toggleBreakdown() {
  showBreakdown.value = !showBreakdown.value
  if (showBreakdown.value) updatePopupPosition()
}

function closeBreakdown() {
  showBreakdown.value = false
}

// 与 UserDashboardStats 保持一致：把"总值 - 各平台之和"的差作为"其他"行展示，
// 避免 tooltip 内各平台费用加总与列首总值对不上。
const OTHER_THRESHOLD = 0.0001

interface BreakdownRow {
  platform: string
  today_actual_cost: number
  total_actual_cost: number
  isOther?: boolean
}

const sortedBreakdown = computed<BreakdownRow[]>(() => {
  const list = props.byPlatform ?? []
  const rows: BreakdownRow[] = [...list]
    .sort((a, b) => b.total_actual_cost - a.total_actual_cost)
    .map((p) => ({ ...p }))

  const sumTotal = rows.reduce((s, r) => s + r.total_actual_cost, 0)
  const sumToday = rows.reduce((s, r) => s + r.today_actual_cost, 0)
  const diffTotal = Math.max(0, props.total - sumTotal)
  const diffToday = Math.max(0, props.today - sumToday)
  if (diffTotal > OTHER_THRESHOLD || diffToday > OTHER_THRESHOLD) {
    rows.push({
      platform: '__other__',
      today_actual_cost: diffToday,
      total_actual_cost: diffTotal,
      isOther: true
    })
  }
  return rows
})

const hasBreakdown = computed(() => sortedBreakdown.value.length > 0)

const PLATFORM_LABELS: Record<string, string> = {
  anthropic: 'Claude',
  openai: 'OpenAI',
  gemini: 'Gemini',
  antigravity: 'Antigravity',
  grok: 'Grok',
  kimi: 'Kimi',
  zhipu: 'Zhipu GLM',
  deepseek: 'DeepSeek',
  minimax: 'MiniMax',
}

function platformLabel(platform: string): string {
  return PLATFORM_LABELS[platform] ?? platform
}
</script>
