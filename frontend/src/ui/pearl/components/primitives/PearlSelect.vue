<script setup lang="ts">
import { computed, nextTick, onUnmounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { Check, ChevronDown, LoaderCircle, Plus, Search, X } from '@lucide/vue'
import {
  ListboxContent, ListboxFilter, ListboxItem, ListboxRoot,
  PopoverContent, PopoverPortal, PopoverRoot, PopoverTrigger,
} from 'reka-ui'

export interface SelectOption {
  value: string | number | boolean | null
  label: string
  disabled?: boolean
  [key: string]: unknown
}
type Value = SelectOption['value']
type Option = SelectOption | Record<string, unknown>
interface Props {
  modelValue: Value | undefined
  options: Option[]
  placeholder?: string
  disabled?: boolean
  error?: boolean
  searchable?: boolean | 'auto'
  searchPlaceholder?: string
  emptyText?: string
  valueKey?: string
  labelKey?: string
  creatable?: boolean
  creatablePrefix?: string
  clearable?: boolean
  id?: string
  ariaLabel?: string
  ariaDescribedby?: string
  remote?: boolean
  loading?: boolean
}
const props = withDefaults(defineProps<Props>(), {
  disabled: false, error: false, searchable: 'auto', valueKey: 'value', labelKey: 'label',
  creatable: false, creatablePrefix: '', clearable: false, remote: false, loading: false,
})
const emit = defineEmits<{
  'update:modelValue': [value: Value]
  change: [value: Value, option: SelectOption | null]
  search: [query: string]
}>()
const { t } = useI18n()
const isOpen = ref(false)
const searchQuery = ref('')
const composing = ref(false)
const triggerRef = ref<HTMLButtonElement | null>(null)
const searchRef = ref<{ $el: HTMLInputElement } | null>(null)
const listboxRef = ref<{
  highlightItem: (value: string) => void
  highlightFirstItem: () => void
} | null>(null)
let remoteTimer: ReturnType<typeof setTimeout> | undefined
let leaveByTab = false

const optionValue = (option: Option): Value => (option[props.valueKey] as Value) ?? null
const optionLabel = (option: Option): string => String(option[props.labelKey] ?? '')
const optionDisabled = (option: Option) => !!option.disabled || option.kind === 'group'
// Reka uses a scalar identity. Tag it so 0, '0', false and null remain distinct.
const valueToken = (value: Value | undefined): string => `${typeof value}:${String(value)}`
const selectedToken = computed(() => valueToken(props.modelValue))
const selectedOption = computed(() => props.options.find(option => optionValue(option) === props.modelValue) ?? null)
const hasValue = computed(() => props.modelValue !== undefined && props.modelValue !== null && props.modelValue !== '')
const selectedLabel = computed(() => selectedOption.value ? optionLabel(selectedOption.value)
  : props.creatable && hasValue.value ? String(props.modelValue) : props.placeholder ?? t('common.selectOption'))
const isSearchable = computed(() => props.remote || (props.searchable === 'auto' ? props.creatable || props.options.length > 5 : props.searchable))
const searchLabel = computed(() => props.searchPlaceholder ?? t('common.searchPlaceholder'))
const filteredOptions = computed(() => {
  if (props.remote || !isSearchable.value || !searchQuery.value) return props.options
  const query = searchQuery.value.toLowerCase()
  const matches = props.options.filter(option => {
    if (optionLabel(option).toLowerCase().includes(query)) return true
    const rawValue = optionValue(option)
    if (typeof rawValue === 'string' && rawValue.toLowerCase().includes(query)) return true
    return String(option.description ?? '').toLowerCase().includes(query)
  })
  const trimmed = searchQuery.value.trim()
  if (!props.creatable || !trimmed) return matches
  return [{ [props.valueKey]: trimmed, [props.labelKey]: `${props.creatablePrefix || t('common.search')} "${trimmed}"`, _creatable: true }, ...matches]
})

function cancelSearch() {
  if (remoteTimer !== undefined) clearTimeout(remoteTimer)
  remoteTimer = undefined
}
function changeOpen(open: boolean) {
  if (open && props.disabled) return
  isOpen.value = open
}
watch(isOpen, open => {
  if (open) leaveByTab = false
  else {
    cancelSearch()
    searchQuery.value = ''
    composing.value = false
  }
})
watch(() => props.disabled, disabled => { if (disabled) changeOpen(false) })
watch(searchQuery, query => {
  cancelSearch()
  if (!props.remote || !isOpen.value) return
  remoteTimer = setTimeout(() => {
    remoteTimer = undefined
    emit('search', query.trim())
  }, 300)
})
watch(filteredOptions, async () => {
  if (!isOpen.value) return
  // Collection registers each new item after its DOM ref has resolved.
  await nextTick()
  const first = filteredOptions.value.find(option => !optionDisabled(option))
  if (first) listboxRef.value?.highlightItem(valueToken(optionValue(first)))
}, { flush: 'post' })
onUnmounted(cancelSearch)

async function focusOptions(event: Event) {
  event.preventDefault()
  await nextTick()
  if (!isOpen.value) return
  const initial = filteredOptions.value.find(option => optionValue(option) === props.modelValue && !optionDisabled(option))
    ?? filteredOptions.value.find(option => !optionDisabled(option))
  if (initial) listboxRef.value?.highlightItem(valueToken(optionValue(initial)))
  if (isSearchable.value) searchRef.value?.$el?.focus()
}
function selectOption(option: Option) {
  if (props.disabled || optionDisabled(option)) return
  const value = optionValue(option)
  emit('update:modelValue', value)
  emit('change', value, option as SelectOption)
  changeOpen(false)
  triggerRef.value?.focus()
}
function clearSelection() {
  if (props.disabled) return
  emit('update:modelValue', null)
  emit('change', null, null)
}
function onTriggerKeydown(event: KeyboardEvent) {
  if (event.isComposing || props.disabled) return
  if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
    event.preventDefault()
    changeOpen(true)
  }
}
function onContentKeydown(event: KeyboardEvent) {
  // Keep candidate selection with the IME; neither Listbox nor Escape dismisses it.
  if (event.isComposing || composing.value) {
    event.stopPropagation()
    return
  }
  if (event.key === 'Tab') {
    leaveByTab = true
    triggerRef.value?.focus()
    changeOpen(false)
  }
}
function closeFocus(event: Event) {
  if (leaveByTab) event.preventDefault()
}
</script>

