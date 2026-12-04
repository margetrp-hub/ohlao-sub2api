<template>
  <div class="card" data-testid="inbound-ip-access-card">
    <div
      class="flex flex-col gap-3 border-b border-gray-100 px-6 py-4 dark:border-dark-700 sm:flex-row sm:items-center sm:justify-between"
    >
      <div>
        <div class="flex items-center gap-2">
          <Icon name="shield" size="md" class="text-primary-500" />
          <h2 class="text-lg font-semibold text-gray-900 dark:text-white">
            入站 IP 访问控制与白名单申请
          </h2>
        </div>
        <p class="mt-1 text-sm text-gray-500 dark:text-gray-400">
          全站入口统一黑白名单拦截（覆盖橙云与灰云直连域）、无效 API Key 滥用热调节、用户实充自动审批白名单与 Cloudflare 双向同步。
        </p>
      </div>
      <div class="flex flex-wrap items-center gap-2">
        <button
          type="button"
          class="btn btn-secondary btn-sm"
          :disabled="loading || saving || syncing"
          @click="loadSettings"
        >
          <RefreshCw :size="14" :class="{ 'animate-spin': loading }" />
          <span>刷新</span>
        </button>
        <button
          type="button"
          data-testid="inbound-ip-save"
          class="btn btn-primary btn-sm"
          :disabled="loading || saving"
          @click="saveSettings"
        >
          {{ saving ? "保存中..." : "保存全部设置" }}
        </button>
      </div>
    </div>

    <div class="space-y-6 p-6">
      <div v-if="loading && !loadedOnce" class="flex items-center gap-2 text-sm text-gray-500">
        <div class="h-4 w-4 animate-spin rounded-full border-b-2 border-primary-600"></div>
        <span>加载入站 IP 控制配置...</span>
      </div>

      <template v-else>
        <!-- 总开关与防自锁当前会话提示 -->
        <div
          class="flex flex-col gap-3 rounded-lg border border-gray-100 bg-gray-50/70 p-4 dark:border-dark-700 dark:bg-dark-900/40 sm:flex-row sm:items-center sm:justify-between"
        >
          <div>
            <div class="flex items-center gap-2">
              <span class="font-medium text-gray-900 dark:text-white">启用全站入站 IP 黑白名单控制</span>
              <span
                v-if="currentClientIp"
                class="rounded bg-gray-200/80 px-2 py-0.5 font-mono text-xs text-gray-700 dark:bg-dark-700 dark:text-gray-300"
              >
                当前IP: {{ currentClientIp }}
              </span>
            </div>
            <p class="mt-1 text-xs text-gray-500 dark:text-gray-400">
              白名单优先级高于黑名单且豁免公开接口 IP 限流；无效 API Key 拦截与账号鉴权始终严格执行，禁止封禁回环/内网/Cloudflare 回源段。
            </p>
          </div>
          <div class="flex items-center gap-3">
            <button
              v-if="currentClientIp && !isCurrentIpTrusted"
              type="button"
              class="btn btn-secondary btn-sm whitespace-nowrap"
              @click="addCurrentIpToTrusted"
            >
              + 当前 IP 加白
            </button>
            <Toggle v-model="form.enabled" />
          </div>
        </div>

        <!-- 1. 可信白名单 + 封禁黑名单 -->
        <div class="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <!-- 可信白名单 -->
          <div class="rounded-lg border border-gray-200 p-4 dark:border-dark-700">
            <div class="mb-3 flex items-center justify-between">
              <div>
                <h3 class="text-sm font-semibold text-gray-900 dark:text-white">
                  管理员可信 IP / CIDR 白名单（{{ form.trusted_ips.length }}）
                </h3>
                <p class="text-xs text-gray-500 dark:text-gray-400">
                  适合自家 VPS、拨号探针与管理出口；支持单个 IP 或 CIDR（如 203.0.113.0/24）。
                </p>
              </div>
            </div>
            <div class="mb-3 flex gap-2">
              <input
                v-model.trim="newTrustedIp"
                data-testid="trusted-ip-input"
                type="text"
                class="input flex-1 text-sm"
                placeholder="输入公网 IP 或 CIDR"
                @keyup.enter.prevent="addTrustedIp"
              />
              <button
                type="button"
                data-testid="trusted-ip-add"
                class="btn btn-secondary btn-sm shrink-0"
                @click="addTrustedIp"
              >
                添加
              </button>
            </div>
            <div v-if="form.trusted_ips.length === 0" class="py-3 text-xs text-gray-400">
              暂无管理员可信白名单条目
            </div>
            <div v-else class="flex flex-wrap gap-2">
              <span
                v-for="ip in form.trusted_ips"
                :key="ip"
                class="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 font-mono text-xs text-emerald-700 dark:border-emerald-800/70 dark:bg-emerald-900/20 dark:text-emerald-300"
              >
                <span>{{ ip }}</span>
                <button
                  type="button"
                  class="rounded-full p-0.5 hover:bg-emerald-200/60 dark:hover:bg-emerald-800/50"
                  title="移除"
                  @click="removeTrustedIp(ip)"
                >
                  <X :size="12" />
                </button>
              </span>
            </div>
          </div>

          <!-- 封禁黑名单 -->
          <div class="rounded-lg border border-gray-200 p-4 dark:border-dark-700">
            <div class="mb-3 flex items-center justify-between">
              <div>
                <h3 class="text-sm font-semibold text-gray-900 dark:text-white">
                  全域名封禁 IP / CIDR 黑名单（{{ form.blocked_ips.length }}）
                </h3>
                <p class="text-xs text-gray-500 dark:text-gray-400">
                  保存后在橙云与灰云域入口均返回 403；若开启 Cloudflare 同步会自动推送边缘封禁。
                </p>
              </div>
            </div>
            <div class="mb-3 grid grid-cols-1 gap-2 sm:grid-cols-[1fr_1fr_auto]">
              <input
                v-model.trim="newBlockedIp"
                data-testid="blocked-ip-input"
                type="text"
                class="input text-sm"
                placeholder="IP 或 CIDR（至少 /16）"
              />
              <input
                v-model.trim="newBlockedNote"
                data-testid="blocked-note-input"
                type="text"
                class="input text-sm"
                placeholder="封禁原因备注"
                @keyup.enter.prevent="addBlockedIp"
              />
              <button
                type="button"
                data-testid="blocked-ip-add"
                class="btn btn-secondary btn-sm shrink-0"
                @click="addBlockedIp"
              >
                封禁
              </button>
            </div>
            <div v-if="form.blocked_ips.length === 0" class="py-3 text-xs text-gray-400">
              暂无封禁 IP 记录（可点击下方「从 CF 拉取」同步现有 Cloudflare 规则）
            </div>
            <div v-else class="max-h-52 space-y-2 overflow-y-auto pr-1">
              <div
                v-for="item in form.blocked_ips"
                :key="item.value"
                class="flex items-center justify-between gap-2 rounded-md border border-gray-100 bg-gray-50/70 px-3 py-2 text-xs dark:border-dark-700 dark:bg-dark-900/40"
              >
                <div class="min-w-0 flex-1">
                  <div class="flex items-center gap-2">
                    <span class="font-mono font-medium text-rose-700 dark:text-rose-300">
                      {{ item.value }}
                    </span>
                    <span
                      v-if="item.cf_rule_id"
                      class="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-medium text-amber-800 dark:bg-amber-900/40 dark:text-amber-300"
                    >
                      CF已同步
                    </span>
                  </div>
                  <p v-if="item.note" class="mt-0.5 truncate text-gray-500 dark:text-gray-400">
                    {{ item.note }}
                  </p>
                </div>
                <button
                  type="button"
                  class="btn btn-secondary btn-sm shrink-0"
                  @click="removeBlockedIp(item.value)"
                >
                  解封
                </button>
              </div>
            </div>
          </div>
        </div>

        <!-- 2. 无效 API Key 防滥用阈值调节 -->
        <div class="rounded-lg border border-gray-200 p-4 dark:border-dark-700">
          <div class="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h3 class="text-sm font-semibold text-gray-900 dark:text-white">
                无效 API Key 滥用拦截（实时热生效）
              </h3>
              <p class="text-xs text-gray-500 dark:text-gray-400">
                网关查库前按来源 IP 自动临时封禁 429，不接受白名单豁免。当前实时统计：已拦截
                <strong class="font-mono">{{ abuseHealth.rejected }}</strong> 次 / 触发封禁
                <strong class="font-mono">{{ abuseHealth.blocks }}</strong> 次 / 追踪桶
                <strong class="font-mono">{{ abuseHealth.tracked }}/{{ abuseHealth.capacity }}</strong>
              </p>
            </div>
            <Toggle v-model="form.invalid_auth_abuse.enabled" />
          </div>
          <div
            v-if="form.invalid_auth_abuse.enabled"
            class="mt-4 grid grid-cols-1 gap-4 border-t border-gray-100 pt-4 dark:border-dark-700 sm:grid-cols-3"
          >
            <div>
              <label class="mb-1 block text-xs font-medium text-gray-700 dark:text-gray-300">
                触发阈值（次，10~10000）
              </label>
              <input
                v-model.number="form.invalid_auth_abuse.threshold"
                type="number"
                min="10"
                max="10000"
                class="input w-full text-sm"
              />
            </div>
            <div>
              <label class="mb-1 block text-xs font-medium text-gray-700 dark:text-gray-300">
                统计窗口（秒，1~3600）
              </label>
              <input
                v-model.number="form.invalid_auth_abuse.window_seconds"
                type="number"
                min="1"
                max="3600"
                class="input w-full text-sm"
              />
            </div>
            <div>
              <label class="mb-1 block text-xs font-medium text-gray-700 dark:text-gray-300">
                封禁时长（秒，1~3600）
              </label>
              <input
                v-model.number="form.invalid_auth_abuse.block_seconds"
                type="number"
                min="1"
                max="3600"
                class="input w-full text-sm"
              />
            </div>
          </div>
        </div>

        <!-- 3. 用户自助申请与实充自动审批 + Cloudflare 自动同步 -->
        <div class="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <!-- 用户自助策略 -->
          <div class="rounded-lg border border-gray-200 p-4 dark:border-dark-700">
            <div class="flex items-center justify-between">
              <div>
                <h3 class="text-sm font-semibold text-gray-900 dark:text-white">
                  用户自助白名单申请（左侧菜单）
                </h3>
                <p class="text-xs text-gray-500 dark:text-gray-400">
                  按用户累计真实充值额度自动计算可秒批数量（如充 100 批 1 个）。
                </p>
              </div>
              <Toggle v-model="form.self_service.enabled" />
            </div>
            <div class="mt-4 space-y-3 border-t border-gray-100 pt-3 dark:border-dark-700">
              <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label class="mb-1 block text-xs font-medium text-gray-700 dark:text-gray-300">
                    每充多少批 1 个 IP（0=全人工审）
                  </label>
                  <input
                    v-model.number="form.self_service.recharge_per_slot"
                    data-testid="self-service-recharge-per-slot"
                    type="number"
                    min="0"
                    step="1"
                    class="input w-full text-sm"
                  />
                </div>
                <div>
                  <label class="mb-1 block text-xs font-medium text-gray-700 dark:text-gray-300">
                    单用户上限（1~50 个）
                  </label>
                  <input
                    v-model.number="form.self_service.max_slots_per_user"
                    type="number"
                    min="1"
                    max="50"
                    class="input w-full text-sm"
                  />
                </div>
              </div>
              <div class="flex items-center justify-between pt-1">
                <span class="text-xs text-gray-700 dark:text-gray-300">
                  超出自动配额时允许提交人工审核
                </span>
                <Toggle v-model="form.self_service.allow_manual_review" />
              </div>
              <div class="flex items-center justify-between">
                <span class="text-xs text-gray-700 dark:text-gray-300">
                  将已批准白名单同步写入 Cloudflare Allowlist
                </span>
                <Toggle v-model="form.self_service.sync_whitelist_to_cloudflare" />
              </div>
            </div>
          </div>

          <!-- Cloudflare 同步配置 -->
          <div class="rounded-lg border border-gray-200 p-4 dark:border-dark-700">
            <div class="flex items-center justify-between">
              <div>
                <h3 class="text-sm font-semibold text-gray-900 dark:text-white">
                  Cloudflare IP Access Rules 自动同步
                </h3>
                <p class="text-xs text-gray-500 dark:text-gray-400">
                  封禁/加白及审批通过后自动调用 Cloudflare API，橙云边缘即时生效。
                </p>
              </div>
              <Toggle v-model="form.cloudflare.enabled" />
            </div>

            <div
              v-if="!encryptionKeyConfigured"
              class="mt-3 rounded border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-800 dark:border-amber-800 dark:bg-amber-900/20 dark:text-amber-300"
            >
              当前未检测到固定 TOTP_ENCRYPTION_KEY，无法加密存储新 CF API Token。
            </div>

            <div class="mt-4 space-y-3 border-t border-gray-100 pt-3 dark:border-dark-700">
              <div>
                <label class="mb-1 block text-xs font-medium text-gray-700 dark:text-gray-300">
                  Cloudflare Zone ID（32 位十六进制）
                </label>
                <input
                  v-model.trim="form.cloudflare.zone_id"
                  type="text"
                  class="input w-full font-mono text-sm"
                  placeholder="例如 1856ba965c4984425814850fcf62d267"
                />
              </div>
              <div>
                <div class="mb-1 flex items-center justify-between">
                  <label class="text-xs font-medium text-gray-700 dark:text-gray-300">
                    Cloudflare API Token（需 Firewall Access Rules 读写）
                  </label>
                  <button
                    v-if="cfStatus.api_token_configured"
                    type="button"
                    class="text-xs text-rose-600 hover:underline dark:text-rose-400"
                    @click="clearTokenRequested = true"
                  >
                    {{ clearTokenRequested ? "将在保存后清空" : "清空已存 Token" }}
                  </button>
                </div>
                <input
                  v-model.trim="cfTokenInput"
                  type="password"
                  autocomplete="new-password"
                  class="input w-full text-sm"
                  :placeholder="cfStatus.api_token_configured ? '已加密保存，留空则保留当前 Token' : '粘贴 Cloudflare API Token'"
                  @input="clearTokenRequested = false"
                />
              </div>
              <div
                v-if="cfStatus.last_sync_message"
                class="rounded bg-gray-50 px-3 py-2 text-xs text-gray-600 dark:bg-dark-900/50 dark:text-gray-300"
              >
                <div>{{ cfStatus.last_sync_message }}</div>
                <div v-if="cfStatus.last_synced_at" class="mt-0.5 text-[11px] text-gray-400">
                  最近同步：{{ cfStatus.last_synced_at }}
                </div>
              </div>
              <div class="flex flex-wrap gap-2 pt-1">
                <button
                  type="button"
                  data-testid="cf-sync-pull"
                  class="btn btn-secondary btn-sm"
                  :disabled="syncing || !cfReadyToSync"
                  @click="triggerSync('pull')"
                >
                  从 CF 拉取黑名单
                </button>
                <button
                  type="button"
                  data-testid="cf-sync-both"
                  class="btn btn-secondary btn-sm"
                  :disabled="syncing || !cfReadyToSync"
                  @click="triggerSync('both')"
                >
                  {{ syncing ? "同步中..." : "立即双向同步" }}
                </button>
                <button
                  type="button"
                  data-testid="cf-sync-push"
                  class="btn btn-secondary btn-sm"
                  :disabled="syncing || !cfReadyToSync"
                  @click="triggerSync('push')"
                >
                  推送到 CF
                </button>
              </div>
            </div>
          </div>
        </div>

        <!-- 4. 用户提交白名单审核与管理表 -->
        <div class="rounded-lg border border-gray-200 p-4 dark:border-dark-700">
          <div class="mb-3 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h3 class="text-sm font-semibold text-gray-900 dark:text-white">
                用户自助白名单申请列表（{{ userEntries.length }}）
              </h3>
              <p class="text-xs text-gray-500 dark:text-gray-400">
                满足充值配额的申请已自动生效；超额申请可在此手动通过、拒绝或清理。
              </p>
            </div>
            <div class="flex flex-wrap gap-1.5">
              <button
                v-for="tab in filterTabs"
                :key="tab.value"
                type="button"
                class="rounded-md px-2.5 py-1 text-xs font-medium transition-colors"
                :class="
                  entryFilter === tab.value
                    ? 'bg-primary-600 text-white'
                    : 'bg-gray-100 text-gray-600 hover:bg-gray-200 dark:bg-dark-700 dark:text-gray-300'
                "
                @click="entryFilter = tab.value"
              >
                {{ tab.label }} ({{ tab.count }})
              </button>
            </div>
          </div>

          <div v-if="filteredEntries.length === 0" class="py-6 text-center text-xs text-gray-400">
            当前筛选条件下暂无用户白名单记录
          </div>

          <div v-else class="overflow-x-auto">
            <table class="min-w-full divide-y divide-gray-200 text-xs dark:divide-dark-700">
              <thead class="bg-gray-50 dark:bg-dark-900/50">
                <tr>
                  <th class="px-3 py-2 text-left font-medium text-gray-500">用户</th>
                  <th class="px-3 py-2 text-left font-medium text-gray-500">公网 IP</th>
                  <th class="px-3 py-2 text-left font-medium text-gray-500">备注</th>
                  <th class="px-3 py-2 text-left font-medium text-gray-500">状态</th>
                  <th class="px-3 py-2 text-left font-medium text-gray-500">CF同步</th>
                  <th class="px-3 py-2 text-right font-medium text-gray-500">操作</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-gray-100 dark:divide-dark-700">
                <tr v-for="entry in filteredEntries" :key="entry.id">
                  <td class="px-3 py-2 text-gray-700 dark:text-gray-200">
                    <div>{{ entry.user_email || `User #${entry.user_id}` }}</div>
                    <div class="text-[11px] text-gray-400">ID: {{ entry.user_id }}</div>
                  </td>
                  <td class="px-3 py-2 font-mono font-medium text-gray-900 dark:text-white">
                    {{ entry.ip }}
                  </td>
                  <td class="max-w-[200px] truncate px-3 py-2 text-gray-500 dark:text-gray-400">
                    {{ entry.note || "-" }}
                  </td>
                  <td class="px-3 py-2">
                    <span
                      class="inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-medium"
                      :class="statusBadgeClass(entry.status)"
                    >
                      {{ statusText(entry) }}
                    </span>
                  </td>
                  <td class="px-3 py-2 text-gray-500 dark:text-gray-400">
                    {{ entry.cf_rule_id ? "已同步" : "-" }}
                  </td>
                  <td class="px-3 py-2 text-right">
                    <div class="inline-flex items-center gap-1.5">
                      <button
                        v-if="entry.status !== 'approved'"
                        type="button"
                        class="btn btn-primary btn-sm"
                        :disabled="reviewingId === entry.id"
                        @click="reviewEntry(entry.id, 'approve')"
                      >
                        通过
                      </button>
                      <button
                        v-if="entry.status === 'pending'"
                        type="button"
                        class="btn btn-secondary btn-sm"
                        :disabled="reviewingId === entry.id"
                        @click="reviewEntry(entry.id, 'reject')"
                      >
                        拒绝
                      </button>
                      <button
                        type="button"
                        class="btn btn-secondary btn-sm"
                        :disabled="reviewingId === entry.id"
                        @click="reviewEntry(entry.id, 'delete')"
                      >
                        删除
                      </button>
                    </div>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </template>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref } from "vue";
