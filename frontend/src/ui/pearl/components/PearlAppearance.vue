<script setup lang="ts">
import { computed, getCurrentInstance, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute } from 'vue-router'
import { CaseSensitive, Palette, RotateCcw, Sun, Moon } from '@lucide/vue'
import { PopoverRoot, PopoverTrigger, PopoverPortal, PopoverContent } from 'reka-ui'
import {
  UiAppearancePicker,
  type AppearanceBundleOption,
  type AppearancePaletteOption,
} from '@ai-design-system/ui/core'
import { useAppStore } from '@/stores/app'
import {
  pearlPalettes,
  pearlPalette,
  pearlFontSize,
  pearlFontPixels,
  pearlDark,
  pearlDensity,
  pearlDecoration,
  pearlFont,
  pearlDecorations,
  resetPearlAppearance,
  setPearlPalette,
  setPearlFontSize,
  setPearlDark,
  setPearlDensity,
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
const fontOpen = ref(false)
const paletteOpen = ref(false)
const isEn = computed(() => {
  if (localeRef) return String(localeRef.value || '').toLowerCase().startsWith('en')
  return typeof document !== 'undefined' && String(document.documentElement.lang || '').toLowerCase().startsWith('en')
})

function handleResetAppearance() {
  const prev = {
    dark: pearlDark.value,
    palette: pearlPalette.value,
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
        setPearlDark(prev.dark)
        setPearlPalette(prev.palette)
        setPearlFontSize(prev.fontSize)
        setPearlDensity(prev.density)
        setPearlDecoration(prev.decoration)
        setPearlFont(prev.font)
      },
    },
  )
}

const fontPresets = [
  { value: 95, label: '紧凑', labelEn: 'Compact' },
  { value: 100, label: '标准', labelEn: 'Default' },
  { value: 110, label: '舒朗', labelEn: 'Comfort' },
  { value: 120, label: '大号', labelEn: 'Large' },
] as const

const pickerPalettes = computed<AppearancePaletteOption[]>(() =>
  pearlPalettes.map((p) => ({
    value: p.id,
    label: isEn.value ? p.nameEn : p.name,
    swatch: p.swatch,
  })),
)

const pickerDesigns = computed(() =>
  pearlDecorations.map((d) => ({
    value: d.value,
    label: isEn.value ? d.labelEn : d.label,
    description: d.description,
  })),
)

const pickerBundles = computed<AppearanceBundleOption[]>(() => [
  {
    id: 'bundle-liquid-glass',
    label: isEn.value ? 'Glacier Glass · Light' : '液态琉璃 · 冰川',
    description: '冰川液态玻璃与悬浮胶囊岛屿',
    design: 'fluted',
    palette: 'liquid-glass',
    mode: 'light',
    swatches: ['#eef3fa', '#0b66e4'],
  },
  {
    id: 'bundle-black-gold',
    label: isEn.value ? 'Obsidian Gold · Dark' : '黑金奢曜 · 陶瓷',
    description: '深邃黑曜玻璃配香槟流光金',
    design: 'brushed',
    palette: 'black-gold',
    mode: 'dark',
    swatches: ['#080705', '#dcc080'],
  },
  {
    id: 'bundle-vermilion',
    label: isEn.value ? 'Washi Vermilion' : '和纸朱印 · 宣纸',
    description: '温润宣纸底色与朱砂印泥点睛',
    design: 'paper',
    palette: 'vermilion',
    mode: 'light',
    swatches: ['#f4efe4', '#b83828'],
  },
  {
    id: 'bundle-industrial',
    label: isEn.value ? 'Industrial Command' : '废土工业 · 网格',
    description: '24px 工程坐标网格与右侧指挥台',
    design: 'grid',
    palette: 'wasteland-industrial',
    mode: 'dark',
    swatches: ['#0b0e12', '#f59e0b'],
  },
  {
    id: 'bundle-mineral',
    label: isEn.value ? 'Mineral Slate' : '烟岚石青 · 纸韵',
    description: '矿物石青配温润纸面留白',
    design: 'paper',
    palette: 'mineral',
    mode: 'light',
    swatches: ['#f3f1ec', '#355a66'],
  },
  {
    id: 'bundle-swiss',
    label: isEn.value ? 'Swiss Minimal' : '瑞士极简 · 线框',
    description: '居中编辑室与纯净 1px 墨线',
    design: 'auto',
    palette: 'neutral-black',
    mode: 'light',
    swatches: ['#f7f7f9', '#111115'],
  },
])

const pickerFontPx = computed(() => Math.round(pearlFontPixels.value))

function onSelectBundle(bundle: AppearanceBundleOption) {
  setPearlPalette(bundle.palette)
  setPearlDark(bundle.mode === 'dark')
  setPearlDecoration(bundle.design)
}

function onPickerFontSize(nextPx: number) {
  const pct = Math.round(((nextPx / 15) * 100) / 5) * 5
  setPearlFontSize(pct)
}

watch(() => route?.fullPath, () => { fontOpen.value = false; paletteOpen.value = false })
</script>

