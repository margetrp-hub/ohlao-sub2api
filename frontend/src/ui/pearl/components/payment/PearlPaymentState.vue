<script setup lang="ts">
import { CircleAlert, Clock3, LoaderCircle } from '@lucide/vue'
import { UiSuccessCheck } from '@ai-design-system/ui/kinetic'

defineProps<{ state: 'loading' | 'pending' | 'success' | 'error'; title: string; description?: string }>()
</script>

<template>
  <div class="pearl-payment-document-state" :data-state="state" role="status">
    <span class="pearl-payment-document-state-icon">
      <UiSuccessCheck v-if="state === 'success'" :size="44" tone="success" :label="title" />
      <CircleAlert v-else-if="state === 'error'" :size="26" aria-hidden="true" />
      <Clock3 v-else-if="state === 'pending'" :size="26" aria-hidden="true" />
      <LoaderCircle v-else :size="26" class="pearl-payment-spinner" aria-hidden="true" />
    </span>
    <h2>{{ title }}</h2>
    <p v-if="description">{{ description }}</p>
    <slot />
  </div>
</template>
