<template>
  <div class="card">
    <div class="flex flex-col gap-3 border-b border-gray-100 px-6 py-4 dark:border-dark-700 sm:flex-row sm:items-center sm:justify-between">
      <div>
        <h2 class="text-lg font-medium text-gray-900 dark:text-white">
          {{ isZh ? '个人 / 外置门户接口密钥 (uak_)' : 'Personal / Portal API Keys (uak_)' }}
        </h2>
        <p class="mt-1 text-sm text-gray-500 dark:text-gray-400">
          {{ isZh
            ? '用于对接您自己的外置 Portal、代理展示站或自动化查账脚本；按最小权限勾选作用域，且不可修改密码/2FA/提现。'
            : 'For external portals, partner storefronts, or scripts. Scoped to least privilege; cannot mutate password, 2FA, or withdrawals.'
          }}
        </p>
      </div>
      <button type="button" class="btn btn-primary btn-sm shrink-0" @click="showCreate = !showCreate">
        {{ showCreate ? (isZh ? '收起表单' : 'Close') : (isZh ? '新建个人密钥' : 'New Personal Key') }}
      </button>
    </div>

    <div class="px-6 py-5 space-y-5">
      <!-- 刚创建的明文密钥一次性展示区 -->
      <div v-if="createdPlaintext" class="rounded-xl border border-amber-300 bg-amber-50 p-4 dark:border-amber-700 dark:bg-amber-900/20">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <p class="text-sm font-medium text-amber-900 dark:text-amber-200">
            {{ isZh ? '请立即复制并妥善保存此密钥（仅展示一次，刷新后不可再查看完整明文）' : 'Copy and store this secret now (shown once only)' }}
          </p>
          <button type="button" class="btn btn-secondary btn-xs" @click="createdPlaintext = ''">
            {{ isZh ? '我已保存' : 'Dismiss' }}
          </button>
        </div>
        <div class="mt-2 flex items-center gap-2">
          <code class="flex-1 overflow-x-auto rounded bg-white px-3 py-2 font-mono text-xs text-gray-900 dark:bg-dark-900 dark:text-gray-100">{{ createdPlaintext }}</code>
          <button type="button" class="btn btn-primary btn-sm shrink-0" @click="copyCreated">
            {{ copiedCreated ? (isZh ? '已复制' : 'Copied') : (isZh ? '复制密钥' : 'Copy') }}
          </button>
        </div>
      </div>

      <!-- 新建表单 -->
      <form v-if="showCreate" class="space-y-4 rounded-xl border border-gray-200 bg-gray-50/70 p-4 dark:border-dark-600 dark:bg-dark-800/40" @submit.prevent="handleCreate">
        <div class="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label class="input-label">{{ isZh ? '密钥名称 *' : 'Key Name *' }}</label>
            <input v-model="createForm.name" type="text" required maxlength="80" class="input" :placeholder="isZh ? '例如：我的独立发卡门户' : 'e.g. Partner Portal'" />
          </div>
          <div>
            <label class="input-label">{{ isZh ? '备注（可选）' : 'Description (optional)' }}</label>
            <input v-model="createForm.description" type="text" maxlength="256" class="input" :placeholder="isZh ? '用途说明' : 'Optional notes'" />
          </div>
        </div>

        <div>
          <label class="input-label">{{ isZh ? '授予权限范围（至少选 1 项）' : 'Allowed Scopes (at least 1)' }}</label>
          <div class="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <label v-for="scope in scopeOptions" :key="scope" class="flex items-center gap-2 rounded-lg border border-gray-200 bg-white px-3 py-2 text-xs dark:border-dark-600 dark:bg-dark-800 cursor-pointer">
              <input v-model="createForm.scopes" type="checkbox" :value="scope" class="rounded border-gray-300 text-primary-600" />
              <span class="font-medium text-gray-800 dark:text-gray-200">{{ scopeLabel(scope) }}</span>
            </label>
          </div>
        </div>

        <div>
          <label class="input-label">{{ isZh ? 'IP / CIDR 白名单（可选，留空表示不限制）' : 'Allowed IPs / CIDRs (optional)' }}</label>
          <input v-model="createForm.allowedIPsText" type="text" class="input font-mono text-xs" :placeholder="isZh ? '多个用逗号分隔，如：203.0.113.10, 198.51.100.0/24' : 'Comma separated, e.g. 203.0.113.10, 198.51.100.0/24'" />
        </div>

        <div class="rounded-lg border border-gray-200 bg-white/80 p-3 dark:border-dark-600 dark:bg-dark-900/40">
          <div class="mb-2 flex items-center gap-2 text-xs font-medium text-gray-800 dark:text-gray-200">
            <span class="inline-block h-2 w-2 rounded-full bg-primary-600"></span>
            <span>{{ isZh ? '身份验证：登录密码 *' : 'Identity Verification: Login Password *' }}</span>
          </div>
          <input
            v-model="createForm.password"
            type="password"
            required
            autocomplete="current-password"
            class="input"
            :placeholder="isZh ? '请输入当前账号登录密码以确认创建' : 'Enter your login password to confirm'"
          />
          <p class="mt-1.5 text-[11px] text-gray-500 dark:text-gray-400">
            {{ isZh ? '密码只用于本次身份校验，不会保存在服务端。' : 'Used only for this verification and never stored.' }}
          </p>
        </div>

        <p v-if="formError" class="text-xs text-red-600 dark:text-red-400">{{ formError }}</p>

        <div class="flex justify-end gap-2">
          <button type="button" class="btn btn-secondary btn-sm" @click="showCreate = false">{{ isZh ? '取消' : 'Cancel' }}</button>
          <button type="submit" class="btn btn-primary btn-sm" :disabled="submitting || !createForm.name.trim() || createForm.scopes.length === 0 || !createForm.password">
            {{ submitting ? (isZh ? '验证并创建中...' : 'Verifying & Creating...') : (isZh ? '验证并创建' : 'Verify & Create') }}
          </button>
        </div>
      </form>

      <!-- 列表 -->
      <div v-if="loading" class="py-4 text-center text-sm text-gray-500 dark:text-gray-400">
        {{ isZh ? '加载中...' : 'Loading...' }}
      </div>
      <div v-else-if="loadError" class="flex items-center justify-between rounded-lg bg-red-50 px-4 py-3 text-xs text-red-600 dark:bg-red-900/20 dark:text-red-400">
        <span>{{ loadError }}</span>
        <button type="button" class="underline" @click="load">{{ isZh ? '重试' : 'Retry' }}</button>
      </div>
      <div v-else-if="items.length === 0" class="py-4 text-center text-sm text-gray-500 dark:text-gray-400">
        {{ isZh ? '暂未创建个人接口密钥。若您无需对接外置门户或自动化脚本，可忽略此项。' : 'No personal API keys created yet.' }}
      </div>
      <div v-else class="space-y-3">
        <div v-for="item in items" :key="item.id" class="flex flex-col gap-3 rounded-xl border border-gray-200 p-4 dark:border-dark-600 sm:flex-row sm:items-center sm:justify-between">
          <div class="min-w-0 space-y-1">
            <div class="flex flex-wrap items-center gap-2">
              <span class="font-medium text-gray-900 dark:text-white">{{ item.name }}</span>
              <code class="rounded bg-gray-100 px-2 py-0.5 font-mono text-xs text-gray-600 dark:bg-dark-700 dark:text-gray-300">{{ item.key_prefix }}</code>
              <span class="badge" :class="item.enabled ? 'badge-success' : 'badge-gray'">
                {{ item.enabled ? (isZh ? '已启用' : 'Active') : (isZh ? '已停用' : 'Disabled') }}
              </span>
            </div>
            <p v-if="item.description" class="text-xs text-gray-500 dark:text-gray-400">{{ item.description }}</p>
            <div class="flex flex-wrap items-center gap-1.5 pt-1">
              <span v-for="sc in item.scopes" :key="sc" class="rounded bg-primary-50 px-2 py-0.5 text-[11px] text-primary-700 dark:bg-primary-900/30 dark:text-primary-300">
                {{ scopeLabel(sc) }}
              </span>
              <span v-if="item.allowed_ips?.length" class="text-[11px] text-gray-500 dark:text-gray-400">
                · IP: {{ item.allowed_ips.join(', ') }}
              </span>
              <span v-if="item.last_used_ip" class="text-[11px] text-gray-400">
                · {{ isZh ? '最近 IP' : 'Last IP' }}: {{ item.last_used_ip }}
              </span>
            </div>
          </div>

          <div class="flex shrink-0 items-center gap-2">
            <button type="button" class="btn btn-secondary btn-xs" :disabled="busyId === item.id" @click="toggleEnabled(item)">
              {{ item.enabled ? (isZh ? '停用' : 'Disable') : (isZh ? '启用' : 'Enable') }}
            </button>
            <button type="button" class="btn btn-secondary btn-xs text-red-600 dark:text-red-400" :disabled="busyId === item.id" @click="handleRevoke(item)">
              {{ isZh ? '吊销' : 'Revoke' }}
            </button>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { personalKeysAPI, type UserPersonalAPIKey } from '@/api/personalKeys'
