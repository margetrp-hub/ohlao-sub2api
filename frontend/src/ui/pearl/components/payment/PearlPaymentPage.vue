<script setup lang="ts">
import { ReceiptText } from '@lucide/vue'
import './payment.css'
import './payment-pages.css'

defineProps<{ title: string; standalone?: boolean; busy?: boolean }>()
</script>

<template>
  <section class="pearl-ui pearl-payment-document" :class="{ 'pearl-payment-document-public': standalone }" :aria-busy="busy">
    <div class="pearl-payment-document-content">
      <header class="pearl-payment-document-header">
        <span class="pearl-payment-document-mark"><ReceiptText :size="21" aria-hidden="true" /></span>
        <h1>{{ title }}</h1>
        <div v-if="$slots.meta" class="pearl-payment-document-meta"><slot name="meta" /></div>
      </header>
      <div class="pearl-payment-document-surface"><slot /></div>
      <footer v-if="$slots.actions" class="pearl-payment-document-actions"><slot name="actions" /></footer>
    </div>
  </section>
</template>
