<template>
  <div class="empty-state">
    <!-- Icon -->
    <div class="empty-state-symbol">
      <slot name="icon">
        <component v-if="icon" :is="icon" class="empty-state-icon" aria-hidden="true" />
        <svg
          v-else
          class="empty-state-icon"
          aria-hidden="true"
          fill="none"
          viewBox="0 0 48 48"
        >
          <circle
            cx="24"
            cy="24"
            r="21"
            stroke="currentColor"
            stroke-opacity="0.22"
            stroke-width="1.2"
            stroke-dasharray="3 3"
          />
          <path
            d="M11 26.5c0-1.1.9-2 2-2h5.2a1.8 1.8 0 011.4.7l1.8 2.2c.4.5 1 .8 1.6.8h2c.6 0 1.2-.3 1.6-.8l1.8-2.2a1.8 1.8 0 011.4-.7H35c1.1 0 2 .9 2 2v5.5a3 3 0 01-3 3H14a3 3 0 01-3-3v-5.5z"
            fill="currentColor"
            fill-opacity="0.10"
          />
          <path
            stroke="currentColor"
            stroke-width="1.35"
            stroke-linecap="round"
            stroke-linejoin="round"
            d="M37 26.5V16a3 3 0 00-3-3H14a3 3 0 00-3 3v10.5m26 0v5.5a3 3 0 01-3 3H14a3 3 0 01-3-3v-5.5m26 0h-6.2a1.8 1.8 0 00-1.4.7l-1.8 2.2a2 2 0 01-1.6.8h-2a2 2 0 01-1.6-.8l-1.8-2.2a1.8 1.8 0 00-1.4-.7H11"
          />
          <circle cx="17.5" cy="18.5" r="1.2" fill="currentColor" fill-opacity="0.45" />
          <circle cx="31.5" cy="17.5" r="1" fill="currentColor" fill-opacity="0.35" />
        </svg>
      </slot>
    </div>

    <!-- Title -->
    <h3 class="empty-state-title">
      {{ displayTitle }}
    </h3>

    <!-- Description -->
    <p v-if="description" class="empty-state-description">
      {{ description }}
    </p>

    <!-- Action -->
    <div v-if="actionText || $slots.action" class="mt-6">
      <slot name="action">
        <component
          :is="actionTo ? 'RouterLink' : 'button'"
          v-if="actionText"
          :to="actionTo"
          @click="!actionTo && $emit('action')"
          class="btn btn-primary"
        >
          <Icon v-if="actionIcon" name="plus" size="md" class="mr-2" />
          {{ actionText }}
        </component>
      </slot>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import type { Component } from 'vue'
import Icon from '@/components/icons/Icon.vue'

const { t } = useI18n()

interface Props {
  icon?: Component | string
  title?: string
  description?: string
  actionText?: string
  actionTo?: string | object
  actionIcon?: boolean
  message?: string
}

const props = withDefaults(defineProps<Props>(), {
  description: '',
  actionIcon: true
})

const displayTitle = computed(() => props.title || props.message || t('common.noData'))

defineEmits(['action'])
</script>