import { RefreshCw, X } from "@lucide/vue";
import Icon from "@/components/icons/Icon.vue";
import Toggle from "@/components/common/Toggle.vue";
import { useAppStore } from "@/stores";
import { extractApiErrorMessage } from "@/utils/apiError";
import {
  getInboundIPAccessSettings,
  reviewUserIPWhitelistEntry,
  syncInboundIPAccessCloudflare,
  updateInboundIPAccessSettings,
  type BlockedIPEntry,
  type InboundIPAccessAdminView,
  type InvalidAuthAbuseHealth,
  type UserIPWhitelistEntry,
} from "@/api/admin/ipAccess";

const appStore = useAppStore();

const loading = ref(false);
const loadedOnce = ref(false);
const saving = ref(false);
const syncing = ref(false);
const reviewingId = ref("");

const currentClientIp = ref("");
const encryptionKeyConfigured = ref(true);
const newTrustedIp = ref("");
const newBlockedIp = ref("");
const newBlockedNote = ref("");
const cfTokenInput = ref("");
const clearTokenRequested = ref(false);
const entryFilter = ref<"all" | "pending" | "approved" | "rejected">("all");
const userEntries = ref<UserIPWhitelistEntry[]>([]);

const abuseHealth = reactive<InvalidAuthAbuseHealth>({
  enabled: true,
  tracked: 0,
  capacity: 16384,
  recorded: 0,
  blocks: 0,
  rejected: 0,
  expired: 0,
  overflowed: 0,
  global_blocked: 0,
});

