<template>
  <div class="plaza-filter-bar plaza-filter-card">
    <div class="plaza-mobile-filters">
      <label v-if="platforms.length > 1">
        <span>{{ t('modelPlaza.filters.platformLabel') }}</span>
        <select class="plaza-mobile-select" :aria-label="t('modelPlaza.filters.platformLabel')" :value="platform" @change="$emit('update:platform', ($event.target as HTMLSelectElement).value)">
          <option value="all">{{ t('modelPlaza.filters.all') }}</option>
          <option v-for="p in platforms" :key="p" :value="p" :disabled="!platformEnabled(p)">{{ p }}</option>
        </select>
      </label>
      <label>
        <span>{{ t('modelPlaza.filters.rateLabel') }}</span>
        <select class="plaza-mobile-select" :aria-label="t('modelPlaza.filters.rateLabel')" :value="rate" @change="$emit('update:rate', numberSelection($event))">
          <option value="all">{{ t('modelPlaza.filters.all') }}</option>
          <option v-for="r in rates" :key="r" :value="r" :disabled="!rateEnabled(r)">{{ r }}x</option>
        </select>
      </label>
      <label class="plaza-mobile-group">
        <span>{{ t('modelPlaza.filters.groupLabel') }}</span>
        <select class="plaza-mobile-select" :aria-label="t('modelPlaza.filters.groupLabel')" :value="groupId" @change="$emit('update:groupId', numberSelection($event))">
          <option value="all">{{ t('modelPlaza.filters.all') }}</option>
          <option v-for="g in groups" :key="g.id" :value="g.id" :disabled="!groupEnabled(g)">{{ g.name }}</option>
        </select>
      </label>
    </div>
    <!-- 一级:平台(仅在多平台视图展示，避免单平台内重复选择) -->
    <div v-if="platforms.length > 1" class="plaza-desktop-filter plaza-filter-row">
      <span class="plaza-filter-label">
        {{ t('modelPlaza.filters.platformLabel') }}
      </span>
      <div class="flex flex-wrap items-center gap-1.5">
        <button
          v-for="p in ['all', ...platforms]"
          :key="`platform-${p}`"
          type="button"
          :aria-pressed="platform === p"
          class="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium transition disabled:cursor-not-allowed disabled:opacity-40 disabled:grayscale"
          :class="p === 'all' ? chipClass(platform === 'all') : platform === p ? 'chip-tinted-active' : 'chip-tinted'"
          :style="p === 'all' ? undefined : { '--chip-accent': platformAccentColor(p) }"
          :disabled="p !== 'all' && !platformEnabled(p)"
          @click="$emit('update:platform', p)"
        >
          <PlatformIcon v-if="p !== 'all'" :platform="p as GroupPlatform" size="xs" />
          {{ p === 'all' ? t('modelPlaza.filters.all') : p }}
        </button>
      </div>
    </div>

    <!-- 二级:分组(按所属平台着色,当前组合下无结果的置灰) -->
    <div class="plaza-desktop-filter plaza-filter-row">
      <span class="plaza-filter-label">
        {{ t('modelPlaza.filters.groupLabel') }}
      </span>
      <div class="flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          class="rounded-lg px-2.5 py-1 text-xs font-medium transition"
          :class="chipClass(groupId === 'all')"
          :aria-pressed="groupId === 'all'"
          @click="$emit('update:groupId', 'all')"
        >
          {{ t('modelPlaza.filters.all') }}
        </button>
        <button
          v-for="g in groups"
          :key="`group-${g.id}`"
          type="button"
          :aria-pressed="groupId === g.id"
          class="rounded-lg px-2.5 py-1 text-xs font-medium transition disabled:cursor-not-allowed disabled:opacity-40 disabled:grayscale"
          :class="groupId === g.id ? 'chip-tinted-active' : 'chip-tinted'"
          :style="{ '--chip-accent': platformAccentColor(g.platform) }"
          :disabled="!groupEnabled(g)"
          @click="$emit('update:groupId', g.id)"
        >
          {{ g.name }}
        </button>
      </div>
    </div>

    <!-- 三级+四级合并同一行:左侧倍率筛选 + 右侧模型名搜索 -->
    <div class="plaza-rate-search-row">
      <div class="plaza-desktop-filter plaza-filter-row min-w-0 flex-1">
        <span class="plaza-filter-label">
          {{ t('modelPlaza.filters.rateLabel') }}
        </span>
        <div class="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            class="rounded-lg px-2.5 py-1 text-xs font-medium transition"
            :class="chipClass(rate === 'all')"
            :aria-pressed="rate === 'all'"
            @click="$emit('update:rate', 'all')"
          >
            {{ t('modelPlaza.filters.all') }}
          </button>
          <button
            v-for="r in rates"
            :key="`rate-${r}`"
            type="button"
            :aria-pressed="rate === r"
            class="rounded-lg px-2.5 py-1 font-mono text-xs font-medium transition disabled:cursor-not-allowed disabled:opacity-40 disabled:grayscale"
            :class="chipClass(rate === r)"
            :disabled="!rateEnabled(r)"
            @click="$emit('update:rate', r)"
          >
            {{ r }}x
          </button>
        </div>
      </div>

      <div class="plaza-search-inline">
        <Icon
          name="search"
          size="sm"
          class="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 dark:text-dark-500"
        />
        <input
          :value="search"
          data-search-input
          type="search"
          :placeholder="t('modelPlaza.filters.searchPlaceholder')"
          class="input rounded-lg py-1.5 pl-9 pr-8 text-xs"
          @input="$emit('update:search', ($event.target as HTMLInputElement).value)"
        />
        <button
          v-if="search"
          type="button"
          class="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400 transition-colors hover:text-gray-600 dark:text-dark-500 dark:hover:text-gray-300"
          @click="$emit('update:search', '')"
        >
          <Icon name="x" size="xs" class="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import Icon from '@/components/icons/Icon.vue'
