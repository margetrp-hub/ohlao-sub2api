<template>
  <div class="relative w-full">
    <div class="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3">
      <Icon name="search" size="md" class="text-gray-400" />
    </div>
    <input
      ref="inputEl"
      :value="modelValue"
      data-search-input
      type="text"
      :aria-label="placeholder"
      :class="['input pl-10', modelValue ? 'pr-9' : 'pr-8']"
      :placeholder="placeholder"
      @focus="focused = true"
      @blur="focused = false"
      @compositionstart="isComposing = true"
      @compositionend="onCompositionEnd"
      @input="onInput"
      @keydown="onKeyDown"
    />
    <button
      v-if="modelValue"
      type="button"
      aria-label="清空搜索"
      class="absolute inset-y-0 right-0 flex items-center pr-2.5 text-gray-400 transition-colors hover:text-gray-600 dark:hover:text-gray-200"
      @click="clearSearch"
    >
      <Icon name="x" size="sm" />
    </button>
    <kbd
      v-else-if="!focused"
      aria-hidden="true"
      class="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 rounded border border-[var(--border)] bg-[var(--surface-soft)] px-1.5 py-0.5 font-mono text-[11px] leading-none text-[var(--muted)]"
    >/</kbd>
  </div>
</template>

<script setup lang="ts">
import { ref } from 'vue'
import { useDebounceFn } from '@vueuse/core'
import Icon from '@/components/icons/Icon.vue'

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

const debouncedEmitSearch = useDebounceFn((value: string) => {
  emit('search', value)
}, props.debounceMs)

function onInput(event: Event) {
  if (isComposing.value) return
  const value = (event.target as HTMLInputElement).value
  emit('update:modelValue', value)
  debouncedEmitSearch(value)
}

function onCompositionEnd(event: CompositionEvent) {
  isComposing.value = false
  const value = (event.target as HTMLInputElement).value
  emit('update:modelValue', value)
  debouncedEmitSearch(value)
}

function clearSearch() {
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
