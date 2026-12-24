<template>
  <div class="pearl-usage-filters" :class="{ card: !flat, 'is-flat': flat }">
      <div class="pearl-usage-filters-primary">
        <!-- User Search -->
        <div ref="userSearchRef" class="usage-filter-dropdown relative w-full sm:w-auto sm:min-w-[240px]">
          <label class="input-label" :class="{ 'sr-only': flat }" :for="`${advancedFiltersId}-user`">{{ t('admin.usage.userFilter') }}</label>
          <input
            :id="`${advancedFiltersId}-user`"
            v-model="userKeyword"
            type="text"
            class="input pr-8"
            :placeholder="t('admin.usage.searchUserPlaceholder')"
            @input="debounceUserSearch"
            @focus="showUserDropdown = true"
          />
          <button
            v-if="filters.user_id"
            type="button"
            @click="clearUser"
            class="usage-filter-clear"
            aria-label="Clear user filter"
          >
            <X :size="14" />
          </button>
          <div
            v-if="showUserDropdown && (userResults.length > 0 || userKeyword)"
            class="absolute z-50 mt-1 max-h-60 w-full overflow-auto rounded-lg border bg-white shadow-lg dark:bg-dark-800"
          >
            <button
              v-for="u in userResults"
              :key="u.id"
              type="button"
              @click="selectUser(u)"
              class="w-full px-4 py-2 text-left hover:bg-gray-100 dark:hover:bg-dark-700"
            >
              <span>{{ u.email }}<span v-if="u.deleted" class="ml-1 text-xs text-gray-400">（{{ t('admin.usage.userDeletedBadge') }}）</span></span>
              <span class="ml-2 text-xs text-gray-400">#{{ u.id }}</span>
            </button>
          </div>
        </div>

        <!-- API Key Search -->
        <div ref="apiKeySearchRef" class="usage-filter-dropdown relative w-full sm:w-auto sm:min-w-[240px]">
          <label class="input-label" :class="{ 'sr-only': flat }" :for="`${advancedFiltersId}-key`">{{ t('usage.apiKeyFilter') }}</label>
          <input
            :id="`${advancedFiltersId}-key`"
            v-model="apiKeyKeyword"
            type="text"
            class="input pr-8"
            :placeholder="t('admin.usage.searchApiKeyPlaceholder')"
            @input="debounceApiKeySearch"
            @focus="onApiKeyFocus"
          />
          <button
            v-if="filters.api_key_id"
            type="button"
            @click="onClearApiKey"
            class="usage-filter-clear"
            aria-label="Clear API key filter"
          >
            <X :size="14" />
          </button>
          <div
            v-if="showApiKeyDropdown && apiKeyResults.length > 0"
            class="absolute z-50 mt-1 max-h-60 w-full overflow-auto rounded-lg border bg-white shadow-lg dark:bg-dark-800"
          >
            <button
              v-for="k in apiKeyResults"
              :key="k.id"
              type="button"
              @click="selectApiKey(k)"
              class="w-full px-4 py-2 text-left hover:bg-gray-100 dark:hover:bg-dark-700"
            >
              <span class="truncate">{{ k.name || `#${k.id}` }}</span>
              <span class="ml-2 text-xs text-gray-400">#{{ k.id }}</span>
            </button>
          </div>
        </div>

        <!-- Model Filter -->
        <div class="w-full sm:w-auto sm:min-w-[220px]">
          <label class="input-label" :class="{ 'sr-only': flat }" :for="`${advancedFiltersId}-model`">{{ t('usage.model') }}</label>
          <Select :id="`${advancedFiltersId}-model`" v-model="filters.model" :options="modelOptions" :placeholder="t('admin.usage.allModels')" searchable @change="emitChange" />
        </div>

        <div>
          <label class="input-label" :class="{ 'sr-only': flat }" :for="`${advancedFiltersId}-group`">{{ t('admin.usage.group') }}</label>
          <Select :id="`${advancedFiltersId}-group`" v-model="filters.group_id" :options="groupOptions" :placeholder="t('admin.usage.allGroups')" searchable @change="emitChange" />
        </div>
      </div>

      <Teleport :to="toolbarTarget || 'body'" :disabled="!toolbarTarget">
        <div class="pearl-usage-filter-toolbar" :class="{ 'is-docked': Boolean(toolbarTarget) }">
          <button
            type="button"
            class="btn btn-secondary pearl-usage-more-filters"
            data-testid="usage-more-filters"
            :aria-expanded="showAdvancedFilters"
            :aria-controls="advancedFiltersId"
            @click="toggleAdvancedFilters"
          >
            <SlidersHorizontal :size="15" aria-hidden="true" />
            <span>{{ t('common.more') }} {{ t('common.filter') }}</span>
            <span v-if="activeAdvancedFilterCount" class="pearl-usage-filter-count">{{ activeAdvancedFilterCount }}</span>
            <ChevronDown :size="14" class="pearl-usage-filter-chevron" aria-hidden="true" />
          </button>

          <template v-if="showActions">
            <div class="pearl-usage-filter-commands">
              <button type="button" @click="$emit('refresh')" class="btn btn-secondary">{{ t('common.refresh') }}</button>
              <button type="button" @click="$emit('reset')" class="btn btn-secondary">{{ t('common.reset') }}</button>
              <slot name="after-reset" />
            </div>
            <div v-if="mode === 'usage'" class="pearl-usage-filter-commands pearl-usage-filter-exports">
              <button type="button" @click="$emit('cleanup')" class="btn btn-secondary pearl-usage-cleanup"><Trash2 :size="14" aria-hidden="true" />{{ t('admin.usage.cleanup.button') }}</button>
              <button type="button" @click="$emit('export')" :disabled="exporting" class="btn btn-primary">{{ t('usage.exportExcel') }}</button>
            </div>
          </template>
        </div>
      </Teleport>

      <div v-show="showAdvancedFilters" :id="advancedFiltersId" class="pearl-usage-filters-advanced" data-testid="usage-advanced-filters">
        <!-- Account Filter -->
        <div ref="accountSearchRef" class="usage-filter-dropdown relative w-full sm:w-auto sm:min-w-[220px]">
          <label class="input-label" :for="`${advancedFiltersId}-account`">{{ t('admin.usage.account') }}</label>
          <input
            :id="`${advancedFiltersId}-account`"
            v-model="accountKeyword"
            type="text"
            class="input pr-8"
            :placeholder="t('admin.usage.searchAccountPlaceholder')"
            @input="debounceAccountSearch"
            @focus="showAccountDropdown = true"
          />
          <button
            v-if="filters.account_id"
            type="button"
            @click="clearAccount"
            class="usage-filter-clear"
            aria-label="Clear account filter"
          >
            <X :size="14" />
          </button>
          <div
            v-if="showAccountDropdown && (accountResults.length > 0 || accountKeyword)"
            class="absolute z-50 mt-1 max-h-60 w-full overflow-auto rounded-lg border bg-white shadow-lg dark:bg-dark-800"
          >
            <button
              v-for="a in accountResults"
              :key="a.id"
              type="button"
              @click="selectAccount(a)"
              class="w-full px-4 py-2 text-left hover:bg-gray-100 dark:hover:bg-dark-700"
            >
              <span class="truncate">{{ a.name }}</span>
              <span class="ml-2 text-xs text-gray-400">#{{ a.id }}</span>
            </button>
          </div>
        </div>

        <!-- Request Type Filter (usage only) -->
        <div v-if="mode !== 'errors'" class="w-full sm:w-auto sm:min-w-[180px]">
          <label class="input-label">{{ t('usage.type') }}</label>
          <Select v-model="filters.request_type" :options="requestTypeOptions" @change="emitChange" />
        </div>

        <!-- Native compaction is independent of the transport request type. -->
        <div v-if="mode === 'usage' || mode === 'ranking'" class="w-full sm:w-auto sm:min-w-[180px]">
          <label class="input-label">{{ t('usage.compactionFilter') }}</label>
          <Select v-model="filters.native_compaction_v2" :options="compactionOptions" @change="emitChange" />
        </div>

        <!-- Billing Type Filter (usage only) -->
        <div v-if="mode !== 'errors'" class="w-full sm:w-auto sm:min-w-[200px]">
          <label class="input-label">{{ t('admin.usage.billingType') }}</label>
          <Select v-model="filters.billing_type" :options="billingTypeOptions" @change="emitChange" />
        </div>

        <!-- Billing Mode Filter (usage only；用户排行的 user-breakdown 接口不支持该维度) -->
        <div v-if="mode === 'usage'" class="w-full sm:w-auto sm:min-w-[200px]">
          <label class="input-label">{{ t('admin.usage.billingMode') }}</label>
          <Select v-model="filters.billing_mode" :options="billingModeOptions" @change="emitChange" />
        </div>

        <div v-if="mode === 'usage'" class="w-full sm:w-auto sm:min-w-[220px]">
          <label class="input-label">{{ t('admin.usage.upstreamModelAudit') }}</label>
          <Select v-model="filters.upstream_model_mismatch" :options="upstreamModelMismatchOptions" @change="emitChange" />
        </div>

        <!-- Error Phase Filter (errors only) -->
        <div v-if="mode === 'errors'" class="w-full sm:w-auto sm:min-w-[180px]">
          <label class="input-label">{{ t('admin.ops.errorLog.type') }}</label>
          <Select v-model="filters.error_phase" :options="errorPhaseOptions" @change="emitChange" />
        </div>

        <!-- Error Category Filter (errors only) -->
        <div v-if="mode === 'errors'" class="w-full sm:w-auto sm:min-w-[180px]">
          <label class="input-label">{{ t('usage.errors.category') }}</label>
          <Select v-model="filters.error_category" :options="errorCategoryOptions" @change="emitChange" />
        </div>

        <!-- Status Code Filter (errors only) -->
        <div v-if="mode === 'errors'" class="w-full sm:w-auto sm:min-w-[180px]">
          <label class="input-label">{{ t('admin.ops.errorLog.status') }}</label>
          <Select v-model="filters.status_code" :options="statusCodeOptions" @change="emitChange" />
        </div>

      </div>
  </div>
