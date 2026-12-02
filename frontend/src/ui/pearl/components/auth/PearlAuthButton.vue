<script setup lang="ts">
import { LoaderCircle } from '@lucide/vue'
import './auth.css'
withDefaults(defineProps<{
  type?: 'button' | 'submit' | 'reset'
  variant?: 'primary' | 'secondary' | 'quiet'
  loading?: boolean
  disabled?: boolean
}>(), { type: 'button', variant: 'primary' })
</script>

<template>
  <button :type="type" class="pearl-auth-button" :data-variant="variant" :disabled="disabled || loading" :aria-busy="loading || undefined">
    <LoaderCircle v-if="loading" :size="17" class="pearl-auth-spin" aria-hidden="true" />
    <slot v-else name="icon" />
    <span><slot /></span>
    <slot v-if="!loading" name="trailing" />
  </button>
</template>