<template>
  <div class="pearl-select" :data-invalid="error || undefined" :data-disabled="disabled || undefined">
    <PopoverRoot :open="isOpen" @update:open="changeOpen">
      <PopoverTrigger as-child>
        <button
          :id="id" ref="triggerRef" type="button" class="pearl-select-trigger select-trigger"
          :class="{ 'pearl-select-trigger-clearable': clearable && hasValue && !disabled }"
          :disabled="disabled" :aria-label="ariaLabel ?? selectedLabel" :aria-describedby="ariaDescribedby"
          :aria-invalid="error || undefined" aria-haspopup="listbox" @keydown="onTriggerKeydown"
        >
          <span class="pearl-select-value select-value"><slot name="selected" :option="selectedOption">{{ selectedLabel }}</slot></span>
          <ChevronDown :size="14" :stroke-width="1.7" class="pearl-select-chevron" aria-hidden="true" />
        </button>
      </PopoverTrigger>
      <button v-if="clearable && hasValue && !disabled" type="button" class="pearl-select-clear select-clear" :aria-label="t('common.clear')" @click="clearSelection"><X :size="13" aria-hidden="true" /></button>
      <PopoverPortal>
        <PopoverContent
          class="pearl-select-panel select-dropdown-portal" align="start" :side-offset="6" :collision-padding="12"
          @open-auto-focus="focusOptions" @close-auto-focus="closeFocus" @keydown.capture="onContentKeydown"
          @compositionstart="composing = true" @compositionend="composing = false"
        >
          <ListboxRoot ref="listboxRef" :model-value="selectedToken" selection-behavior="replace" loop highlight-on-hover @entry-focus.prevent>
            <div v-if="isSearchable" class="pearl-select-search">
              <Search :size="15" :stroke-width="1.7" aria-hidden="true" />
              <ListboxFilter ref="searchRef" v-model="searchQuery" :placeholder="searchLabel" :aria-label="searchLabel" class="pearl-select-input select-search-input" autocomplete="off" />
              <LoaderCircle v-if="loading" :size="14" class="pearl-select-spinner" aria-hidden="true" />
            </div>
            <ListboxContent class="pearl-select-options" :aria-label="ariaLabel ?? props.placeholder ?? t('common.selectOption')" :aria-busy="loading">
              <template v-for="option in filteredOptions" :key="`${option._creatable ? 'create:' : ''}${valueToken(optionValue(option))}`">
                <div v-if="option.kind === 'group'" class="pearl-select-group" role="presentation"><slot name="option" :option="option" :selected="false">{{ optionLabel(option) }}</slot></div>
                <ListboxItem v-else :value="valueToken(optionValue(option))" :disabled="optionDisabled(option)" class="pearl-select-option select-option" @select="selectOption(option)">
                  <slot name="option" :option="option" :selected="optionValue(option) === modelValue">
                    <Plus v-if="option._creatable" :size="14" aria-hidden="true" />
                    <span class="pearl-select-option-label select-option-label">{{ optionLabel(option) }}</span>
                    <Check v-if="optionValue(option) === modelValue" :size="14" :stroke-width="1.8" aria-hidden="true" />
                  </slot>
                </ListboxItem>
              </template>
              <div v-if="filteredOptions.length === 0" class="pearl-select-empty select-empty" role="status">
                <LoaderCircle v-if="loading" :size="17" class="pearl-select-spinner" aria-hidden="true" />
                <span>{{ loading ? t('common.loading') : emptyText ?? t('common.noOptionsFound') }}</span>
              </div>
            </ListboxContent>
          </ListboxRoot>
        </PopoverContent>
      </PopoverPortal>
    </PopoverRoot>
  </div>