</template>

<script setup lang="ts">
import { ref, onMounted, onUnmounted, toRef, watch, computed, useId } from 'vue'
import { useI18n } from 'vue-i18n'
import { ChevronDown, SlidersHorizontal, Trash2, X } from '@lucide/vue'
import { adminAPI } from '@/api/admin'
import Select, { type SelectOption } from '@/components/common/Select.vue'
import { COMMON_ERROR_STATUS_CODES } from '@/utils/errorBadges'
import type { SimpleApiKey, SimpleUser } from '@/api/admin/usage'

type ModelValue = Record<string, any>

interface Props {
  modelValue: ModelValue
  exporting: boolean
  startDate: string
  endDate: string
  showActions?: boolean
  modelOptions?: string[]
  /**
   * errors 模式:隐藏用量专属字段/按钮,显示错误类型+状态码(错误请求 tab 用)
   * ranking 模式:同 usage 但隐藏计费模式筛选与清理/导出按钮(用户排行 tab 用)
   * cleanup 模式:只显示清理接口支持的筛选项(清理弹窗用)
   */
  mode?: 'usage' | 'errors' | 'ranking' | 'cleanup'
  /** 嵌入统一卡片内使用：去掉自身卡片外观 */
  flat?: boolean
  /** 可选：将操作按钮组停靠到卡片顶栏右侧，消除多余空带 */
  toolbarTarget?: HTMLElement | null
}

