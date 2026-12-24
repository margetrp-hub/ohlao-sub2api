<template><div class="pearl-usage-surface"><slot /></div></template>

<style scoped>
.pearl-usage-surface{display:flex;flex-direction:column;gap:var(--section-gap,14px);min-width:0;container:pearl-usage / inline-size;color:var(--text,#26363d)}
.pearl-usage-surface :deep(.usage-command-header){display:flex;align-items:center;justify-content:space-between;gap:12px;min-height:36px;padding:0;background:none;border:0;box-shadow:none}
.pearl-usage-surface :deep(.usage-command-copy){display:flex;align-items:baseline;flex-wrap:wrap;gap:4px 10px;min-width:0}.pearl-usage-surface :deep(.usage-command-actions){display:flex;align-items:center;justify-content:flex-end;gap:8px;min-width:0;flex:none}.pearl-usage-surface :deep(.usage-granularity){width:86px;flex:none}.pearl-usage-surface :deep(.pearl-usage-analytics){min-width:0;border:1px solid var(--border);border-radius:var(--radius-panel,14px);background:var(--featured-surface,var(--surface));box-shadow:var(--panel-shadow);overflow:clip}
@container pearl-usage (max-width:640px){.pearl-usage-surface :deep(.usage-command-header){align-items:flex-start;flex-direction:column}.pearl-usage-surface :deep(.usage-command-actions){justify-content:space-between;width:100%;gap:7px}.pearl-usage-surface :deep(.usage-command-actions)>:first-child{min-width:0;flex:1}.pearl-usage-surface :deep(.usage-granularity){width:78px}}
.pearl-usage-surface :deep(.usage-command-copy h1){margin:0;order:1;font-size:21px;line-height:1.25;font-weight:600;letter-spacing:-.03em;color:var(--text,#26363d)}
.pearl-usage-surface :deep(.pearl-usage-eyebrow){display:inline-block;order:2;margin-bottom:0;font-size:11.5px;font-weight:550;letter-spacing:.12em;color:var(--muted,#75858a);opacity:.78;white-space:nowrap}
.pearl-usage-surface :deep(.usage-records-jump){order:3;font-size:12px;color:var(--accent);white-space:nowrap}
.pearl-usage-surface :deep(.usage-command-signal){display:flex;align-items:center;gap:8px;margin-top:9px;font-size:12px;color:var(--muted,#75858a)}
.pearl-usage-surface :deep(.usage-command-signal-value){font-weight:500;font-variant-numeric:tabular-nums}.pearl-usage-surface :deep(.usage-command-signal-dot){width:5px;height:5px;border-radius:50%;background:var(--accent,#3c7a96)}
.pearl-usage-surface :deep(.usage-stats-grid){gap:0;border:1px solid var(--border,#dce6eb);border-radius:var(--radius-panel,14px);background:var(--surface,#fff);overflow:hidden}
.pearl-usage-surface :deep(.usage-stat-card){border:0;border-radius:0;box-shadow:none;background:transparent;padding:16px 18px;gap:8px;min-width:0}
.pearl-usage-surface :deep(.usage-stat-card+.usage-stat-card){border-left:1px solid var(--pearl-divider,var(--border,#dce6eb))}
.pearl-usage-surface :deep(.usage-stat-card .text-xl){font-size:26px;font-weight:540;letter-spacing:-.5px;line-height:1.25;font-variant-numeric:tabular-nums}
.pearl-usage-surface :deep(.usage-stat-icon){display:none}.pearl-usage-surface :deep(.usage-stat-card>div:last-child){min-width:0}
.pearl-usage-surface :deep(.card){border-color:var(--border,#dce6eb);border-radius:var(--radius-panel,14px);box-shadow:var(--panel-shadow);overflow:clip}
.pearl-usage-surface :deep(.usage-detail-tabs){display:flex;align-items:stretch;gap:4px;padding:0 16px;border-bottom:1px solid var(--pearl-divider,var(--border));overflow-x:auto;scrollbar-width:thin}
.pearl-usage-surface :deep(.usage-detail-tabs button){display:inline-flex;align-items:center;justify-content:center;gap:6px;flex:none;padding:10px 12px;border:0;border-bottom:2px solid transparent;background:transparent;color:var(--muted);font-size:13px;font-weight:480;white-space:nowrap}
.pearl-usage-surface :deep(.usage-detail-tabs button:hover){color:var(--text);background:var(--surface-soft)}
.pearl-usage-surface :deep(.usage-detail-tabs button[aria-pressed=true]){color:var(--accent);border-bottom-color:var(--accent);background:var(--accent-soft);font-weight:560}
.pearl-usage-surface :deep(.usage-detail-tabs button:focus-visible){outline:2px solid var(--accent);outline-offset:-4px;border-radius:6px}
@container pearl-usage (max-width:480px){.pearl-usage-surface :deep(.usage-detail-tabs){gap:0;padding-inline:8px}.pearl-usage-surface :deep(.usage-detail-tabs button){flex:1;padding-inline:8px;font-size:12px}}
.pearl-usage-surface :deep(.instrument-filter-panel){background:var(--surface,#fff)}
.pearl-usage-surface :deep(.btn){min-height:34px;border-radius:var(--radius-control, 8px);font-weight:480;font-size:12px}
.pearl-usage-surface :deep(.input-label){font-size:12px;font-weight:500;color:var(--muted,#75858a)}
.pearl-usage-surface :deep(.pearl-usage-filters){gap:12px}.pearl-usage-surface :deep(.pearl-usage-filter-actions){flex-wrap:nowrap;flex-shrink:0}
.pearl-usage-surface :deep(.pearl-usage-table){font-variant-numeric:tabular-nums}.pearl-usage-surface :deep(.pearl-usage-table .table-header){background:var(--surface-soft,#f5f8fa)}
.pearl-usage-surface :deep(.pearl-usage-table td){padding-block:10px}.pearl-usage-surface :deep(.pearl-usage-table th){font-weight:550;font-size:12px}
@container pearl-usage (max-width:1080px){.pearl-usage-surface :deep(.usage-stat-card){padding:16px 16px}.pearl-usage-surface :deep(.usage-stat-card .text-xl){font-size:24px}}
@container pearl-usage (max-width:760px){.pearl-usage-surface :deep(.usage-stat-card){padding:16px}.pearl-usage-surface :deep(.usage-stat-card:nth-child(3)){border-left:0}.pearl-usage-surface :deep(.usage-stat-card:nth-child(n+3)){border-top:1px solid var(--pearl-divider,var(--border,#dce6eb))}.pearl-usage-surface :deep(.usage-command-copy h1){font-size:21px}.pearl-usage-surface :deep(.pearl-usage-filter-actions){width:100%;justify-content:flex-start;gap:8px}}
</style>
