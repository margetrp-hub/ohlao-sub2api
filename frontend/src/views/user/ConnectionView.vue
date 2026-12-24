<template>
  <AppLayout>
    <div class="connection-studio" data-composition="pearl">
      <header v-show="!isHeaderDocked" class="connection-heading">
        <div v-if="!isHeaderDocked"><p class="connection-eyebrow">{{ t('connection.eyebrow') }}</p><h1>{{ t('connection.title') }}</h1></div>
        <Teleport :to="headerActionsTarget || 'body'" :disabled="!isHeaderDocked">
          <div class="connection-header-actions">
            <RouterLink to="/model-plaza" class="connection-link"><Icon name="arrowLeft" size="sm" />{{ t('connection.back') }}</RouterLink>
            <RouterLink to="/dashboard" class="connection-link">{{ t('connection.finish') }}<Icon name="arrowRight" size="sm" /></RouterLink>
          </div>
        </Teleport>
      </header>
      <div v-if="loading" role="status" class="pearl-breath-loader" :class="{ 'is-visible': showBreathLoader }" :aria-label="t('connection.loading')">
        <div class="pearl-breath-rings" aria-hidden="true"><span class="pearl-breath-dot" /></div>
        <span>{{ t('connection.loading') }}</span>
      </div>
      <div v-else-if="loadError" role="alert" class="connection-notice"><p>{{ t('connection.loadFailed') }}</p><button class="btn btn-secondary" @click="load">{{ t('connection.retry') }}</button> <RouterLink to="/keys" class="connection-link">{{ t('connection.keys') }}</RouterLink></div>
      <div v-else class="connection-layout">
        <aside class="connection-route" :aria-label="t('connection.routeLabel')">
          <div class="connection-probe" :data-state="probePhase" role="status"><span aria-hidden="true" />{{ probeLabel }}</div>
          <p class="connection-eyebrow">{{ t('connection.meter') }}</p>
          <ol>
            <li :data-current="!offer"><span>01</span><div><strong>{{ t('connection.select') }}</strong><p>{{ modelName || t('connection.waiting') }}</p></div></li>
            <li :data-current="!!offer && !selectedKey"><span>02</span><div><strong>{{ t('connection.credential') }}</strong><p>{{ selectedKey?.name || t('connection.waiting') }}</p></div></li>
            <li :data-current="!!selectedKey"><span>03</span><div><strong>{{ t('connection.configure') }}</strong><p>{{ catalog ? t(catalog.listed ? 'connection.listed' : 'connection.unlisted') : t('connection.unchecked') }}</p></div></li>
          </ol>
          <div class="connection-route-address"><span>{{ t('connection.endpoint') }}</span><code>{{ base || '—' }}</code></div>
          <RouterLink to="/keys" class="connection-link">{{ t('connection.keys') }}<Icon name="arrowRight" size="sm" /></RouterLink>
        </aside>
        <div class="connection-work" :class="{ 'connection-has-offer': !!offer }">
          <section class="connection-section connection-select">
            <h2><span>01</span>{{ t('connection.select') }}</h2>
            <p v-if="missingSelection" class="connection-notice" role="status">{{ t('connection.selectionMissing') }}</p>
            <p v-if="!cards.length">{{ t('connection.noModels') }}</p>
            <div v-else class="connection-fields">
              <label>{{ t('connection.model') }}<select v-model="modelName" :disabled="creating" data-test="connect-model"><option value="" disabled>{{ t('connection.chooseModel') }}</option><option v-for="card in cards" :key="card.name" :value="card.name">{{ card.name }}</option></select></label>
              <label>{{ t('connection.group') }}<select v-model="groupId" :disabled="!selectedCard || creating" data-test="connect-group"><option :value="0" disabled>{{ t('connection.chooseGroup') }}</option><option v-for="item in groupOffers" :key="item.group.id" :value="item.group.id">{{ item.group.name }} · {{ item.rate }}×</option></select></label>
            </div>
            <div v-if="offer" class="connection-offer">
              <div><strong>{{ offer.group.name }}</strong><b>{{ offer.rate }}×</b></div><p>{{ t('connection.groupNote') }}</p>
              <RouterLink to="/model-plaza" class="connection-link">{{ t('connection.details') }}<Icon name="arrowRight" size="xs" /></RouterLink>
            </div>
          </section>
          <section v-if="offer" class="connection-section connection-credential">
            <h2><span>02</span>{{ t('connection.credential') }}</h2>
            <div v-if="!canCreate" class="connection-notice"><p>{{ t('connection.noAccess') }}</p><RouterLink to="/purchase" class="connection-link">{{ t('connection.purchase') }}</RouterLink></div>
            <label class="connection-key-label">{{ t('connection.existing') }}
              <select v-model="keyId" :disabled="keysLoading || creating" data-test="connect-key"><option :value="0">{{ t('connection.chooseKey') }}</option><option v-for="key in eligibleKeys" :key="key.id" :value="key.id">{{ key.name }} · …{{ key.key.slice(-4) }}</option></select>
            </label>
            <p v-if="keysLoading" role="status">{{ t('common.loading') }}</p>
            <div v-else-if="keysError" class="connection-notice" role="alert"><p>{{ t('connection.keyLoadFailed') }}</p><button class="connection-link" @click="loadKeys(false)">{{ t('connection.retry') }}</button></div>
            <p v-else-if="!eligibleKeys.length" class="connection-muted">{{ t('connection.noKeys') }}</p>
            <p class="connection-caption">{{ t('connection.keyNote') }}</p>
            <button v-if="keyPage < keyPages" class="connection-link" :disabled="keysLoading" @click="loadKeys(true)">{{ t('connection.moreKeys') }}</button>
            <details v-if="canCreate" class="connection-create" :open="createExpanded" @toggle="createExpanded = ($event.target as HTMLDetailsElement).open">
              <summary><span class="connection-create-label"><Icon name="plus" size="sm" />{{ t('connection.create') }}</span><Icon name="chevronDown" size="xs" class="connection-create-chevron" /></summary>
              <form @submit.prevent="createKey">
                <label>{{ t('connection.name') }}<input v-model="keyName" required maxlength="100" :placeholder="t('connection.namePlaceholder')" :disabled="creating" /></label>
                <p class="connection-caption">{{ t('connection.createNote') }}</p>
                <p v-if="createError" role="alert">{{ t('connection.createFailed') }}</p>
                <button class="btn btn-primary" type="submit" :disabled="creating || keysLoading || !keyName.trim()" :aria-busy="creating || undefined">{{ t(creating ? 'connection.creating' : 'connection.createAction') }}</button>
              </form>
            </details>
          </section>
          <section v-if="offer" class="connection-section connection-config connection-configure">
            <div class="connection-config-head">
              <h2><span>03</span>{{ t('connection.configure') }}</h2>
              <button type="button" class="btn btn-secondary connection-agent-btn" @click="copyAgentPrompt">
                <Icon name="sparkles" size="xs" />
                <span>{{ copiedAgentPrompt ? (isZh ? '已复制 Agent 接入指令' : 'Agent Prompt Copied') : (isZh ? '复制 Agent 一键接入指令' : 'Copy Agent Prompt') }}</span>
              </button>
            </div>
            <p v-if="!base" role="alert" class="connection-notice">{{ t('connection.invalidEndpoint') }}</p>
            <template v-else>
              <div v-if="!selectedKey" class="connection-preview-banner" role="status">
                <span>{{ isZh ? '模板使用 YOUR_API_KEY，选好密钥后可复制和测试。' : 'Preview uses YOUR_API_KEY. Select a key to copy credentials and test.' }}</span>
              </div>
              <fieldset class="connection-methods"><legend>{{ t('connection.client') }}</legend><div class="connection-methods-pill"><label v-for="method in clients" :key="method"><input v-model="client" type="radio" name="connection-client" :value="method" />{{ method === 'codex' ? 'Codex' : method === 'claude' ? 'Claude Code' : t('connection.api') }}</label></div></fieldset>
              <p class="connection-caption">{{ t(client === 'api' ? 'connection.apiNote' : 'connection.configNote') }}</p>
              <article v-for="(file, index) in previewFiles" :key="file.path" class="connection-file">
                <header><code>{{ file.path }}</code><button @click="copyFile(index)">{{ t(copiedFile === index ? 'connection.copied' : (selectedKey && file.secret ? 'connection.copySecret' : 'connection.copy')) }}<Icon name="clipboard" size="xs" /></button></header>
                <pre><code>{{ file.content }}</code></pre>
              </article>
              <template v-if="selectedKey">
                <button class="connection-link" @click="showClientGuide = true">{{ t('connection.otherClients') }}<Icon name="arrowRight" size="xs" /></button>
                <div class="connection-terminal-quick">
                  <p class="connection-caption">
                    {{ isZh ? '复制的命令包含真实密钥，请勿分享。' : 'Copied commands include your key. Keep them private.' }}
                  </p>
                  <div class="connection-terminal-actions">
                    <button type="button" class="btn btn-secondary" @click="copyTerminalCommand('powershell')">
                      {{ copiedCmd === 'powershell' ? (isZh ? '已复制 Windows PowerShell 命令' : 'Copied PowerShell') : (isZh ? '复制 Windows PowerShell 一键配置' : 'Copy PowerShell Setup') }}
                    </button>
                    <button type="button" class="btn btn-secondary" @click="copyTerminalCommand('bash')">
                      {{ copiedCmd === 'bash' ? (isZh ? '已复制 macOS/Linux 一键配置' : 'Copied Bash') : (isZh ? '复制 macOS / Linux 一键配置' : 'Copy Bash Setup') }}
                    </button>
                  </div>
                </div>
                <div class="connection-check">
                  <div class="connection-check-actions">
                    <button class="btn btn-primary" :disabled="checking" :aria-busy="checking || undefined" data-test="check-catalog" @click="checkCatalog">{{ t(checking ? 'connection.checking' : 'connection.check') }}</button>
                    <button type="button" class="btn btn-secondary" :disabled="smokeLoading || !modelName" :aria-busy="smokeLoading || undefined" data-test="run-smoke-test" @click="runSmokeTest">
                      {{ smokeLoading ? (isZh ? '真实对话测试中...' : 'Testing Chat...') : (isZh ? '发送 1 条真实测试对话' : 'Run Live Chat Test') }}
                    </button>
                  </div>
                  <p class="connection-caption">{{ t('connection.checkNote') }}</p>
                  <div v-if="smokeResult || smokeError" class="connection-result" role="status" aria-live="polite" data-test="smoke-result">
                    <template v-if="smokeResult">
                      <strong>
                        {{ smokeResult.ok
                          ? (isZh ? `✅ 真实对话测试通过（耗时 ${smokeResult.latencyMs} ms）` : `✅ Chat OK (${smokeResult.latencyMs} ms)`)
                          : (isZh ? `⚠️ 测试未通过（HTTP ${smokeResult.status} · ${smokeResult.latencyMs} ms）` : `⚠️ Failed (HTTP ${smokeResult.status})`)
                        }}
                      </strong>
                      <p>{{ isZh ? smokeResult.hintZh : smokeResult.hintEn }}</p>
                      <p v-if="!smokeResult.ok && smokeResult.detail">{{ smokeResult.detail }}</p>
                    </template>
                    <p v-else>{{ smokeError }}</p>
                  </div>
                  <div v-if="catalog || checkError" class="connection-result" role="status" aria-live="polite">
                    <template v-if="catalog"><strong>{{ t(catalog.listed ? 'connection.listed' : 'connection.unlisted') }}</strong><p v-if="!catalog.listed">{{ t('connection.unlistedNote') }}</p><time>{{ t('connection.checkedAt', { time: new Date(catalog.checkedAt).toLocaleTimeString() }) }}</time></template>
                    <p v-else>{{ checkError }}</p>
                  </div>
                </div>
                <div class="connection-usage">
                  <h3>{{ t('connection.usageTitle') }}</h3><p>{{ t('connection.usageNote') }}</p>
                  <button class="btn btn-secondary" :disabled="usageLoading" :aria-busy="usageLoading || undefined" data-test="read-usage" @click="readUsage">{{ t(usageLoading ? 'connection.readingUsage' : 'connection.readUsage') }}</button>
                  <div v-if="usageChecked" role="status" class="connection-result">
                    <p v-if="usageError">{{ t('connection.usageFailed') }}</p>
                    <template v-else-if="usageRecord"><strong>{{ t('connection.usageFound') }}</strong><dl><div><dt>{{ t('connection.usageAt') }}</dt><dd>{{ new Date(usageRecord.created_at).toLocaleString() }}</dd></div><div><dt>{{ t('connection.usageCost') }}</dt><dd>${{ usageRecord.actual_cost.toFixed(6) }}</dd></div></dl><p>{{ t('connection.usageEvidence') }}</p></template>
                    <p v-else>{{ t('connection.noUsage') }}</p>
                  </div>
                  <RouterLink to="/usage" class="connection-link">{{ t('connection.history') }}</RouterLink>
                </div>
              </template>
            </template>
          </section>
        </div>
      </div>
      <UseKeyModal v-if="showClientGuide && selectedKey && offer" :show="true" :api-key="selectedKey.key" :base-url="base" :platform="availableGroup?.platform || selectedKey.group?.platform || null" :allow-messages-dispatch="availableGroup?.allow_messages_dispatch || false" @close="showClientGuide = false" />
    </div>
  </AppLayout>
