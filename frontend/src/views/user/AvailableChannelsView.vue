<template>
  <AppLayout>
    <PearlAccountPage :title="t('nav.availableChannels')">
      <template #actions>
        <RouterLink to="/monitor" class="btn btn-secondary">
          <Icon name="chart" size="sm" />
          {{ isZh ? '渠道监控' : 'Status' }}
        </RouterLink>
        <RouterLink to="/keys" class="btn btn-primary">
          <Icon name="key" size="sm" />
          {{ isZh ? '去创建 Key' : 'Create Key' }}
        </RouterLink>
        <button type="button" @click="loadChannels" :disabled="loading" class="btn btn-secondary" :aria-label="t('common.refresh')">
          <Icon name="refresh" size="sm" :class="loading ? 'animate-spin' : ''" />
        </button>
      </template>

      <section class="pearl-kpi-strip" :aria-label="isZh ? '可用渠道概览' : 'Channel summary'">
        <div class="pearl-kpi-card is-accent">
          <span>{{ isZh ? '可用渠道' : 'Channels' }}</span>
          <strong>{{ channelStats.channels }}</strong>
          <small>{{ isZh ? '当前账号已开放路由' : 'Enabled for your account' }}</small>
        </div>
        <div class="pearl-kpi-card">
          <span>{{ isZh ? '覆盖平台' : 'Platforms' }}</span>
          <strong>{{ channelStats.platforms }}</strong>
          <small>{{ isZh ? '支持按平台一键筛选' : 'Filterable by provider' }}</small>
        </div>
        <div class="pearl-kpi-card">
          <span>{{ isZh ? '关联分组' : 'Groups' }}</span>
          <strong>{{ channelStats.groups }}</strong>
          <small>{{ isZh ? '含默认与专属倍率' : 'With effective rates' }}</small>
        </div>
        <div class="pearl-kpi-card is-success">
          <span>{{ isZh ? '支持模型' : 'Models' }}</span>
          <strong>{{ channelStats.models }}</strong>
          <small>{{ isZh ? '点击模型名可查看计价' : 'Click chips for pricing' }}</small>
        </div>
      </section>

      <section class="pearl-account-surface available-channels-surface">
        <div class="available-channels-searchbar">
          <div class="relative min-w-0 flex-1 max-w-md">
            <Icon name="search" size="md" class="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--muted)]" />
            <input
              v-model="searchQuery"
              type="search"
              :placeholder="t('availableChannels.searchPlaceholder')"
              :aria-label="t('availableChannels.searchPlaceholder')"
              class="input w-full pl-10"
            />
          </div>
          <span class="text-xs text-[var(--muted)]">
            {{ isZh ? `匹配 ${filteredChannels.length} / ${channels.length} 个渠道` : `${filteredChannels.length} / ${channels.length} channels` }}
          </span>
        </div>
        <PearlAvailableChannels
          :columns="columnLabels"
          :rows="filteredChannels"
          :rates="userGroupRates"
          :loading="loading"
          :error="loadError"
          :filtered="!!searchQuery.trim()"
          @recover="recover"
        />
      </section>
    </PearlAccountPage>
  </AppLayout>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import AppLayout from '@/components/layout/AppLayout.vue'
import PearlAccountPage from '@/ui/pearl/components/account/PearlAccountPage.vue'
import Icon from '@/components/icons/Icon.vue'
import PearlAvailableChannels from '@/ui/pearl/components/overview/PearlAvailableChannels.vue'
import userChannelsAPI, { type UserAvailableChannel } from '@/api/channels'
import userGroupsAPI from '@/api/groups'
import { useAppStore } from '@/stores/app'
import { extractApiErrorMessage } from '@/utils/apiError'

const { t, locale } = useI18n()
const isZh = computed(() => !locale?.value || String(locale.value).startsWith('zh'))
const appStore = useAppStore()

const channels = ref<UserAvailableChannel[]>([])
const userGroupRates = ref<Record<number, number>>({})
const loading = ref(false)
const searchQuery = ref('')
const loadError = ref(false)

const channelStats = computed(() => {
  const platformSet = new Set<string>()
  const groupSet = new Set<number>()
  const modelSet = new Set<string>()
  for (const ch of channels.value) {
    for (const p of ch.platforms) {
      platformSet.add(p.platform)
      for (const g of p.groups) groupSet.add(g.id)
      for (const m of p.supported_models) modelSet.add(m.name)
    }
  }
  return {
    channels: channels.value.length,
    platforms: platformSet.size,
    groups: groupSet.size,
    models: modelSet.size,
  }
})
function recover() {
  if (loadError.value) { void loadChannels(); return }
  searchQuery.value = ''
}

const columnLabels = computed(() => ({
  name: t('availableChannels.columns.name'),
  description: t('availableChannels.columns.description'),
  platform: t('availableChannels.columns.platform'),
  groups: t('availableChannels.columns.groups'),
  supportedModels: t('availableChannels.columns.supportedModels'),
}))

/**
 * 搜索过滤：
 * - 命中渠道名/描述 → 整个渠道（所有 platforms）都保留
 * - 否则按 platform/group/model 维度在 sections 里过滤，保留有匹配的 section
 * - 所有 sections 都不匹配时，渠道本身被过滤掉
 */
const filteredChannels = computed(() => {
  const q = searchQuery.value.trim().toLowerCase()
  if (!q) return channels.value
  return channels.value
    .map((ch) => {
      const nameHit = ch.name.toLowerCase().includes(q)
      const descHit = (ch.description || '').toLowerCase().includes(q)
      if (nameHit || descHit) return ch
      const matchingSections = ch.platforms.filter(
        (p) =>
          p.platform.toLowerCase().includes(q) ||
          p.groups.some((g) => g.name.toLowerCase().includes(q)) ||
          p.supported_models.some((m) => m.name.toLowerCase().includes(q)),
      )
      if (matchingSections.length === 0) return null
      return { ...ch, platforms: matchingSections }
    })
    .filter((ch): ch is UserAvailableChannel => ch !== null)
})

async function loadChannels() {
  loading.value = true
  loadError.value = false
  try {
    // 渠道列表和用户专属倍率并发拉取。专属倍率失败不阻塞渠道展示——
    // 失败时只是无法渲染专属倍率角标，降级为仅显示默认倍率。
    const [list, rates] = await Promise.all([
      userChannelsAPI.getAvailable(),
      userGroupsAPI.getUserGroupRates().catch((err: unknown) => {
        console.error('Failed to load user group rates:', err)
        return {} as Record<number, number>
      }),
    ])
    channels.value = list
    userGroupRates.value = rates
  } catch (err: unknown) {
    loadError.value = true
    appStore.showError(extractApiErrorMessage(err, t('common.error')))
  } finally {
    loading.value = false
  }
}

onMounted(loadChannels)
</script>

<style scoped>
.available-channels-surface{overflow:hidden}
.available-channels-searchbar{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:12px;padding:12px 16px;border-bottom:1px solid var(--border);background:color-mix(in srgb,var(--surface-soft) 72%,var(--surface))}
</style>
