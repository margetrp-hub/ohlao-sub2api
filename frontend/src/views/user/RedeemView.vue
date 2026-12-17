<template>
  <AppLayout>
    <PearlAccountPage :title="t('nav.redeem')">
      <RedeemPanel />
    </PearlAccountPage>
  </AppLayout>
</template>

<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import AppLayout from '@/components/layout/AppLayout.vue'
import PearlAccountPage from '@/ui/pearl/components/account/PearlAccountPage.vue'
import RedeemPanel from '@/components/user/RedeemPanel.vue'

const { t } = useI18n()
</script>
