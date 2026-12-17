<template>
  <AppLayout>
    <PearlSupportSurface>
    <header v-if="!isHeaderDocked" class="pearl-service-heading"><div><p class="pearl-service-eyebrow">CONNECTED APPS</p><h1>{{ isZh ? 'MCP 接入' : 'MCP Access' }}</h1></div></header>
    <div class="pearl-mcp-grid">
      <section class="card pearl-mcp-connection p-5 sm:p-6" aria-labelledby="mcp-connection-title" :aria-busy="connectionLoading">
        <div class="flex items-start gap-3">
          <div class="pearl-mcp-icon rounded-xl p-3">
            <Icon name="mcp" size="lg" />
          </div>
          <div>
            <h2 id="mcp-connection-title" class="pearl-mcp-title text-lg font-semibold">{{ t('mcp.connectionTitle') }}</h2>
            <p class="pearl-mcp-muted mt-1 text-sm">{{ t('mcp.connectionDescription') }}</p>
          </div>
        </div>
        <div class="mt-5">
          <label for="mcp-endpoint" class="input-label">{{ t('mcp.endpoint') }}</label>
          <div class="flex flex-col gap-2 sm:flex-row">
            <input id="mcp-endpoint" :value="endpoint" :placeholder="connectionLoading ? t('mcp.connectionLoading') : ''" class="input min-w-0 flex-1 font-mono text-sm" readonly />
            <button data-testid="copy-endpoint" class="btn btn-secondary shrink-0" type="button" :disabled="!endpoint || connectionLoading" @click="copyToClipboard(endpoint)">{{ t('mcp.copyEndpoint') }}</button>
          </div>
          <div v-if="connectionError" class="mt-3 flex flex-wrap items-center gap-3">
            <p role="alert" class="text-sm text-red-600 dark:text-red-400">{{ connectionError }}</p>
            <button data-testid="retry-connection" class="btn btn-secondary btn-sm" type="button" :disabled="connectionLoading" @click="loadConnection">{{ t('common.refresh') }}</button>
          </div>
          <ol class="pearl-mcp-muted mt-5 list-decimal space-y-2 pl-5 text-sm">
            <li>{{ t('mcp.connectStep1') }}</li>
            <li>{{ t('mcp.connectStep2') }}</li>
            <li>{{ t('mcp.connectStep3') }}</li>
          </ol>
          <div class="pearl-mcp-snippet mt-5">
            <div class="flex flex-wrap items-center justify-between gap-2 mb-2.5">
              <div class="pearl-segment-switch" role="group" :aria-label="isZh ? '客户端配置片段' : 'Client configuration snippet'">
                <button type="button" :aria-pressed="snippetClient === 'claude'" @click="snippetClient = 'claude'">Claude Desktop</button>
                <button type="button" :aria-pressed="snippetClient === 'cursor'" @click="snippetClient = 'cursor'">Cursor</button>
                <button type="button" :aria-pressed="snippetClient === 'json'" @click="snippetClient = 'json'">{{ isZh ? '通用 JSON' : 'Generic JSON' }}</button>
              </div>
              <button type="button" class="btn btn-ghost btn-sm" :disabled="!endpoint || connectionLoading" @click="copySnippet">{{ snippetCopied ? (isZh ? '已复制' : 'Copied') : (isZh ? '复制配置' : 'Copy snippet') }}</button>
            </div>
            <pre class="pearl-mcp-code"><code>{{ snippetContent }}</code></pre>
          </div>
        </div>
        <p class="pearl-mcp-divider pearl-mcp-muted mt-5 pt-4 text-sm">{{ t('mcp.capabilities') }}</p>
      </section>

      <section class="card pearl-mcp-grants" aria-labelledby="mcp-grants-title">
        <div class="pearl-mcp-divider-bottom flex flex-wrap items-start justify-between gap-4 p-5 sm:p-6">
          <div class="max-w-xl">
            <h2 id="mcp-grants-title" class="pearl-mcp-title text-lg font-semibold">{{ t('mcp.grantsTitle') }}</h2>
            <p class="pearl-mcp-muted mt-1 text-sm">{{ t('mcp.grantsDescription') }}</p>
          </div>
          <button data-testid="refresh-grants" type="button" class="btn btn-secondary" :disabled="loading || revoking" @click="loadGrants">{{ t('common.refresh') }}</button>
        </div>
        <div class="p-5 sm:p-6" :aria-busy="loading">
          <p v-if="loadError" role="alert" class="text-sm text-red-600 dark:text-red-400">{{ loadError }}</p>
          <div v-else-if="loading" role="status" class="space-y-3 py-2" :aria-label="t('mcp.loading')">
            <div v-for="idx in 3" :key="idx" class="pearl-shell-card" style="padding: 16px;">
              <span class="pearl-num-shimmer" :class="{ 'is-visible': showGrantsShimmer }" style="width: 42%; height: 18px;" aria-hidden="true" />
              <span class="pearl-num-shimmer" :class="{ 'is-visible': showGrantsShimmer }" style="width: 78%; height: 13px;" aria-hidden="true" />
            </div>
          </div>
          <p v-else-if="grants.length === 0" class="pearl-mcp-empty rounded-xl px-4 py-10 text-center text-sm">{{ t('mcp.empty') }}</p>
          <ul v-else class="pearl-stagger">
            <li v-for="grant in grants" :key="grant.id" class="flex items-start justify-between gap-4 py-5 first:pt-0 last:pb-0" :data-grant-id="grant.id">
              <div class="min-w-0 space-y-2">
                <div class="flex flex-wrap items-center gap-2">
                  <span class="pearl-mcp-title break-all font-medium">{{ grant.client_name }}</span>
                  <span class="pearl-mcp-badge">{{ grant.scope === 'admin' ? t('mcp.adminScope') : t('mcp.userScope') }}</span>
                  <span class="pearl-mcp-badge is-accent">{{ grant.read_only ? t('mcp.readOnly') : t('mcp.readWrite') }}</span>
                  <span class="text-xs" :class="isActive(grant) ? 'text-emerald-600 dark:text-emerald-400' : 'pearl-mcp-muted'">{{ grantStatus(grant) }}</span>
                </div>
                <p class="pearl-mcp-muted truncate font-mono text-xs" :title="grant.client_id">{{ grant.client_id }}</p>
                <div class="pearl-mcp-muted flex flex-wrap gap-x-4 gap-y-1 text-xs">
                  <span>{{ t('mcp.createdAt', { date: formatDate(grant.created_at) }) }}</span>
                  <span>{{ t('mcp.expiresAt', { date: formatDate(grant.expires_at) }) }}</span>
                  <span>{{ grant.last_used_at ? t('mcp.lastUsedAt', { date: formatDate(grant.last_used_at) }) : t('mcp.neverUsed') }}</span>
                </div>
              </div>
              <button v-if="!grant.revoked_at" type="button" class="btn btn-ghost btn-sm shrink-0 text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/20" :aria-label="`${t('mcp.revoke')} ${grant.client_name}`" @click="revokeTarget = grant">{{ t('mcp.revoke') }}</button>
            </li>
          </ul>
        </div>
      </section>
    </div>

    <BaseDialog :show="!!revokeTarget" :title="t('mcp.revokeTitle')" width="narrow" :close-on-escape="!revoking" :show-close-button="!revoking" @close="closeRevoke">
      <p class="text-sm text-gray-600 dark:text-gray-300">{{ t('mcp.revokeConfirm', { name: revokeTarget?.client_name || '' }) }}</p>
      <p v-if="revokeError" role="alert" class="mt-3 text-sm text-red-600 dark:text-red-400">{{ revokeError }}</p>
      <template #footer>
        <div class="flex justify-end gap-3">
          <button type="button" class="btn btn-secondary" :disabled="revoking" @click="closeRevoke">{{ t('common.cancel') }}</button>
          <button data-testid="confirm-revoke" type="button" class="btn btn-danger" :disabled="revoking || loading" @click="revokeGrant">{{ revoking ? t('common.processing') : t('mcp.revoke') }}</button>
        </div>
      </template>
    </BaseDialog>
      </PearlSupportSurface>
  </AppLayout>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useWorkspaceHeaderSlot } from '@/ui/pearl/workspaceHeader'