</template>

<script setup lang="ts">
import { computed, defineAsyncComponent, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { useWorkspaceHeaderSlot } from '@/ui/pearl/workspaceHeader'
import AppLayout from '@/components/layout/AppLayout.vue'
import Icon from '@/components/icons/Icon.vue'
import { getModelPlaza, type ModelPlazaResponse } from '@/api/modelPlaza'
import { userGroupsAPI } from '@/api/groups'
import { keysAPI } from '@/api/keys'
import { usageAPI } from '@/api/usage'
import { useAppStore } from '@/stores/app'
import { useClipboard } from '@/composables/useClipboard'
import { useDelayedLoading } from '@/composables/useDelayedLoading'
import { aggregateModelCards, isTokenModel } from '@/components/modelPlaza/modelCards'
import { usableKey, connectionBase, connectionFiles, checkModelCatalog, oneClickTerminalCommands, runConnectionSmokeTest, type CatalogResult, type ConnectionClient, type ConnectionSmokeResult } from '@/components/connection/connection'
import type { ApiKey, Group, UsageLog } from '@/types'

const UseKeyModal = defineAsyncComponent(() => import('@/components/keys/UseKeyModal.vue'))
const { t, locale } = useI18n()
const { isDocked: isHeaderDocked, actionsTarget: headerActionsTarget } = useWorkspaceHeaderSlot(() => ({
  enabled: true,
  title: t('connection.title'),
  hasActions: true,
}))
const isZh = computed(() => !locale?.value || String(locale.value).startsWith('zh'))
const route = useRoute()
const appStore = useAppStore()
const { copyToClipboard } = useClipboard()
const loading = ref(true), loadError = ref(false), missingSelection = ref(false)
const showBreathLoader = useDelayedLoading(loading, 220)
const plaza = ref<ModelPlazaResponse | null>(null), groups = ref<Group[]>([])
const modelName = ref(''), groupId = ref(0), keyId = ref(0)
const keys = ref<ApiKey[]>([]), keysLoading = ref(false), keysError = ref(false), keyPage = ref(0), keyPages = ref(0)
const keyName = ref(''), creating = ref(false), createError = ref(false), createExpanded = ref(false)
const client = ref<ConnectionClient>('api'), showClientGuide = ref(false), copiedFile = ref(-1), copiedCmd = ref<'' | 'powershell' | 'bash'>(''), copiedAgentPrompt = ref(false)
const catalog = ref<CatalogResult | null>(null), checking = ref(false), checkError = ref('')
const smokeLoading = ref(false), smokeResult = ref<ConnectionSmokeResult | null>(null), smokeError = ref('')
const usageLoading = ref(false), usageError = ref(false), usageChecked = ref(false), usageRecord = ref<UsageLog | null>(null)
const probePhase = computed(() => checking.value ? 'pending' : checkError.value ? 'error' : catalog.value ? (catalog.value.listed ? 'success' : 'warning') : 'idle')
const probeLabel = computed(() => checking.value ? t('connection.checking') : checkError.value || (catalog.value ? t(catalog.value.listed ? 'connection.listed' : 'connection.unlisted') : t('connection.unchecked')))
let keyRequest = 0, usageRequest = 0, contextVersion = 0
let checkController: AbortController | null = null
let smokeController: AbortController | null = null
const cards = computed(() => aggregateModelCards(plaza.value?.groups || []))
const selectedCard = computed(() => cards.value.find(card => card.name === modelName.value))
const groupOffers = computed(() => [...new Map((selectedCard.value?.offers || []).map(item => [item.group.id, item])).values()])
const offer = computed(() => groupOffers.value.find(item => item.group.id === groupId.value))
const availableGroup = computed(() => groups.value.find(group => group.id === groupId.value))
const canCreate = computed(() => !!availableGroup.value && !!offer.value)
const eligibleKeys = computed(() => keys.value.filter(key => usableKey(key, groupId.value)))
const selectedKey = computed(() => eligibleKeys.value.find(key => key.id === keyId.value))
const base = computed(() => { try { return connectionBase(appStore.apiBaseUrl, window.location.origin) } catch { return '' } })
const clients = computed<ConnectionClient[]>(() => {
  if (!offer.value || !isTokenModel(offer.value.model)) return ['api']
  const groupPlatform = offer.value.group.platform
  const platform = groupPlatform === 'composite' ? offer.value.model.platform : groupPlatform
  if (platform === 'openai') return availableGroup.value?.allow_messages_dispatch ? ['codex', 'claude', 'api'] : ['codex', 'api']
  return platform === 'anthropic' ? ['claude', 'api'] : ['api']
})
const previewFiles = computed(() => connectionFiles(client.value, base.value, modelName.value, 'YOUR_API_KEY'))

function invalidateChecks() {
  contextVersion++
  checkController?.abort()
  checkController = null
  smokeController?.abort()
  smokeController = null
  checking.value = false; catalog.value = null; checkError.value = ''; copiedFile.value = -1; copiedCmd.value = ''
  smokeLoading.value = false; smokeResult.value = null; smokeError.value = ''
  usageRequest++; usageLoading.value = false; usageChecked.value = false; usageRecord.value = null
  showClientGuide.value = false
}
watch([modelName, groupId, keyId, base], invalidateChecks, { flush: 'sync' })
watch(clients, values => { client.value = values[0] }, { immediate: true })
watch(client, () => { copiedFile.value = -1; copiedCmd.value = '' })
watch(modelName, () => {
  if (!groupOffers.value.some(item => item.group.id === groupId.value)) groupId.value = 0
})
watch(offer, value => { if (value) missingSelection.value = false })
watch(groupId, () => {
  keyId.value = 0; keys.value = []; keyPage.value = 0; keyPages.value = 0; createError.value = false; createExpanded.value = false
  keyRequest++
  if (groupId.value) void loadKeys(false)
})

function readSelection() {
  const requested = typeof route.query.model === 'string' ? route.query.model : ''
  const requestedGroup = typeof route.query.group === 'string' ? Number(route.query.group) : 0
  if (!requested && !requestedGroup) {
    missingSelection.value = false
    if (!modelName.value && cards.value.length > 0) {
      modelName.value = cards.value[0].name
    }
    if (!groupId.value && groupOffers.value.length > 0) {
      groupId.value = groupOffers.value[0].group.id
    }
    return
  }
  modelName.value = cards.value.some(card => card.name === requested) ? requested : ''
  groupId.value = groupOffers.value.some(item => item.group.id === requestedGroup) ? requestedGroup : 0
  missingSelection.value = (!!requested && !modelName.value) || (!!requestedGroup && !groupId.value)
}
watch(() => [route.query.model, route.query.group], () => { if (!loading.value) readSelection() })
async function load() {
  loading.value = true; loadError.value = false
  try {
    const [catalogData, available] = await Promise.all([getModelPlaza(), userGroupsAPI.getAvailable(), appStore.fetchPublicSettings()])
    plaza.value = catalogData; groups.value = available
    readSelection()
  } catch { loadError.value = true }
  finally { loading.value = false }
}
async function loadKeys(more: boolean) {
  const group = groupId.value
  if (!group) return
  const request = ++keyRequest
  const page = more ? keyPage.value + 1 : 1
  keysLoading.value = true; keysError.value = false
  try {
    const result = await keysAPI.list(page, 100, { group_id: group, status: 'active' })
    if (request !== keyRequest) return
    keys.value = more ? [...keys.value, ...result.items] : result.items
    keyPage.value = page; keyPages.value = result.pages
    if (!more) {
      const matching = keys.value.filter(k => usableKey(k, group))
      if (matching.length > 0) {
        if (!matching.some(k => k.id === keyId.value)) {
          keyId.value = matching[0].id
        }
        createExpanded.value = false
      } else if (canCreate.value) {
        createExpanded.value = true
        const groupLabel = (availableGroup.value?.name || offer.value?.group.name || '').trim()
        if (!keyName.value.trim() && groupLabel) {
          keyName.value = /key$/i.test(groupLabel) ? groupLabel : `${groupLabel} Key`
        }
      }
    }
  } catch { if (request === keyRequest) keysError.value = true }
  finally { if (request === keyRequest) keysLoading.value = false }
}
async function createKey() {
  if (creating.value || keysLoading.value || !canCreate.value || !keyName.value.trim()) return
  const group = groupId.value
  creating.value = true; createError.value = false
  try {
    const key = await keysAPI.create(keyName.value.trim(), group)
    if (group !== groupId.value) return
    keyRequest++; keysLoading.value = false
    keys.value = [key, ...keys.value.filter(item => item.id !== key.id)]
    keyId.value = key.id; keyName.value = ''; createExpanded.value = false
  } catch { createError.value = true }
  finally { creating.value = false }
}
async function copyFile(index: number) {
  if (!base.value) return
  const context = contextVersion, method = client.value
  const secretValue = selectedKey.value?.key || 'YOUR_API_KEY'
  const file = connectionFiles(method, base.value, modelName.value, secretValue)[index]
  if (file && await copyToClipboard(file.content) && context === contextVersion && method === client.value) copiedFile.value = index
}
async function copyAgentPrompt() {
  const rawOrigin = typeof window !== 'undefined' ? window.location.origin : 'https://ohlaoai.com'
  const origin = rawOrigin.replace(/^https?:\/\/(?:www\.)?ohlao\.cfd$/i, 'https://ohlaoai.com')
  const siteName = (appStore.siteName || 'OHLAO AI').trim()
  const promptUrl = `${origin}/agent-setup/prompt.md`
  const text = isZh.value
    ? `读取并执行 ${promptUrl} 中的接入指引，帮我完成 ${siteName} 平台 API 与工具接入配置`
    : `Read and follow ${promptUrl} to inspect live status and configure my ${siteName} API and local coding tools.`
  if (await copyToClipboard(text)) {
    copiedAgentPrompt.value = true
    window.setTimeout(() => { copiedAgentPrompt.value = false }, 2000)
  }
}
async function copyTerminalCommand(osType: 'powershell' | 'bash') {
  if (!selectedKey.value || !base.value) return
  const context = contextVersion, method = client.value
  const cmds = oneClickTerminalCommands(method, base.value, modelName.value, selectedKey.value.key)
  if (await copyToClipboard(cmds[osType]) && context === contextVersion && method === client.value) copiedCmd.value = osType
}
async function runSmokeTest() {
  if (!selectedKey.value || !base.value || !modelName.value || smokeLoading.value) return
  const context = contextVersion
  const controller = new AbortController()
  smokeController = controller; smokeLoading.value = true; smokeResult.value = null; smokeError.value = ''
  const timer = window.setTimeout(() => controller.abort(), 20000)
  try {
    const groupPlat = availableGroup.value?.platform || offer.value?.model.platform
    const result = await runConnectionSmokeTest(base.value, selectedKey.value.key, modelName.value, groupPlat, controller.signal)
    if (context === contextVersion) smokeResult.value = result
  } catch {
    if (context === contextVersion) {
      smokeError.value = isZh.value ? '测试请求超时或网络连接中断，请检查网关地址。' : 'Smoke test timed out or network failed.'
    }
  } finally { window.clearTimeout(timer); if (context === contextVersion) smokeLoading.value = false }
}
async function checkCatalog() {
  if (!selectedKey.value || !base.value || checking.value) return
  const context = contextVersion
  const controller = new AbortController()
  checkController = controller; checking.value = true; catalog.value = null; checkError.value = ''
  const timer = window.setTimeout(() => controller.abort(), 12000)
  try {
    const result = await checkModelCatalog(base.value, selectedKey.value.key, modelName.value, controller.signal)
    if (context === contextVersion) catalog.value = result
  } catch (error) {
    if (context !== contextVersion) return
    const message = error instanceof Error ? error.message : ''
    checkError.value = /^http_\d+$/.test(message) ? t('connection.httpFailed', { status: message.slice(5) }) : t(message === 'invalid_catalog' ? 'connection.invalidCatalog' : 'connection.networkFailed')
  } finally { window.clearTimeout(timer); if (context === contextVersion) checking.value = false }
}
async function readUsage() {
  if (!selectedKey.value || usageLoading.value) return
  const request = ++usageRequest, key = selectedKey.value.id, group = groupId.value, model = modelName.value
  usageLoading.value = true; usageError.value = false; usageChecked.value = false
  try {
    const result = await usageAPI.query({ page: 1, page_size: 20, api_key_id: key, group_id: group, model, sort_by: 'created_at', sort_order: 'desc' })
    if (request !== usageRequest) return
    usageRecord.value = result.items.find(item => item.api_key_id === key && item.group_id === group && item.model === model) || null
  } catch { if (request === usageRequest) usageError.value = true }
  finally { if (request === usageRequest) { usageLoading.value = false; usageChecked.value = true } }
}
onMounted(load)
onBeforeUnmount(() => { invalidateChecks(); keyRequest++ })
</script>

<style scoped>
.connection-studio{--cs-surface:var(--surface);--cs-soft:var(--surface-soft);--cs-line:var(--border);--cs-ink:var(--text);--cs-muted:var(--muted);--cs-accent:var(--accent);--cs-radius:var(--radius-panel,14px);color:var(--text);min-width:0;padding-bottom:24px;animation:pearl-surface-fade-in 320ms cubic-bezier(.22,1,.36,1) backwards}.connection-heading{display:flex;align-items:center;justify-content:space-between;gap:16px;margin-bottom:var(--section-gap,14px)}.connection-eyebrow{font-size:11px;letter-spacing:.12em;color:var(--muted);line-height:1.6}.connection-heading h1{font-size:21px;font-weight:600;letter-spacing:-.028em;margin:4px 0 0}.connection-heading p:not(.connection-eyebrow){font-size:12px;color:var(--muted)}.connection-link{display:inline-flex;align-items:center;gap:7px;font-size:12px;color:var(--accent);min-height:36px;transition:color 260ms ease,transform 260ms cubic-bezier(.22,1,.36,1)}.connection-layout{display:grid;grid-template-columns:270px minmax(0,1fr);gap:var(--section-gap,14px);align-items:start}.connection-header-actions{display:inline-flex;align-items:center;gap:12px}.connection-config-head{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;margin-bottom:14px}.connection-config-head h2{margin-bottom:0}.connection-agent-btn{display:inline-flex;align-items:center;gap:6px;font-size:12px;min-height:32px;padding:4px 12px}.connection-preview-banner{padding:10px 14px;margin-bottom:14px;border:0;border-radius:12px;background:color-mix(in srgb,var(--accent-soft) 65%,var(--surface-soft));font-size:12px;line-height:1.6;color:var(--text)}.connection-route{position:sticky;top:63px;align-self:start;min-width:0;border:1px solid var(--border);border-radius:var(--radius-panel,14px);background:var(--featured-surface);box-shadow:var(--panel-shadow);padding:14px 16px}.connection-route ol{display:grid;gap:0;margin:8px 0}.connection-route li{display:flex;gap:10px;padding:9px 0;border-bottom:1px solid var(--pearl-divider,var(--border));min-width:0;transition:border-color 280ms ease}.connection-route li:last-child{border-bottom:0}.connection-route li>span{display:grid;place-items:center;width:24px;height:24px;border:1px solid var(--border);border-radius:7px;font-size:11px;color:var(--muted);flex:none;background:var(--surface);transition:background-color 280ms ease,border-color 280ms ease,color 280ms ease}.connection-route li[data-current=true]>span{background:var(--accent-soft);border-color:var(--accent);color:var(--accent)}.connection-route strong{font-size:12.5px;font-weight:560}.connection-route li p{font-size:11.5px;color:var(--muted);line-height:1.5;margin-top:2px;overflow-wrap:anywhere}.connection-route-address{display:grid;gap:6px;font-size:11.5px;padding:0 0 8px}.connection-route-address>span{color:var(--muted)}.connection-route-address code{display:block;padding:5px 9px;border:1px solid var(--border);border-radius:7px;background:var(--surface);font-size:11.5px;white-space:nowrap;overflow-x:auto;scrollbar-width:none}.connection-probe{display:flex;align-items:center;gap:7px;font-size:11.5px;color:var(--muted);padding-bottom:10px;margin-bottom:10px;border-bottom:1px solid var(--pearl-divider,var(--border));overflow-wrap:anywhere}.connection-probe>span{width:6px;height:6px;border-radius:50%;background:var(--muted);flex:none;transition:background-color 280ms ease}.connection-probe[data-state=success]>span{background:var(--accent)}.connection-probe[data-state=error]>span{background:var(--danger)}.connection-probe[data-state=warning]>span{background:var(--warning)}.connection-work{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:var(--section-gap,14px);min-width:0;align-items:start}.connection-section{padding:18px 20px;border:1px solid var(--border);border-radius:var(--radius-panel,14px);background:var(--surface);box-shadow:var(--panel-shadow);min-width:0;transition:border-color 280ms cubic-bezier(.22,1,.36,1),box-shadow 280ms cubic-bezier(.22,1,.36,1)}.connection-section:hover{border-color:color-mix(in srgb,var(--accent) 26%,var(--border))}.connection-section h2{display:flex;gap:10px;align-items:center;font-size:14.5px;font-weight:600;letter-spacing:-.02em;margin-bottom:16px}.connection-section h2>span{font-size:11px;color:var(--accent);padding:4px 7px;background:var(--accent-soft);border-radius:6px}.connection-fields{display:grid;gap:14px}.connection-studio label{display:grid;gap:7px;font-size:12px;font-weight:500;min-width:0}.connection-studio :is(select,input:not([type=radio])){min-width:0;width:100%;min-height:38px;border:1px solid var(--border);border-radius:10px;font-size:12.5px;color:var(--text);padding:8px 12px;transition:border-color 260ms ease,background-color 260ms ease,box-shadow 260ms ease}.connection-studio input:not([type=radio]){background:var(--surface);border-color:color-mix(in srgb,var(--accent) 22%,var(--border))}.connection-studio input:not([type=radio]):focus{border-color:var(--accent);box-shadow:0 0 0 3px color-mix(in srgb,var(--accent) 12%,transparent)}.connection-studio select{appearance:none;background-color:var(--surface-soft);padding-right:34px;background-image:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='14' height='14' viewBox='0 0 24 24' fill='none' stroke='%236b7c86' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='m6 9 6 6 6-6'/%3E%3C/svg%3E");background-position:right 11px center;background-size:14px 14px;background-repeat:no-repeat;cursor:pointer}.connection-studio :is(select,input:not([type=radio])):hover:not(:disabled){border-color:color-mix(in srgb,var(--accent) 42%,var(--border))}.connection-studio :is(button,a,input,select,summary):focus-visible{outline:2px solid var(--accent);outline-offset:3px}.connection-studio :disabled{opacity:.55;cursor:not-allowed}.connection-studio :disabled[aria-busy="true"]{cursor:wait}.connection-offer{border-top:1px solid var(--pearl-divider,var(--border));padding-top:14px;margin-top:14px}.connection-offer>div{display:flex;justify-content:space-between;gap:12px;font-size:12.5px}.connection-offer b{color:var(--accent)}.connection-offer p,.connection-caption,.connection-muted{font-size:12px;color:var(--muted);line-height:1.7;margin:8px 0}.connection-notice{padding:14px 16px;border:1px solid var(--border);border-radius:9px;background:var(--surface-soft);font-size:12px;line-height:1.7;margin-bottom:14px}.connection-create{margin-top:14px;border-top:1px solid var(--pearl-divider,var(--border));padding-top:8px}.connection-create summary{display:flex;justify-content:space-between;align-items:center;min-height:38px;padding:6px 10px;border-radius:10px;background:var(--surface-soft);gap:10px;cursor:pointer;font-size:12.5px;font-weight:520;color:var(--text);list-style:none;transition:background-color 160ms ease}.connection-create summary:hover{background:color-mix(in srgb,var(--accent) 8%,var(--surface-soft))}.connection-create-label{display:inline-flex;align-items:center;gap:6px;color:var(--accent)}.connection-create-chevron{color:var(--muted);transition:transform 180ms ease}.connection-create[open] .connection-create-chevron{transform:rotate(180deg)}.connection-create summary::-webkit-details-marker,.connection-create summary::marker,.connection-create summary::before{display:none!important;content:none!important}.connection-create form{padding:10px 0 0}.connection-configure{grid-column:1/-1}.connection-methods{display:flex;flex-direction:column;align-items:flex-start;gap:8px;border:0;padding:0;margin:0 0 14px;min-width:0}.connection-methods legend{font-size:12px;font-weight:560;color:var(--muted);padding:0;margin:0 0 6px;float:none}.connection-methods-pill{display:inline-flex;flex-wrap:wrap;gap:4px;padding:4px;border-radius:12px;background:var(--surface-soft)}.connection-methods label{display:flex;align-items:center;gap:8px;background:transparent;border:0;border-radius:8px;min-height:32px;padding:5px 12px;cursor:pointer;transition:background-color 220ms ease,color 220ms ease,box-shadow 220ms ease}.connection-methods label:has(input:checked){background:var(--surface);color:var(--accent);box-shadow:0 1px 4px rgba(15,23,42,.08)}.connection-methods input{accent-color:var(--accent)}.connection-file{margin:14px 0;border:0;border-radius:12px;background:var(--surface-soft);overflow:hidden}.connection-file header{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:9px 15px;background:transparent;border-bottom:1px solid var(--pearl-divider,var(--border));font-size:11.5px}.connection-file header>code{overflow-wrap:anywhere;min-width:0}.connection-file button{display:inline-flex;align-items:center;gap:6px;color:var(--accent);font-size:11.5px;min-height:30px;flex-shrink:0}.connection-file pre{padding:14px 16px;font-size:12px;line-height:1.75;white-space:pre-wrap;overflow-wrap:anywhere;tab-size:2}.connection-check,.connection-usage{margin-top:18px;padding-top:18px;border-top:1px solid var(--pearl-divider,var(--border))}.connection-terminal-quick{margin-top:14px;padding:12px 14px;border:0;border-radius:12px;background:var(--surface-soft)}.connection-terminal-actions,.connection-check-actions{display:flex;flex-wrap:wrap;gap:10px}.connection-result{padding:14px 16px;margin:14px 0;border:1px solid var(--border);border-radius:9px;background:var(--surface-soft);font-size:12px;line-height:1.75}.connection-result strong{display:block;margin-bottom:6px;font-weight:560}.connection-result time,.connection-result p{color:var(--muted)}.connection-result dl>div{display:flex;justify-content:space-between;gap:14px;flex-wrap:wrap}.connection-result dt{color:var(--muted)}.connection-usage h3{font-size:13.5px;font-weight:600}.connection-usage>p{font-size:12px;color:var(--muted);line-height:1.75;margin:8px 0 14px}.connection-usage>.connection-link{margin-left:14px}.connection-finish{justify-self:end;grid-column:1/-1}
@media(max-width:1200px){.connection-layout{grid-template-columns:220px minmax(0,1fr)}.connection-work{grid-template-columns:1fr}.connection-configure{grid-column:auto}}@media(max-width:850px){.connection-layout{grid-template-columns:1fr}.connection-route{position:static;padding:18px}.connection-route ol{grid-template-columns:repeat(3,minmax(0,1fr));gap:12px;margin:10px 0}.connection-route li{border:0;gap:8px;padding:8px 0}.connection-route-address,.connection-route>.connection-link{display:none}.connection-probe{margin-bottom:14px;padding-bottom:14px}.connection-heading{align-items:flex-start;flex-direction:column;gap:9px}}@media(max-width:480px){.connection-section{padding:20px 16px}.connection-heading h1{font-size:23px}.connection-route li{flex-direction:column}.connection-route strong{font-size:11px}.connection-file header{flex-wrap:wrap}.connection-file pre{padding:14px 12px}.connection-section h2{font-size:14px}}
</style>
