<template>
  <AppLayout>
    <PearlAccountPage class="pearl-activity-center-page" :title="t('nav.activityCenter')">
      <div class="pearl-checkout-tabs pearl-activity-tabs" role="tablist" :aria-label="t('nav.activityCenter')">
        <button
          v-for="tab in tabs"
          :key="tab.key"
          type="button"
          role="tab"
          class="pearl-checkout-tab"
          :aria-selected="activeTab === tab.key"
          :aria-pressed="activeTab === tab.key"
          @click="selectTab(tab.key)"
        >
          <CalendarCheck v-if="tab.key === 'checkin'" :size="16" />
          <Gamepad2 v-else-if="tab.key === 'game'" :size="16" />
          <Users v-else-if="tab.key === 'affiliate'" :size="16" />
          <ReceiptText v-else :size="16" />
          <span>{{ tab.label }}</span>
        </button>
      </div>

      <section v-if="activeTab === 'checkin'" class="pearl-activity-panel" role="tabpanel">
        <PearlPointsAccount :user-id="user?.id" embedded @open-game="selectTab('game')" />
      </section>

      <section v-else-if="activeTab === 'game'" class="pearl-activity-game-stage" role="tabpanel">
        <PearlGameFrame embedded @navigate-tab="selectTab" />
      </section>

      <section v-else-if="activeTab === 'affiliate'" class="pearl-activity-panel" role="tabpanel">
        <AffiliatePanel @open-rebates="selectTab('rebates')" />
      </section>

      <section v-else class="pearl-activity-panel" role="tabpanel">
        <PearlAffiliateRebates />
      </section>
    </PearlAccountPage>
  </AppLayout>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'
import { CalendarCheck, Gamepad2, ReceiptText, Users } from '@lucide/vue'
import AppLayout from '@/components/layout/AppLayout.vue'
import AffiliatePanel from '@/components/user/AffiliatePanel.vue'
import PearlAccountPage from '@/ui/pearl/components/account/PearlAccountPage.vue'
import PearlAffiliateRebates from '@/ui/pearl/components/account/PearlAffiliateRebates.vue'
import PearlPointsAccount from '@/ui/pearl/components/account/PearlPointsAccount.vue'
import PearlGameFrame from '@/ui/pearl/components/applications/PearlGameFrame.vue'
import '@/ui/pearl/components/payment/payment.css'
import { useAppStore } from '@/stores/app'
import { useAuthStore } from '@/stores/auth'
import { FeatureFlags, resolveFeatureFlag } from '@/utils/featureFlags'

type ActivityTab = 'checkin' | 'game' | 'affiliate' | 'rebates'

const { t } = useI18n()
const route = useRoute()
const router = useRouter()
const appStore = useAppStore()
const authStore = useAuthStore()

const user = computed(() => authStore.user)
const gameEnabled = computed(() => resolveFeatureFlag(appStore.cachedPublicSettings, FeatureFlags.game))
const affiliateEnabled = computed(() => resolveFeatureFlag(appStore.cachedPublicSettings, FeatureFlags.affiliate))

const tabs = computed<Array<{ key: ActivityTab; label: string }>>(() => {
  const list: Array<{ key: ActivityTab; label: string }> = [
    { key: 'checkin', label: t('nav.dailyCheckin') },
  ]
  if (gameEnabled.value) {
    list.push({ key: 'game', label: t('nav.haolemaHall') })
  }
  if (affiliateEnabled.value) {
    list.push({ key: 'affiliate', label: t('nav.affiliate') })
    list.push({ key: 'rebates', label: t('nav.cashbackHistory') })
  }
  return list
})

function resolveTabFromQuery(raw: unknown): ActivityTab {
  const candidate = String(Array.isArray(raw) ? raw[0] : raw ?? '').trim().toLowerCase()
  const allowed = new Set(tabs.value.map(item => item.key))
  if (allowed.has(candidate as ActivityTab)) return candidate as ActivityTab
  return tabs.value[0]?.key ?? 'checkin'
}

const activeTab = ref<ActivityTab>(resolveTabFromQuery(route.query.tab))

watch(
  [() => route.query.tab, tabs],
  () => {
    const next = resolveTabFromQuery(route.query.tab)
    if (activeTab.value !== next) activeTab.value = next
  },
  { immediate: true },
)

function selectTab(next: ActivityTab) {
  if (!tabs.value.some(item => item.key === next)) return
  const currentQueryTab = resolveTabFromQuery(route.query.tab)
  activeTab.value = next
  const nextQuery = next === 'checkin' ? {} : { tab: next }
  if (currentQueryTab === next && (next === 'checkin' ? !route.query.tab : route.query.tab === next)) {
    return
  }
  void router.push({ path: '/activities', query: nextQuery }).catch(() => undefined)
}
</script>

<style scoped>
.pearl-activity-panel {
  display: flex;
  flex-direction: column;
  gap: 16px;
  min-width: 0;
}
.pearl-activity-game-stage {
  display: flex;
  flex-direction: column;
  width: 100%;
  height: clamp(560px, calc(100dvh - 182px), 920px);
  border: 1px solid var(--border);
  border-radius: var(--radius-panel, 14px);
  overflow: hidden;
  background: var(--surface);
  box-shadow: var(--panel-shadow);
}
@media (max-width: 768px) {
  .pearl-activity-game-stage {
    height: clamp(460px, calc(100dvh - 210px), 760px);
  }
}
</style>
