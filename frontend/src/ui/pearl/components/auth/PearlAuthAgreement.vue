<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { DialogRoot, DialogPortal, DialogOverlay, DialogContent, DialogTitle, DialogDescription } from 'reka-ui'
import { ShieldCheck, FileText, ArrowUpRight } from '@lucide/vue'
import type { LoginAgreementDocument } from '@/types'
import PearlAuthButton from './PearlAuthButton.vue'
import './auth.css'

const props = withDefaults(defineProps<{
  accepted: boolean
  documents: LoginAgreementDocument[]
  mode: 'modal' | 'checkbox' | string
  updatedAt?: string
  visible: boolean
}>(), { updatedAt: '' })
const emit = defineEmits<{ accept: []; reject: []; open: [] }>()
const { t } = useI18n()
const documents = computed(() => props.documents.filter(doc => doc.title.trim()))
const dialogVisible = computed(() => props.visible && documents.value.length > 0)
function documentRoute(doc: LoginAgreementDocument) {
  return { name: 'LegalDocument', params: { documentId: doc.id || doc.title } }
}
function handleCheckboxChange(event: Event) {
  if ((event.target as HTMLInputElement).checked) emit('accept')
  else emit('reject')
}
</script>

<template>
  <div v-if="documents.length" class="pearl-auth-agreement">
    <div v-if="mode === 'checkbox'" class="pearl-auth-agreement-row">
      <label class="pearl-auth-consent-control" for="login-agreement-consent">
        <input id="login-agreement-consent" type="checkbox" :checked="accepted" :aria-label="t('legal.loginAgreementPrompt.checkboxPrefix')" @change="handleCheckboxChange" />
      </label>
      <div class="pearl-auth-agreement-copy">
        <label for="login-agreement-consent">{{ t('legal.loginAgreementPrompt.checkboxPrefix') }}</label>
        <template v-for="(doc, index) in documents" :key="doc.id || doc.title">
          <RouterLink :to="documentRoute(doc)" target="_blank" rel="noopener noreferrer">{{ doc.title }}</RouterLink>
          <span v-if="index < documents.length - 1">{{ t('legal.loginAgreementPrompt.documentSeparator') }}</span>
        </template>
      </div>
    </div>
    <div v-else-if="!accepted" class="pearl-auth-agreement-notice">
      <span>{{ t('legal.loginAgreementPrompt.noticeTitle') }}</span>
      <button type="button" @click="emit('open')">{{ t('legal.loginAgreementPrompt.viewTerms') }}</button>
    </div>
  </div>

  <DialogRoot :open="dialogVisible" @update:open="!$event && emit('reject')">
    <DialogPortal>
      <DialogOverlay class="pearl-auth-dialog-overlay" />
      <DialogContent class="pearl-ui pearl-auth-dialog" @interact-outside.prevent @escape-key-down.prevent="emit('reject')">
        <div class="pearl-auth-dialog-heading">
          <span class="pearl-auth-dialog-icon"><ShieldCheck :size="22" aria-hidden="true" /></span>
          <DialogTitle class="pearl-auth-dialog-title">{{ t('legal.loginAgreementPrompt.dialogTitle') }}</DialogTitle>
          <DialogDescription class="pearl-auth-dialog-description">{{ t('legal.loginAgreementPrompt.dialogDescription', { date: updatedAt || t('legal.loginAgreementPrompt.recently') }) }}</DialogDescription>
        </div>
        <nav class="pearl-auth-legal-documents" :aria-label="t('legal.loginAgreementPrompt.relatedDocuments')">
          <RouterLink v-for="doc in documents" :key="doc.id || doc.title" :to="documentRoute(doc)" target="_blank" rel="noopener noreferrer">
            <FileText :size="17" aria-hidden="true" /><span>{{ doc.title }}</span><ArrowUpRight :size="15" aria-hidden="true" />
          </RouterLink>
        </nav>
        <div class="pearl-auth-dialog-actions">
          <PearlAuthButton variant="secondary" @click="emit('reject')">{{ t('legal.loginAgreementPrompt.reject') }}</PearlAuthButton>
          <PearlAuthButton @click="emit('accept')">{{ t('legal.loginAgreementPrompt.accept') }}</PearlAuthButton>
        </div>
      </DialogContent>
    </DialogPortal>
  </DialogRoot>
</template>
