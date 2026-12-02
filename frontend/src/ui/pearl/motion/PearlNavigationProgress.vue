<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { useNavigationLoadingState } from '@/composables/useNavigationLoading'
import './navigation.css'
const { t } = useI18n()
const { isLoading } = useNavigationLoadingState()
</script>

<template>
  <Transition name="pearl-navigation-feedback">
    <div v-if="isLoading" class="pearl-navigation-progress" role="progressbar" :aria-label="t('common.loading')">
      <span class="pearl-navigation-progress-track" aria-hidden="true" />
    </div>
  </Transition>
</template>
