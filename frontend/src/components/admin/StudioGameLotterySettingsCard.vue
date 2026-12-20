<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { Plus, RefreshCw, Save, Trash2 } from '@lucide/vue'
import Toggle from '@/components/common/Toggle.vue'
import { getAll as getAllAdminGroups } from '@/api/admin/groups'
import { getPointsPolicy, savePointsPolicy, type PointsPolicy } from '@/api/points'
import {
  getLotteryPolicy,
  listAdminLotteryDraws,
  saveLotteryPolicy,
  type LotteryDrawsAdminView,
  type LotteryPolicy,
  type LotteryPrizeConfig,
  type PointsRedeemItemConfig,
} from '@/api/lottery'
import type { AdminGroup } from '@/types'
import { useAppStore } from '@/stores/app'

const { t } = useI18n()
const appStore = useAppStore()

const loading = ref(false)
const savingPoints = ref(false)
const savingLottery = ref(false)
const pointsPolicy = ref<Required<PointsPolicy>>({
  check_in_enabled: true,
  check_in_points: 10,
  consumption_reward_enabled: false,
  consumption_points_per_usd: 100,
})
const lotteryPolicy = ref<LotteryPolicy | null>(null)
const drawsView = ref<LotteryDrawsAdminView | null>(null)
const subscriptionGroups = ref<AdminGroup[]>([])

const totalWeight = computed(() =>
  (lotteryPolicy.value?.prizes || []).reduce((acc, p) => acc + Math.max(0, Number(p.weight) || 0), 0),
)

const expectedCostPerDrawUsd = computed(() => {
  const tw = totalWeight.value
  if (!tw || !lotteryPolicy.value) return 0
  const sum = lotteryPolicy.value.prizes.reduce((acc, p) => {
    const w = Math.max(0, Number(p.weight) || 0)
    const usd = p.kind === 'balance' ? Math.max(0, Number(p.value) || 0) : 0
    return acc + (w / tw) * usd
  }, 0)
  return sum
})

function prizeProbPercent(weight: number): string {
  const tw = totalWeight.value
  if (!tw) return '0.0'
  return (((Math.max(0, Number(weight) || 0) / tw) * 100)).toFixed(1)
}

async function loadAll(): Promise<void> {
  loading.value = true
  try {
    const [pts, lot, draws, allGroups] = await Promise.all([
      getPointsPolicy(),
      getLotteryPolicy(),
      listAdminLotteryDraws(10, 0).catch(() => null),
      getAllAdminGroups().catch(() => [] as AdminGroup[]),
    ])
    subscriptionGroups.value = allGroups.filter((g) => g.subscription_type === 'subscription')
    pointsPolicy.value = {
      check_in_enabled: Boolean(pts.check_in_enabled),
      check_in_points: Number(pts.check_in_points) || 10,
      consumption_reward_enabled: Boolean(pts.consumption_reward_enabled),
      consumption_points_per_usd: Number(pts.consumption_points_per_usd) || 100,
    }
    lotteryPolicy.value = {
      ...lot,
      redeem_enabled: Boolean(lot.redeem_enabled),
      redeem_daily_limit: Number(lot.redeem_daily_limit) || 3,
      redeem_items: (lot.redeem_items || []).map((item) => ({
        ...item,
        kind: item.kind || 'balance',
      })),
    }
    drawsView.value = draws
  } catch (err) {
    appStore.showError(
      (err as { message?: string })?.message || t('admin.settings.features.studioGame.loadFailed'),
    )
  } finally {
    loading.value = false
  }
}

async function handleSavePoints(): Promise<void> {
  savingPoints.value = true
  try {
    const saved = await savePointsPolicy(pointsPolicy.value)
    pointsPolicy.value = {
      check_in_enabled: Boolean(saved.check_in_enabled),
      check_in_points: Number(saved.check_in_points) || 10,
      consumption_reward_enabled: Boolean(saved.consumption_reward_enabled),
      consumption_points_per_usd: Number(saved.consumption_points_per_usd) || 100,
    }
    appStore.showSuccess(t('common.saved'))
  } catch (err) {
    appStore.showError((err as { message?: string })?.message || t('common.error'))
  } finally {
    savingPoints.value = false
  }
}

