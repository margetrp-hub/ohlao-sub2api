<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { RefreshCw, Wifi, WifiOff } from '@lucide/vue'

const { locale } = useI18n()
const isZh = computed(() => !locale?.value || String(locale.value).startsWith('zh'))

const isOffline = ref(typeof navigator !== 'undefined' ? navigator.onLine === false : false)
const justRestored = ref(false)
let restoredTimer: number | null = null

function handleOffline() {
  isOffline.value = true
  justRestored.value = false
  if (restoredTimer !== null) {
    window.clearTimeout(restoredTimer)
    restoredTimer = null
  }
}

function handleOnline() {
  const wasOffline = isOffline.value
  isOffline.value = false
  if (wasOffline) {
    justRestored.value = true
    restoredTimer = window.setTimeout(() => {
      justRestored.value = false
      restoredTimer = null
    }, 5000)
  }
}

function reloadPage() {
  if (typeof window !== 'undefined') window.location.reload()
}

onMounted(() => {
  window.addEventListener('offline', handleOffline)
  window.addEventListener('online', handleOnline)
})

onBeforeUnmount(() => {
  window.removeEventListener('offline', handleOffline)
  window.removeEventListener('online', handleOnline)
  if (restoredTimer !== null) window.clearTimeout(restoredTimer)
})
</script>

<template>
  <Transition name="pearl-offline">
    <div
      v-if="isOffline || justRestored"
      class="pearl-offline-bar"
      :data-state="isOffline ? 'offline' : 'restored'"
      role="status"
      aria-live="polite"
    >
      <div class="pearl-offline-copy">
        <WifiOff v-if="isOffline" :size="15" aria-hidden="true" />
        <Wifi v-else :size="15" aria-hidden="true" />
        <span v-if="isOffline">
          {{ isZh ? '当前网络已断开，页面展示的可能是缓存数据，写操作暂不可用' : 'You are offline. Displayed data may be stale and changes cannot be saved.' }}
        </span>
        <span v-else>
          {{ isZh ? '网络连接已恢复' : 'Back online' }}
        </span>
      </div>
      <button type="button" class="pearl-offline-btn" @click="reloadPage">
        <RefreshCw :size="13" aria-hidden="true" />
        <span>{{ isZh ? '刷新最新数据' : 'Refresh data' }}</span>
      </button>
    </div>
  </Transition>
</template>

<style scoped>
.pearl-offline-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 8px var(--content-inset, 22px);
  border-bottom: 1px solid var(--border);
  font-size: 12.5px;
  line-height: 1.45;
}
.pearl-offline-bar[data-state='offline'] {
  background: color-mix(in srgb, var(--warning, #d97706) 12%, var(--surface));
  border-bottom-color: color-mix(in srgb, var(--warning, #d97706) 30%, var(--border));
  color: var(--text);
}
.pearl-offline-bar[data-state='restored'] {
  background: color-mix(in srgb, var(--success, #16a34a) 12%, var(--surface));
  border-bottom-color: color-mix(in srgb, var(--success, #16a34a) 30%, var(--border));
  color: var(--text);
}
.pearl-offline-copy {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}
.pearl-offline-btn {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  flex: none;
  padding: 4px 10px;
  border: 1px solid var(--border);
  border-radius: 7px;
  background: var(--surface);
  color: var(--text);
  font-size: 12px;
  font-weight: 550;
  cursor: pointer;
}
.pearl-offline-btn:hover {
  border-color: var(--accent);
  color: var(--accent);
}
.pearl-offline-enter-active,
.pearl-offline-leave-active {
  transition: opacity 180ms ease, transform 180ms ease;
}
.pearl-offline-enter-from,
.pearl-offline-leave-to {
  opacity: 0;
  transform: translateY(-8px);
}
@media (prefers-reduced-motion: reduce) {
  .pearl-offline-enter-active,
  .pearl-offline-leave-active { transition: none; }
}
</style>
