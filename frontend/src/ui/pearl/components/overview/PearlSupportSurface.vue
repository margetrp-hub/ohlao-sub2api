<template><div class="pearl-support-surface"><slot /></div></template>

<style scoped>
.pearl-support-surface{min-width:0;color:var(--text);font-family:inherit}
.pearl-support-surface>*{min-width:0}
.pearl-support-surface :deep(.card){border:1px solid var(--border);border-radius:var(--radius-panel,16px);background:var(--surface);box-shadow:inset 0 1px 0 var(--glass-highlight),var(--panel-shadow)}
.pearl-support-surface :deep(.pearl-service-shell){border:1px solid var(--border);border-radius:var(--radius-panel,16px);background:var(--surface);box-shadow:inset 0 1px 0 var(--glass-highlight),var(--panel-shadow);overflow:hidden}
.pearl-support-surface :deep(.pearl-service-header){display:grid;grid-template-columns:minmax(0,1fr) auto;gap:20px;align-items:center;border-bottom:1px solid var(--border);padding:20px 24px 18px;background:linear-gradient(180deg,color-mix(in srgb,var(--glow-primary,var(--accent)) 5%,var(--surface)),var(--surface))}
.pearl-support-surface :deep(.pearl-service-header)>*{min-width:0}
.pearl-support-surface :deep(.pearl-service-eyebrow){font-family:var(--font-mono);font-size:12px;font-weight:600;letter-spacing:.14em;color:var(--accent);margin:0 0 6px;text-transform:uppercase}
.pearl-support-surface :deep(.pearl-service-header h1){margin:0;font-family:var(--font-display);font-size:22px;font-weight:620;letter-spacing:-.03em;line-height:1.25;color:var(--text)}
.pearl-support-surface :deep(.pearl-service-actions){display:flex;align-items:center;gap:8px;white-space:nowrap;flex-shrink:0}
.pearl-support-surface :deep(.pearl-service-filters),
.pearl-support-surface :deep(.monitor-toolbar){display:flex;align-items:center;gap:10px;min-width:0;overflow-x:auto;padding:12px 24px;background:color-mix(in srgb,var(--surface-soft) 78%,var(--surface))}
.pearl-support-surface :deep(.pearl-service-filters)>*,
.pearl-support-surface :deep(.monitor-toolbar)>*{flex-shrink:0}
.pearl-support-surface :deep(.pearl-service-grid){display:grid;gap:16px;grid-template-columns:repeat(auto-fill,minmax(min(100%,350px),1fr))}
.pearl-support-surface :deep(.pearl-service-heading){display:flex;justify-content:space-between;align-items:center;gap:16px;margin-bottom:22px}
.pearl-support-surface :deep(.pearl-service-heading)>*{min-width:0}
.pearl-support-surface :deep(.pearl-service-heading h1){font-family:var(--font-display);font-size:22px;font-weight:620;letter-spacing:-.03em;line-height:1.25;overflow-wrap:anywhere}
.pearl-support-surface :deep(.pearl-service-heading svg){color:var(--accent)}
.pearl-support-surface :deep(.pearl-service-toolbar){display:grid;grid-template-columns:minmax(0,1fr) auto;gap:16px;align-items:center}
.pearl-support-surface :deep(.pearl-service-toolbar-actions){display:flex;align-items:center;justify-content:flex-end;gap:8px;white-space:nowrap}
.pearl-support-surface :deep(.pearl-service-search){width:min(100%,280px)}
.pearl-support-surface :deep(.input),
.pearl-support-surface :deep(select){border-color:var(--border);background:var(--surface);color:var(--text)}
.pearl-support-surface :deep(.btn-secondary){border:1px solid var(--border);background:var(--surface);color:var(--text)}
.pearl-support-surface :deep(.btn-secondary:hover:not(:disabled)){border-color:color-mix(in srgb,var(--accent) 34%,var(--border));background:var(--surface-soft)}