import PlatformIcon from '@/components/common/PlatformIcon.vue'
import { platformAccentColor } from '@/utils/platformColors'
import type { GroupPlatform } from '@/types'

const props = defineProps<{
  /** 数据中出现的平台(去重排序后)。 */
  platforms: string[]
  /** 全量分组(含平台与生效倍率),三个维度的置灰联动由此推导。 */
  groups: Array<{ id: number; name: string; platform: string; rate: number; rates?: number[] }>
  /** 全量生效倍率去重升序。 */
  rates: number[]
  platform: string
  groupId: number | 'all'
  rate: number | 'all'
  /** 模型名搜索词(纯前端过滤)。 */
  search: string
}>()

defineEmits<{
  'update:platform': [value: string]
  'update:groupId': [value: number | 'all']
  'update:rate': [value: number | 'all']
  'update:search': [value: string]
}>()

const { t } = useI18n()

function numberSelection(event: Event): number | 'all' {
  const value = (event.target as HTMLSelectElement).value
  return value === 'all' ? 'all' : Number(value)
}

/**
 * 三个维度互为约束(faceted):某选项可点 ⟺ 在「其他两维」当前选择下仍有分组命中。
 * 「全部」永远可点,作为解除本维约束的出口;可点项组合恒有结果,无需选择修正。
 */
function platformEnabled(p: string): boolean {
  return props.groups.some(
    (g) =>
      g.platform === p &&
      (props.groupId === 'all' || g.id === props.groupId) &&
      (props.rate === 'all' || groupRates(g).includes(props.rate))
  )
}

function groupRates(g: { rate: number; rates?: number[] }): number[] {
  return g.rates ?? [g.rate]
}

function groupEnabled(g: { platform: string; rate: number; rates?: number[] }): boolean {
  return (
    (props.platform === 'all' || g.platform === props.platform) &&
    (props.rate === 'all' || groupRates(g).includes(props.rate))
  )
}

function rateEnabled(r: number): boolean {
  return props.groups.some(
    (g) =>
      groupRates(g).includes(r) &&
      (props.platform === 'all' || g.platform === props.platform) &&
      (props.groupId === 'all' || g.id === props.groupId)
  )
}

function chipClass(active: boolean): string {
  return active
    ? 'bg-gradient-to-r from-primary-500 to-primary-600 text-white shadow-sm shadow-primary-500/30'
    : 'chip-neutral'
}
</script>