const props = withDefaults(defineProps<Props>(), {
  showActions: true,
  mode: 'usage',
  flat: false,
  toolbarTarget: null
})
const emit = defineEmits([
  'update:modelValue',
  'change',
  'refresh',
  'reset',
  'export',
  'cleanup'
])

const { t } = useI18n()
const filters = toRef(props, 'modelValue')

const userSearchRef = ref<HTMLElement | null>(null)
const apiKeySearchRef = ref<HTMLElement | null>(null)
const accountSearchRef = ref<HTMLElement | null>(null)

const userKeyword = ref('')
const userResults = ref<SimpleUser[]>([])
const showUserDropdown = ref(false)
let userSearchTimeout: ReturnType<typeof setTimeout> | null = null
let userSearchSequence = 0

const apiKeyKeyword = ref('')
const apiKeyResults = ref<SimpleApiKey[]>([])
const showApiKeyDropdown = ref(false)
let apiKeySearchTimeout: ReturnType<typeof setTimeout> | null = null

interface SimpleAccount {
  id: number
  name: string
}
const accountKeyword = ref('')
const accountResults = ref<SimpleAccount[]>([])
const showAccountDropdown = ref(false)
let accountSearchTimeout: ReturnType<typeof setTimeout> | null = null

const showAdvancedFilters = ref(false)
const advancedFiltersId = `usage-filters-${useId()}`
const advancedFilterKeys = computed(() => props.mode === 'errors'
  ? ['account_id', 'error_phase', 'error_category', 'status_code']
  : [
      'account_id', 'request_type', 'native_compaction_v2', 'billing_type',
      ...(props.mode === 'usage' ? ['billing_mode', 'upstream_model_mismatch'] : []),
    ])