async function handleSaveLottery(): Promise<void> {
  if (!lotteryPolicy.value) return
  savingLottery.value = true
  try {
    const saved = await saveLotteryPolicy(lotteryPolicy.value)
    lotteryPolicy.value = {
      ...saved,
      redeem_enabled: Boolean(saved.redeem_enabled),
      redeem_daily_limit: Number(saved.redeem_daily_limit) || 3,
      redeem_items: (saved.redeem_items || []).map((item) => ({
        ...item,
        kind: item.kind || 'balance',
      })),
    }
    drawsView.value = await listAdminLotteryDraws(10, 0).catch(() => drawsView.value)
    appStore.showSuccess(t('common.saved'))
  } catch (err) {
    appStore.showError((err as { message?: string })?.message || t('common.error'))
  } finally {
    savingLottery.value = false
  }
}

function addPrizeRow(): void {
  if (!lotteryPolicy.value) return
  lotteryPolicy.value.prizes.push({
    id: `prize-${Date.now().toString(36)}`,
    label: '新奖项',
    detail: '',
    kind: 'balance',
    value: 0.2,
    weight: 10,
    daily_stock: 0,
  })
}

function removePrizeRow(index: number): void {
  if (!lotteryPolicy.value || lotteryPolicy.value.prizes.length <= 1) return
  lotteryPolicy.value.prizes.splice(index, 1)
}

function onPrizeKindChange(prize: LotteryPrizeConfig): void {
  if (prize.kind === 'subscription_pass') {
    if (!prize.group_id && subscriptionGroups.value.length > 0) {
      prize.group_id = subscriptionGroups.value[0].id
    }
    if (!prize.duration_hours || prize.duration_hours < 1) {
      prize.duration_hours = 12
    }
    prize.value = 0
  }
}

function onRedeemKindChange(item: PointsRedeemItemConfig): void {
  if (item.kind === 'subscription_pass') {
    if (!item.group_id && subscriptionGroups.value.length > 0) {
      item.group_id = subscriptionGroups.value[0].id
    }
    if (!item.duration_hours || item.duration_hours < 1) {
      item.duration_hours = 24
    }
    item.reward_usd = 0
  } else {
    if (!item.reward_usd || item.reward_usd <= 0) {
      item.reward_usd = 0.5
    }
  }
}

function addRedeemRow(kind: 'subscription_pass' | 'balance'): void {
  if (!lotteryPolicy.value) return
  if (!lotteryPolicy.value.redeem_items) {
    lotteryPolicy.value.redeem_items = []
  }
  const defaultGroup = subscriptionGroups.value[0]
  if (kind === 'subscription_pass') {
    lotteryPolicy.value.redeem_items.push({
      id: `pass-${Date.now().toString(36)}`,
      label: defaultGroup ? `${defaultGroup.name} 24小时体验` : '专属分组 24小时通行证',
      detail: '仅限积分兑换 · 有效期内免余额畅用',
      kind: 'subscription_pass',
      cost_points: 20,
      reward_usd: 0,
      group_id: defaultGroup?.id || 0,
      duration_hours: 24,
    })
    return
  }
  lotteryPolicy.value.redeem_items.push({
    id: `bal-${Date.now().toString(36)}`,
    label: '$0.50 额度包',
    detail: '确定性兑换账户余额 $0.50',
    kind: 'balance',
    cost_points: 500,
    reward_usd: 0.5,
  })
}

function removeRedeemRow(index: number): void {
  if (!lotteryPolicy.value?.redeem_items || lotteryPolicy.value.redeem_items.length <= 1) return
  lotteryPolicy.value.redeem_items.splice(index, 1)
}

onMounted(loadAll)
</script>

