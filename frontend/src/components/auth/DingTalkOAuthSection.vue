<template>
  <div class="pearl-auth-provider-item"><PearlAuthButton variant="secondary" :disabled="disabled" data-provider="dingtalk" @click="startLogin"><template #icon><span class="pearl-auth-provider-badge" aria-hidden="true">D</span></template>{{ t('auth.dingtalk.signIn') }}</PearlAuthButton><div v-if="showDivider" class="pearl-auth-divider">{{ t('auth.oauthOrContinue') }}</div></div>
</template>

<script setup lang="ts">
import PearlAuthButton from '@/ui/pearl/components/auth/PearlAuthButton.vue'
import { useRoute } from 'vue-router'
import { useI18n } from 'vue-i18n'
import type { OAuthLoginStart } from '@/api/auth'
import { resolveAffiliateReferralCode, storeOAuthAffiliateCode } from '@/utils/oauthAffiliate'

const props = withDefaults(defineProps<{
  disabled?: boolean
  affCode?: string
  showDivider?: boolean
}>(), {
  showDivider: true
})
const emit = defineEmits<{
  start: [request: OAuthLoginStart]
}>()

const route = useRoute()
const { t } = useI18n()

function startLogin(): void {
  const redirectTo = (route.query.redirect as string) || '/dashboard'
  storeOAuthAffiliateCode(resolveAffiliateReferralCode(props.affCode, route.query.aff, route.query.aff_code))
  emit('start', { provider: 'dingtalk', params: { redirect: redirectTo } })
}
</script>
