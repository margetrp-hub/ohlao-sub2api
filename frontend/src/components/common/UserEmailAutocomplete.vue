<template>
  <div ref="rootRef" class="relative inline-block w-full">
    <div class="relative flex items-center">
      <input
        ref="inputRef"
        :id="inputId"
        :value="modelValue"
        type="text"
        autocomplete="off"
        spellcheck="false"
        :disabled="disabled"
        :placeholder="placeholder"
        :class="[inputClass, clearable && modelValue ? 'pr-8' : '']"
        role="combobox"
        :aria-expanded="isOpen"
        aria-autocomplete="list"
        @focus="handleFocus"
        @blur="handleBlur"
        @input="handleInput"
        @keydown="handleKeydown"
      />
      <button
        v-if="clearable && modelValue && !disabled"
        type="button"
        class="absolute right-2 flex h-5 w-5 items-center justify-center rounded-full text-xs text-[var(--muted)] transition hover:bg-[var(--surface-soft)] hover:text-[var(--text)]"
        :aria-label="clearLabel"
        @mousedown.prevent="handleClear"
      >
        ×
      </button>
    </div>

    <Teleport to="body">
      <div
        v-if="isOpen"
        ref="dropdownRef"
        :style="dropdownStyle"
        role="listbox"
        class="fixed z-[9999] max-h-64 overflow-y-auto rounded-lg border border-[var(--border)] bg-[var(--surface)] py-1 shadow-xl"
      >
        <div v-if="loading" class="px-3 py-2 text-xs text-[var(--muted)]">
          {{ loadingText }}
        </div>
        <div v-else-if="!options.length" class="px-3 py-2 text-xs text-[var(--muted)]">
          {{ emptyText }}
        </div>
        <button
          v-for="(opt, idx) in options"
          :key="`${opt.id}-${opt.email}`"
          type="button"
          role="option"
          :aria-selected="idx === activeIndex"
          class="flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-xs transition"
          :class="idx === activeIndex ? 'bg-[var(--surface-soft)] text-[var(--text)]' : 'text-[var(--text)] hover:bg-[var(--surface-soft)]'"
          @mouseenter="activeIndex = idx"
          @mousedown.prevent="selectOption(opt)"
        >
          <div class="min-w-0 flex-1">
            <div class="truncate font-medium">
              <span class="mr-1 font-mono text-[11px] text-[var(--muted)]">#{{ opt.id }}</span>
              <span>{{ opt.email }}</span>
            </div>
            <div v-if="opt.username" class="truncate text-[11px] text-[var(--muted)]">
              @{{ opt.username }}
            </div>
          </div>
          <span v-if="opt.meta" class="shrink-0 font-mono text-[11px] text-[var(--muted)]">
            {{ opt.meta }}
          </span>
        </button>
      </div>
    </Teleport>
  </div>
</template>

<script setup lang="ts">
import { nextTick, onBeforeUnmount, onMounted, ref } from 'vue'

export interface UserEmailOption {
  id: number
  email: string
  username?: string
  meta?: string
}

const props = withDefaults(
  defineProps<{
    modelValue: string
    fetchOptions: (query: string) => Promise<UserEmailOption[]>
    placeholder?: string
    inputId?: string
    inputClass?: string
    disabled?: boolean
    emptyText?: string
    loadingText?: string
    clearLabel?: string
    clearable?: boolean
    minChars?: number
  }>(),
  {
    placeholder: '',
    inputId: undefined,
    inputClass: 'input w-full',
    disabled: false,
    emptyText: '暂无匹配用户',
    loadingText: '搜索中...',
    clearLabel: '清除',
    clearable: true,
    minChars: 0,
  },
)

const emit = defineEmits<{
  'update:modelValue': [value: string]
  select: [option: UserEmailOption]
  submit: [value: string]
  clear: []
}>()

const rootRef = ref<HTMLElement | null>(null)
const inputRef = ref<HTMLInputElement | null>(null)
const dropdownRef = ref<HTMLElement | null>(null)

const isOpen = ref(false)
const loading = ref(false)
const options = ref<UserEmailOption[]>([])
const activeIndex = ref(-1)
const dropdownStyle = ref<Record<string, string>>({})

let debounceTimer: ReturnType<typeof setTimeout> | null = null
let requestSeq = 0

function updateDropdownPosition(): void {
  const el = inputRef.value
  if (!el) return
  const rect = el.getBoundingClientRect()
  const viewportHeight = window.innerHeight || document.documentElement.clientHeight
  const spaceBelow = viewportHeight - rect.bottom
  const openAbove = spaceBelow < 220 && rect.top > spaceBelow
  const width = Math.max(rect.width, 260)
  const maxLeft = Math.max(8, window.innerWidth - width - 8)
  const left = Math.min(Math.max(8, rect.left), maxLeft)

  if (openAbove) {
    dropdownStyle.value = {
      left: `${left}px`,
      bottom: `${viewportHeight - rect.top + 4}px`,
      width: `${width}px`,
    }
  } else {
    dropdownStyle.value = {
      left: `${left}px`,
      top: `${rect.bottom + 4}px`,
      width: `${width}px`,
    }
  }
}