<template>
  <div class="pearl-appearance">
    <PopoverRoot v-if="!compact" v-model:open="fontOpen">
      <PearlTooltip :text="isEn ? 'Font size' : '字体大小'" side="bottom" :disabled="fontOpen">
        <PopoverTrigger class="pearl-icon-button" :aria-label="isEn ? `Adjust font size (${pearlFontPixels}px)` : `调整字体大小，当前 ${pearlFontPixels}px（${pearlFontSize}%）`"><CaseSensitive :size="19" /></PopoverTrigger>
      </PearlTooltip>
      <PopoverPortal><PopoverContent class="pearl-ui pearl-popover pearl-font-popover" align="end" :side-offset="10" :collision-padding="12">
        <div class="pearl-popover-heading"><strong>{{ isEn ? 'Font size' : '字体大小' }}</strong><output for="pearl-font-size">{{ pearlFontPixels }}px</output></div>
        <input id="pearl-font-size" type="range" min="90" max="120" step="5" :value="pearlFontSize" :aria-label="isEn ? 'Font size' : '字体大小'" :aria-valuetext="`${pearlFontPixels}px（${pearlFontSize}%）`" @input="setPearlFontSize(Number(($event.target as HTMLInputElement).value))" />
        <div class="pearl-range-labels"><span>90%</span><span>120%</span></div>
        <div class="pearl-font-presets" role="group" :aria-label="isEn ? 'Font presets' : '快捷字号档位'">
          <button
            v-for="preset in fontPresets"
            :key="preset.value"
            type="button"
            class="pearl-font-preset"
            :aria-pressed="pearlFontSize === preset.value"
            @click="setPearlFontSize(preset.value)"
          >
            <span>{{ isEn ? preset.labelEn : preset.label }}</span>
            <small>{{ preset.value }}%</small>
          </button>
        </div>
        <div class="pearl-font-preview" aria-hidden="true">
          <span>Aa {{ isEn ? 'Typography' : '排印清晰度' }}</span>
          <code>$41,529.12</code>
        </div>
        <button class="pearl-text-button" :disabled="pearlFontSize === 100" @click="setPearlFontSize(100)"><RotateCcw :size="13" />{{ isEn ? 'Reset · 15px' : '恢复默认 · 15px' }}</button>
      </PopoverContent></PopoverPortal>
    </PopoverRoot>
    <PopoverRoot v-if="!compact" v-model:open="paletteOpen">
      <PearlTooltip :text="isEn ? 'Appearance' : '外观与配色'" side="bottom" :disabled="paletteOpen">
        <PopoverTrigger class="pearl-icon-button" :aria-label="isEn ? 'Switch color palette' : '切换配色'"><Palette :size="18" /></PopoverTrigger>
      </PearlTooltip>
      <PopoverPortal><PopoverContent class="pearl-ui pearl-popover pearl-appearance-popover" align="end" :side-offset="10" :collision-padding="12">
        <UiAppearancePicker
          inline
          :title="isEn ? 'Appearance' : '外观中心'"
          :mode="pearlDark ? 'dark' : 'light'"
          :palette="pearlPalette"
          :design="pearlDecoration"
          :font="pearlFont"
          :font-size="pickerFontPx"
          :min-font-size="14"
          :max-font-size="18"
          :default-font-size="15"
          :density="pearlDensity"
          :bundles="pickerBundles"
          :palettes="pickerPalettes"
          :designs="pickerDesigns"
          show-reset
          @update:mode="setPearlDark($event === 'dark')"
          @select-bundle="onSelectBundle"
          @update:palette="setPearlPalette($event)"
          @update:design="setPearlDecoration($event)"
          @update:font="setPearlFont($event)"
          @update:font-size="onPickerFontSize($event)"
          @update:density="setPearlDensity($event)"
          @reset="handleResetAppearance()"
        />
      </PopoverContent></PopoverPortal>
    </PopoverRoot>
    <PearlTooltip :text="isEn ? (pearlDark ? 'Switch to light' : 'Switch to dark') : (pearlDark ? '切换浅色' : '切换深色')" side="bottom">
      <button type="button" class="pearl-icon-button pearl-theme-toggle" :aria-label="isEn ? (pearlDark ? 'Switch to light' : 'Switch to dark') : (pearlDark ? '切换浅色' : '切换深色')" :aria-pressed="pearlDark" @click="setPearlDark(!pearlDark, $event)">
        <span class="pearl-mode-icon" :class="{ 'pearl-mode-dark': pearlDark }" aria-hidden="true"><Sun :size="18" class="pearl-mode-sun" /><Moon :size="18" class="pearl-mode-moon" /></span>
      </button>
    </PearlTooltip>
  </div>
</template>

<style scoped>
.pearl-appearance { gap: 2px; }
.pearl-appearance > .pearl-icon-button { width: 34px; height: 34px; min-height: 34px; border-radius: 8px; }
.pearl-theme-toggle > svg { flex: none; }
@media (pointer: coarse) { .pearl-appearance > .pearl-icon-button { width: 44px; height: 44px; min-height: 44px; } }
</style>