import { useClipboard } from '@/composables/useClipboard'
import { extractApiErrorMessage } from '@/utils/apiError'

const DEFAULT_SCOPES = [
  'profile:read',
  'keys:read',
  'keys:write',
  'usage:read',
  'redeem:write',
  'groups:read',
  'subscriptions:read',
  'announcements:read'
]

const SCOPE_LABELS_ZH: Record<string, string> = {
  'profile:read': '个人资料只读',
  'keys:read': 'API Key 只读',
  'keys:write': 'API Key 管理',
  'usage:read': '用量账单只读',
  'redeem:write': '卡密兑换',
  'groups:read': '分组渠道只读',
  'subscriptions:read': '订阅状态只读',
  'announcements:read': '公告通知读取'
}

const { locale } = useI18n()
const isZh = computed(() => !locale?.value || String(locale.value).startsWith('zh'))
const { copyToClipboard } = useClipboard()

const loading = ref(false)
const loadError = ref('')
const items = ref<UserPersonalAPIKey[]>([])
const allowedScopes = ref<string[]>([])
const showCreate = ref(false)
const submitting = ref(false)
const formError = ref('')
const busyId = ref('')
const createdPlaintext = ref('')
const copiedCreated = ref(false)

const createForm = reactive({
  name: '',
  description: '',
  scopes: ['profile:read', 'usage:read'] as string[],
  allowedIPsText: '',
  password: ''
})

