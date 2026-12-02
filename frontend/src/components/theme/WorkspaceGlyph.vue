<template>
  <svg v-if="shape" class="workspace-glyph" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.55" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path class="workspace-glyph-fill" :d="shape[0]" />
    <path :d="shape[0]" />
    <path class="workspace-glyph-detail" :d="shape[1]" />
  </svg>
  <slot v-else />
</template>

<script setup lang="ts">
import { computed } from 'vue'
const props = defineProps<{ name: string }>()
// A common optical grid; theme materials provide enamel, glass or machined ink.
const shapes: Record<string, readonly [string, string]> = {
  overview: ['M4 4h6v7H4z M14 4h6v4h-6z M14 12h6v8h-6z M4 15h6v5H4z', 'M6 7h2 M16 16h2'],
  usage: ['M4 13h3v7H4z M10.5 8h3v12h-3z M17 4h3v16h-3z', 'M4 9l6-5h4'],
  access: ['M15 4a5 5 0 1 1-4.8 6.4L4 16.6V20h3.5v-3h3v-3l1.1-1.1A5 5 0 0 1 15 4Z', 'M16 7.5h.01'],
  channels: ['M9 9h6v6H9z', 'M6 6a8.5 8.5 0 0 0 0 12 M18 6a8.5 8.5 0 0 1 0 12 M3 3a13 13 0 0 0 0 18 M21 3a13 13 0 0 1 0 18'],
  models: ['M12 3l8 4.5v9L12 21l-8-4.5v-9Z', 'M4 7.5l8 4.5 8-4.5 M12 12v9 M8 5.3l8 4.5'],
  purchase: ['M4 6h14v3H4z M4 9h16v11H4z', 'M15 13h5v4h-5z M16.5 15h.01'],
  gift: ['M4 9h16v4H4z M6 13h12v8H6z', 'M12 9v12 M12 9H8a2.5 2.5 0 1 1 2.3-3.5L12 9Zm0 0h4a2.5 2.5 0 1 0-2.3-3.5L12 9Z'],
  account: ['M12 4a4 4 0 1 1 0 8 4 4 0 0 1 0-8Z M5 21v-2a7 7 0 0 1 14 0v2Z', 'M9 7h.01 M15 7h.01'],
  subscription: ['M4 5h16v14H4z', 'M4 9h16 M8 13l2.5 2.5L16 12'],
  orders: ['M6 3h8l4 4v14H6z', 'M14 3v5h4 M9 12h6 M9 16h4'],
  requests: ['M5 5h5v5H5z M14 14h5v5h-5z', 'M13 7h5v4 M18 7l-5 5 M11 17H6v-4 M6 17l5-5'],
  tokens: ['M12 3l8 4.5v9L12 21l-8-4.5v-9Z', 'M4 7.5l8 4.5 8-4.5 M12 12v9'],
  cost: ['M12 3a9 9 0 1 1 0 18 9 9 0 0 1 0-18Z', 'M15 8h-4a2 2 0 0 0 0 4h2a2 2 0 0 1 0 4H9 M12 6v12'],
  rpm: ['M4 18a9 9 0 1 1 16 0Z', 'M12 15l4-6 M7 10l1 1 M12 6v2 M17 16h1 M6 16h1'],
  resources: ['M4 4h16v6H4z M4 14h16v6H4z', 'M7 7h.01 M7 17h.01 M13 7h4 M13 17h4'],
  operations: ['M5 4h14v16H5z', 'M8 8h8 M8 12h8 M8 16h5'],
  system: ['M8 4h8l4 8-4 8H8l-4-8Z', 'M12 9a3 3 0 1 1 0 6 3 3 0 0 1 0-6Z'],
  creation: ['M5 4h14v16H5z', 'M8 15l3-4 3 3 2-2 M15 8h.01'],
  activities: ['M12 3l2.8 5.8 6.2.9-4.5 4.4 1.1 6.2-5.6-3-5.6 3 1.1-6.2L3 9.7l6.2-.9Z', 'M12 8v4'],
  applications: ['M4 4h6v6H4z M14 4h6v6h-6z M4 14h6v6H4z', 'M17 13v8 M13 17h8']
}
const routes: Record<string, string> = { '/dashboard': 'overview', '/usage': 'usage', '/keys': 'access', '/monitor': 'channels', '/monitor/cards': 'channels', '/available-channels': 'channels', '/model-plaza': 'models', '/purchase': 'purchase', '/redeem': 'gift', '/profile': 'account', '/subscriptions': 'subscription', '/orders': 'orders' }
const shape = computed(() => shapes[routes[props.name] || props.name])
</script>
