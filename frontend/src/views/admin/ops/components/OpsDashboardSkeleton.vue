<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import Skeleton from '@/components/common/Skeleton.vue'
defineProps<{ fullscreen?: boolean }>()
const { t } = useI18n()
</script>

<template>
  <div class="ops-loading" role="status" :aria-label="t('common.loading')">
    <div class="ops-loading-heading" aria-hidden="true">
      <Skeleton width="150px" height="28px" />
      <div class="ops-loading-filters"><Skeleton v-for="i in 3" :key="i" height="34px" /></div>
    </div>
    <div class="ops-loading-health ops-loading-surface" aria-hidden="true">
      <div class="space-y-3"><Skeleton width="100px" height="14px" /><Skeleton width="70px" height="10px" /></div>
      <Skeleton width="85px" height="36px" />
      <div class="ops-loading-checks"><Skeleton v-for="i in 3" :key="i" height="14px" /></div>
    </div>
    <div class="ops-loading-surface" aria-hidden="true">
      <Skeleton width="120px" height="16px" />
      <div class="ops-loading-metrics">
        <div v-for="i in 4" :key="i" class="space-y-3"><Skeleton width="45%" height="10px" /><Skeleton width="65%" height="28px" /><Skeleton width="75%" height="10px" /></div>
      </div>
      <div class="ops-loading-metrics ops-loading-latency"><Skeleton v-for="i in 4" :key="i" height="92px" /></div>
    </div>
    <div class="ops-loading-secondary" aria-hidden="true">
      <div v-for="i in 2" :key="i" class="ops-loading-surface space-y-5"><Skeleton width="110px" height="16px" /><Skeleton height="98px" /><Skeleton width="70%" height="12px" /></div>
    </div>
    <div class="pearl-ops-signals" aria-hidden="true">
      <div v-for="i in 3" :key="i" class="ops-loading-surface space-y-5"><Skeleton width="110px" height="16px" /><Skeleton height="170px" /></div>
    </div>
  </div>
</template>

<style scoped>
.ops-loading{display:grid;gap:18px;min-width:0;animation:pearl-data-arrive 360ms cubic-bezier(.22,1,.36,1) both}
.ops-loading-heading{display:flex;align-items:center;justify-content:space-between;gap:24px;min-width:0}
.ops-loading-filters{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px;width:min(54%,540px)}
.ops-loading-surface{min-width:0;border:1px solid color-mix(in srgb,var(--border) 65%,transparent);border-radius:var(--radius-panel);background:var(--glass-surface,var(--surface));padding:20px 24px}
.ops-loading-health{display:grid;grid-template-columns:minmax(0,1fr) minmax(85px,.65fr) minmax(0,1.6fr);align-items:center;gap:24px}
.ops-loading-checks{display:grid;gap:12px;max-width:320px}
.ops-loading-metrics{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:24px;margin-top:24px}
.ops-loading-latency{padding-top:20px;border-top:1px solid var(--border)}
.ops-loading-secondary{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.35fr);gap:18px}
@media(max-width:900px){.ops-loading-metrics{grid-template-columns:repeat(2,minmax(0,1fr))}.ops-loading-secondary{grid-template-columns:minmax(0,1fr)}}
@media(max-width:600px){.ops-loading-heading{flex-wrap:wrap;gap:14px}.ops-loading-filters{width:100%}.ops-loading-surface{padding:18px}.ops-loading-health{grid-template-columns:minmax(0,1fr) auto;gap:18px}.ops-loading-checks{grid-column:1/-1;max-width:none}.ops-loading-metrics{gap:18px}}
</style>
