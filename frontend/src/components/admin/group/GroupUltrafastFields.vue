<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import Toggle from '@/components/common/Toggle.vue'
import ModelTagInput from '@/components/admin/channel/ModelTagInput.vue'
import type { GroupOpenAIUltrafastConfig } from '@/types'

const policy = defineModel<GroupOpenAIUltrafastConfig>({ required: true })
const { t } = useI18n()
</script>

<template>
  <section class="group-ultrafast-fields">
    <div class="group-ultrafast-row">
      <span class="text-sm font-medium text-gray-700 dark:text-gray-300">
        {{ t('admin.groups.openaiUltrafast.title') }}
      </span>
      <Toggle v-model="policy.enabled" :aria-label="t('admin.groups.openaiUltrafast.title')" />
    </div>
    <template v-if="policy.enabled">
      <div>
        <p class="group-ultrafast-label">{{ t('admin.groups.openaiUltrafast.models') }}</p>
        <ModelTagInput v-model:models="policy.models" platform="openai" />
      </div>
      <div class="group-ultrafast-options">
        <label class="group-ultrafast-row">
          <span>{{ t('admin.groups.openaiUltrafast.multiplier') }}</span>
          <input v-model.number="policy.multiplier" type="number" min="0.0001" step="0.0001" required class="input" />
        </label>
        <div class="group-ultrafast-row">
          <span class="text-sm text-gray-600 dark:text-gray-400">{{ t('admin.groups.openaiUltrafast.noLongContext') }}</span>
          <Toggle v-model="policy.no_long_context" :aria-label="t('admin.groups.openaiUltrafast.noLongContext')" />
        </div>
      </div>
    </template>
  </section>
</template>

<style scoped>
.group-ultrafast-fields{display:grid;gap:14px;margin-top:16px;padding-top:16px;border-top:1px solid var(--border);color:var(--text)}
.group-ultrafast-row{display:flex;align-items:center;justify-content:space-between;gap:16px;min-width:0;font-size:.875rem}
.group-ultrafast-row>span{min-width:0;overflow-wrap:anywhere}
.group-ultrafast-row .input{flex:none;width:112px;text-align:right;font-variant-numeric:tabular-nums}
.group-ultrafast-label{margin:0 0 6px;font-size:.875rem;color:var(--muted)}
.group-ultrafast-options{display:grid;gap:12px}
</style>
