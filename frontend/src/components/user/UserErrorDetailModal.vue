<template>
  <BaseDialog :show="show" :title="t('usage.errors.detail.title')" width="wide" @close="emit('update:show', false)">
    <!-- Loading -->
    <div v-if="loading" class="flex justify-center py-10">
      <svg class="h-7 w-7 animate-spin text-primary-500" fill="none" viewBox="0 0 24 24">
        <circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4" />
        <path class="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
      </svg>
    </div>

    <!-- Error state -->
    <div v-else-if="loadError" class="py-8 text-center text-sm text-red-500">
      {{ t('usage.errors.detail.loadFailed') }}
    </div>

    <!-- Detail content -->
    <div v-else-if="detail" class="space-y-4 text-sm">
      <div class="grid grid-cols-2 gap-x-6 gap-y-3">
        <!-- Time -->
        <div>
          <span class="font-medium text-gray-500 dark:text-dark-400">{{ t('usage.errors.time') }}</span>
          <p class="mt-0.5 text-gray-900 dark:text-dark-100">{{ formatDateTime(detail.created_at) }}</p>
        </div>
        <!-- Model -->
        <div>
          <span class="font-medium text-gray-500 dark:text-dark-400">{{ t('usage.errors.model') }}</span>
          <p class="mt-0.5 text-gray-900 dark:text-dark-100">{{ detail.model || '-' }}</p>
        </div>
        <!-- Endpoint -->
        <div>
          <span class="font-medium text-gray-500 dark:text-dark-400">{{ t('usage.errors.endpoint') }}</span>
          <p class="mt-0.5 text-gray-900 dark:text-dark-100">{{ detail.inbound_endpoint || '-' }}</p>
        </div>
        <!-- Status Code -->
        <div>
          <span class="font-medium text-gray-500 dark:text-dark-400">{{ t('usage.errors.status') }}</span>
          <p class="mt-0.5">
            <span class="badge" :class="statusClass(detail.status_code)">{{ detail.status_code || '-' }}</span>
          </p>
        </div>
        <!-- Category -->
        <div>
          <span class="font-medium text-gray-500 dark:text-dark-400">{{ t('usage.errors.category') }}</span>
          <p class="mt-0.5 text-gray-900 dark:text-dark-100">{{ t('usage.errors.categories.' + detail.category) }}</p>
        </div>
        <!-- Platform -->
        <div>
          <span class="font-medium text-gray-500 dark:text-dark-400">{{ t('usage.errors.platform') }}</span>
          <p class="mt-0.5 text-gray-900 dark:text-dark-100">{{ detail.platform || '-' }}</p>
        </div>
        <!-- Upstream status code -->
        <div v-if="detail.upstream_status_code != null">
          <span class="font-medium text-gray-500 dark:text-dark-400">{{ t('usage.errors.detail.upstreamStatus') }}</span>
          <p class="mt-0.5 text-gray-900 dark:text-dark-100">{{ detail.upstream_status_code }}</p>
        </div>
      </div>

      <!-- 人话智能诊断与下一步建议 -->
      <div v-if="diagnosis" class="rounded-xl border border-amber-200 bg-amber-50/80 p-3.5 dark:border-amber-800/70 dark:bg-amber-900/20">
        <div class="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p class="text-xs font-semibold text-amber-900 dark:text-amber-200">{{ diagnosis.title }}</p>
            <p class="mt-0.5 text-xs text-amber-800/90 dark:text-amber-300/90">{{ diagnosis.advice }}</p>
          </div>
          <button v-if="diagnosis.route" type="button" class="btn btn-secondary btn-xs shrink-0" @click="navigateTo(diagnosis.route)">
            {{ diagnosis.actionLabel }}
          </button>
        </div>
      </div>

      <!-- Message -->
      <div v-if="detail.message">
        <span class="font-medium text-gray-500 dark:text-dark-400">{{ t('usage.errors.message') }}</span>
        <p class="mt-0.5 text-gray-900 dark:text-dark-100 break-all">{{ detail.message }}</p>
      </div>

      <!-- Error Body -->
      <div v-if="detail.error_body">
        <span class="font-medium text-gray-500 dark:text-dark-400">{{ t('usage.errors.detail.responseBody') }}</span>
        <pre class="mt-1 overflow-auto max-h-[40vh] whitespace-pre-wrap break-all rounded-lg bg-gray-50 dark:bg-dark-900 border border-gray-200 dark:border-dark-700 p-3 text-xs text-gray-800 dark:text-dark-200">{{ detail.error_body }}</pre>
      </div>
    </div>
  </BaseDialog>
</template>

