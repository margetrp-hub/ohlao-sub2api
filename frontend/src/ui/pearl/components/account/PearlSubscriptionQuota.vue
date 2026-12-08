<script setup lang="ts">
import { computed } from 'vue'
const props = defineProps<{ label: string; used?: number; limit?: number | null; reset?: string }>()
const ratio = computed(() => Number.isFinite(props.used) && Number.isFinite(props.limit) && Number(props.limit) > 0 ? Number(props.used) / Number(props.limit) * 100 : null)
const progress = computed(() => ratio.value === null ? undefined : Math.min(100, Math.max(0, ratio.value)))
const money = (value: number | null | undefined) => typeof value === 'number' && Number.isFinite(value) ? `$${value.toFixed(2)}` : '—'
</script>

<template>
  <section class="subscription-quota" :data-tone="ratio === null ? 'unknown' : ratio >= 90 ? 'danger' : ratio >= 70 ? 'warning' : 'normal'">
    <header><span>{{ label }}</span><strong>{{ ratio === null ? '—' : `${Math.round(ratio)}%` }}</strong></header>
    <div class="subscription-quota-value"><strong>{{ money(used) }}</strong><span>/ {{ money(limit) }}</span></div>
    <div class="subscription-quota-track" role="progressbar" :aria-label="label" :aria-valuenow="progress" :aria-valuemin="0" :aria-valuemax="100" :aria-valuetext="`${money(used)} / ${money(limit)}`"><i v-for="step in 16" :key="step"><span :style="{ width: `${Math.max(0, Math.min(100, ((progress ?? 0) / 100 * 16 - (step - 1)) * 100))}%` }" /></i></div>
    <p v-if="reset">{{ reset }}</p>
  </section>
</template>

<style scoped>
.subscription-quota{display:flex;flex-direction:column;gap:13px;min-width:0;padding:16px;border:1px solid var(--border);border-radius:10px;background:var(--surface-soft);--quota-tone:var(--accent)}.subscription-quota[data-tone=warning]{--quota-tone:var(--warning,#a77018)}.subscription-quota[data-tone=danger]{--quota-tone:var(--danger,#b42318)}.subscription-quota[data-tone=unknown]{--quota-tone:var(--muted)}.subscription-quota header{display:flex;justify-content:space-between;align-items:center;gap:10px;font-size:12px;color:var(--muted)}.subscription-quota header strong{font-size:12px;font-weight:500;color:var(--quota-tone);font-variant-numeric:tabular-nums}.subscription-quota-value{display:flex;align-items:baseline;flex-wrap:wrap;gap:6px;min-width:0;font-variant-numeric:tabular-nums}.subscription-quota-value strong{font-size:22px;font-weight:500;letter-spacing:-.035em;line-height:1.3;overflow-wrap:anywhere}.subscription-quota-value>span{font-size:12.5px;color:var(--muted);overflow-wrap:anywhere}.subscription-quota-track{display:grid;grid-template-columns:repeat(16,minmax(0,1fr));gap:3px;height:8px;margin-top:auto}.subscription-quota-track>i{display:block;min-width:0;background:var(--border);border-radius:2px;overflow:hidden}.subscription-quota-track>i>span{display:block;height:100%;background:var(--quota-tone);transition:width 220ms ease}.subscription-quota p{margin:0;font-size:12px;line-height:1.6;color:var(--muted);overflow-wrap:anywhere}@media(prefers-reduced-motion:reduce){.subscription-quota-track>i>span{transition:none}}
</style>
