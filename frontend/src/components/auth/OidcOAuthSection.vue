<template>
  <div class="pearl-auth-provider-item"><PearlAuthButton variant="secondary" :disabled="disabled" data-provider="oidc" :aria-label="t('auth.oidc.signIn', { providerName: normalizedProviderName })" @click="startLogin"><template #icon><span class="pearl-auth-provider-badge" aria-hidden="true">{{ providerInitial }}</span></template>{{ normalizedProviderName }}</PearlAuthButton><div v-if="showDivider" class="pearl-auth-divider">{{ t('auth.oauthOrContinue') }}</div></div>
</template>

<script setup lang="ts">
import PearlAuthButton from '@/ui/pearl/components/auth/PearlAuthButton.vue'
import { computed } from 'vue'
import { useRoute } from 'vue-router'
import { useI18n } from 'vue-i18n'
import type { OAuthLoginStart } from '@/api/auth'
import { resolveAffiliateReferralCode, storeOAuthAffiliateCode } from '@/utils/oauthAffiliate'

const props = withDefaults(defineProps<{
  disabled?: boolean
  affCode?: string
  providerName?: string
  showDivider?: boolean
}>(), {
  providerName: 'OIDC',
  showDivider: true
})
const emit = defineEmits<{
  start: [request: OAuthLoginStart]
}>()

const route = useRoute()
const { t } = useI18n()

const normalizedProviderName = computed(() => {
  const name = props.providerName?.trim()
  return name || 'OIDC'
})

const providerInitial = computed(() => normalizedProviderName.value.charAt(0).toUpperCase() || 'O')

function startLogin(): void {
  const redirectTo = (route.query.redirect as string) || '/dashboard'
  storeOAuthAffiliateCode(resolveAffiliateReferralCode(props.affCode, route.query.aff, route.query.aff_code))
  emit('start', { provider: 'oidc', params: { redirect: redirectTo } })
}
</script>
