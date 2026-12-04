<script setup lang="ts">
import { onMounted, onBeforeUnmount, ref } from 'vue'
import { useRouter } from 'vue-router'
import AppLayout from '@/components/layout/AppLayout.vue'
const router = useRouter()
const frame = ref<HTMLIFrameElement | null>(null)
function openProfile(event: MessageEvent) {
  if (event.origin === window.location.origin && event.source === frame.value?.contentWindow && event.data?.type === 'ohlao:open-profile') void router.push('/profile')
}
onMounted(() => window.addEventListener('message', openProfile))
onBeforeUnmount(() => window.removeEventListener('message', openProfile))
</script>

<template>
  <AppLayout>
    <section class="game-frame" aria-label="活动中心">
      <iframe
        ref="frame"
        src="/game/"
        title="活动中心"
        sandbox="allow-scripts allow-same-origin allow-forms"
        referrerpolicy="no-referrer"
        allow="clipboard-write"
      />
    </section>
  </AppLayout>
</template>

<style scoped>
.game-frame{padding:0!important;overflow:hidden;min-width:0}
.game-frame iframe{display:block;width:100%;height:calc(100dvh - 96px);min-height:360px;border:0;background:var(--canvas)}
@media(max-width:600px){.game-frame iframe{height:calc(100dvh - 84px);min-height:320px}}
</style>