const cfStatus = reactive({
  api_token_configured: false,
  last_synced_at: "",
  last_sync_status: "",
  last_sync_message: "",
});

const form = reactive({
  enabled: true,
  trusted_ips: [] as string[],
  blocked_ips: [] as BlockedIPEntry[],
  invalid_auth_abuse: {
    enabled: true,
    threshold: 120,
    window_seconds: 60,
    block_seconds: 60,
    capacity: 16384,
  },
  self_service: {
    enabled: true,
    recharge_per_slot: 100,
    max_slots_per_user: 5,
    allow_manual_review: true,
    sync_whitelist_to_cloudflare: true,
  },
  cloudflare: {
    enabled: false,
    zone_id: "",
  },
});

const isCurrentIpTrusted = computed(() =>
  Boolean(currentClientIp.value && form.trusted_ips.includes(currentClientIp.value)),
);

const cfReadyToSync = computed(() =>
  Boolean(form.cloudflare.zone_id && cfStatus.api_token_configured),
);

const filterTabs = computed(() => {
  const counts = { all: userEntries.value.length, pending: 0, approved: 0, rejected: 0 };
  for (const e of userEntries.value) {
    if (e.status === "pending") counts.pending++;
    else if (e.status === "approved") counts.approved++;
    else if (e.status === "rejected") counts.rejected++;
  }
  return [
    { value: "all" as const, label: "全部", count: counts.all },
    { value: "pending" as const, label: "待审核", count: counts.pending },
    { value: "approved" as const, label: "已生效", count: counts.approved },
    { value: "rejected" as const, label: "已拒绝", count: counts.rejected },
  ];
});