async function runQuery(rawQuery: string): Promise<void> {
  const query = rawQuery.trim()
  if (query.length < props.minChars) {
    options.value = []
    loading.value = false
    return
  }
  const seq = ++requestSeq
  loading.value = true
  try {
    const result = await props.fetchOptions(query)
    if (seq !== requestSeq) return
    options.value = Array.isArray(result) ? result : []
    activeIndex.value = -1
  } catch {
    if (seq !== requestSeq) return
    options.value = []
    activeIndex.value = -1
  } finally {
    if (seq === requestSeq) {
      loading.value = false
    }
  }
}

function scheduleQuery(rawQuery: string, immediate = false): void {
  if (debounceTimer) {
    clearTimeout(debounceTimer)
    debounceTimer = null
  }
  if (immediate) {
    void runQuery(rawQuery)
    return
  }
  debounceTimer = setTimeout(() => {
    debounceTimer = null
    void runQuery(rawQuery)
  }, 200)
}

function openDropdown(immediate = true): void {
  if (props.disabled) return
  isOpen.value = true
  void nextTick(() => {
    updateDropdownPosition()
  })
  scheduleQuery(props.modelValue, immediate)
}

function closeDropdown(): void {
  isOpen.value = false
  activeIndex.value = -1
}

function handleFocus(): void {
  openDropdown(true)
}

function handleBlur(): void {
  // Small delay allows mousedown selection to complete before closing
  setTimeout(() => {
    closeDropdown()
  }, 120)
}

function handleInput(event: Event): void {
  const value = (event.target as HTMLInputElement).value
  emit('update:modelValue', value)
  if (!isOpen.value) {
    isOpen.value = true
    void nextTick(() => updateDropdownPosition())
  }
  scheduleQuery(value, false)
}

function selectOption(opt: UserEmailOption): void {
  emit('update:modelValue', opt.email)
  emit('select', opt)
  emit('submit', opt.email)
  closeDropdown()
}

function handleClear(): void {
  emit('update:modelValue', '')
  emit('clear')
  emit('submit', '')
  options.value = []
  activeIndex.value = -1
  inputRef.value?.focus()
  scheduleQuery('', true)
}

function handleKeydown(event: KeyboardEvent): void {
  if (event.key === 'ArrowDown') {
    event.preventDefault()
    if (!isOpen.value) {
      openDropdown(true)
      return
    }
    if (options.value.length > 0) {
      activeIndex.value = (activeIndex.value + 1) % options.value.length
    }
    return
  }
  if (event.key === 'ArrowUp') {
    event.preventDefault()
    if (!isOpen.value || !options.value.length) return
    activeIndex.value = (activeIndex.value - 1 + options.value.length) % options.value.length
    return
  }
  if (event.key === 'Escape') {
    if (isOpen.value) {
      event.preventDefault()
      closeDropdown()
    }
    return
  }
  if (event.key === 'Enter') {
    if (isOpen.value && activeIndex.value >= 0 && activeIndex.value < options.value.length) {
      const selected = options.value[activeIndex.value]
      if (selected) {
        event.preventDefault()
        selectOption(selected)
        return
      }
    }
    closeDropdown()
    emit('submit', props.modelValue.trim())
  }
}

let scrollRafId: number | null = null
let scrollDirty = false

function cancelScrollFrame(): void {
  if (scrollRafId !== null) {
    cancelAnimationFrame(scrollRafId)
    scrollRafId = null
  }
  scrollDirty = false
}

function handleViewportChange(): void {
  if (isOpen.value) {
    updateDropdownPosition()
  }
}

function handleScrollViewportChange(): void {
  if (!isOpen.value) return
  if (scrollRafId !== null) {
    scrollDirty = true
    return
  }
  updateDropdownPosition()
  scrollRafId = requestAnimationFrame(() => {
    scrollRafId = null
    if (scrollDirty) {
      scrollDirty = false
      if (isOpen.value) updateDropdownPosition()
    }
  })
}

onMounted(() => {
  window.addEventListener('resize', handleViewportChange, { passive: true })
  window.addEventListener('scroll', handleScrollViewportChange, { capture: true, passive: true })
})

onBeforeUnmount(() => {
  if (debounceTimer) clearTimeout(debounceTimer)
  cancelScrollFrame()
  window.removeEventListener('resize', handleViewportChange)
  window.removeEventListener('scroll', handleScrollViewportChange, true)
})
</script>
