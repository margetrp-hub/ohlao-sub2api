<script setup lang="ts">
import { computed, ref, shallowRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { CalendarDays, ChevronDown, ChevronLeft, ChevronRight, Check } from '@lucide/vue'
import { parseDate, today, getLocalTimeZone, type DateValue } from '@internationalized/date'
import {
  PopoverRoot, PopoverTrigger, PopoverPortal, PopoverContent,
  RangeCalendarRoot, RangeCalendarHeader, RangeCalendarHeading, RangeCalendarPrev, RangeCalendarNext,
  RangeCalendarGrid, RangeCalendarGridHead, RangeCalendarGridBody, RangeCalendarGridRow,
  RangeCalendarHeadCell, RangeCalendarCell, RangeCalendarCellTrigger,
} from 'reka-ui'

const props = withDefaults(defineProps<{ startDate: string; endDate: string; preset?: string | null }>(), {
  preset: undefined,
})
const emit = defineEmits<{
  'update:startDate': [value: string]
  'update:endDate': [value: string]
  'update:preset': [value: string | null]
  change: [value: { startDate: string; endDate: string; preset: string | null }]
}>()
const { t, locale } = useI18n()
type Range = { start: DateValue | undefined; end: DateValue | undefined }
const open = ref(false)
const trigger = ref<HTMLButtonElement>()
const frozenAnchor = shallowRef<{ getBoundingClientRect: () => DOMRect }>()
const portalTarget = shallowRef<HTMLElement>()
const calendarToday = shallowRef(today(getLocalTimeZone()))
const currentDay = () => calendarToday.value
function date(value: string): DateValue | undefined { try { return parseDate(value) } catch { return undefined } }
const draft = shallowRef<Range>({ start: date(props.startDate), end: date(props.endDate) })
const month = shallowRef<DateValue>(draft.value.end || currentDay())
const maxDate = computed(() => currentDay().add({ days: 1 }))
const presetDefs = [
  { value: 'today', key: 'dates.today', range: () => ({ start: currentDay(), end: currentDay() }) },
  { value: 'yesterday', key: 'dates.yesterday', range: () => ({ start: currentDay().subtract({ days: 1 }), end: currentDay().subtract({ days: 1 }) }) },
  { value: 'last24Hours', key: 'dates.last24Hours', range: () => ({ start: currentDay().subtract({ days: 1 }), end: currentDay() }) },
  { value: '7days', key: 'dates.last7Days', range: () => ({ start: currentDay().subtract({ days: 6 }), end: currentDay() }) },
  { value: '14days', key: 'dates.last14Days', range: () => ({ start: currentDay().subtract({ days: 13 }), end: currentDay() }) },
  { value: '30days', key: 'dates.last30Days', range: () => ({ start: currentDay().subtract({ days: 29 }), end: currentDay() }) },
  { value: 'thisMonth', key: 'dates.thisMonth', range: () => ({ start: currentDay().set({ day: 1 }), end: currentDay() }) },
  { value: 'lastMonth', key: 'dates.lastMonth', range: () => ({ start: currentDay().subtract({ months: 1 }).set({ day: 1 }), end: currentDay().set({ day: 1 }).subtract({ days: 1 }) }) },
]
function matchPreset(start: string, end: string, includeRolling24h = true) {
  return presetDefs.find(p => {
    if (!includeRolling24h && p.value === 'last24Hours') return false
    const r = p.range()
    return r.start.toString() === start && r.end.toString() === end
  })
}
function resolveAppliedPreset() {
  if (props.preset !== undefined) {
    if (!props.preset) return undefined
    return presetDefs.find(p => p.value === props.preset)
  }
  return matchPreset(props.startDate, props.endDate, true)
}
const draftPreset = ref<string | null | undefined>(props.preset)
const activePreset = computed(() => {
  const start = draft.value.start?.toString() || ''
  const end = draft.value.end?.toString() || ''
  if (draftPreset.value !== undefined) {
    if (!draftPreset.value) return undefined
    const explicit = presetDefs.find(p => p.value === draftPreset.value)
    if (explicit) {
      const r = explicit.range()
      if (r.start.toString() === start && r.end.toString() === end) return explicit.value
    }
    return matchPreset(start, end, false)?.value
  }
  return matchPreset(start, end, true)?.value
})
const displayValue = computed(() => {
  const preset = resolveAppliedPreset()
  return preset ? t(preset.key) : `${props.startDate || '—'} — ${props.endDate || '—'}`
})
const valid = computed(() => Boolean(draft.value.start && draft.value.end && draft.value.start.compare(draft.value.end) <= 0 && draft.value.end.compare(maxDate.value) <= 0))
function resetDraft() {
  draft.value = { start: date(props.startDate), end: date(props.endDate) }
  draftPreset.value = props.preset
  month.value = draft.value.end || currentDay()
}
function changeOpen(value: boolean) {
  if (value) {
    calendarToday.value = today(getLocalTimeZone())
    // Keep the open panel at its viewport position while the page scrolls.
    const bounds = trigger.value?.getBoundingClientRect()
    if (bounds) frozenAnchor.value = { getBoundingClientRect: () => bounds }
  }
  resetDraft()
  portalTarget.value = document.getElementById('theme-overlay-root') || document.body
  open.value = value
}
watch(() => [props.startDate, props.endDate, props.preset], resetDraft)
function selectPreset(preset: typeof presetDefs[number]) { draft.value = preset.range(); draftPreset.value = preset.value; month.value = draft.value.end! }
function onCalendarUpdate(next: Range) {
  draft.value = next
  const start = next.start?.toString() || ''
  const end = next.end?.toString() || ''
  draftPreset.value = matchPreset(start, end, false)?.value ?? null
}
function updateDate(key: 'start' | 'end', event: Event) {
  const next = { ...draft.value, [key]: date((event.target as HTMLInputElement).value) }
  draft.value = next
  const start = next.start?.toString() || ''
  const end = next.end?.toString() || ''
  draftPreset.value = matchPreset(start, end, false)?.value ?? null
}
function apply() {
  if (!valid.value) return
  const startDate = draft.value.start!.toString(), endDate = draft.value.end!.toString()
  const preset = activePreset.value || null
  emit('update:startDate', startDate)
  emit('update:endDate', endDate)
  emit('update:preset', preset)
  emit('change', { startDate, endDate, preset })
  open.value = false
}
</script>

<template>
  <PopoverRoot :open="open" @update:open="changeOpen">
    <PopoverTrigger as-child><button ref="trigger" type="button" class="pearl-range-trigger date-picker-trigger" :aria-label="`${t('admin.ops.systemLogs.timeRange')}: ${displayValue}`">
      <CalendarDays :size="16" /><span>{{ displayValue }}</span><ChevronDown :size="13" />
    </button></PopoverTrigger>
    <PopoverPortal :to="portalTarget">
      <PopoverContent class="pearl-ui pearl-range-panel date-picker-dropdown" :reference="frozenAnchor" position-strategy="fixed" align="end" :side-offset="8" :collision-padding="12" :aria-label="t('admin.ops.systemLogs.timeRange')">
        <div class="pearl-range-layout">
          <div class="pearl-range-presets">
            <button v-for="preset in presetDefs" :key="preset.value" type="button" class="pearl-range-preset date-picker-preset" :aria-pressed="activePreset === preset.value" @click="selectPreset(preset)">
              {{ t(preset.key) }}<Check v-if="activePreset === preset.value" :size="14" />
            </button>
          </div>
          <div class="pearl-range-calendar">
            <RangeCalendarRoot v-slot="{ grid, weekDays }" :model-value="draft" v-model:placeholder="month" :locale="locale === 'zh' ? 'zh-CN' : locale" :max-value="maxDate" :week-starts-on="1" fixed-weeks @update:model-value="onCalendarUpdate">
              <RangeCalendarHeader class="pearl-range-heading">
                <RangeCalendarPrev class="pearl-range-arrow" :aria-label="locale.startsWith('zh') ? '上个月' : 'Previous month'"><ChevronLeft :size="16" /></RangeCalendarPrev>
                <RangeCalendarHeading />
                <RangeCalendarNext class="pearl-range-arrow" :aria-label="locale.startsWith('zh') ? '下个月' : 'Next month'"><ChevronRight :size="16" /></RangeCalendarNext>
              </RangeCalendarHeader>
              <RangeCalendarGrid v-for="gridMonth in grid" :key="gridMonth.value.toString()" class="pearl-range-grid">
                <RangeCalendarGridHead><RangeCalendarGridRow><RangeCalendarHeadCell v-for="day in weekDays" :key="day" class="pearl-range-weekday">{{ day }}</RangeCalendarHeadCell></RangeCalendarGridRow></RangeCalendarGridHead>
                <RangeCalendarGridBody><RangeCalendarGridRow v-for="(week, index) in gridMonth.rows" :key="index"><RangeCalendarCell v-for="day in week" :key="day.toString()" :date="day" class="pearl-range-cell"><RangeCalendarCellTrigger v-slot="{ dayValue }" :day="day" :month="gridMonth.value" as="button" class="pearl-range-day">{{ dayValue }}</RangeCalendarCellTrigger></RangeCalendarCell></RangeCalendarGridRow></RangeCalendarGridBody>
              </RangeCalendarGrid>
            </RangeCalendarRoot>
          </div>
        </div>
        <div class="pearl-range-dates">
          <label>{{ t('dates.startDate') }}<input type="date" :value="draft.start?.toString()" :max="draft.end?.toString() || maxDate.toString()" @input="updateDate('start', $event)" /></label>
          <span aria-hidden="true">—</span>
          <label>{{ t('dates.endDate') }}<input type="date" :value="draft.end?.toString()" :min="draft.start?.toString()" :max="maxDate.toString()" @input="updateDate('end', $event)" /></label>
        </div>
        <footer class="pearl-range-footer"><button type="button" class="pearl-range-cancel" @click="changeOpen(false)">{{ t('common.cancel') }}</button><button type="button" class="pearl-range-apply date-picker-apply" :disabled="!valid" @click="apply">{{ t('dates.apply') }}<Check :size="14" /></button></footer>
      </PopoverContent>
    </PopoverPortal>
  </PopoverRoot>
</template>

<style>
.pearl-range-trigger { display:inline-flex; align-items:center; justify-content:space-between; gap:9px; max-width:100%; min-height:38px; padding:8px 11px; border:1px solid var(--border); border-radius:var(--radius-control,9px); background:var(--surface); color:var(--text); font-size:12px; text-align:left; }
.pearl-range-trigger>span { min-width:0; overflow-wrap:anywhere; }.pearl-range-trigger>svg { flex:none; color:var(--muted); }
.pearl-range-trigger[data-state='open'] { border-color:var(--accent); box-shadow:0 0 0 3px var(--accent-soft); }
.pearl-range-panel { z-index:100000200; width:400px; max-width:calc(100vw - 24px); max-height:min(660px,var(--reka-popover-content-available-height)); overflow-y:auto; overscroll-behavior:contain; background:var(--surface); color:var(--text); border:1px solid var(--border); border-radius:min(var(--radius-overlay,16px),20px); box-shadow:inset 0 1px 0 var(--glass-highlight),0 18px 60px #16384726; animation:pearl-overlay-in .18s ease-out; }
.pearl-range-layout { display:grid; grid-template-columns:112px minmax(0,1fr); }.pearl-range-presets { padding:9px 6px; border-right:1px solid var(--border); background:var(--surface-soft); }
.pearl-range-preset { display:flex; align-items:center; justify-content:space-between; width:100%; min-height:31px; padding:6px 8px; border-radius:7px; font-size:12px; text-align:left; color:var(--muted); }.pearl-range-preset:hover,.pearl-range-preset[aria-pressed='true'] { color:var(--accent); background:var(--accent-soft); }.pearl-range-preset svg { flex:none; }
.pearl-range-calendar { min-width:0; padding:10px; }.pearl-range-heading { display:flex; align-items:center; justify-content:space-between; margin-bottom:8px; font-size:13px; font-weight:500; }.pearl-range-arrow { display:grid; place-items:center; width:32px; height:32px; border-radius:7px; }.pearl-range-arrow:hover { background:var(--surface-soft); }.pearl-range-arrow:disabled { color:color-mix(in srgb,var(--muted) 45%,transparent); cursor:not-allowed; }
.pearl-range-grid { width:100%; border-collapse:separate; border-spacing:0 3px; table-layout:fixed; }.pearl-range-weekday { height:26px; font-size:12px; font-weight:450; color:var(--muted); }.pearl-range-cell { padding:0; text-align:center; }.pearl-range-day { display:grid; place-items:center; width:100%; height:31px; font-size:12px; border-radius:6px; color:var(--text); }.pearl-range-day:hover { background:var(--surface-soft); }.pearl-range-day[data-selected],.pearl-range-day[data-highlighted] { border-radius:0; color:var(--accent); background:var(--accent-soft); }.pearl-range-day[data-selection-start],.pearl-range-day[data-selection-end] { border-radius:7px; background:var(--accent); color:white; }.pearl-range-day[data-today]:not([data-selected]) { box-shadow:inset 0 0 0 1px var(--accent); }.pearl-range-day[data-outside-view] { color:color-mix(in srgb,var(--muted) 56%,transparent); }.pearl-range-day[data-disabled] { color:color-mix(in srgb,var(--muted) 45%,transparent); cursor:not-allowed; }
.pearl-range-dates { display:grid; grid-template-columns:minmax(0,1fr) auto minmax(0,1fr); align-items:end; gap:10px; padding:10px 12px; border-top:1px solid var(--border); }.pearl-range-dates label { min-width:0; font-size:12px; color:var(--muted); }.pearl-range-dates input { display:block; width:100%; min-width:0; margin-top:6px; padding:8px; min-height:36px; border:1px solid var(--border); border-radius:7px; background:var(--surface-soft); color:var(--text); font-size:12px; }.pearl-range-dates>span { padding-bottom:9px; color:var(--muted); }
.pearl-range-footer { display:flex; align-items:center; justify-content:flex-end; gap:8px; padding:0 12px 12px; }.pearl-range-cancel,.pearl-range-apply { display:inline-flex; align-items:center; justify-content:center; gap:8px; min-height:36px; border-radius:8px; padding:8px 14px; font-size:12px; }.pearl-range-cancel { color:var(--muted); }.pearl-range-cancel:hover { background:var(--surface-soft); }.pearl-range-apply { background:var(--accent); color:white; }.pearl-range-apply:disabled { opacity:.45; cursor:not-allowed; }
.pearl-range-panel :is(button,input):focus-visible,.pearl-range-trigger:focus-visible { outline:none; box-shadow:0 0 0 2px color-mix(in srgb,var(--accent) 34%,transparent); }
@media(max-width:540px) { .pearl-range-panel { width:340px; }.pearl-range-layout { grid-template-columns:minmax(0,1fr); }.pearl-range-presets { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:2px; border-right:0; border-bottom:1px solid var(--border); }.pearl-range-preset { min-height:36px; }.pearl-range-calendar { padding:10px 16px; }.pearl-range-day { height:36px; } }
@media(prefers-reduced-motion:reduce) { .pearl-range-panel { animation:none; } }
</style>
