<template>
  <AppLayout>
    <PearlAccountPage :title="pageTitle || t('subsite.workspace.title')">
      <template #actions>
        <div class="flex flex-wrap items-center gap-2">
          <slot name="actions" />
          <button
            type="button"
            class="btn btn-secondary"
            :disabled="loading"
            @click="emit('refresh')"
          >
            <RefreshCw :size="15" :class="{ 'animate-spin': loading }" />
            <span>{{ t('subsite.common.refresh') }}</span>
          </button>
        </div>
      </template>

      <div v-if="loading && !overview && !notOwner" class="flex justify-center py-14" role="status">
        <span class="h-7 w-7 animate-spin rounded-full border-2 border-[var(--accent)] border-t-transparent" />
      </div>

      <!-- Not Owner Empty State -->
      <section v-else-if="notOwner" class="pearl-account-surface mx-auto max-w-xl p-8 text-center">
        <div class="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--accent)]/10 text-[var(--accent)]">
          <Globe :size="24" />
        </div>
        <h2 class="text-lg font-semibold text-[var(--text)]">{{ t('subsite.workspace.notOwnerTitle') }}</h2>
        <p class="mt-2 text-sm text-[var(--muted)]">{{ t('subsite.workspace.notOwnerDesc') }}</p>
        <div v-if="!appStore.isSubsite && appStore.subsiteSelfApplyEnabled" class="mt-6">
          <RouterLink to="/subsite-apply" class="btn btn-primary">
            {{ t('subsite.workspace.goApply') }}
          </RouterLink>
        </div>
      </section>

      <template v-else-if="overview">
        <div
          v-if="overview.subsite.status !== 'active'"
          class="pearl-callout pearl-callout--warning mb-4 px-4 py-3 text-sm"
          role="alert"
        >
          {{ t('subsite.workspace.overview.suspendedBanner') }}
        </div>

        <!-- KPI Strip -->
        <div class="pearl-workspace-kpis mb-4">
          <div class="pearl-wallet-card commission-card p-5">
            <p class="pearl-wallet-muted text-xs">{{ t('subsite.workspace.overview.availableWallet') }}</p>
            <p class="pearl-account-number mt-1">
              {{ formatCommission(overview.wallet?.available_commission ?? 0) }}
            </p>
            <p class="pearl-wallet-muted mt-1 font-mono text-xs">
              {{ t('subsite.workspace.wallet.frozen') }}: {{ formatCommission(overview.wallet?.frozen_commission ?? 0) }}
            </p>
          </div>
          <div class="pearl-account-surface p-5">
            <p class="text-xs text-[var(--muted)]">{{ t('subsite.workspace.overview.status') }}</p>
            <p class="mt-1.5 text-base font-semibold text-[var(--text)]">{{ subsiteStatusLabel(overview.subsite.status) }}</p>
            <p class="mt-1 font-mono text-xs text-[var(--muted)]">
              {{ t('subsite.workspace.overview.discountRate') }}: {{ (overview.subsite.discount_rate ?? 1).toFixed(2) }}x
            </p>
          </div>
          <div class="pearl-account-surface p-5">
            <p class="text-xs text-[var(--muted)]">{{ t('subsite.workspace.overview.activeDomains') }}</p>
            <p class="mt-1.5 font-mono text-base font-semibold text-[var(--text)]">
              {{ overview.active_domains }} / {{ overview.domains.length }}
            </p>
          </div>
          <div class="pearl-account-surface p-5">
            <p class="text-xs text-[var(--muted)]">{{ t('subsite.workspace.overview.usersCount') }}</p>
            <p class="mt-1.5 font-mono text-base font-semibold text-[var(--text)]">{{ overview.user_count }}</p>
          </div>
        </div>

        <!-- Workspace Sub-page Navigation（桌面端侧栏已有同名导航，仅在窄屏保留防三层导航叠加） -->
        <nav
          class="pearl-segment-switch mb-5 flex flex-wrap gap-1.5 lg:hidden"
          :aria-label="t('subsite.workspace.title')"
        >
          <RouterLink
            v-for="item in navItems"
            :key="item.to"
            :to="item.to"
            class="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition"
            :style="
              currentPath === item.to
                ? 'background: var(--accent-soft); color: var(--accent);'
                : 'color: var(--muted);'
            "
          >
            <span>{{ item.label }}</span>
          </RouterLink>
        </nav>

        <slot />
      </template>
    </PearlAccountPage>
  </AppLayout>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute } from 'vue-router'
import { Globe, RefreshCw } from '@lucide/vue'
import AppLayout from '@/components/layout/AppLayout.vue'
import PearlAccountPage from '@/ui/pearl/components/account/PearlAccountPage.vue'
import { useSubsiteWorkspace } from '@/composables/useSubsiteWorkspace'
import { useAppStore } from '@/stores/app'
import { formatCommission } from '@/utils/format'

defineProps<{
  pageTitle?: string
}>()

const emit = defineEmits<{
  refresh: []
}>()

const { t } = useI18n()
const route = useRoute()
const appStore = useAppStore()
const { loading, notOwner, overview, subsiteStatusLabel } = useSubsiteWorkspace()

const currentPath = computed(() => route?.path || '/subsite-admin/overview')

const navItems = computed(() => [
  { to: '/subsite-admin/overview', label: t('nav.subsiteOverview') },
  { to: '/subsite-admin/site', label: t('nav.subsiteSite') },
  { to: '/subsite-admin/channels', label: t('nav.subsiteChannels') },
  { to: '/subsite-admin/users', label: t('nav.subsiteUsers') },
  { to: '/subsite-admin/finance', label: t('nav.subsiteFinance') },
  { to: '/subsite-admin/support', label: t('nav.subsiteSupport') },
])
</script>

<style scoped>
.commission-card { container-type: inline-size; }
.commission-card .pearl-account-number {
  font-size: clamp(16px, 13cqi, 32px);
  overflow-wrap: anywhere;
}
</style>
