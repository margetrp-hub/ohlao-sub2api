<script setup lang="ts">
import { computed, useSlots } from 'vue'
import { useRoute } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { useWorkspaceHeaderSlot } from '@/ui/pearl/workspaceHeader'

const props = defineProps<{ surfaceKind?: string; hideHeading?: boolean }>()
const slots = useSlots()
const route = useRoute()
const { t } = useI18n()
const pageTitle = computed(() => route.meta.titleKey ? t(String(route.meta.titleKey)) : String(route.meta.title || ''))
const { isDocked, actionsTarget } = useWorkspaceHeaderSlot(() => ({
  enabled: !props.hideHeading,
  title: pageTitle.value,
  hasActions: Boolean(slots.actions),
}))
</script>

<template>
  <section class="table-page-layout pearl-table-page" :data-table-surface="surfaceKind">
    <header v-if="!hideHeading" v-show="!isDocked" class="pearl-table-heading">
      <h1 v-if="!isDocked">{{ pageTitle }}</h1>
      <div v-if="$slots.actions" class="pearl-table-actions">
        <Teleport :to="actionsTarget || 'body'" :disabled="!isDocked">
          <slot name="actions" />
        </Teleport>
      </div>
    </header>
    <div v-if="$slots.summary" class="pearl-table-summary"><slot name="summary" /></div>
    <div class="pearl-table-surface">
      <div v-if="$slots.filters" class="pearl-table-filters"><slot name="filters" /></div>
      <div class="table-scroll-container pearl-table-data"><slot name="table" /></div>
      <footer v-if="$slots.pagination" class="pearl-table-pagination"><slot name="pagination" /></footer>
    </div>
  </section>
</template>
<style scoped>
.pearl-table-page{min-width:0;width:100%;container:pearl-table / inline-size;color:var(--text)}
.pearl-table-heading{display:flex;align-items:center;justify-content:space-between;gap:14px;margin-bottom:11px}
.pearl-table-heading h1{margin:0;font-family:var(--font-display);font-size:22px;font-weight:620;letter-spacing:-.03em;line-height:1.25}
.pearl-table-summary{margin-bottom:12px;min-width:0}
.pearl-table-actions{min-width:0;display:flex;align-items:center;gap:8px;justify-content:flex-end}
.pearl-table-surface{min-width:0;background:var(--surface);border:1px solid var(--border);border-radius:var(--radius-panel,14px);box-shadow:inset 0 1px 0 var(--glass-highlight),var(--shadow)}
.pearl-table-filters{padding:12px 16px;border-bottom:1px solid var(--border);border-radius:var(--radius-panel,14px) var(--radius-panel,14px) 0 0;background:var(--glass-surface)}
.pearl-table-data{position:relative;min-width:0;border-radius:0 0 var(--radius-panel,14px) var(--radius-panel,14px)}
.pearl-table-data :deep(.card){border:0;border-radius:0;box-shadow:none}
.pearl-table-data :deep(.table-wrapper){
  @apply overflow-x-auto;
  max-width:100%;
}
.pearl-table-pagination{border-top:1px solid var(--border);padding:9px 14px}
@container pearl-table (max-width:650px){.pearl-table-heading{align-items:flex-start;flex-direction:column;gap:12px}.pearl-table-actions{width:100%;justify-content:flex-start}.pearl-table-actions :deep(.btn){padding:8px 10px;font-size:12px}.pearl-table-filters{padding:12px}.pearl-table-pagination{padding:10px 12px}}
</style>