/* Modern segmented tabs inside channel monitor */
.pearl-support-surface :deep(.tabs){display:inline-flex;align-items:center;gap:2px;padding:2px;border:0;border-radius:var(--radius-control,10px);background:transparent}
.pearl-support-surface :deep(.tab){border:1px solid transparent;border-radius:var(--radius-control-inner,8px);font-weight:450;color:var(--muted);transition:background-color .16s ease,color .16s ease,box-shadow .16s ease}
.pearl-support-surface :deep(.tab:hover:not(.tab-active)){color:var(--text)}
.pearl-support-surface :deep(.tab-active){background:var(--ui-btn-bg,var(--surface));border-color:var(--ui-btn-border,var(--border));color:var(--text);font-weight:500;box-shadow:var(--ui-btn-shadow,none)}

/* Refined MetricCell cards & monitor tables */
.pearl-support-surface :deep(.stat-card){border:1px solid var(--border) !important;border-radius:var(--radius-panel,14px) !important;background:var(--surface) !important;box-shadow:inset 0 1px 0 var(--glass-highlight),var(--panel-shadow) !important;padding:16px 18px !important;transition:border-color .18s ease,box-shadow .18s ease}
.pearl-support-surface :deep(.stat-card:hover){border-color:color-mix(in srgb,var(--accent) 30%,var(--border)) !important}
.pearl-support-surface :deep(.stat-card .stat-value){font-family:var(--font-display);font-weight:600;letter-spacing:-.035em;font-variant-numeric:tabular-nums lining-nums}
.pearl-support-surface :deep(.monitor-table){width:100%;border-collapse:separate;border-spacing:0}
.pearl-support-surface :deep(.monitor-table th){padding:10px 14px;font-size:12.5px;font-weight:500;letter-spacing:.02em;color:var(--muted);background:transparent;border-bottom:1px solid var(--border);text-align:left;white-space:nowrap}
.pearl-support-surface :deep(.monitor-table th:first-child){border-top-left-radius:10px}
.pearl-support-surface :deep(.monitor-table th:last-child){border-top-right-radius:10px}
.pearl-support-surface :deep(.monitor-table td){padding:12px 14px;border-bottom:1px solid color-mix(in srgb,var(--border) 72%,transparent);font-variant-numeric:tabular-nums lining-nums;vertical-align:middle}
.pearl-support-surface :deep(.monitor-table tbody tr){transition:background-color .14s ease}
.pearl-support-surface :deep(.monitor-table tbody tr:hover){background:color-mix(in srgb,var(--accent) 5%,transparent)}
.pearl-support-surface :deep(.monitor-table tbody tr:last-child td){border-bottom:0}

@media(max-width:760px){
  .pearl-support-surface :deep(.pearl-service-header){grid-template-columns:1fr;padding:18px 18px 16px;gap:12px}
  .pearl-support-surface :deep(.pearl-service-actions){justify-content:flex-start}
  .pearl-support-surface :deep(.pearl-service-filters),
  .pearl-support-surface :deep(.monitor-toolbar){padding:12px 18px}
  .pearl-support-surface :deep(.pearl-service-header h1){font-size:21px}
  .pearl-support-surface :deep(.pearl-service-toolbar){grid-template-columns:1fr}
  .pearl-support-surface :deep(.pearl-service-toolbar-actions){justify-content:flex-start;flex-wrap:wrap}
  .pearl-support-surface :deep(.pearl-service-search){width:100%}
  .pearl-support-surface :deep(.pearl-service-heading h1){font-size:22px}
}
@media(max-width:420px){
  .pearl-support-surface :deep(.pearl-service-header){padding:16px 14px}
  .pearl-support-surface :deep(.pearl-service-actions){gap:6px;flex-wrap:wrap}
  .pearl-support-surface :deep(.pearl-service-filters),
  .pearl-support-surface :deep(.monitor-toolbar){padding-inline:14px}
}
</style>
