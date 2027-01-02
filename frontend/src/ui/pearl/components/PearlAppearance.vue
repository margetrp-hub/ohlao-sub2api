<script setup lang="ts">
import { computed, defineAsyncComponent, getCurrentInstance, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute } from 'vue-router'
import { Monitor, Moon, Palette, Sun } from '@lucide/vue'
import { PopoverRoot, PopoverTrigger, PopoverPortal, PopoverContent } from 'reka-ui'
import { DEFAULT_BUNDLES, type AppearanceBundleOption } from '@ai-design-system/tokens/appearance-presets'
import { useAppStore } from '@/stores/app'

const UiAppearancePicker = defineAsyncComponent(() =>
  import('@ai-design-system/ui/primitives').then((m) => m.UiAppearancePicker),
)
import {
  pearlPalette,
  pearlDesign,
  pearlPack,
  pearlFontSize,
  pearlFontPixels,
  pearlDark,
  pearlModePreference,
  pearlDensity,
  pearlGlassVariant,
  pearlTransparency,
  pearlDecoration,
  pearlFont,
  applyPearlBundle,
  resetPearlAppearance,
  setPearlPalette,
  setPearlDesign,
  setPearlFontSize,
  setPearlDark,
  setPearlModePreference,
  setPearlDensity,
  setPearlGlassVariant,
  setPearlTransparency,
  setPearlDecoration,
  setPearlFont,
} from '../appearance'
import '../appearance-motion.css'
import PearlTooltip from './primitives/PearlTooltip.vue'

withDefaults(defineProps<{ compact?: boolean }>(), { compact: false })
const hasRouter = Boolean(getCurrentInstance()?.appContext.config.globalProperties.$route)
const route = hasRouter ? useRoute() : null
let localeRef: { value: unknown } | null = null
try {
  localeRef = useI18n().locale
} catch {
  // 单元测试挂载组件时若未注册 vue-i18n 插件，回退到文档语言属性（默认中文）
}
let appStore: ReturnType<typeof useAppStore> | null = null
try {
  appStore = useAppStore()
} catch {
  // 单元测试未安装 Pinia 时静默降级，不阻断外观切换
}
const paletteOpen = ref(false)
const isEn = computed(() => {
  if (localeRef) return String(localeRef.value || '').toLowerCase().startsWith('en')
  return typeof document !== 'undefined' && String(document.documentElement.lang || '').toLowerCase().startsWith('en')
})

function handleResetAppearance() {
  const prev = {
    dark: pearlDark.value,
    modePref: pearlModePreference.value,
    palette: pearlPalette.value,
    design: pearlDesign.value,
    pack: pearlPack.value,
    glassVariant: pearlGlassVariant.value,
    transparency: pearlTransparency.value,
    fontSize: pearlFontSize.value,
    density: pearlDensity.value,
    decoration: pearlDecoration.value,
    font: pearlFont.value,
  }
  resetPearlAppearance()
  appStore?.showSuccess(
    isEn.value ? 'Appearance reset to defaults' : '已恢复默认外观设置',
    5200,
    {
      label: isEn.value ? 'Undo' : '撤销',
      onClick: () => {
        setPearlModePreference(prev.modePref)
        setPearlPalette(prev.palette)
        setPearlDesign(prev.design)
        setPearlGlassVariant(prev.glassVariant)
        setPearlTransparency(prev.transparency)
        setPearlFontSize(prev.fontSize)
        setPearlDensity(prev.density)
        setPearlDecoration(prev.decoration)
        setPearlFont(prev.font)
      },
    },
  )
}

const pickerFontPx = computed(() => Math.round(pearlFontPixels.value))

function onSelectBundle(bundle: AppearanceBundleOption) {
  applyPearlBundle(bundle)
}

function onPickerFontSize(nextPx: number) {
  const pct = Math.round(((nextPx / 15) * 100) / 5) * 5
  setPearlFontSize(pct)
}

function cycleModePreference(event: MouseEvent) {
  const order: Array<'light' | 'dark' | 'system'> = ['light', 'dark', 'system']
  const idx = order.indexOf(pearlModePreference.value)
  const next = order[(idx + 1) % order.length]
  setPearlModePreference(next, event)
}

const cycleModeLabel = computed(() => {
  if (pearlModePreference.value === 'light') return isEn.value ? 'Light mode (click to switch)' : '当前浅色（点击切换明暗）'
  if (pearlModePreference.value === 'dark') return isEn.value ? 'Dark mode (click to switch)' : '当前深色（点击切换明暗）'
  return isEn.value ? 'Follow system (click to switch)' : '当前跟随系统（点击切换明暗）'
})

watch(() => route?.fullPath, () => { paletteOpen.value = false })
</script>