<template>
  <div class="card">
    <div class="flex items-center justify-between border-b border-gray-100 px-6 py-4 dark:border-dark-700">
      <div>
        <h2 class="text-lg font-semibold text-gray-900 dark:text-white">
          {{ t('admin.settings.features.studioGame.economyTitle') }}
        </h2>
        <p class="mt-1 text-sm text-gray-500 dark:text-gray-400">
          {{ t('admin.settings.features.studioGame.economyDescription') }}
        </p>
      </div>
      <button type="button" class="btn btn-secondary btn-sm" :disabled="loading" @click="loadAll">
        <RefreshCw :size="14" :class="{ 'animate-spin': loading }" />
        {{ t('common.refresh') }}
      </button>
    </div>

    <div class="space-y-6 p-6">
      <!-- 1. Points & Consumption Auto-Reward -->
      <div class="rounded-xl border border-gray-200 p-4 dark:border-dark-700">
        <div class="mb-3 flex items-center justify-between">
          <div>
            <h3 class="text-sm font-semibold text-gray-900 dark:text-white">
              {{ t('admin.settings.features.studioGame.pointsRewardTitle') }}
            </h3>
            <p class="text-xs text-gray-500 dark:text-gray-400">
              {{ t('admin.settings.features.studioGame.pointsRewardHint') }}
            </p>
          </div>
          <button
            type="button"
            class="btn btn-primary btn-sm"
            :disabled="savingPoints || loading"
            @click="handleSavePoints"
          >
            <Save :size="14" />
            {{ t('admin.settings.features.studioGame.savePointsBtn') }}
          </button>
        </div>

        <div class="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div class="flex items-center justify-between rounded-lg bg-gray-50 px-3 py-2.5 dark:bg-dark-800/60">
            <span class="text-xs font-medium text-gray-700 dark:text-gray-300">
              {{ t('admin.settings.features.studioGame.checkInEnabled') }}
            </span>
            <Toggle v-model="pointsPolicy.check_in_enabled" />
          </div>

          <div>
            <label class="mb-1 block text-xs text-gray-500 dark:text-gray-400">
              {{ t('admin.settings.features.studioGame.checkInPoints') }}
            </label>
            <input
              v-model.number="pointsPolicy.check_in_points"
              type="number"
              min="1"
              max="100000"
              class="input w-full"
            />
          </div>

          <div class="flex items-center justify-between rounded-lg bg-gray-50 px-3 py-2.5 dark:bg-dark-800/60">
            <span class="text-xs font-medium text-gray-700 dark:text-gray-300">
              {{ t('admin.settings.features.studioGame.consumptionRewardEnabled') }}
            </span>
            <Toggle v-model="pointsPolicy.consumption_reward_enabled" />
          </div>

          <div>
            <label class="mb-1 block text-xs text-gray-500 dark:text-gray-400">
              {{ t('admin.settings.features.studioGame.consumptionPointsPerUsd') }}
            </label>
            <input
              v-model.number="pointsPolicy.consumption_points_per_usd"
              type="number"
              min="0"
              max="100000"
              class="input w-full"
            />
          </div>
        </div>
      </div>

      <!-- 2. Real Gacha / Lottery Policy -->
      <div v-if="lotteryPolicy" class="rounded-xl border border-gray-200 p-4 dark:border-dark-700">
        <div class="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 class="text-sm font-semibold text-gray-900 dark:text-white">
              {{ t('admin.settings.features.studioGame.lotteryTitle') }}
            </h3>
            <p class="text-xs text-gray-500 dark:text-gray-400">
              {{ t('admin.settings.features.studioGame.lotteryHint') }}
            </p>
          </div>
          <div class="flex items-center gap-2">
            <span class="rounded-full bg-amber-50 px-2.5 py-1 text-xs font-medium text-amber-700 dark:bg-amber-900/30 dark:text-amber-300">
              {{ t('admin.settings.features.studioGame.expectedCostLabel') }}: ${{ expectedCostPerDrawUsd.toFixed(4) }}
            </span>
            <button
              type="button"
              class="btn btn-primary btn-sm"
              :disabled="savingLottery || loading"
              @click="handleSaveLottery"
            >
              <Save :size="14" />
              {{ t('admin.settings.features.studioGame.saveLotteryBtn') }}
            </button>
          </div>
        </div>

        <div class="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div class="flex items-center justify-between rounded-lg bg-gray-50 px-3 py-2.5 dark:bg-dark-800/60">
            <span class="text-xs font-medium text-gray-700 dark:text-gray-300">
              {{ t('admin.settings.features.studioGame.lotteryEnabled') }}
            </span>
            <Toggle v-model="lotteryPolicy.enabled" />
          </div>

          <div class="flex items-center justify-between rounded-lg bg-gray-50 px-3 py-2.5 dark:bg-dark-800/60">
            <span class="text-xs font-medium text-gray-700 dark:text-gray-300">
              {{ t('admin.settings.features.studioGame.lotteryAllowSubsite') }}
            </span>
            <Toggle v-model="lotteryPolicy.allow_subsite_users" />
          </div>

          <div>
            <label class="mb-1 block text-xs text-gray-500 dark:text-gray-400">
              {{ t('admin.settings.features.studioGame.lotteryCostPoints') }}
            </label>
            <input v-model.number="lotteryPolicy.cost_points" type="number" min="1" class="input w-full" />
          </div>

          <div>
            <label class="mb-1 block text-xs text-gray-500 dark:text-gray-400">
              {{ t('admin.settings.features.studioGame.lotteryFiveCostPoints') }}
            </label>
            <input v-model.number="lotteryPolicy.five_draw_cost_points" type="number" min="1" class="input w-full" />
          </div>

          <div>
            <label class="mb-1 block text-xs text-gray-500 dark:text-gray-400">
              {{ t('admin.settings.features.studioGame.lotteryDailyLimit') }}
            </label>
            <input v-model.number="lotteryPolicy.daily_limit" type="number" min="1" max="200" class="input w-full" />
          </div>

          <div>
            <label class="mb-1 block text-xs text-gray-500 dark:text-gray-400">
              {{ t('admin.settings.features.studioGame.lotteryDailyBudget') }}
            </label>
            <input v-model.number="lotteryPolicy.daily_budget_usd" type="number" min="0" step="1" class="input w-full" />
          </div>

          <div>
            <label class="mb-1 block text-xs text-gray-500 dark:text-gray-400">
              {{ t('admin.settings.features.studioGame.lotteryPityThreshold') }}
            </label>
            <input v-model.number="lotteryPolicy.pity_threshold" type="number" min="0" max="100" class="input w-full" />
          </div>

          <div v-if="drawsView" class="rounded-lg bg-gray-50 px-3 py-2 text-xs dark:bg-dark-800/60">
            <div class="flex items-center justify-between text-gray-500 dark:text-gray-400">
              <span>{{ t('admin.settings.features.studioGame.todayBudgetUsed') }}</span>
              <span>{{ (drawsView.budget_usage_percent ?? 0).toFixed(1) }}%</span>
            </div>
            <div class="mt-0.5 font-mono font-semibold text-gray-900 dark:text-white">
              ${{ drawsView.today_budget_usd.toFixed(2) }} / ${{ (drawsView.daily_budget_usd ?? lotteryPolicy.daily_budget_usd).toFixed(0) }} ({{ drawsView.today_draw_count }} 抽)
            </div>
            <div class="mt-1.5 h-1.5 overflow-hidden rounded-full bg-gray-200 dark:bg-dark-700">
              <div
                class="h-full rounded-full transition-[color,background-color,border-color,transform,opacity]"
                :class="(drawsView.budget_usage_percent ?? 0) >= 85 ? 'bg-red-500' : 'bg-emerald-500'"
                :style="{ width: `${Math.min(100, Math.max(0, drawsView.budget_usage_percent ?? 0))}%` }"
              />
            </div>
          </div>
        </div>

        <!-- 7-Day ROI Mini Dashboard -->
        <div
          v-if="drawsView"
          class="mb-4 grid gap-2.5 rounded-xl border border-gray-100 bg-gray-50/70 p-3 text-xs sm:grid-cols-4 dark:border-dark-700 dark:bg-dark-800/40"
        >
          <div>
            <div class="text-gray-500 dark:text-gray-400">{{ t('admin.settings.features.studioGame.roiDraws7d') }}</div>
            <div class="mt-0.5 font-mono text-sm font-semibold text-gray-900 dark:text-white">
              {{ drawsView.last_7d_draw_count ?? 0 }} / {{ drawsView.last_7d_active_users ?? 0 }} 人
            </div>
          </div>
          <div>
            <div class="text-gray-500 dark:text-gray-400">{{ t('admin.settings.features.studioGame.roiReward7d') }}</div>
            <div class="mt-0.5 font-mono text-sm font-semibold text-amber-600 dark:text-amber-400">
              ${{ (drawsView.last_7d_reward_usd ?? 0).toFixed(2) }}
            </div>
          </div>
          <div>
            <div class="text-gray-500 dark:text-gray-400">{{ t('admin.settings.features.studioGame.roiSpend7d') }}</div>
            <div class="mt-0.5 font-mono text-sm font-semibold text-emerald-600 dark:text-emerald-400">
              ${{ (drawsView.last_7d_player_spend_usd ?? 0).toFixed(2) }}
            </div>
          </div>
          <div>
            <div class="text-gray-500 dark:text-gray-400">{{ t('admin.settings.features.studioGame.roiMultiple7d') }}</div>
            <div class="mt-0.5 font-mono text-sm font-semibold text-primary-600 dark:text-primary-400">
              {{ (drawsView.last_7d_roi_multiple ?? 0).toFixed(2) }}x
            </div>
          </div>
        </div>

        <!-- Prize Pool Table -->
        <div class="mb-2 flex items-center justify-between">
          <span class="text-xs font-semibold text-gray-700 dark:text-gray-300">
            {{ t('admin.settings.features.studioGame.prizePoolTitle') }}
          </span>
          <button type="button" class="btn btn-secondary btn-xs" @click="addPrizeRow">
            <Plus :size="13" />
            {{ t('admin.settings.features.studioGame.addPrize') }}
          </button>
        </div>

        <div class="overflow-x-auto">
          <table class="w-full text-left text-xs">
            <thead>
              <tr class="border-b border-gray-200 text-gray-500 dark:border-dark-700">
                <th class="py-2 pr-2">{{ t('admin.settings.features.studioGame.colLabel') }}</th>
                <th class="py-2 pr-2">{{ t('admin.settings.features.studioGame.colKind') }}</th>
                <th class="py-2 pr-2">{{ t('admin.settings.features.studioGame.colValue') }}</th>
                <th class="py-2 pr-2">{{ t('admin.settings.features.studioGame.colWeight') }}</th>
                <th class="py-2 pr-2">{{ t('admin.settings.features.studioGame.colProb') }}</th>
                <th class="py-2 pr-2">{{ t('admin.settings.features.studioGame.colStock') }}</th>
                <th class="py-2 pr-2">{{ t('admin.settings.features.studioGame.colDetail') }}</th>
                <th class="py-2"></th>
              </tr>
            </thead>
            <tbody>
              <tr
                v-for="(prize, idx) in lotteryPolicy.prizes"
                :key="prize.id + '_' + idx"
                class="border-b border-gray-100 dark:border-dark-800"
              >
                <td class="py-1.5 pr-2"><input v-model="prize.label" class="input w-28 py-1 text-xs" /></td>
                <td class="py-1.5 pr-2">
                  <select v-model="prize.kind" class="input w-28 py-1 text-xs" @change="onPrizeKindChange(prize)">
                    <option value="balance">余额 ($)</option>
                    <option value="points">积分</option>
                    <option value="subscription_pass">专属订阅</option>
                    <option value="empty">谢谢参与</option>
                  </select>
                </td>
                <td class="py-1.5 pr-2">
                  <div v-if="prize.kind === 'subscription_pass'" class="flex items-center gap-1.5">
                    <select v-model.number="prize.group_id" class="input w-36 py-1 text-xs">
                      <option :value="0" disabled>选择订阅分组</option>
                      <option v-for="g in subscriptionGroups" :key="g.id" :value="g.id">
                        #{{ g.id }} {{ g.name }}
                      </option>
                    </select>
                    <input
                      v-model.number="prize.duration_hours"
                      type="number"
                      min="1"
                      max="8760"
                      class="input w-16 py-1 text-xs"
                    />
                    <span class="text-gray-500">h</span>
                  </div>
                  <input
                    v-else
                    v-model.number="prize.value"
                    type="number"
                    min="0"
                    step="0.01"
                    class="input w-20 py-1 text-xs"
                    :disabled="prize.kind === 'empty'"
                  />
                </td>
                <td class="py-1.5 pr-2">
                  <input v-model.number="prize.weight" type="number" min="0" class="input w-16 py-1 text-xs" />
                </td>
                <td class="py-1.5 pr-2 font-mono">{{ prizeProbPercent(prize.weight) }}%</td>
                <td class="py-1.5 pr-2">
                  <input v-model.number="prize.daily_stock" type="number" min="0" class="input w-16 py-1 text-xs" />
                </td>
                <td class="py-1.5 pr-2"><input v-model="prize.detail" class="input w-36 py-1 text-xs" /></td>
                <td class="py-1.5 text-right">
                  <button
                    type="button"
                    class="text-red-500 hover:text-red-600 disabled:opacity-30"
                    :disabled="lotteryPolicy.prizes.length <= 1"
                    @click="removePrizeRow(idx)"
                  >
                    <Trash2 :size="14" />
                  </button>
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        <!-- Recent Lottery Draws Audit -->
        <div v-if="drawsView && drawsView.items.length" class="mt-4 border-t border-gray-100 pt-3 dark:border-dark-700">
          <div class="mb-2 text-xs font-semibold text-gray-700 dark:text-gray-300">
            {{ t('admin.settings.features.studioGame.recentDrawsTitle') }}
          </div>
          <div class="max-h-44 overflow-y-auto text-xs">
            <div
              v-for="item in drawsView.items"
              :key="item.id"
              class="flex items-center justify-between border-b border-gray-100 py-1.5 dark:border-dark-800"
            >
              <div>
                <span class="font-medium text-gray-800 dark:text-gray-200">
                  {{ item.userEmail || `#${item.userId}` }}
                </span>
                <span class="ml-2 text-gray-500">{{ item.drawCount }} 抽 · -{{ item.costPoints }} 分</span>
              </div>
              <div class="flex items-center gap-3 font-mono">
                <span v-if="item.rewardUsd > 0" class="text-emerald-600 dark:text-emerald-400">
                  +${{ item.rewardUsd.toFixed(2) }}
                </span>
                <span v-if="item.rewardPoints > 0" class="text-blue-600 dark:text-blue-400">
                  +{{ item.rewardPoints }} 分
                </span>
                <span
                  v-for="(rp, rIdx) in item.results.filter((r) => r.kind === 'subscription_pass')"
                  :key="rIdx"
                  class="text-purple-600 dark:text-purple-400"
                >
                  +{{ rp.durationHours || 0 }}h {{ rp.groupName || `#${rp.groupId}` }}
                </span>
                <span class="text-gray-400">{{ item.createdAt.slice(0, 16).replace('T', ' ') }}</span>
              </div>
            </div>
          </div>
        </div>
      </div>

      <!-- 3. Unified Points Redeem Catalog (Subscription Passes + Balance) -->
      <div v-if="lotteryPolicy" class="rounded-xl border border-gray-200 p-4 dark:border-dark-700">
        <div class="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 class="text-sm font-semibold text-gray-900 dark:text-white">
              {{ t('admin.settings.features.studioGame.redeemTitle') }}
            </h3>
            <p class="text-xs text-gray-500 dark:text-gray-400">
              {{ t('admin.settings.features.studioGame.redeemHint') }}
            </p>
          </div>
          <div class="flex flex-wrap items-center gap-2">
            <button type="button" class="btn btn-secondary btn-xs" @click="addRedeemRow('subscription_pass')">
              <Plus :size="13" />
              {{ t('admin.settings.features.studioGame.addRedeemPass') }}
            </button>
            <button type="button" class="btn btn-secondary btn-xs" @click="addRedeemRow('balance')">
              <Plus :size="13" />
              {{ t('admin.settings.features.studioGame.addRedeemBalance') }}
            </button>
            <button
              type="button"
              class="btn btn-primary btn-sm"
              :disabled="savingLottery || loading"
              @click="handleSaveLottery"
            >
              <Save :size="14" />
              {{ t('admin.settings.features.studioGame.saveLotteryBtn') }}
            </button>
          </div>
        </div>

        <div class="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div class="flex items-center justify-between rounded-lg bg-gray-50 px-3 py-2.5 dark:bg-dark-800/60">
            <span class="text-xs font-medium text-gray-700 dark:text-gray-300">
              {{ t('admin.settings.features.studioGame.redeemEnabled') }}
            </span>
            <Toggle v-model="lotteryPolicy.redeem_enabled" />
          </div>

          <div>
            <label class="mb-1 block text-xs text-gray-500 dark:text-gray-400">
              {{ t('admin.settings.features.studioGame.redeemDailyLimit') }}
            </label>
            <input v-model.number="lotteryPolicy.redeem_daily_limit" type="number" min="1" max="100" class="input w-full" />
          </div>
        </div>

        <div
          v-if="subscriptionGroups.length === 0"
          class="mb-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800 dark:border-amber-800/40 dark:bg-amber-900/20 dark:text-amber-300"
        >
          {{ t('admin.settings.features.studioGame.noSubscriptionGroups') }}
        </div>

        <div class="overflow-x-auto">
          <table class="w-full text-left text-xs">
            <thead>
              <tr class="border-b border-gray-200 text-gray-500 dark:border-dark-700">
                <th class="py-2 pr-2">{{ t('admin.settings.features.studioGame.colLabel') }}</th>
                <th class="py-2 pr-2">{{ t('admin.settings.features.studioGame.redeemColType') }}</th>
                <th class="py-2 pr-2">{{ t('admin.settings.features.studioGame.redeemColCost') }}</th>
                <th class="py-2 pr-2">{{ t('admin.settings.features.studioGame.redeemColGrant') }}</th>
                <th class="py-2 pr-2">{{ t('admin.settings.features.studioGame.colDetail') }}</th>
                <th class="py-2"></th>
              </tr>
            </thead>
            <tbody>
              <tr
                v-for="(item, idx) in (lotteryPolicy.redeem_items || [])"
                :key="item.id + '_' + idx"
                class="border-b border-gray-100 dark:border-dark-800"
              >
                <td class="py-1.5 pr-2"><input v-model="item.label" class="input w-36 py-1 text-xs" /></td>
                <td class="py-1.5 pr-2">
                  <select v-model="item.kind" class="input w-28 py-1 text-xs" @change="onRedeemKindChange(item)">
                    <option value="subscription_pass">专属订阅</option>
                    <option value="balance">余额直兑 ($)</option>
                  </select>
                </td>
                <td class="py-1.5 pr-2">
                  <input v-model.number="item.cost_points" type="number" min="1" max="1000000" class="input w-20 py-1 text-xs" />
                </td>
                <td class="py-1.5 pr-2">
                  <div v-if="item.kind === 'subscription_pass'" class="flex items-center gap-1.5">
                    <select v-model.number="item.group_id" class="input w-40 py-1 text-xs">
                      <option :value="0" disabled>选择订阅分组</option>
                      <option v-for="g in subscriptionGroups" :key="g.id" :value="g.id">
                        #{{ g.id }} {{ g.name }}
                      </option>
                    </select>
                    <input
                      v-model.number="item.duration_hours"
                      type="number"
                      min="1"
                      max="8760"
                      class="input w-16 py-1 text-xs"
                    />
                    <span class="text-gray-500">小时</span>
                  </div>
                  <div v-else class="flex items-center gap-1">
                    <span class="text-gray-500">$</span>
                    <input
                      v-model.number="item.reward_usd"
                      type="number"
                      min="0.01"
                      max="500"
                      step="0.01"
                      class="input w-24 py-1 text-xs"
                    />
                  </div>
                </td>
                <td class="py-1.5 pr-2"><input v-model="item.detail" class="input w-48 py-1 text-xs" /></td>
                <td class="py-1.5 text-right">
                  <button
                    type="button"
                    class="text-red-500 hover:text-red-600 disabled:opacity-30"
                    :disabled="(lotteryPolicy.redeem_items || []).length <= 1"
                    @click="removeRedeemRow(idx)"
                  >
                    <Trash2 :size="14" />
                  </button>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </div>
  </div>
</template>
