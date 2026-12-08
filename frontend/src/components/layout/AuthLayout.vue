<template>
  <section class="pearl-auth-content" :aria-label="authTitle">
    <div class="pearl-auth-body"><slot /></div>
    <footer v-if="$slots.footer" class="pearl-auth-footer" data-auth-entrance-step="5"><slot name="footer" /></footer>
  </section>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useRoute } from 'vue-router'
import { useI18n } from 'vue-i18n'

const route = useRoute()
const { t } = useI18n()
const titles: Record<string, string> = {
  '/login': 'auth.signIn',
  '/register': 'auth.createAccount',
  '/email-verify': 'auth.verifyYourEmail',
  '/forgot-password': 'auth.forgotPasswordTitle',
  '/reset-password': 'auth.resetPasswordTitle',
}
const authTitle = computed(() => t(titles[route.path] || 'auth.signIn'))
// Recovery/callback callers retain their interface without the retired scene gate.
defineExpose({ enter: () => Promise.resolve(), reset: () => {} })
</script>