import { mcpAPI, type MCPGrant } from '@/api/mcp'
import BaseDialog from '@/components/common/BaseDialog.vue'
import { Icon } from '@/components/icons'
import AppLayout from '@/components/layout/AppLayout.vue'
import PearlSupportSurface from '@/ui/pearl/components/overview/PearlSupportSurface.vue'
import { useClipboard } from '@/composables/useClipboard'
import { useDelayedLoading } from '@/composables/useDelayedLoading'
import { useAppStore } from '@/stores/app'
import { formatDate } from '@/utils/format'

const { t, locale } = useI18n()
const isZh = computed(() => !locale?.value || String(locale.value).startsWith('zh'))
const { isDocked: isHeaderDocked } = useWorkspaceHeaderSlot(() => ({
  enabled: true,
  title: isZh.value ? 'MCP 接入' : 'MCP Access',
  hasActions: false,
}))
const appStore = useAppStore()
const { copyToClipboard } = useClipboard()
const endpoint = ref('')
const connectionLoading = ref(false)
const connectionError = ref('')
const grants = ref<MCPGrant[]>([])
const loading = ref(false)
const showGrantsShimmer = useDelayedLoading(loading, 220)
const loadError = ref('')
const revokeTarget = ref<MCPGrant | null>(null)
const revoking = ref(false)
const revokeError = ref('')
const snippetClient = ref<'claude' | 'cursor' | 'json'>('claude')
const snippetCopied = ref(false)
const snippetContent = computed(() => {
  const url = endpoint.value || 'https://api.example.com/mcp'
  if (snippetClient.value === 'cursor') {
    return JSON.stringify({ mcpServers: { sub2api: { url } } }, null, 2)
  }
  if (snippetClient.value === 'claude') {
    return JSON.stringify({ mcpServers: { sub2api: { command: 'npx', args: ['-y', 'mcp-remote', url] } } }, null, 2)
  }
  return JSON.stringify({ endpoint: url, transport: 'streamable-http' }, null, 2)
})
async function copySnippet() {
  if (!endpoint.value) return
  if (await copyToClipboard(snippetContent.value)) {
    snippetCopied.value = true
    window.setTimeout(() => { snippetCopied.value = false }, 2000)
  }
}
let unmounted = false