</template>

<style scoped>
.pearl-select-trigger{display:flex;align-items:center;justify-content:space-between;gap:8px;width:100%;min-width:0;min-height:34px;padding:6px 10px;border:1px solid var(--border);border-radius:var(--radius-control,9px);background:var(--surface);color:var(--text);font:inherit;font-size:12px;line-height:18px;text-align:left;cursor:pointer;box-shadow:inset 0 1px 0 var(--glass-highlight);transition:border-color 140ms,box-shadow 140ms,background 140ms}
.pearl-select-trigger:hover:not(:disabled){border-color:color-mix(in srgb,var(--muted) 50%,var(--border));background:var(--surface-soft)}
.pearl-select-trigger:focus-visible,.pearl-select-trigger[data-state=open]{outline:2px solid color-mix(in srgb,var(--accent) 32%,transparent);outline-offset:2px;border-color:var(--accent)}
.pearl-select[data-invalid] .pearl-select-trigger{border-color:var(--danger)}
.pearl-select-trigger:disabled{opacity:.5;cursor:not-allowed}
.pearl-select-value{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.pearl-select-chevron{flex:none;color:var(--muted);transition:transform 240ms var(--craft-spring,cubic-bezier(.22,1.24,.36,1))}
.pearl-select-trigger[data-state=open] .pearl-select-chevron{transform:rotate(180deg);color:var(--accent)}
.pearl-select:not([data-invalid]) .pearl-select-trigger[data-state=open] {
  border-color: var(--accent);
  box-shadow: 0 0 0 3px color-mix(in srgb, var(--accent) 13%, transparent);
}
.pearl-select-trigger-clearable{padding-right:34px}
.pearl-select-trigger-clearable .pearl-select-chevron{visibility:hidden}
.pearl-select-clear{position:absolute;right:5px;top:50%;display:grid;place-items:center;width:27px;height:27px;transform:translateY(-50%);border:0;border-radius:6px;background:transparent;color:var(--muted);cursor:pointer}
.pearl-select-clear:hover{background:var(--surface-soft);color:var(--text)}
.pearl-select-clear:focus-visible{outline:2px solid var(--accent);outline-offset:1px}
@media(prefers-reduced-motion:reduce){.pearl-select-trigger,.pearl-select-chevron{transition:none}}
</style>

<style>
/* Zero-specificity default width so caller Tailwind classes (w-36, w-44, etc.) always win. */
:where(.pearl-select){position:relative;min-width:0;width:100%;font-size:inherit}
/* Reka portals do not inherit the SFC root's scoped attribute. */
.pearl-select-panel{z-index:100000030;box-sizing:border-box;width:max(220px,var(--reka-popover-trigger-width));max-width:min(calc(100vw - 24px),var(--reka-popover-content-available-width));max-height:min(400px,var(--reka-popover-content-available-height));overflow:hidden;border:1px solid var(--border);border-radius:12px;background:var(--surface);color:var(--text);box-shadow:var(--ui-shadow-popover,0 14px 40px color-mix(in srgb,var(--text) 11%,transparent)),0 3px 8px color-mix(in srgb,var(--text) 5%,transparent),inset 0 1px 0 var(--glass-highlight);transform-origin:var(--reka-popover-content-transform-origin);font:inherit;font-size:12px;line-height:1.5;pointer-events:auto}
.pearl-select-panel[data-state=open]{animation:pearl-select-in 210ms var(--craft-spring,cubic-bezier(.22,1.24,.36,1))}
.pearl-select-panel[data-state=closed]{animation:pearl-select-out 90ms ease-in}
.pearl-select-search{display:flex;align-items:center;gap:8px;min-width:0;margin:0 10px;padding:10px 2px;border-bottom:1px solid var(--border);color:var(--muted)}
.pearl-select-input{flex:1;min-width:0;width:0;min-height:22px;padding:0;border:0;border-radius:0;outline:0;background:transparent;color:var(--text);font:inherit;box-shadow:none}
.pearl-select-input::placeholder{color:var(--muted)}
.pearl-select-options{max-height:min(310px,calc(var(--reka-popover-content-available-height) - 52px));overflow:auto;overscroll-behavior:contain;scrollbar-width:thin;padding:5px;outline:0}
.pearl-select-option{display:flex;align-items:center;gap:8px;min-width:0;min-height:34px;padding:7px 9px;border-radius:7px;outline:0;cursor:pointer;transition:background 100ms,color 100ms}
.pearl-select-option[data-highlighted]{background:var(--surface-soft)}
.pearl-select-option:is([data-state=checked],[aria-selected=true]){color:var(--accent);background:var(--accent-soft)}
.pearl-select-option[data-highlighted]:not([data-disabled]) { box-shadow: inset 2px 0 var(--accent); }
.pearl-select-search:focus-within { color: var(--accent); border-color: color-mix(in srgb, var(--accent) 48%, var(--border)); }
.pearl-select-panel[data-side=top] { --pearl-select-offset: 4px; }
.pearl-select-panel[data-state=closed] { pointer-events: none; }
.pearl-select-option:focus-visible{outline:2px solid var(--accent);outline-offset:-2px}
.pearl-select-option[data-disabled]{opacity:.4;cursor:not-allowed}
.pearl-select-option svg{flex:none}
.pearl-select-option-label{flex:1;min-width:0;overflow-wrap:anywhere}
.pearl-select-group{padding:11px 9px 5px;color:var(--muted);font-size:12px;font-weight:550;letter-spacing:.04em}
.pearl-select-empty{display:flex;align-items:center;justify-content:center;gap:8px;min-height:82px;padding:18px 12px;color:var(--muted);text-align:center}
.pearl-select-spinner{flex:none;animation:pearl-select-spin 900ms linear infinite}
@keyframes pearl-select-in{from{opacity:0;transform:translateY(var(--pearl-select-offset, -5px)) scale(.95)}to{opacity:1;transform:translateY(0) scale(1)}}
@keyframes pearl-select-out{to{opacity:0;transform:scale(.99)}}
@keyframes pearl-select-spin{to{transform:rotate(360deg)}}
@media(prefers-reduced-motion:reduce){.pearl-select-panel[data-state],.pearl-select-spinner{animation:none}.pearl-select-option{transition:none}}
</style>
