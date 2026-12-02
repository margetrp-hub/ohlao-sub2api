<template>
  <RouterLink v-if="to && !disabled" :to="to" class="ohl-action" :class="`ohl-action-${variant}`"><slot /></RouterLink>
  <!-- Disabled destinations render a native disabled button: no navigation or activation. -->
  <button v-else :type="type" :disabled="disabled" class="ohl-action" :class="`ohl-action-${variant}`"><slot /></button>
</template>
<script setup lang="ts">
import type { RouteLocationRaw } from 'vue-router'
withDefaults(defineProps<{ to?: RouteLocationRaw; disabled?: boolean; type?: 'button' | 'submit' | 'reset'; variant?: 'primary' | 'secondary' }>(), { type: 'button', variant: 'primary', disabled: false })
</script>
<style scoped>
.ohl-action { display:inline-flex; align-items:center; justify-content:center; gap:10px; box-sizing:border-box; min-width:44px; max-width:100%; min-height:44px; white-space:normal; overflow-wrap:anywhere; padding:11px 18px; border:1px solid var(--theme-border-strong,#8aadb2); border-radius:9px; background:var(--theme-surface,#fff); color:var(--theme-text,#21363b); font-size:13px; font-weight:650; line-height:1.5; text-align:center; text-decoration:none; cursor:pointer; box-shadow:inset 0 1px 0 #ffffff55,0 2px 0 #173d4718; transition:transform 130ms ease,box-shadow 130ms ease; }
.ohl-action-primary { background:var(--theme-accent,#087f8b); border-color:var(--theme-accent,#087f8b); color:var(--theme-accent-contrast,#fff); }
.ohl-action:focus-visible { outline:3px solid var(--theme-accent,#087f8b); outline-offset:4px; }
.ohl-action:disabled { opacity:.55; cursor:not-allowed; box-shadow:none; }
@media (hover:hover) { .ohl-action:not(:disabled):hover { transform:translateY(-1px); } }
.ohl-action:not(:disabled):active { transform:translateY(1px); box-shadow:none; }
@media (prefers-reduced-motion:reduce) { .ohl-action { transition:none; } .ohl-action:not(:disabled):hover,.ohl-action:not(:disabled):active { transform:none; } }
</style>
