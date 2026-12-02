<template>
  <div class="wb-loading" role="status" :aria-label="t('common.loading')">
    <div class="wb-loading-heading" aria-hidden="true"><span /><span /></div>
    <div class="wb-loading-metrics" aria-hidden="true">
      <div v-for="item in 4" :key="item" class="wb-loading-card"><span /><strong /></div>
    </div>
    <div class="wb-loading-panels" aria-hidden="true">
      <div class="wb-loading-card"><span /><strong /><span class="wb-loading-line" /></div>
      <div class="wb-loading-card"><span /><strong /></div>
    </div>
    <span class="sr-only">{{ t('common.loading') }}</span>
  </div>
</template>

<script setup lang="ts">
import { useI18n } from 'vue-i18n'
const { t } = useI18n()
</script>
