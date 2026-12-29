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
.keys-filter-surface :deep(.input){min-height:34px;padding-block:6px;font-size:12px;line-height:18px}
.pearl-keys-layout{container:pearl-keys / inline-size;min-width:0;width:100%;color:var(--text,#34434a);animation:pearl-surface-fade-in 240ms var(--craft-spring-soft,cubic-bezier(.22,1.12,.36,1)) backwards}
.keys-heading{display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:14px;margin-bottom:var(--section-gap,14px)}
.keys-heading>div:first-child{display:flex;align-items:center;gap:10px;min-width:0}
.keys-heading-right{display:flex;align-items:center;flex-wrap:wrap;gap:10px;min-width:0}
.keys-heading h1{margin:0;font-family:var(--font-display);font-size:21px;font-weight:600;line-height:1.25;letter-spacing:-.03em}
.key-count{font-size:11.5px;font-variant-numeric:tabular-nums;color:var(--muted,#819097);background:var(--ui-btn-bg,var(--surface,#fff));border:1px solid var(--ui-btn-border,var(--border,#dfe6e8));border-radius:999px;padding:2px 8px}
.keys-surface{min-width:0;max-width:100%;border:1px solid var(--border,#dfe6e8);border-radius:var(--radius-panel,14px);background:var(--surface,#fff);box-shadow:var(--panel-shadow);overflow:clip;transition:border-color 220ms ease}
.keys-filter-surface{padding:13px 16px;border-bottom:1px solid var(--pearl-divider,var(--border,#e7ecee))}
footer{padding:10px 16px;border-top:1px solid var(--pearl-divider,var(--border,#e7ecee))}
footer:empty{display:none}
@container pearl-keys (max-width:560px){.keys-heading{align-items:flex-start;gap:10px}.keys-heading h1{font-size:18px}.keys-filter-surface{padding:12px}.keys-heading :deep(.keys-page-actions){gap:6px}.keys-heading :deep(.btn){font-size:12.5px;padding:7px 9px;min-height:33px}.keys-heading :deep(.keys-create-label){max-width:6em;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}}
</style>