<template>
  <div class="pearl-appearance">
    <PopoverRoot v-if="!compact" v-model:open="paletteOpen">
      <PearlTooltip :text="isEn ? 'Appearance & theme' : '外观与主题'" side="bottom" :disabled="paletteOpen">
        <PopoverTrigger class="pearl-icon-button" :aria-label="isEn ? 'Switch color palette' : '切换配色'">
          <Palette :size="17" />
        </PopoverTrigger>
      </PearlTooltip>
      <PopoverPortal>
        <PopoverContent class="pearl-ui pearl-popover pearl-appearance-popover" align="end" :side-offset="10" :collision-padding="12">
          <UiAppearancePicker
            inline
            hide-mode
            :locale="isEn ? 'en-US' : 'zh-CN'"
            :mode="pearlDark ? 'dark' : 'light'"
            :mode-preference="pearlModePreference"
            allow-system-mode
            :palette="pearlPalette"
            :design="pearlDesign"
            :pack="pearlPack || undefined"
            :bundles="DEFAULT_BUNDLES"
            :glass-variant="pearlGlassVariant"
            :transparency="pearlTransparency"
            :decoration="pearlDecoration"
            :font="pearlFont"
            :font-size="pickerFontPx"
            :min-font-size="14"
            :max-font-size="17"
            :default-font-size="15"
            :density="pearlDensity"
            adaptive-preview
            show-reset
            @update:mode="setPearlDark($event === 'dark')"
            @update:mode-preference="setPearlModePreference($event)"
            @select-bundle="onSelectBundle"
            @update:palette="setPearlPalette($event)"
            @update:design="setPearlDesign($event)"
            @update:glass-variant="setPearlGlassVariant($event)"
            @update:transparency="setPearlTransparency($event)"
            @update:decoration="setPearlDecoration($event)"
            @update:font="setPearlFont($event)"
            @update:font-size="onPickerFontSize($event)"
            @update:density="setPearlDensity($event)"
            @reset="handleResetAppearance()"
          />
        </PopoverContent>
      </PopoverPortal>
    </PopoverRoot>

    <button
      type="button"
      class="pearl-icon-button pearl-mode-cycle-btn"
      :aria-label="cycleModeLabel"
      :title="cycleModeLabel"
      @click="cycleModePreference($event)"
    >
      <Sun v-if="pearlModePreference === 'light'" :size="15" aria-hidden="true" />
      <Moon v-else-if="pearlModePreference === 'dark'" :size="15" aria-hidden="true" />
      <Monitor v-else :size="15" aria-hidden="true" />
    </button>

    <div
      class="pearl-mode-segment"
      role="group"
      :aria-label="isEn ? 'Page theme mode' : '明暗外观'"
    >
      <button
        type="button"
        class="pearl-mode-segment-btn"
        :class="{ 'is-active': pearlModePreference === 'light' }"
        :aria-pressed="pearlModePreference === 'light'"
        :aria-label="isEn ? 'Light mode' : '浅色模式'"
        :title="isEn ? 'Light mode' : '浅色模式'"
        @click="setPearlModePreference('light', $event)"
      >
        <Sun :size="13" aria-hidden="true" />
      </button>
      <button
        type="button"
        class="pearl-mode-segment-btn"
        :class="{ 'is-active': pearlModePreference === 'dark' }"
        :aria-pressed="pearlModePreference === 'dark'"
        :aria-label="isEn ? 'Dark mode' : '深色模式'"
        :title="isEn ? 'Dark mode' : '深色模式'"
        @click="setPearlModePreference('dark', $event)"
      >
        <Moon :size="13" aria-hidden="true" />
      </button>
      <button
        type="button"
        class="pearl-mode-segment-btn"
        :class="{ 'is-active': pearlModePreference === 'system' }"
        :aria-pressed="pearlModePreference === 'system'"
        :aria-label="isEn ? 'Follow system' : '跟随系统'"
        :title="isEn ? 'Follow system' : '跟随系统'"
        @click="setPearlModePreference('system', $event)"
      >
        <Monitor :size="13" aria-hidden="true" />
      </button>
    </div>
  </div>
</template>

<style scoped>
.pearl-appearance { display: inline-flex; align-items: center; gap: 6px; }
.pearl-appearance > .pearl-icon-button { width: 32px; height: 32px; min-height: 32px; border-radius: var(--radius-control, 9px); border: 1px solid var(--border); background: var(--surface); color: var(--muted); }
.pearl-appearance > .pearl-icon-button:hover,
.pearl-appearance > .pearl-icon-button[data-state='open'] { color: var(--text); border-color: color-mix(in srgb, var(--accent) 32%, var(--border)); }
.pearl-mode-cycle-btn { display: none; }
.pearl-mode-segment {
  display: inline-flex;
  align-items: center;
  height: 32px;
  padding: 2px;
  gap: 1px;
  border: 1px solid var(--border);
  border-radius: var(--radius-control, 10px);
  background: var(--surface);
  box-shadow: inset 0 1px 0 var(--glass-highlight, rgba(255, 255, 255, 0.45));
}
@container pearl-content (max-width: 640px) {
  .pearl-mode-segment { display: none; }
  .pearl-mode-cycle-btn { display: inline-flex; }
}
.pearl-mode-segment .pearl-mode-segment-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 26px;
  height: 26px;
  padding: 0;
  border: 0;
  border-radius: max(3px, calc(var(--radius-control, 8px) - 4px));
  background: transparent;
  color: color-mix(in srgb, var(--text) 72%, var(--muted));
  cursor: pointer;
  transition: background-color 150ms ease, color 150ms ease;
}
.pearl-mode-segment-btn:hover { color: var(--text); }
.pearl-mode-segment-btn.is-active {
  background: var(--text);
  color: var(--surface);
}
@media (pointer: coarse) {
  .pearl-appearance > .pearl-icon-button { width: 38px; height: 38px; min-height: 38px; }
  .pearl-mode-segment { height: 38px; }
  .pearl-mode-segment-btn { width: 32px; height: 32px; }
}
</style>
