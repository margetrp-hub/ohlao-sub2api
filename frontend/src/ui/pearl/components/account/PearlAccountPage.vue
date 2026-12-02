<script setup lang="ts">
import './account-pages.css'
defineProps<{ title: string }>()
</script>
<template>
  <div class="pearl-account-page">
    <header class="pearl-account-page-heading"><h1>{{ title }}</h1><div v-if="$slots.actions" class="pearl-account-page-actions"><slot name="actions" /></div></header>
    <slot />
  </div>
</template>
