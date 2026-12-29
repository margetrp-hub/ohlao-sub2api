<template>
  <div :class="['pearl-search relative w-full', $attrs.class]" :style="$attrs.style as any">
    <div class="pearl-search-icon pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3">
      <Icon name="search" size="md" />
    </div>
    <input
      v-bind="inputAttrs"
      ref="inputEl"
      :value="modelValue"
      data-search-input
      type="text"
      :aria-label="placeholder"
      :class="['input pl-10', modelValue ? 'pr-9' : 'pr-8']"
      :placeholder="placeholder"
      @focus="focused = true"
      @blur="focused = false"
      @compositionstart="startComposition"
      @compositionend="onCompositionEnd"
      @input="onInput"
      @keydown="onKeyDown"
    />
    <button
      v-if="modelValue"
      type="button"
      :aria-label="t('common.clear')"
      class="pearl-search-clear absolute inset-y-0 right-0 flex w-9 items-center justify-center"
      @click="clearSearch"
    >
      <Icon name="x" size="sm" />
    </button>
    <kbd
      v-else-if="!focused"
      aria-hidden="true"
      class="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 rounded border border-[var(--ui-btn-border,var(--border))] bg-[var(--surface)] px-1.5 py-0.5 font-mono text-[11px] leading-none text-[var(--muted)] shadow-[0_1px_0_var(--ui-btn-border,var(--border))]"
    >/</kbd>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, ref, useAttrs, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import Icon from '@/components/icons/Icon.vue'

defineOptions({ inheritAttrs: false })

const { t } = useI18n()
const attrs = useAttrs()
const inputAttrs = computed(() => {
  const { class: _class, style: _style, ...rest } = attrs
  return rest
})

const props = withDefaults(defineProps<{
  modelValue: string
  placeholder?: string
  debounceMs?: number
}>(), {
  placeholder: 'Search...',
  debounceMs: 300
})

const emit = defineEmits<{
  (e: 'update:modelValue', value: string): void
  (e: 'search', value: string): void
}>()

const inputEl = ref<HTMLInputElement | null>(null)
const focused = ref(false)
const isComposing = ref(false)

let pending: ReturnType<typeof setTimeout> | undefined
let pendingValue = ''

function cancelSearch() {
  clearTimeout(pending)
  pending = undefined
}

function startComposition() {
  cancelSearch()
  isComposing.value = true
}

function queueSearch(value: string) {
  cancelSearch()
  pendingValue = value
  emit('update:modelValue', value)
  pending = setTimeout(() => {
    pending = undefined
    emit('search', value)
  }, props.debounceMs)
}

watch(() => props.modelValue, value => {
  if (value !== pendingValue) cancelSearch()
})
onBeforeUnmount(cancelSearch)

function onInput(event: Event) {
  if (isComposing.value) return
  queueSearch((event.target as HTMLInputElement).value)
}

function onCompositionEnd(event: CompositionEvent) {
  isComposing.value = false
  queueSearch((event.target as HTMLInputElement).value)
}

function clearSearch() {
  cancelSearch()
  emit('update:modelValue', '')
  emit('search', '')
  inputEl.value?.focus()
}

function onKeyDown(event: KeyboardEvent) {
  if (isComposing.value || event.isComposing || event.keyCode === 229) return
  if (event.key === 'Escape') {
    if (props.modelValue) {
      event.preventDefault()
      event.stopPropagation()
      clearSearch()
    } else {
      inputEl.value?.blur()
    }
  }
}
</script>

<style scoped>
.pearl-search-icon, .pearl-search-clear { color: var(--muted); transition: color 140ms ease; }
.pearl-search:focus-within .pearl-search-icon { color: var(--accent); }
.pearl-search-clear:hover { color: var(--text); }
.pearl-search-clear:focus-visible { outline: 2px solid var(--accent); outline-offset: -4px; border-radius: var(--radius-control); }
@media (prefers-reduced-motion: no-preference) {
  .pearl-search-clear > * { animation: clear-in 160ms var(--craft-spring, ease-out); transition: transform 120ms; }
  .pearl-search-clear:active > * { transform: scale(.82); }
  @keyframes clear-in { from { opacity: 0; transform: scale(.7) rotate(-25deg); } }
}
</style>
