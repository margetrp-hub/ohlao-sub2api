<script setup lang="ts">
import { CircleAlert, CircleCheck, Info, LoaderCircle } from '@lucide/vue'
import './auth.css'
withDefaults(defineProps<{ tone?: 'error' | 'success' | 'info' | 'loading'; title?: string }>(), { tone: 'error' })
</script>

<template>
  <div class="pearl-auth-notice" :data-tone="tone" :role="tone === 'error' ? 'alert' : 'status'">
    <LoaderCircle v-if="tone === 'loading'" :size="18" class="pearl-auth-spin" aria-hidden="true" />
    <CircleCheck v-else-if="tone === 'success'" :size="18" aria-hidden="true" />
    <Info v-else-if="tone === 'info'" :size="18" aria-hidden="true" />
    <CircleAlert v-else :size="18" aria-hidden="true" />
    <div><strong v-if="title">{{ title }}</strong><slot /></div>
  </div>
</template>
