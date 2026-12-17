<template>
  <AppLayout>
    <PearlAccountPage :title="t('nav.dailyCheckin')">
      <template #actions>
        <RouterLink v-if="gameEnabled" to="/activities/game" class="btn btn-secondary">
          <Gamepad2 :size="15" />
          {{ t('nav.haolema') }}
        </RouterLink>
      </template>
      <PearlPointsAccount :user-id="user?.id" />
    </PearlAccountPage>
  </AppLayout>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { Gamepad2 } from '@lucide/vue'
import AppLayout from '@/components/layout/AppLayout.vue'
import PearlAccountPage from '@/ui/pearl/components/account/PearlAccountPage.vue'
import PearlPointsAccount from '@/ui/pearl/components/account/PearlPointsAccount.vue'
import { useAppStore } from '@/stores/app'
import { useAuthStore } from '@/stores/auth'
import { FeatureFlags, resolveFeatureFlag } from '@/utils/featureFlags'

const { t } = useI18n()
const appStore = useAppStore()
const authStore = useAuthStore()
const user = computed(() => authStore.user)
const gameEnabled = computed(() => resolveFeatureFlag(appStore.cachedPublicSettings, FeatureFlags.game))
</script>
