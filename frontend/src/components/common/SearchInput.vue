<template>
  <div class="relative w-full">
    <div class="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3">
      <Icon name="search" size="md" class="text-gray-400" />
    </div>
    <input
      ref="inputRef"
      v-model="searchValue"
      data-search-input
      type="text"
      class="input pl-10 pr-8"
      :placeholder="placeholder"
      @focus="focused = true"
      @blur="focused = false"
      @keydown.esc="handleEscape"
    />
    <button
      v-if="searchValue"
      type="button"
      class="absolute inset-y-0 right-0 flex items-center pr-2.5 text-gray-400 hover:text-gray-600 dark:hover:text-gray-200"
      aria-label="Clear search"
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
import { computed, ref } from 'vue'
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

const inputRef = ref<HTMLInputElement | null>(null)
const focused = ref(false)

const debouncedEmitSearch = useDebounceFn((value: string) => {
  emit('search', value)
}, props.debounceMs)

const searchValue = computed({
  get: () => props.modelValue,
  set: (value: string) => {
    emit('update:modelValue', value)
    debouncedEmitSearch(value)
  }
})

function clearSearch() {
  emit('update:modelValue', '')
  emit('search', '')
  inputRef.value?.focus()
}

function handleEscape() {
  if (props.modelValue) {
    emit('update:modelValue', '')
    emit('search', '')
  } else {
    inputRef.value?.blur()
  }
}
</script>