const filteredEntries = computed(() =>
  entryFilter.value === "all"
    ? userEntries.value
    : userEntries.value.filter((e) => e.status === entryFilter.value),
);

function applyView(view: InboundIPAccessAdminView) {
  form.enabled = Boolean(view.enabled);
  form.trusted_ips = Array.isArray(view.trusted_ips) ? [...view.trusted_ips] : [];
  form.blocked_ips = Array.isArray(view.blocked_ips)
    ? view.blocked_ips.map((b) => ({ ...b }))
    : [];
  if (view.invalid_auth_abuse) {
    Object.assign(form.invalid_auth_abuse, view.invalid_auth_abuse);
  }
  if (view.invalid_auth_abuse_health) {
    Object.assign(abuseHealth, view.invalid_auth_abuse_health);
  }
  if (view.self_service) {
    Object.assign(form.self_service, view.self_service);
  }
  if (view.cloudflare) {
    form.cloudflare.enabled = Boolean(view.cloudflare.enabled);
    form.cloudflare.zone_id = view.cloudflare.zone_id || "";
    cfStatus.api_token_configured = Boolean(view.cloudflare.api_token_configured);
    cfStatus.last_synced_at = view.cloudflare.last_synced_at || "";
    cfStatus.last_sync_status = view.cloudflare.last_sync_status || "";
    cfStatus.last_sync_message = view.cloudflare.last_sync_message || "";
  }
  currentClientIp.value = view.current_client_ip || "";
  encryptionKeyConfigured.value = view.encryption_key_configured !== false;
  userEntries.value = Array.isArray(view.user_entries) ? view.user_entries : [];
}

