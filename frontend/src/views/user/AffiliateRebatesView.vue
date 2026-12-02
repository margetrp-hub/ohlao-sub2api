<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { ArrowLeft } from '@lucide/vue'
import AppLayout from '@/components/layout/AppLayout.vue'
import PearlAccountPage from '@/ui/pearl/components/account/PearlAccountPage.vue'
import PearlAffiliateRebates from '@/ui/pearl/components/account/PearlAffiliateRebates.vue'

const { t } = useI18n()
</script>

<template>
  <AppLayout>
    <PearlAccountPage :title="t('nav.cashbackHistory')">
      <template #actions><RouterLink to="/affiliate" class="btn btn-secondary"><ArrowLeft :size="15" />{{ t('nav.affiliate') }}</RouterLink></template>
      <PearlAffiliateRebates />
    </PearlAccountPage>
  </AppLayout>
</template>
