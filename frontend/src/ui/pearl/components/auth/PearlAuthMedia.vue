<script setup lang="ts">
import { computed, ref } from 'vue'
import { useMediaQuery } from '@vueuse/core'
import LoginBackdrop from '@/components/theme/LoginBackdrop.vue'

const compact = useMediaQuery('(max-width: 860px)')
const reduced = useMediaQuery('(prefers-reduced-motion: reduce)')
const blocked = ref(false)
const motion = computed(() => !blocked.value && !reduced.value && !compact.value)
</script>

<template>
  <div class="pearl-auth-media">
    <LoginBackdrop theme="space-relay" :motion="motion" :entering="false" :defer="compact || blocked" @blocked="blocked = true" />
  </div>
</template>

<style scoped>
.pearl-auth-media{position:relative;width:100%;height:100%;min-width:0;min-height:0;overflow:hidden;border-radius:inherit;background:#14252b}
.pearl-auth-media :deep(.login-backdrop){position:absolute;inset:0;z-index:0;width:100%;height:100%;overflow:hidden;pointer-events:none}
.pearl-auth-media :deep(.login-scene-poster),.pearl-auth-media :deep(.login-scene-video){position:absolute;inset:0;display:block;width:100%;height:100%;max-width:none;object-fit:cover;object-position:left center}
.pearl-auth-media :deep(.login-scene-video){opacity:0;transition:opacity .65s ease}
.pearl-auth-media :deep(.login-scene-video.is-ready){opacity:1}
@media(prefers-reduced-motion:reduce){.pearl-auth-media :deep(.login-scene-video){transition:none}}
</style>