async function loadSettings() {
  loading.value = true;
  try {
    const view = await getInboundIPAccessSettings();
    if (view) applyView(view);
  } catch (err) {
    if (loadedOnce.value) {
      appStore.showError(extractApiErrorMessage(err, "加载入站 IP 访问控制失败"));
    }
  } finally {
    loading.value = false;
    loadedOnce.value = true;
  }
}

function addCurrentIpToTrusted() {
  if (!currentClientIp.value || form.trusted_ips.includes(currentClientIp.value)) return;
  form.trusted_ips.push(currentClientIp.value);
}

function addTrustedIp() {
  const val = newTrustedIp.value.trim();
  if (!val) return;
  if (!form.trusted_ips.includes(val)) {
    form.trusted_ips.push(val);
  }
  newTrustedIp.value = "";
}

function removeTrustedIp(val: string) {
  form.trusted_ips = form.trusted_ips.filter((x) => x !== val);
}

function addBlockedIp() {
  const val = newBlockedIp.value.trim();
  if (!val) return;
  if (!form.blocked_ips.some((b) => b.value === val)) {
    form.blocked_ips.unshift({
      value: val,
      note: newBlockedNote.value.trim(),
      created_at: new Date().toISOString(),
    });
  }
  newBlockedIp.value = "";
  newBlockedNote.value = "";
}

