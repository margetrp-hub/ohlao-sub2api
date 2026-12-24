<template>
  <section :class="inline ? 'key-inline-detail' : 'key-inspector'" :aria-label="`${t('keys.apiKey')} ${apiKey.name}`">
    <div class="key-detail-head">
      <h2>{{ apiKey.name }}</h2>
      <button type="button" class="btn-ghost btn-icon" :aria-label="t('common.close')" :title="t('common.close')" @click="$emit('close')"><Icon name="x" size="sm" /></button>
    </div>
    <dl class="key-detail-fields">
      <div><dt>{{ t('keys.apiKey') }}</dt><dd><code>{{ maskApiKey(apiKey.key) }}</code></dd></div>
      <div><dt>{{ t('common.status') }}</dt><dd>{{ t('keys.status.' + apiKey.status) }}</dd></div>
      <div><dt>{{ t('keys.group') }}</dt><dd>{{ apiKey.group?.name || t('keys.noGroup') }}</dd></div>
      <div><dt>{{ t('keys.currentConcurrency') }}</dt><dd>{{ apiKey.current_concurrency ?? 0 }} / {{ apiKey.max_concurrency && apiKey.max_concurrency > 0 ? apiKey.max_concurrency : t('workspace.unlimited') }}</dd></div>
      <div><dt>{{ t('keys.quotaLimit') }}</dt><dd>{{ apiKey.quota > 0 ? `$${apiKey.quota.toFixed(2)}` : t('workspace.unlimited') }}</dd></div>
      <div><dt>{{ t('keys.quotaUsed') }}</dt><dd>${{ (apiKey.quota_used || 0).toFixed(4) }}</dd></div>
      <div><dt>{{ t('keys.created') }}</dt><dd>{{ formatDateTime(apiKey.created_at) }}</dd></div>
      <div><dt>{{ t('keys.lastUsedAt') }}</dt><dd>{{ apiKey.last_used_at ? formatDateTime(apiKey.last_used_at) : '-' }}</dd></div>
      <div><dt>{{ t('keys.expiresAt') }}</dt><dd>{{ apiKey.expires_at ? formatDateTime(apiKey.expires_at) : t('keys.noExpiration') }}</dd></div>
      <div>
        <dt>{{ t('keys.ipWhitelist') }}</dt>
        <dd>
          <span v-if="apiKey.ip_whitelist?.length" class="font-mono">{{ apiKey.ip_whitelist.join(', ') }}</span>
          <span
            v-else
            class="inline-flex items-center gap-1 rounded-md border border-amber-300 bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-800 dark:border-amber-500/40 dark:bg-amber-500/15 dark:text-amber-300"
          >
            {{ t('keys.ipWhitelistNotConfiguredRisk') }}
          </span>
        </dd>
      </div>
    </dl>
    <div class="key-detail-actions">
      <button type="button" class="btn btn-primary" @click="$emit('use', apiKey)"><Icon name="terminal" size="sm" class="mr-1.5" />{{ isZh ? '接入终端' : 'Configure Terminal' }}</button>
      <button type="button" class="btn btn-secondary" @click="$emit('usage', apiKey)"><Icon name="chart" size="sm" class="mr-1.5" />{{ isZh ? '查看用量' : 'View Usage' }}</button>
      <span class="ui-copy" :data-state="copied ? 'copied' : 'idle'">
        <button type="button" class="btn btn-secondary ui-button" @click="$emit('copy', apiKey)">
          <svg class="ui-copy-icon mr-1.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <polyline v-if="copied" points="20 6 9 17 4 12" />
            <template v-else>
              <rect x="9" y="9" width="13" height="13" rx="2" />
              <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
            </template>
          </svg>
          {{ t(copied ? 'keys.copied' : 'keys.copyToClipboard') }}
        </button>
      </span>
      <button type="button" class="btn btn-secondary" @click="$emit('edit', apiKey)"><Icon name="edit" size="sm" class="mr-1.5" />{{ t('common.edit') }}</button>
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import Icon from '@/components/icons/Icon.vue'
import { formatDateTime } from '@/utils/format'
import { maskApiKey } from '@/utils/maskApiKey'
import type { ApiKey } from '@/types'

defineProps<{ apiKey: ApiKey; inline?: boolean; copied?: boolean }>()
defineEmits<{ close: []; copy: [key: ApiKey]; edit: [key: ApiKey]; use: [key: ApiKey]; usage: [key: ApiKey] }>()
const { t, locale } = useI18n()
const isZh = computed(() => !locale?.value || String(locale.value).startsWith('zh'))
</script>