const activeAdvancedFilterCount = computed(() => advancedFilterKeys.value.filter((key) => {
  const value = filters.value[key]
  return value !== undefined && value !== null && value !== ''
}).length)
const toggleAdvancedFilters = () => {
  showAdvancedFilters.value = !showAdvancedFilters.value
  if (!showAdvancedFilters.value) showAccountDropdown.value = false
}

const modelOptions = computed<SelectOption[]>(() => {
  const items = new Set<string>(props.modelOptions ?? [])
  if (typeof filters.value.model === 'string' && filters.value.model.trim()) {
    items.add(filters.value.model.trim())
  }
  return [
    { value: null, label: t('admin.usage.allModels') },
    ...Array.from(items).sort().map((m) => ({ value: m, label: m })),
  ]
})
const groupOptions = ref<SelectOption[]>([{ value: null, label: t('admin.usage.allGroups') }])

const requestTypeOptions = ref<SelectOption[]>([
  { value: null, label: t('admin.usage.allTypes') },
  { value: 'ws_v2', label: t('usage.ws') },
  { value: 'live', label: t('usage.live') },
  { value: 'stream', label: t('usage.stream') },
  { value: 'sync', label: t('usage.sync') },
  { value: 'cyber', label: t('usage.cyber') }
])

const compactionOptions = ref<SelectOption[]>([
  { value: null, label: t('usage.allCompactionTypes') },
  { value: true, label: t('usage.compactionOnly') }
])

const billingTypeOptions = ref<SelectOption[]>([
  { value: null, label: t('admin.usage.allBillingTypes') },
  { value: 0, label: t('admin.usage.billingTypeBalance') },
  { value: 1, label: t('admin.usage.billingTypeSubscription') }
])

// 错误类型对应后端 phase 参数(与错误表"类型"徽章同语义)
const errorPhaseOptions = computed<SelectOption[]>(() => [
  { value: null, label: t('admin.usage.allTypes') },
  { value: 'upstream', label: t('admin.ops.errorLog.typeUpstream') },
  { value: 'account_auth', label: t('admin.ops.errorLog.typeAccountAuth') },
  { value: 'request', label: t('admin.ops.errorLog.typeRequest') },
  { value: 'auth', label: t('admin.ops.errorLog.typeAuth') },
  { value: 'routing', label: t('admin.ops.errorLog.typeRouting') },
  { value: 'internal', label: t('admin.ops.errorLog.typeInternal') },
])

// 分类码同用户端 /usage 错误筛选;"other" 无法反查为过滤条件,刻意不列
const errorCategoryCodes = ['auth', 'rate_limit', 'quota', 'invalid_request', 'service_unavailable', 'upstream', 'internal', 'cyber']

const errorCategoryOptions = computed<SelectOption[]>(() => [
  { value: null, label: t('usage.errors.allCategories') },
  ...errorCategoryCodes.map((c) => ({ value: c, label: t('usage.errors.categories.' + c) })),
])

const statusCodeOptions = computed<SelectOption[]>(() => [
  { value: null, label: t('usage.errors.allStatuses') },
  ...COMMON_ERROR_STATUS_CODES.map((c) => ({ value: c, label: String(c) })),
])

const billingModeOptions = ref<SelectOption[]>([
  { value: null, label: t('admin.usage.allBillingModes') },
  { value: 'token', label: t('admin.usage.billingModeToken') },
  { value: 'per_request', label: t('admin.usage.billingModePerRequest') },
  { value: 'image', label: t('admin.usage.billingModeImage') },
  { value: 'video', label: t('admin.usage.billingModeVideo') }
])

const upstreamModelMismatchOptions = ref<SelectOption[]>([
  { value: null, label: t('admin.usage.allUpstreamModelAudit') },
  { value: true, label: t('admin.usage.upstreamModelMismatchOnly') },
  { value: false, label: t('admin.usage.upstreamModelMatchedOnly') }
])

const emitChange = () => emit('change')

const clearPendingUserSearch = () => {
  if (userSearchTimeout) {
    clearTimeout(userSearchTimeout)
    userSearchTimeout = null
  }
  userSearchSequence += 1
}