<script setup lang="ts">
import { computed, getCurrentInstance, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import BaseDialog from '@/components/common/BaseDialog.vue'
import { getMyErrorDetail } from '@/api/usage'
import { formatDateTime } from '@/utils/format'
import type { UserErrorRequestDetail } from '@/types'

const props = defineProps<{
  show: boolean
  errorId: number | null
}>()

const emit = defineEmits<{
  (e: 'update:show', v: boolean): void
}>()

const { t, locale } = useI18n()
const isZh = computed(() => !locale?.value || String(locale.value).startsWith('zh'))
const appInstance = getCurrentInstance()

function navigateTo(path: string) {
  const proxyRouter = (appInstance?.proxy as { $router?: { push?: (p: string) => void } } | null | undefined)?.$router
  const globalRouter = appInstance?.appContext.config.globalProperties.$router as { push?: (p: string) => void } | undefined
  const router = proxyRouter || globalRouter
  emit('update:show', false)
  if (router?.push) {
    router.push(path)
  } else if (typeof window !== 'undefined') {
    window.location.assign(path)
  }
}

const diagnosis = computed(() => {
  if (!detail.value) return null
  const code = detail.value.status_code || 0
  const msg = (detail.value.message || '').toLowerCase()
  const zh = isZh.value
  if (code === 429 && msg.includes('api_key')) {
    return {
      title: zh ? '触发单把 API Key 并发上限' : 'Per-Key concurrency limit reached',
      advice: zh ? '请降低客户端并发数，或在「API 密钥」页调高该 Key 的并发上限。' : 'Reduce client concurrency or raise max_concurrency on this key.',
      actionLabel: zh ? '去调整 Key 上限' : 'Manage Keys',
      route: '/keys'
    }
  }
  if (code === 429) {
    return {
      title: zh ? '账号并发满载或上游触发限流' : 'Rate limited or concurrency full',
      advice: zh ? '建议稍等重试，或在 Key 编辑页开启「自动备用分组回退」实现主路拥挤自动切换。' : 'Wait briefly or enable fallback groups in Key settings.',
      actionLabel: zh ? '开启分组自动回退' : 'Configure Fallback',
      route: '/keys'
    }
  }
  if (code === 401 || code === 403) {
    return {
      title: zh ? '密钥权限、IP 限制或账户额度受限' : 'Auth, IP whitelist, or quota denied',
      advice: zh ? '请检查 Key 是否处于启用状态、IP 是否命中白名单以及账户/卡密余额是否充足。' : 'Verify key status, IP allowlist, and account balance.',
      actionLabel: zh ? '检查 API Key' : 'Inspect Keys',
      route: '/keys'
    }
  }
  if (code === 400 && (msg.includes('model') || msg.includes('unsupported'))) {
    return {
      title: zh ? '模型名称不匹配当前分组支持范围' : 'Model unsupported by selected group',
      advice: zh ? '建议到「快速接入向导」确认该分组支持的模型名和客户端配置。' : 'Verify supported model names in Connection Studio.',
      actionLabel: zh ? '去核对接入配置' : 'Open Connection Studio',
      route: '/keys/connect'
    }
  }
  if (code >= 500) {
    return {
      title: zh ? '上游节点瞬时拥挤或响应超时' : 'Upstream transient failure or timeout',
      advice: zh ? '网关已自动屏蔽高故障节点。如果多次遇到，可在 Key 上绑定备用分组提高稳定性。' : 'Gateway automatically circuit-breaks unhealthy nodes; consider adding fallback groups.',
      actionLabel: zh ? '配置备用分组' : 'Add Fallback Group',
      route: '/keys'
    }
  }
  return null
})

const loading = ref(false)
const loadError = ref(false)
const detail = ref<UserErrorRequestDetail | null>(null)
let requestVersion = 0

watch(
  () => [props.show, props.errorId] as const,
  ([show, id], _, onCleanup) => {
    onCleanup(() => { requestVersion++ })
    if (show && id != null) {
      fetchDetail(id)
    } else if (!show) {
      detail.value = null
      loadError.value = false
    }
  }
)

async function fetchDetail(id: number) {
  const version = ++requestVersion
  loading.value = true
  loadError.value = false
  detail.value = null
  try {
    const result = await getMyErrorDetail(id)
    if (version === requestVersion) detail.value = result
  } catch (e) {
    if (version !== requestVersion) return
    console.error('[UserErrorDetailModal] Failed to load error detail:', e)
    loadError.value = true
  } finally {
    if (version === requestVersion) loading.value = false
  }
}

function statusClass(code: number) {
  if (code >= 500) return 'badge-danger'
  if (code === 429) return 'badge-warning'
  return 'badge-gray'
}
</script>
