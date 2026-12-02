<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { CaseSensitive, Palette, Check, RotateCcw, Sun, Moon } from '@lucide/vue'
import { PopoverRoot, PopoverTrigger, PopoverPortal, PopoverContent } from 'reka-ui'
import { pearlPalettes, pearlPalette, pearlFontSize, pearlFontPixels, pearlDark, setPearlPalette, setPearlFontSize, setPearlDark } from '../appearance'
import '../appearance-motion.css'
withDefaults(defineProps<{ compact?: boolean }>(), { compact: false })
const route = useRoute()
const fontOpen = ref(false)
const paletteOpen = ref(false)
const isEn = computed(() => typeof document !== 'undefined' && (document.documentElement.lang || '').toLowerCase().startsWith('en'))
const fontPresets = [
  { value: 95, label: '紧凑', labelEn: 'Compact' },
  { value: 100, label: '标准', labelEn: 'Default' },
  { value: 110, label: '舒朗', labelEn: 'Comfort' },
  { value: 120, label: '大号', labelEn: 'Large' },
] as const
watch(() => route.fullPath, () => { fontOpen.value = false; paletteOpen.value = false })
</script>

<template>
  <div class="pearl-appearance">
    <PopoverRoot v-if="!compact" v-model:open="fontOpen"><PopoverTrigger class="pearl-icon-button" :aria-label="isEn ? `Adjust font size (${pearlFontPixels}px)` : `调整字体大小，当前 ${pearlFontPixels}px（${pearlFontSize}%）`"><CaseSensitive :size="19" /></PopoverTrigger>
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
    <PopoverRoot v-if="!compact" v-model:open="paletteOpen"><PopoverTrigger class="pearl-icon-button" :aria-label="isEn ? 'Switch color palette' : '切换配色'"><Palette :size="18" /></PopoverTrigger>
      <PopoverPortal><PopoverContent class="pearl-ui pearl-popover pearl-palette-popover" align="end" :side-offset="10" :collision-padding="12">
        <strong class="pearl-popover-title">{{ isEn ? 'Color palette' : '外观配色' }}</strong>
        <div role="group" :aria-label="isEn ? 'Color palette' : '外观配色'"><button v-for="p in pearlPalettes" :key="p.id" type="button" class="pearl-palette-option" :data-palette-id="p.id" :aria-pressed="pearlPalette === p.id" @click="setPearlPalette(p.id, $event)"><i :style="{ background: p.swatch }" /><span class="pearl-palette-meta"><strong>{{ isEn ? p.nameEn : p.name }}</strong><small>{{ isEn ? p.layoutHintEn : p.layoutHint }}</small></span><Check v-if="pearlPalette === p.id" :size="15" /></button></div>
      </PopoverContent></PopoverPortal>
    </PopoverRoot>
    <button type="button" class="pearl-icon-button pearl-theme-toggle" :aria-label="isEn ? (pearlDark ? 'Switch to light' : 'Switch to dark') : (pearlDark ? '切换浅色' : '切换深色')" :aria-pressed="pearlDark" @click="setPearlDark(!pearlDark, $event)">
      <span class="pearl-mode-icon" :class="{ 'pearl-mode-dark': pearlDark }" aria-hidden="true"><Sun :size="18" class="pearl-mode-sun" /><Moon :size="18" class="pearl-mode-moon" /></span>
    </button>
  </div>
</template>

<style scoped>
.pearl-appearance { gap: 2px; }
.pearl-appearance > .pearl-icon-button { width: 34px; height: 34px; min-height: 34px; border-radius: 8px; }
.pearl-theme-toggle > svg { flex: none; }
@media (pointer: coarse) { .pearl-appearance > .pearl-icon-button { width: 40px; height: 44px; } }
</style>