const debounceUserSearch = () => {
  clearPendingUserSearch()
  const query = userKeyword.value.trim()
  if (!query) {
    userResults.value = []
    return
  }

  const sequence = userSearchSequence
  userSearchTimeout = setTimeout(async () => {
    userSearchTimeout = null
    try {
      const results = await adminAPI.usage.searchUsers(query)
      if (sequence === userSearchSequence) {
        userResults.value = results.sort((a, b) => Number(a.deleted) - Number(b.deleted))
      }
    } catch {
      if (sequence === userSearchSequence) {
        userResults.value = []
      }
    }
  }, 300)
}

const debounceApiKeySearch = () => {
  if (apiKeySearchTimeout) clearTimeout(apiKeySearchTimeout)
  apiKeySearchTimeout = setTimeout(async () => {
    try {
      apiKeyResults.value = await adminAPI.usage.searchApiKeys(
        filters.value.user_id,
        apiKeyKeyword.value || ''
      )
    } catch {
      apiKeyResults.value = []
    }
  }, 300)
}

const selectUser = async (u: SimpleUser) => {
  clearPendingUserSearch()
  userKeyword.value = u.email
  showUserDropdown.value = false
  filters.value.user_id = u.id
  clearApiKey()

  // Auto-load API keys for this user
  try {
    apiKeyResults.value = await adminAPI.usage.searchApiKeys(u.id, '')
  } catch {
    apiKeyResults.value = []
  }

  emitChange()
}

const clearUser = () => {
  clearPendingUserSearch()
  userKeyword.value = ''
  userResults.value = []
  showUserDropdown.value = false
  filters.value.user_id = undefined
  clearApiKey()
  emitChange()
}

const selectApiKey = (k: SimpleApiKey) => {
  apiKeyKeyword.value = k.name || String(k.id)
  showApiKeyDropdown.value = false
  filters.value.api_key_id = k.id
  emitChange()
}

const clearApiKey = () => {
  apiKeyKeyword.value = ''
  apiKeyResults.value = []
  showApiKeyDropdown.value = false
  filters.value.api_key_id = undefined
}

const onClearApiKey = () => {
  clearApiKey()
  emitChange()
}

const debounceAccountSearch = () => {
  if (accountSearchTimeout) clearTimeout(accountSearchTimeout)
  accountSearchTimeout = setTimeout(async () => {
    if (!accountKeyword.value) {
      accountResults.value = []
      return
    }
    try {
      const res = await adminAPI.accounts.list(1, 20, { search: accountKeyword.value })
      accountResults.value = res.items.map((a) => ({ id: a.id, name: a.name }))
    } catch {
      accountResults.value = []
    }
  }, 300)
}

const selectAccount = (a: SimpleAccount) => {
  accountKeyword.value = a.name
  showAccountDropdown.value = false
  filters.value.account_id = a.id
  emitChange()
}

const clearAccount = () => {
  accountKeyword.value = ''
  accountResults.value = []
  showAccountDropdown.value = false
  filters.value.account_id = undefined
  emitChange()
}

const onApiKeyFocus = () => {
  showApiKeyDropdown.value = true
  // Trigger search if no results yet
  if (apiKeyResults.value.length === 0) {
    debounceApiKeySearch()
  }
}

const onDocumentClick = (e: MouseEvent) => {
  const target = e.target as Node | null
  if (!target) return

  const clickedInsideUser = userSearchRef.value?.contains(target) ?? false
  const clickedInsideApiKey = apiKeySearchRef.value?.contains(target) ?? false
  const clickedInsideAccount = accountSearchRef.value?.contains(target) ?? false

  if (!clickedInsideUser) showUserDropdown.value = false
  if (!clickedInsideApiKey) showApiKeyDropdown.value = false
  if (!clickedInsideAccount) showAccountDropdown.value = false
}

watch(
  () => props.startDate,
  (value) => {
    filters.value.start_date = value
  },
  { immediate: true }
)

watch(
  () => props.endDate,
  (value) => {
    filters.value.end_date = value
  },
  { immediate: true }
)

watch(
  () => filters.value.user_id,
  (userId) => {
    if (!userId) {
      clearPendingUserSearch()
      userKeyword.value = ''
      userResults.value = []
    }
  }
)

watch(
  () => filters.value.api_key_id,
  (apiKeyId) => {
    if (!apiKeyId) {
      apiKeyKeyword.value = ''
      apiKeyResults.value = []
    }
  }
)

watch(
  () => filters.value.account_id,
  (accountId) => {
    if (!accountId) {
      accountKeyword.value = ''
      accountResults.value = []
    }
  }
)