const scopeOptions = computed(() => (allowedScopes.value.length > 0 ? allowedScopes.value : DEFAULT_SCOPES))

function scopeLabel(scope: string): string {
  if (!isZh.value) return scope
  return SCOPE_LABELS_ZH[scope] || scope
}

async function load() {
  loading.value = true
  loadError.value = ''
  try {
    const res = await personalKeysAPI.list()
    items.value = res.items || []
    allowedScopes.value = res.allowed_scopes || []
  } catch (err) {
    loadError.value = extractApiErrorMessage(err, isZh.value ? '加载个人密钥失败' : 'Failed to load personal keys')
  } finally {
    loading.value = false
  }
}

async function handleCreate() {
  if (submitting.value || !createForm.name.trim() || createForm.scopes.length === 0 || !createForm.password) return
  submitting.value = true
  formError.value = ''
  try {
    const allowedIPs = createForm.allowedIPsText
      .split(/[\s,]+/)
      .map(s => s.trim())
      .filter(Boolean)
    const res = await personalKeysAPI.create({
      name: createForm.name.trim(),
      description: createForm.description.trim() || undefined,
      scopes: [...createForm.scopes],
      allowed_ips: allowedIPs.length > 0 ? allowedIPs : undefined,
      password: createForm.password
    })
    createdPlaintext.value = res.plaintext_key
    copiedCreated.value = false
    items.value = [res.key, ...items.value]
    createForm.name = ''
    createForm.description = ''
    createForm.allowedIPsText = ''
    createForm.password = ''
    showCreate.value = false
  } catch (err) {
    formError.value = extractApiErrorMessage(err, isZh.value ? '创建个人密钥失败' : 'Failed to create personal key')
  } finally {
    submitting.value = false
  }
}

async function copyCreated() {
  if (!createdPlaintext.value) return
  const ok = await copyToClipboard(createdPlaintext.value)
  if (ok) copiedCreated.value = true
}

async function toggleEnabled(item: UserPersonalAPIKey) {
  busyId.value = item.id
  try {
    const updated = await personalKeysAPI.update(item.id, { enabled: !item.enabled })
    items.value = items.value.map(it => (it.id === item.id ? updated : it))
  } catch (err) {
    loadError.value = extractApiErrorMessage(err, isZh.value ? '更新失败' : 'Update failed')
  } finally {
    busyId.value = ''
  }
}

async function handleRevoke(item: UserPersonalAPIKey) {
  busyId.value = item.id
  try {
    await personalKeysAPI.revoke(item.id)
    items.value = items.value.filter(it => it.id !== item.id)
  } catch (err) {
    loadError.value = extractApiErrorMessage(err, isZh.value ? '吊销失败' : 'Revoke failed')
  } finally {
    busyId.value = ''
  }
}

onMounted(() => {
  void load()
})
</script>
