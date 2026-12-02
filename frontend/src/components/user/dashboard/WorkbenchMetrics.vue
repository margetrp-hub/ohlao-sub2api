<template>
  <dl class="wb-metrics">
    <div><dt><WorkspaceGlyph name="requests" />{{ t('dashboard.todayRequests') }}</dt><dd>{{ stats.today_requests.toLocaleString() }}</dd></div>
    <div><dt><WorkspaceGlyph name="tokens" />{{ t('dashboard.todayTokens') }}</dt><dd>{{ formatTokensK(stats.today_tokens) }}</dd></div>
    <div v-if="!simple"><dt><WorkspaceGlyph name="cost" />{{ t('dashboard.todayCost') }}</dt><dd>${{ stats.today_actual_cost.toFixed(4) }}</dd></div>
    <div><dt><WorkspaceGlyph name="rpm" />RPM <span>{{ t('workbench.recentRate') }}</span></dt><dd>{{ stats.rpm.toLocaleString(undefined, { maximumFractionDigits: 1 }) }}</dd></div>
  </dl>
</template>

<script setup lang="ts">
import WorkspaceGlyph from '@/components/theme/WorkspaceGlyph.vue'
import { useI18n } from 'vue-i18n'
import type { UserDashboardStats } from '@/api/usage'
import { formatTokensK } from '@/utils/format'
defineProps<{ stats: UserDashboardStats; simple: boolean }>()
const { t } = useI18n()
</script>
