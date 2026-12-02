<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'

const props = withDefaults(defineProps<{ text: string; speed?: number; delay?: number }>(), {
  speed: 105,
  delay: 180,
})
const count = ref(0)
const reduced = ref(false)
const characters = computed(() => Array.from(props.text))
const visibleText = computed(() => characters.value.slice(0, count.value).join(''))
let timer: ReturnType<typeof setTimeout> | undefined
let motion: MediaQueryList | undefined
let mounted = false
function stop() { clearTimeout(timer); timer = undefined }
function reveal() {
  stop()
  if (reduced.value) { count.value = characters.value.length; return }
  if (count.value < characters.value.length) {
    timer = setTimeout(() => { count.value++; reveal() }, Math.max(20, props.speed))
  }
}
function start() {
  stop()
  count.value = reduced.value ? characters.value.length : 0
  if (!reduced.value && mounted) timer = setTimeout(reveal, props.delay)
}
function updateMotion() { reduced.value = Boolean(motion?.matches); if (reduced.value) { stop(); count.value = characters.value.length } }
watch(() => props.text, start)
onMounted(() => {
  mounted = true
  motion = window.matchMedia('(prefers-reduced-motion: reduce)')
  updateMotion()
  motion.addEventListener?.('change', updateMotion)
  start()
})
onBeforeUnmount(() => { mounted = false; stop(); motion?.removeEventListener?.('change', updateMotion) })
</script>

<template>
  <span class="pearl-typewriter">
    <span class="pearl-typewriter-accessible">{{ text }}</span>
    <span class="pearl-typewriter-reserve" aria-hidden="true">{{ text }}<i /></span>
    <span class="pearl-typewriter-letters" aria-hidden="true">{{ visibleText }}<i class="pearl-typewriter-caret" /></span>
  </span>
</template>

<style scoped>
.pearl-typewriter { display: inline-grid; max-width: 100%; vertical-align: bottom; }
.pearl-typewriter-reserve,.pearl-typewriter-letters { grid-area: 1 / 1; overflow-wrap: anywhere; }
.pearl-typewriter-reserve { visibility: hidden; pointer-events: none; }
.pearl-typewriter i { display: inline-block; width: .055em; height: .86em; margin-left: .12em; vertical-align: -.02em; }
.pearl-typewriter-caret { background: currentColor; animation: pearl-caret-blink 1.15s steps(1) infinite; }
.pearl-typewriter-accessible { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
@keyframes pearl-caret-blink { 0%,46% { opacity: .7; } 47%,100% { opacity: 0; } }
@media (prefers-reduced-motion: reduce) { .pearl-typewriter-caret { animation: none; opacity: .55; } }
</style>
