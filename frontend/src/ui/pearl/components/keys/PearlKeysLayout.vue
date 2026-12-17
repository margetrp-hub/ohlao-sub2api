<script setup lang="ts">
import { useSlots } from 'vue'
import { useWorkspaceHeaderSlot } from '@/ui/pearl/workspaceHeader'

const props = defineProps<{ title: string; count: number }>()
const slots = useSlots()
const { isDocked, actionsTarget } = useWorkspaceHeaderSlot(() => ({
  enabled: true,
  title: props.title,
  count: props.count,
  hasActions: Boolean(slots.summary || slots.actions),
}))
</script>

<template>
  <section class="pearl-keys-layout">
    <header v-show="!isDocked" class="keys-heading">
      <div v-if="!isDocked"><h1>{{ title }}</h1><span class="key-count">{{ count }}</span></div>
      <div class="keys-heading-right">
        <Teleport :to="actionsTarget || 'body'" :disabled="!isDocked">
          <slot name="summary" />
          <slot name="actions" />
        </Teleport>
      </div>
    </header>
    <div class="keys-surface"><div class="keys-filter-surface"><slot name="filters" /></div><slot name="table" /><footer><slot name="pagination" /></footer></div>
  </section>
</template>

<style scoped>
.keys-filter-surface :deep(.input){min-height:36px;padding-block:8px;font-size:12px;line-height:18px}
.pearl-keys-layout{container:pearl-keys / inline-size;min-width:0;width:100%;color:var(--text,#34434a);animation:pearl-surface-fade-in 320ms cubic-bezier(.22,1,.36,1) both}
.keys-heading{display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:16px;margin-bottom:16px}
.keys-heading>div:first-child{display:flex;align-items:center;gap:10px;min-width:0}
.keys-heading-right{display:flex;align-items:center;flex-wrap:wrap;gap:10px;min-width:0}
.keys-heading h1{margin:0;font-family:var(--font-display);font-size:22px;font-weight:620;line-height:1.25;letter-spacing:-.03em}
.key-count{font-size:12.5px;font-variant-numeric:tabular-nums;color:var(--muted,#819097);background:var(--surface-soft,#eff3f4);border:1px solid var(--border,#dfe6e8);border-radius:5px;padding:2px 6px}
.keys-surface{min-width:0;max-width:100%;border:1px solid var(--border,#dfe6e8);border-radius:12px;background:var(--surface,#fff);overflow:clip;transition:border-color 280ms ease}
.keys-filter-surface{padding:14px 16px;border-bottom:1px solid var(--border,#e7ecee)}
footer{padding:10px 14px;border-top:1px solid var(--border,#e7ecee)}
footer:empty{display:none}
@container pearl-keys (max-width:560px){.keys-heading{align-items:flex-start;gap:10px}.keys-heading h1{font-size:18px}.keys-filter-surface{padding:12px}.keys-heading :deep(.keys-page-actions){gap:6px}.keys-heading :deep(.btn){font-size:12.5px;padding:7px 9px;min-height:33px}.keys-heading :deep(.keys-create-label){max-width:6em;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}}
</style>