<style scoped>
.plaza-filter-card {
  display: grid;
  gap: 10px;
  padding: 12px 16px;
  border: 1px solid var(--theme-border, var(--border, #e2e8f0));
  border-radius: 14px;
  background: var(--theme-surface, var(--surface, #fff));
}
.plaza-filter-row {
  display: flex;
  align-items: center;
  gap: 10px;
}
.plaza-filter-label {
  width: 34px;
  flex: none;
  font-size: 11.5px;
  font-weight: 600;
  letter-spacing: 0.04em;
  color: var(--theme-text-secondary, var(--muted, #64748b));
}
.plaza-rate-search-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 10px 16px;
  padding-top: 8px;
  border-top: 1px solid color-mix(in srgb, var(--theme-border, var(--border, #e2e8f0)) 72%, transparent);
}
.plaza-search-inline {
  position: relative;
  width: min(260px, 100%);
  flex: none;
}
@media (max-width: 639px) {
  .plaza-rate-search-row { padding-top: 0; border-top: 0; }
  .plaza-search-inline { width: 100%; }
}
.plaza-mobile-filters { display: none; }
@media (max-width: 639px) {
  .plaza-desktop-filter { display: none; }
  .plaza-mobile-filters { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px 12px; }
  .plaza-mobile-filters label { display: grid; min-width: 0; gap: 5px; color: var(--theme-text-secondary, #475569); font-size: 13px; font-weight: 600; }
  .plaza-mobile-group { grid-column: 1 / -1; }
  .plaza-mobile-select { display: block; min-width: 0; width: 100%; min-height: 44px; padding: 9px 12px; appearance: auto; border: 1px solid var(--theme-border, #cbd5e1); border-radius: var(--theme-radius-control, 10px); background: var(--theme-surface, #fff); color: var(--theme-text, #111827); font-size: 16px !important; line-height: 1.4; font-weight: 400; text-overflow: ellipsis; }
  .plaza-mobile-select:focus-visible { outline: 2px solid var(--theme-accent, #0f766e); outline-offset: 2px; }
  .dark .plaza-mobile-filters label { color: var(--theme-text-secondary, #b6c2d3); }
  .dark .plaza-mobile-select { background: var(--theme-surface, #1e293b); color: var(--theme-text, #f1f5f9); border-color: var(--theme-border, #475569); }
}
/* 平台/分组 chip 的配色统一从 --chip-accent(平台主色)派生,新增平台无需扩展样式。
   激活态与非激活态在模板上互斥挂载,避免选择器优先级互相覆盖。 */
.chip-neutral {
  background: var(--theme-surface-soft, var(--surface-soft));
  color: var(--theme-text-secondary, var(--muted));
  box-shadow: inset 0 0 0 1px var(--theme-border, var(--border));
}

.chip-neutral:not(:disabled):hover {
  background: color-mix(in srgb, var(--theme-surface-soft, var(--surface-soft)) 65%, var(--theme-surface, var(--surface)));
  color: var(--theme-text, var(--text));
}

.chip-tinted {
  color: var(--chip-accent);
  color: color-mix(in srgb, var(--chip-accent) 78%, black);
  background-color: color-mix(in srgb, var(--chip-accent) 9%, transparent);
  box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--chip-accent) 25%, transparent);
}

.chip-tinted:not(:disabled):hover {
  background-color: color-mix(in srgb, var(--chip-accent) 16%, transparent);
}

.dark .chip-tinted {
  color: color-mix(in srgb, var(--chip-accent) 72%, white);
  background-color: color-mix(in srgb, var(--chip-accent) 12%, transparent);
  box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--chip-accent) 30%, transparent);
}

.dark .chip-tinted:not(:disabled):hover {
  background-color: color-mix(in srgb, var(--chip-accent) 18%, transparent);
}

.chip-tinted-active {
  color: #fff;
  background-color: var(--chip-accent);
  background-color: color-mix(in srgb, var(--chip-accent) 85%, black);
  box-shadow: 0 1px 2px 0 color-mix(in srgb, var(--chip-accent) 35%, transparent);
}

.chip-tinted-active:not(:disabled):hover {
  background-color: color-mix(in srgb, var(--chip-accent) 75%, black);
}

.dark .chip-tinted-active {
  background-color: color-mix(in srgb, var(--chip-accent) 80%, transparent);
}

.dark .chip-tinted-active:not(:disabled):hover {
  background-color: var(--chip-accent);
}
</style>