function removeBlockedIp(val: string) {
  form.blocked_ips = form.blocked_ips.filter((b) => b.value !== val);
}

async function saveSettings() {
  saving.value = true;
  try {
    const view = await updateInboundIPAccessSettings({
      enabled: form.enabled,
      trusted_ips: form.trusted_ips,
      blocked_ips: form.blocked_ips,
      invalid_auth_abuse: { ...form.invalid_auth_abuse },
      self_service: { ...form.self_service },
      cloudflare: {
        enabled: form.cloudflare.enabled,
        zone_id: form.cloudflare.zone_id,
        api_token: cfTokenInput.value || undefined,
        clear_api_token: clearTokenRequested.value || undefined,
      },
    });
    if (view) {
      applyView(view);
      cfTokenInput.value = "";
      clearTokenRequested.value = false;
      appStore.showSuccess(
        view.sync_result?.message || "入站 IP 访问控制配置已保存",
      );
    }
  } catch (err) {
    appStore.showError(extractApiErrorMessage(err, "保存入站 IP 访问控制配置失败"));
  } finally {
    saving.value = false;
  }
}

async function triggerSync(direction: "push" | "pull" | "both") {
  syncing.value = true;
  try {
    const view = await syncInboundIPAccessCloudflare(direction);
    if (view) {
      applyView(view);
      appStore.showSuccess(view.sync_result?.message || "Cloudflare 同步完成");
    }
  } catch (err) {
    appStore.showError(extractApiErrorMessage(err, "Cloudflare 同步失败"));
  } finally {
    syncing.value = false;
  }
}

async function reviewEntry(id: string, action: "approve" | "reject" | "delete") {
  reviewingId.value = id;
  try {
    const res = await reviewUserIPWhitelistEntry(id, action, action === "reject" ? "未通过审核" : "");
    if (res?.overview) applyView(res.overview);
    appStore.showSuccess(
      action === "approve" ? "已批准该白名单申请" : action === "reject" ? "已拒绝该申请" : "已删除记录",
    );
  } catch (err) {
    appStore.showError(extractApiErrorMessage(err, "操作失败"));
  } finally {
    reviewingId.value = "";
  }
}

function statusBadgeClass(status: UserIPWhitelistEntry["status"]) {
  if (status === "approved") {
    return "bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-300";
  }
  if (status === "pending") {
    return "bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-300";
  }
  return "bg-rose-100 text-rose-700 dark:bg-rose-900/30 dark:text-rose-300";
}

function statusText(entry: UserIPWhitelistEntry) {
  if (entry.status === "approved") return entry.auto_approved ? "自动审批生效" : "人工审批生效";
  if (entry.status === "pending") return "待审核";
  return "已拒绝";
}

onMounted(() => {
  loadSettings();
});
</script>
