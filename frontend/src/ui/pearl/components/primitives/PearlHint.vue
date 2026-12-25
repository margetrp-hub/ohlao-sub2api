<script setup lang="ts">
import { onBeforeUnmount, ref, watch } from 'vue'
import { HelpCircle } from '@lucide/vue'
import { useI18n } from 'vue-i18n'

const { t } = useI18n()

withDefaults(
  defineProps<{
    text: string
    title?: string
    label?: string
    align?: 'left' | 'center' | 'right'
  }>(),
  {
    title: '',
    label: '',
    align: 'center',
  },
)

const open = ref(false)
const pinned = ref(false)
const rootRef = ref<HTMLElement | null>(null)
let closeTimer: number | null = null

function clearCloseTimer() {
  if (closeTimer !== null) {
    window.clearTimeout(closeTimer)
    closeTimer = null
  }
}

function showOnHover() {
  clearCloseTimer()
  open.value = true
}

function scheduleHide() {
  if (pinned.value) return
  clearCloseTimer()
  closeTimer = window.setTimeout(() => {
    open.value = false
  }, 140)
}

function togglePin() {
  clearCloseTimer()
  if (pinned.value) {
    pinned.value = false
    open.value = false
  } else {
    pinned.value = true
    open.value = true
  }
}

function onDocClick(event: MouseEvent) {
  if (!open.value || !rootRef.value) return
  if (!rootRef.value.contains(event.target as Node)) {
    pinned.value = false
    open.value = false
  }
}

function onKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape' && open.value) {
    pinned.value = false
    open.value = false
  }
}

let listenersBound = false
function bindListeners() {
  if (listenersBound) return
  listenersBound = true
  document.addEventListener('click', onDocClick)
  document.addEventListener('keydown', onKeydown)
}

function unbindListeners() {
  if (!listenersBound) return
  listenersBound = false
  document.removeEventListener('click', onDocClick)
  document.removeEventListener('keydown', onKeydown)
}

watch(open, (isOpen) => {
  if (isOpen) bindListeners()
  else unbindListeners()
})

onBeforeUnmount(() => {
  clearCloseTimer()
  unbindListeners()
})
</script>

<template>
  <span
    ref="rootRef"
    class="pearl-hint"
    @mouseenter="showOnHover"
    @mouseleave="scheduleHide"
  >
    <button
      type="button"
      class="pearl-hint-trigger"
      :aria-label="label || t('common.details')"
      :aria-expanded="open"
      @focus="showOnHover"
      @blur="scheduleHide"
      @click.stop="togglePin"
    >
      <HelpCircle :size="13" aria-hidden="true" />
    </button>
    <span
      v-if="open"
      role="tooltip"
      class="pearl-hint-pop"
      :data-align="align"
      @mouseenter="showOnHover"
      @mouseleave="scheduleHide"
    >
      <strong v-if="title" class="pearl-hint-title">{{ title }}</strong>
      <span class="pearl-hint-text">{{ text }}</span>
    </span>
  </span>
</template>

<style scoped>
.pearl-hint {
  position: relative;
  display: inline-flex;
  align-items: center;
  vertical-align: middle;
}
.pearl-hint-trigger {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 18px;
  height: 18px;
  padding: 0;
  border: 0;
  border-radius: 50%;
  background: transparent;
  color: var(--muted);
  cursor: pointer;
  transition: color 120ms ease, background-color 120ms ease;
}
.pearl-hint-trigger:hover,
.pearl-hint-trigger[aria-expanded='true'] {
  color: var(--accent);
  background: color-mix(in srgb, var(--accent) 12%, transparent);
}
.pearl-hint-pop {
  position: absolute;
  bottom: calc(100% + 8px);
  left: 50%;
  transform: translateX(-50%);
  z-index: 90;
  width: max-content;
  max-width: min(280px, calc(100vw - 32px));
  padding: 9px 11px;
  border: 1px solid color-mix(in srgb, var(--accent) 24%, var(--border));
  border-radius: 10px;
  background: var(--surface);
  color: var(--text);
  box-shadow: 0 12px 30px -10px rgba(15, 23, 42, 0.25);
  font-size: 12px;
  font-weight: 400;
  line-height: 1.55;
  text-align: left;
  white-space: normal;
  animation: pearl-hint-in 130ms cubic-bezier(0.16, 1, 0.3, 1) both;
}
.pearl-hint-pop[data-align='left'] {
  left: 0;
  transform: none;
}
.pearl-hint-pop[data-align='right'] {
  left: auto;
  right: 0;
  transform: none;
}
.pearl-hint-title {
  display: block;
  margin-bottom: 3px;
  font-size: 12.5px;
  font-weight: 600;
  color: var(--text);
}
.pearl-hint-text {
  display: block;
  color: var(--muted);
}
@keyframes pearl-hint-in {
  from { opacity: 0; translate: 0 4px; }
  to { opacity: 1; translate: 0 0; }
}
@media (prefers-reduced-motion: reduce) {
  .pearl-hint-pop { animation: none; }
}
</style>