function errorMessage(error: unknown, fallback: string): string {
  const message = (error as { message?: unknown } | null)?.message
  return typeof message === 'string' && message ? message : fallback
}

async function loadConnection(): Promise<void> {
  if (connectionLoading.value) return
  connectionLoading.value = true
  connectionError.value = ''
  endpoint.value = ''
  try {
    const result = await mcpAPI.getConnectionConfig()
    if (!unmounted) endpoint.value = result.resource
  } catch (error) {
    if (!unmounted) connectionError.value = errorMessage(error, t('mcp.connectionLoadFailed'))
  } finally {
    connectionLoading.value = false
  }
}

function isActive(grant: MCPGrant): boolean {
  return !grant.revoked_at && !grant.invalidated && new Date(grant.expires_at).getTime() > Date.now()
}

function grantStatus(grant: MCPGrant): string {
  if (grant.revoked_at) return t('mcp.revoked')
  if (grant.invalidated) return t('mcp.invalidated')
  return isActive(grant) ? t('mcp.active') : t('mcp.expired')
}

async function loadGrants(): Promise<void> {
  if (loading.value || revoking.value) return
  loading.value = true
  loadError.value = ''
  try {
    const result = await mcpAPI.listGrants()
    if (!unmounted) grants.value = result
  } catch (error) {
    if (!unmounted) loadError.value = errorMessage(error, t('mcp.loadFailed'))
  } finally {
    loading.value = false
  }
}

function closeRevoke(): void {
  if (revoking.value) return
  revokeTarget.value = null
  revokeError.value = ''
}

async function revokeGrant(): Promise<void> {
  if (!revokeTarget.value || revoking.value || loading.value) return
  revoking.value = true
  revokeError.value = ''
  const id = revokeTarget.value.id
  try {
    await mcpAPI.revokeGrant(id)
    if (unmounted) return
    grants.value = grants.value.map(grant => grant.id === id ? { ...grant, revoked_at: new Date().toISOString() } : grant)
    revokeTarget.value = null
    appStore.showSuccess(t('mcp.revokeSuccess'))
  } catch (error) {
    if (!unmounted) revokeError.value = errorMessage(error, t('mcp.revokeFailed'))
  } finally {
    revoking.value = false
  }
}

onMounted(() => {
  void loadConnection()
  void loadGrants()
})
onBeforeUnmount(() => { unmounted = true })
</script>

<style scoped>
.pearl-mcp-grid{display:grid;grid-template-columns:minmax(0,.9fr) minmax(0,1.3fr);gap:20px;align-items:start;animation:pearl-surface-fade-in 320ms cubic-bezier(.22,1,.36,1) both}.pearl-mcp-grid>section{min-width:0;border-color:var(--border);background:var(--surface)}.pearl-mcp-connection{background:var(--featured-surface)!important}.pearl-mcp-icon{background:var(--accent-soft);color:var(--accent);border:1px solid color-mix(in srgb,var(--accent) 20%,var(--border))}.pearl-mcp-title{color:var(--text)}.pearl-mcp-muted{color:var(--muted)}.pearl-mcp-divider{border-top:1px solid var(--border)}.pearl-mcp-divider-bottom{border-bottom:1px solid var(--border)}.pearl-mcp-badge{border-radius:6px;padding:2px 8px;font-size:11px;background:var(--surface);border:1px solid var(--border);color:var(--muted)}.pearl-mcp-badge.is-accent{background:var(--accent-soft);border-color:color-mix(in srgb,var(--accent) 28%,var(--border));color:var(--accent)}.pearl-mcp-empty{border:1px dashed var(--border);color:var(--muted)}.pearl-mcp-snippet{padding:14px;border:1px solid var(--border);border-radius:10px;background:var(--surface)}.pearl-mcp-code{margin:0;padding:12px;border-radius:8px;border:1px solid var(--border);background:var(--surface-soft);color:var(--text);font-size:11px;line-height:1.75;overflow-x:auto}.pearl-mcp-grid h2{font-size:16px;font-weight:600;letter-spacing:-.025em}.pearl-mcp-grid p,.pearl-mcp-grid ol{font-size:12px;line-height:1.8}.pearl-mcp-grants ul{display:grid;gap:14px}.pearl-mcp-grants li{border:1px solid var(--border);border-radius:11px;padding:16px!important;background:var(--surface-soft);transition:border-color 260ms ease}.pearl-mcp-grants li:hover{border-color:color-mix(in srgb,var(--accent) 32%,var(--border))}.pearl-mcp-grants li>div{min-width:0}.pearl-mcp-grants li>button{flex:none}@media(max-width:1050px){.pearl-mcp-grid{grid-template-columns:1fr}}@media(max-width:560px){.pearl-mcp-grants li{flex-direction:column}.pearl-mcp-grants li>button{align-self:flex-end}}
</style>