onMounted(async () => {
  document.addEventListener('click', onDocumentClick)
  try {
    const gs = await adminAPI.groups.list(1, 1000)
    groupOptions.value.push(...gs.items.map((g: any) => ({ value: g.id, label: g.name })))
  } catch {
    // Ignore filter option loading errors (page still usable)
  }
})

onUnmounted(() => {
  clearPendingUserSearch()
  document.removeEventListener('click', onDocumentClick)
})

// 供外部(如用户排行下钻)在程序化设置 user_id 后回显选中的用户邮箱
const setUserKeyword = (email: string) => {
  clearPendingUserSearch()
  userKeyword.value = email
  userResults.value = []
  showUserDropdown.value = false
}

const setAccountKeyword = (label: string) => {
  accountKeyword.value = label
  accountResults.value = []
  showAccountDropdown.value = false
  if (label) {
    showAdvancedFilters.value = true
  }
}

const getUserSearchRevision = () => userSearchSequence

defineExpose({ getUserSearchRevision, setUserKeyword, setAccountKeyword })
</script>

<style scoped>
.pearl-usage-filters{container:pearl-usage-filters/inline-size;min-width:0;padding:12px 20px}
.pearl-usage-filters.is-flat{padding:10px 20px}
.pearl-usage-filters-primary,.pearl-usage-filters-advanced{display:grid;gap:10px;align-items:end}
.pearl-usage-filters-primary{grid-template-columns:repeat(4,minmax(0,1fr))}
.pearl-usage-filters-primary>div,.pearl-usage-filters-advanced>div{width:auto;min-width:0;max-width:100%}
.pearl-usage-filters .input-label{margin-bottom:4px;font-size:11px;line-height:1.4;overflow-wrap:anywhere}
.pearl-usage-filters :deep(.input){min-width:0;max-width:100%;min-height:34px;padding:6px 30px 6px 10px;font-size:12px;line-height:18px}
.usage-filter-clear{position:absolute;right:4px;bottom:3px;display:grid;place-items:center;width:26px;height:26px;border-radius:8px;color:var(--muted)}
.usage-filter-clear:hover{background:var(--surface-soft);color:var(--text)}
.pearl-usage-filter-toolbar{display:flex;flex-wrap:wrap;align-items:center;justify-content:flex-start;gap:6px 8px;margin-top:10px}
.pearl-usage-filter-toolbar.is-docked{margin-top:0;justify-content:flex-end}
.pearl-usage-filter-commands{display:flex;flex-wrap:nowrap;align-items:center;gap:6px;min-width:0}
.pearl-usage-filter-toolbar :deep(.btn){min-height:32px;padding:5px 10px;font-size:12px;white-space:nowrap}
.pearl-usage-filter-commands:last-child{margin-inline-start:auto}
.pearl-usage-filter-toolbar.is-docked .pearl-usage-filter-commands:last-child{margin-inline-start:0}
.pearl-usage-filter-toolbar.is-docked .pearl-usage-filter-exports{padding-inline-start:8px;border-inline-start:1px solid var(--pearl-divider,var(--border))}
.pearl-usage-cleanup svg{color:var(--danger)}
.pearl-usage-more-filters{gap:6px}
.pearl-usage-filter-count{display:inline-grid;place-items:center;min-width:19px;height:19px;border-radius:5px;background:var(--surface-soft);color:var(--accent);font-size:11px;font-variant-numeric:tabular-nums}
.pearl-usage-filter-chevron{transition:transform 160ms ease}
.pearl-usage-more-filters[aria-expanded=true] .pearl-usage-filter-chevron{transform:rotate(180deg)}
.pearl-usage-filters-advanced{grid-template-columns:repeat(auto-fit,minmax(min(100%,160px),1fr));margin-top:10px;padding-top:10px;border-top:1px solid var(--pearl-divider,var(--border))}
@container pearl-usage-filters (max-width:760px){.pearl-usage-filters-primary{grid-template-columns:repeat(2,minmax(0,1fr))}}
@container pearl-usage-filters (max-width:400px){.pearl-usage-filters-primary{grid-template-columns:minmax(0,1fr)}.pearl-usage-filter-toolbar{gap:9px}.pearl-usage-filter-toolbar :deep(.btn){padding-inline:9px}.pearl-usage-filter-commands:last-child{margin-inline-start:0}.pearl-usage-filters-advanced{grid-template-columns:minmax(0,1fr)}}
@media(prefers-reduced-motion:reduce){.pearl-usage-filter-chevron{transition:none}}
</style>
