<template>
  <section class="w-full space-y-5">
    <!-- 顶部主控区 -->
    <header
      class="rounded-3xl bg-white p-5 shadow-sm ring-1 ring-gray-900/5 dark:bg-dark-800 dark:ring-dark-700 sm:p-6"
    >
      <div class="flex flex-wrap items-start justify-between gap-4">
        <div class="min-w-0">
          <div class="flex flex-wrap items-center gap-2">
            <span
              class="inline-flex h-8 w-8 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600 dark:bg-indigo-900/30 dark:text-indigo-300"
            >
              <Icon name="sparkles" size="sm" />
            </span>
            <h2 class="text-lg font-bold tracking-tight text-gray-900 dark:text-white">
              {{ isZh ? 'GPT 分组降智动态监控' : 'GPT Group Dynamic Degradation Probe' }}
            </h2>
            <span
              class="inline-flex items-center gap-1 rounded-full bg-gray-100 px-2.5 py-0.5 text-[11px] font-semibold text-gray-600 dark:bg-dark-700 dark:text-dark-300"
            >
              <Icon name="lock" size="xs" />
              {{ isZh ? '仅管理员私有 · 不对外公开' : 'Admin Private · Never Public' }}
            </span>
          </div>
          <p class="mt-2 max-w-3xl text-xs leading-relaxed text-gray-500 dark:text-dark-400">
            {{
              isZh
                ? '每次使用加密级随机数动态生成 4 维防背题探针（多条件逻辑推理 / 多步精确算术 / 边界代码追踪 / 严格裸 JSON 协议），直连真实 OpenAI 上游号池并同步检测思考深度（reasoning_tokens）骤降与上游模型偷换。总开关关闭时后台零请求消耗。'
                : 'Generates fresh crypto-random 4D anti-memorization probes (Logic / Math / Code Trace / Strict JSON) over your real OpenAI pool while tracking reasoning_tokens drops and model name downgrades. Zero background upstream traffic when disabled.'
            }}
          </p>
        </div>

        <div class="flex flex-wrap items-center gap-2">
          <button
            type="button"
            class="btn btn-secondary"
            :disabled="loading"
            @click="fetchOverview"
          >
            <Icon name="refresh" size="sm" :class="loading ? 'animate-spin' : ''" />
            {{ isZh ? '刷新' : 'Refresh' }}
          </button>
          <button
            type="button"
            class="btn btn-secondary"
            @click="showConfig = !showConfig"
          >
            <Icon name="cog" size="sm" />
            {{ showConfig ? (isZh ? '收起配置' : 'Hide Config') : (isZh ? '参数配置' : 'Configure') }}
          </button>
          <button
            type="button"
            class="btn btn-primary"
            :disabled="runningAll || runningGroupId !== null || Boolean(overview?.running)"
            @click="handleRunNow(0)"
          >
            <Icon
              name="play"
              size="sm"
              :class="runningAll || overview?.running ? 'animate-spin' : ''"
            />
            {{
              runningAll || overview?.running
                ? isZh
                  ? '全量巡检中…'
                  : 'Probing All…'
                : isZh
                  ? '立即全量检测'
                  : 'Probe All Groups'
            }}
          </button>
        </div>
      </div>

      <!-- 快捷双开关：总开关 + OPS 面板展示开关 -->
      <div
        v-if="draft"
        class="mt-5 grid grid-cols-1 gap-3 border-t border-gray-100 pt-4 dark:border-dark-700 md:grid-cols-2"
      >
        <div
          class="flex items-center justify-between gap-4 rounded-2xl border border-gray-100 bg-gray-50/70 px-4 py-3 dark:border-dark-700 dark:bg-dark-900/40"
        >
          <div class="min-w-0">
            <div class="flex items-center gap-2">
              <strong class="text-sm font-semibold text-gray-900 dark:text-white">
                {{ isZh ? '后台自动定时巡检' : 'Background Auto-Probe' }}
              </strong>
              <span
                class="rounded-full px-2 py-0.5 text-[11px] font-medium"
                :class="
                  draft.enabled
                    ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300'
                    : 'bg-gray-200/80 text-gray-600 dark:bg-dark-700 dark:text-dark-300'
                "
              >
                {{ draft.enabled ? (isZh ? '已开启' : 'Enabled') : (isZh ? '已关闭' : 'Off') }}
              </span>
            </div>
            <p class="mt-0.5 text-xs text-gray-500 dark:text-dark-400">
              {{
                draft.enabled
                  ? isZh
                    ? `每 ${draft.interval_minutes} 分钟自动轮询抽检各 GPT 分组，不影响用户计费与用量。`
                    : `Automatically samples GPT groups every ${draft.interval_minutes} min without affecting billing.`
                  : isZh
                    ? '已暂停后台定时任务（0 上游消耗），你仍可随时点击上方按钮手动抽检。'
                    : 'Scheduled polling paused (0 upstream calls). Manual checks remain available anytime.'
              }}
            </p>
          </div>
          <Toggle
            :model-value="draft.enabled"
            :disabled="saving"
            @update:model-value="handleQuickToggle('enabled', $event)"
          />
        </div>

        <div
          class="flex items-center justify-between gap-4 rounded-2xl border border-gray-100 bg-gray-50/70 px-4 py-3 dark:border-dark-700 dark:bg-dark-900/40"
        >
          <div class="min-w-0">
            <div class="flex items-center gap-2">
              <strong class="text-sm font-semibold text-gray-900 dark:text-white">
                {{ isZh ? '在 OPS 运维监控看板展示' : 'Show Summary in OPS Dashboard' }}
              </strong>
              <span
                class="rounded-full px-2 py-0.5 text-[11px] font-medium"
                :class="
                  draft.show_in_ops
                    ? 'bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-300'
                    : 'bg-gray-200/80 text-gray-600 dark:bg-dark-700 dark:text-dark-300'
                "
              >
                {{ draft.show_in_ops ? (isZh ? '展示中' : 'Visible') : (isZh ? '已收起' : 'Hidden') }}
              </span>
            </div>
            <p class="mt-0.5 text-xs text-gray-500 dark:text-dark-400">
              {{
                isZh
                  ? '同步在 /admin/ops 顶部展示精简 GPT 降智状态胶囊，支持在 OPS 直接开关与一键重测。'
                  : 'Embeds a compact GPT quality widget inside /admin/ops with quick toggle & one-click run.'
              }}
            </p>
          </div>
          <Toggle
            :model-value="draft.show_in_ops"
            :disabled="saving"
            @update:model-value="handleQuickToggle('show_in_ops', $event)"
          />
        </div>
      </div>

      <!-- 可折叠高级配置表单 -->
      <div
        v-if="showConfig && draft"
        class="mt-4 space-y-4 rounded-2xl border border-gray-200/80 bg-gray-50/60 p-4 dark:border-dark-600 dark:bg-dark-900/50 sm:p-5"
      >
        <div class="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <label class="mb-1.5 block text-xs font-medium text-gray-700 dark:text-dark-200">
              {{ isZh ? '测试目标模型' : 'Target Model' }}
            </label>
            <input
              v-model.trim="draft.model"
              type="text"
              class="input w-full text-sm"
              placeholder="gpt-5.4"
            />
            <div class="mt-1.5 flex flex-wrap gap-1">
              <button
                v-for="preset in modelPresets"
                :key="preset"
                type="button"
                class="rounded-md px-1.5 py-0.5 text-[11px] transition-colors"
                :class="
                  draft.model === preset
                    ? 'bg-primary-100 font-medium text-primary-700 dark:bg-primary-900/40 dark:text-primary-300'
                    : 'bg-gray-200/70 text-gray-600 hover:bg-gray-200 dark:bg-dark-700 dark:text-dark-300'
                "
                @click="draft.model = preset"
              >
                {{ preset }}
              </button>
            </div>
          </div>

          <div>
            <label class="mb-1.5 block text-xs font-medium text-gray-700 dark:text-dark-200">
              {{ isZh ? '自动巡检周期' : 'Probe Interval' }}
            </label>
            <select v-model.number="draft.interval_minutes" class="input w-full text-sm">
              <option :value="15">{{ isZh ? '每 15 分钟' : 'Every 15 min' }}</option>
              <option :value="30">{{ isZh ? '每 30 分钟' : 'Every 30 min' }}</option>
              <option :value="60">{{ isZh ? '每 1 小时（推荐）' : 'Every 1 hour (Rec)' }}</option>
              <option :value="120">{{ isZh ? '每 2 小时' : 'Every 2 hours' }}</option>
              <option :value="240">{{ isZh ? '每 4 小时' : 'Every 4 hours' }}</option>
              <option :value="360">{{ isZh ? '每 6 小时' : 'Every 6 hours' }}</option>
              <option :value="720">{{ isZh ? '每 12 小时' : 'Every 12 hours' }}</option>
            </select>
          </div>

          <div>
            <label class="mb-1.5 block text-xs font-medium text-gray-700 dark:text-dark-200">
              {{ isZh ? '推理强度 (Reasoning Effort)' : 'Reasoning Effort' }}
            </label>
            <select v-model="draft.reasoning_effort" class="input w-full text-sm">
              <option value="medium">{{ isZh ? 'medium（推荐平衡）' : 'medium (Balanced)' }}</option>
              <option value="high">{{ isZh ? 'high（深度思考检测）' : 'high (Deep)' }}</option>
              <option value="low">{{ isZh ? 'low（轻量省 Token）' : 'low (Light)' }}</option>
              <option value="">{{ isZh ? '跟随上游默认' : 'Upstream default' }}</option>
            </select>
          </div>

          <div class="grid grid-cols-2 gap-2">
            <div>
              <label class="mb-1.5 block text-xs font-medium text-gray-700 dark:text-dark-200">
                {{ isZh ? '满血线 (分)' : 'Healthy ≥' }}
              </label>
              <input
                v-model.number="draft.warn_score"
                type="number"
                min="40"
                max="100"
                class="input w-full text-sm tabular-nums"
              />
            </div>
            <div>
              <label class="mb-1.5 block text-xs font-medium text-gray-700 dark:text-dark-200">
                {{ isZh ? '高危线 (分)' : 'Alert <' }}
              </label>
              <input
                v-model.number="draft.alert_score"
                type="number"
                min="20"
                max="95"
                class="input w-full text-sm tabular-nums"
              />
            </div>
          </div>
        </div>

        <!-- 目标 GPT 分组选择器 -->
        <div>
          <div class="mb-2 flex flex-wrap items-center justify-between gap-2">
            <label class="text-xs font-medium text-gray-700 dark:text-dark-200">
              {{
                isZh
                  ? '监控目标分组（不勾选任何分组 = 自动监控全部含活跃账号的 OpenAI/GPT 分组）'
                  : 'Target GPT Groups (Leave empty to auto-monitor all active OpenAI groups)'
              }}
            </label>
            <button
              v-if="draft.group_ids.length > 0"
              type="button"
              class="text-xs font-medium text-primary-600 hover:underline dark:text-primary-400"
              @click="draft.group_ids = []"
            >
              {{ isZh ? '清空（恢复全部分组）' : 'Clear (All Groups)' }}
            </button>
          </div>
          <div v-if="overview?.available_groups.length" class="flex flex-wrap gap-2">
            <button
              v-for="opt in overview.available_groups"
              :key="opt.id"
              type="button"
              class="inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs transition-colors"
              :class="
                draft.group_ids.includes(opt.id)
                  ? 'border-primary-500 bg-primary-50 font-semibold text-primary-700 dark:border-primary-500 dark:bg-primary-900/30 dark:text-primary-300'
                  : 'border-gray-200 bg-white text-gray-700 hover:border-gray-300 dark:border-dark-600 dark:bg-dark-800 dark:text-dark-200'
              "
              @click="toggleGroupSelection(opt.id)"
            >
              <span>{{ opt.name }}</span>
              <span class="text-[11px] opacity-70">{{ opt.rate_multiplier }}x · {{ opt.account_count }}</span>
            </button>
          </div>
          <p v-else class="text-xs text-gray-400 dark:text-dark-500">
            {{ isZh ? '暂无可选的活跃 OpenAI 分组。' : 'No active OpenAI groups found.' }}
          </p>
        </div>

        <div class="flex items-center justify-end gap-2 border-t border-gray-200/70 pt-3 dark:border-dark-700">
          <button type="button" class="btn btn-secondary" @click="resetDraft">
            {{ isZh ? '重置' : 'Reset' }}
          </button>
          <button type="button" class="btn btn-primary" :disabled="saving" @click="saveConfig">
            <Icon name="check" size="sm" />
            {{ saving ? (isZh ? '保存中…' : 'Saving…') : (isZh ? '保存配置' : 'Save Config') }}
          </button>
        </div>
      </div>
    </header>

    <!-- 加载骨架 -->
    <div
      v-if="loading && !overview"
      class="flex min-h-[220px] items-center justify-center rounded-3xl bg-white text-sm text-gray-400 shadow-sm ring-1 ring-gray-900/5 dark:bg-dark-800 dark:ring-dark-700"
    >
      <span class="animate-pulse">{{ isZh ? '正在读取 GPT 降智监控状态…' : 'Loading GPT degradation status…' }}</span>
    </div>

    <template v-else-if="overview">
      <!-- 4 格 KPI 丝带 -->
      <div class="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <div class="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-gray-900/5 dark:bg-dark-800 dark:ring-dark-700">
          <p class="text-xs font-medium text-gray-500 dark:text-dark-400">
            {{ isZh ? '监控 GPT 分组' : 'Monitored Groups' }}
          </p>
          <p class="mt-1.5 text-2xl font-bold tabular-nums text-gray-900 dark:text-white">
            {{ overview.summary.monitored_groups }}
          </p>
          <p class="mt-1 truncate text-[11px] text-gray-400 dark:text-dark-500">
            {{
              overview.summary.last_run_at
                ? `${isZh ? '最近' : 'Last'}: ${formatTime(overview.summary.last_run_at)}`
                : isZh
                  ? '尚未执行过巡检'
                  : 'No runs yet'
            }}
          </p>
        </div>

        <div class="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-gray-900/5 dark:bg-dark-800 dark:ring-dark-700">
          <p class="text-xs font-medium text-gray-500 dark:text-dark-400">
            {{ isZh ? '满血健康分组' : 'Healthy Groups' }}
          </p>
          <p class="mt-1.5 text-2xl font-bold tabular-nums text-emerald-600 dark:text-emerald-400">
            {{ overview.summary.healthy_groups }}
          </p>
          <p class="mt-1 text-[11px] text-gray-400 dark:text-dark-500">
            {{ isZh ? `阈值 ≥ ${overview.config.warn_score} 分且无思考骤降` : `Score ≥ ${overview.config.warn_score}, steady CoT` }}
          </p>
        </div>

        <div class="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-gray-900/5 dark:bg-dark-800 dark:ring-dark-700">
          <p class="text-xs font-medium text-gray-500 dark:text-dark-400">
            {{ isZh ? '波动 / 疑似降智 / 异常' : 'Degraded / Alerts' }}
          </p>
          <p
            class="mt-1.5 text-2xl font-bold tabular-nums"
            :class="
              alertTotal > 0
                ? 'text-red-600 dark:text-red-400'
                : 'text-gray-900 dark:text-white'
            "
          >
            {{ alertTotal }}
          </p>
          <p class="mt-1 text-[11px] text-gray-400 dark:text-dark-500">
            {{
              isZh
                ? `波动 ${overview.summary.degraded_groups} · 降智 ${overview.summary.suspected_groups} · 异常 ${overview.summary.error_groups}`
                : `Warn ${overview.summary.degraded_groups} · Down ${overview.summary.suspected_groups} · Err ${overview.summary.error_groups}`
            }}
          </p>
        </div>

        <div class="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-gray-900/5 dark:bg-dark-800 dark:ring-dark-700">
          <p class="text-xs font-medium text-gray-500 dark:text-dark-400">
            {{ isZh ? '全站动态智商均分' : 'Avg Dynamic Score' }}
          </p>
          <p class="mt-1.5 text-2xl font-bold tabular-nums text-gray-900 dark:text-white">
            {{ hasAnyLatest ? overview.summary.avg_score.toFixed(1) : '--' }}
            <span class="text-xs font-normal text-gray-400">/ 100</span>
          </p>
          <p class="mt-1 truncate text-[11px] text-gray-400 dark:text-dark-500">
            {{ overview.config.model }}
            <span v-if="overview.config.reasoning_effort">· {{ overview.config.reasoning_effort }}</span>
          </p>
        </div>
      </div>

      <!-- 分组诊断卡片网格 -->
      <div v-if="overview.groups.length > 0" class="grid grid-cols-1 gap-4 lg:grid-cols-2 2xl:grid-cols-3">
        <article
          v-for="grp in overview.groups"
          :key="grp.group_id"
          class="flex flex-col justify-between rounded-3xl bg-white p-5 shadow-sm ring-1 transition-[color,background-color,border-color,transform,opacity] dark:bg-dark-800"
          :class="cardRingClass(grp.latest?.status)"
        >
          <div>
            <!-- 卡片头 -->
            <div class="flex items-start justify-between gap-3">
              <div class="min-w-0">
                <div class="flex flex-wrap items-center gap-2">
                  <h3 class="truncate text-base font-bold text-gray-900 dark:text-white">
                    {{ grp.group_name }}
                  </h3>
                  <span
                    class="rounded-full px-2 py-0.5 text-[11px] font-semibold"
                    :class="statusBadgeClass(grp.latest?.status)"
                  >
                    {{ statusLabel(grp.latest?.status) }}
                  </span>
                </div>
                <p class="mt-1 text-xs text-gray-500 dark:text-dark-400">
                  ID #{{ grp.group_id }} · {{ grp.rate_multiplier }}x ·
                  {{ isZh ? `可调度账号 ${grp.account_count}` : `${grp.account_count} accounts` }}
                </p>
              </div>
              <button
                type="button"
                class="btn btn-secondary shrink-0 !px-3 !py-1.5 text-xs"
                :disabled="runningAll || runningGroupId !== null || overview.running"
                @click="handleRunNow(grp.group_id)"
              >
                <Icon
                  name="play"
                  size="xs"
                  :class="runningGroupId === grp.group_id ? 'animate-spin' : ''"
                />
                {{ runningGroupId === grp.group_id ? (isZh ? '检测中…' : 'Running…') : (isZh ? '测一次' : 'Probe') }}
              </button>
            </div>

            <!-- 尚无历史结果 -->
            <div
              v-if="!grp.latest"
              class="mt-4 rounded-2xl border border-dashed border-gray-200 bg-gray-50/60 px-4 py-6 text-center text-xs text-gray-500 dark:border-dark-600 dark:bg-dark-900/40 dark:text-dark-400"
            >
              {{ isZh ? '该分组暂未执行动态降智检测，点击右上角「测一次」即可实时抽检。' : 'No probe history yet. Click "Probe" above to run a live dynamic test.' }}
            </div>

            <!-- 已有最新结果 -->
            <template v-else>
              <div class="mt-4 flex flex-wrap items-end justify-between gap-4">
                <div>
                  <div class="flex items-baseline gap-2">
                    <span
                      class="text-3xl font-semibold tracking-tight tabular-nums"
                      :class="scoreTextClass(grp.latest.status)"
                    >
                      {{ grp.latest.status === 'error' ? 'ERR' : grp.latest.score }}
                    </span>
                    <span v-if="grp.latest.status !== 'error'" class="text-xs text-gray-400">/ 100</span>
                    <span
                      v-if="grp.avg_score_24h > 0"
                      class="rounded-lg bg-gray-100 px-2 py-0.5 text-[11px] font-medium tabular-nums text-gray-600 dark:bg-dark-700 dark:text-dark-300"
                    >
                      24h {{ isZh ? '均分' : 'Avg' }} {{ grp.avg_score_24h.toFixed(1) }}
                    </span>
                  </div>
                  <p class="mt-1 text-xs text-gray-600 dark:text-dark-300">
                    {{ grp.latest.summary }}
                  </p>
                </div>

                <div class="space-y-1 text-right text-[11px] text-gray-500 dark:text-dark-400">
                  <div v-if="grp.latest.account_name">
                    {{ isZh ? '抽样账号' : 'Account' }}:
                    <span class="font-medium text-gray-700 dark:text-dark-200">{{ grp.latest.account_name }}</span>
                  </div>
                  <div>
                    {{ isZh ? '思考深度' : 'Reasoning' }}:
                    <span
                      class="font-semibold tabular-nums"
                      :class="
                        grp.latest.reasoning_drop_detected
                          ? 'text-amber-600 dark:text-amber-400'
                          : 'text-gray-700 dark:text-dark-200'
                      "
                    >
                      {{ grp.latest.total_reasoning_tokens }} tok
                    </span>
                    <span v-if="grp.median_reasoning_24h > 0" class="opacity-70">
                      ({{ isZh ? '中位' : 'med' }} {{ grp.median_reasoning_24h }})
                    </span>
                  </div>
                  <div>
                    TTFT {{ grp.latest.avg_ttft_ms }}ms · {{ (grp.latest.total_duration_ms / 1000).toFixed(1) }}s
                  </div>
                </div>
              </div>

              <!-- 风险告警标签（模型偷换 / 思考深度骤降） -->
              <div
                v-if="grp.latest.model_mismatch || grp.latest.reasoning_drop_detected || grp.latest.response_model"
                class="mt-3 flex flex-wrap items-center gap-1.5 text-[11px]"
              >
                <span
                  v-if="grp.latest.response_model"
                  class="inline-flex items-center gap-1 rounded-lg px-2 py-0.5 font-mono"
                  :class="
                    grp.latest.model_mismatch
                      ? 'bg-red-100 font-semibold text-red-700 dark:bg-red-900/40 dark:text-red-300'
                      : 'bg-gray-100 text-gray-600 dark:bg-dark-700 dark:text-dark-300'
                  "
                >
                  {{ isZh ? '响应模型' : 'Model' }}: {{ grp.latest.response_model }}
                </span>
                <span
                  v-if="grp.latest.model_mismatch"
                  class="inline-flex items-center gap-1 rounded-lg bg-red-50 px-2 py-0.5 font-semibold text-red-700 dark:bg-red-900/30 dark:text-red-300"
                >
                  <Icon name="exclamationTriangle" size="xs" />
                  {{ isZh ? '疑似降级路由' : 'Model Downgrade Suspected' }}
                </span>
                <span
                  v-if="grp.latest.reasoning_drop_detected"
                  class="inline-flex items-center gap-1 rounded-lg bg-amber-50 px-2 py-0.5 font-semibold text-amber-700 dark:bg-amber-900/30 dark:text-amber-300"
                >
                  <Icon name="exclamationTriangle" size="xs" />
                  {{ isZh ? '思考深度骤降' : 'Reasoning Token Drop' }}
                </span>
              </div>

              <!-- 4 维微型得分条 -->
              <div
                v-if="grp.latest.checks?.length"
                class="mt-3.5 grid grid-cols-4 gap-2"
              >
                <div
                  v-for="chk in grp.latest.checks"
                  :key="chk.key"
                  class="rounded-xl border px-2.5 py-2 text-center"
                  :class="
                    chk.passed
                      ? 'border-emerald-200/80 bg-emerald-50/50 dark:border-emerald-800/40 dark:bg-emerald-950/20'
                      : chk.score > 0
                        ? 'border-amber-200/80 bg-amber-50/60 dark:border-amber-800/40 dark:bg-amber-950/20'
                        : 'border-red-200/80 bg-red-50/60 dark:border-red-800/40 dark:bg-red-950/20'
                  "
                  :title="chk.reason || ''"
                >
                  <div class="text-[11px] font-medium text-gray-600 dark:text-dark-300">
                    {{ shortDimLabel(chk.key) }}
                  </div>
                  <div
                    class="mt-0.5 text-xs font-bold tabular-nums"
                    :class="
                      chk.passed
                        ? 'text-emerald-700 dark:text-emerald-300'
                        : chk.score > 0
                          ? 'text-amber-700 dark:text-amber-300'
                          : 'text-red-700 dark:text-red-300'
                    "
                  >
                    {{ chk.score }}/{{ chk.weight }}
                  </div>
                </div>
              </div>

              <!-- 近 24 次趋势柱条 -->
              <div v-if="grp.history?.length" class="mt-4">
                <div class="mb-1.5 flex items-center justify-between text-[11px] text-gray-400 dark:text-dark-500">
                  <span>{{ isZh ? `近 ${Math.min(grp.history.length, 24)} 次动态趋势` : `Last ${Math.min(grp.history.length, 24)} probes` }}</span>
                  <span>{{ formatTime(grp.latest.checked_at) }}</span>
                </div>
                <div class="flex h-8 items-end gap-1 rounded-xl bg-gray-50/80 px-2 py-1.5 dark:bg-dark-900/50">
                  <div
                    v-for="item in recentHistory(grp.history)"
                    :key="item.run_id"
                    class="flex-1 rounded-sm transition-[color,background-color,border-color,transform,opacity]"
                    :class="barToneClass(item.status)"
                    :style="{ height: `${Math.max(16, item.status === 'error' ? 24 : item.score)}%` }"
                    :title="`${formatTime(item.checked_at)} · ${item.score}/100 · ${statusLabel(item.status)} · reasoning ${item.total_reasoning_tokens} tok`"
                  />
                </div>
              </div>
            </template>
          </div>

          <!-- 可展开：逐题实答与真值对照 -->
          <div
            v-if="grp.latest?.checks?.length"
            class="mt-3.5 border-t border-gray-100 pt-3 dark:border-dark-700"
          >
            <button
              type="button"
              class="flex w-full items-center justify-between text-xs font-medium text-gray-500 hover:text-gray-800 dark:text-dark-400 dark:hover:text-dark-200"
              @click="toggleExpand(grp.group_id)"
            >
              <span>{{ isZh ? '展开 4 题实答与判分明细' : 'Inspect 4-probe answers & grading' }}</span>
              <Icon :name="expandedGroups.has(grp.group_id) ? 'chevronUp' : 'chevronDown'" size="xs" />
            </button>

            <div v-if="expandedGroups.has(grp.group_id)" class="mt-3 space-y-2">
              <div
                v-for="chk in grp.latest.checks"
                :key="chk.key"
                class="rounded-2xl border border-gray-100 bg-gray-50/80 p-3 text-xs dark:border-dark-700 dark:bg-dark-900/50"
              >
                <div class="flex flex-wrap items-center justify-between gap-2">
                  <span class="font-semibold text-gray-900 dark:text-white">{{ chk.title }}</span>
                  <div class="flex items-center gap-2 text-[11px] tabular-nums">
                    <span class="text-gray-400">
                      {{ chk.reasoning_tokens }} tok · {{ chk.total_ms }}ms
                    </span>
                    <span
                      class="rounded-md px-1.5 py-0.5 font-semibold"
                      :class="
                        chk.passed
                          ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300'
                          : 'bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-300'
                      "
                    >
                      {{ chk.score }} / {{ chk.weight }}
                    </span>
                  </div>
                </div>
                <div class="mt-1.5 grid grid-cols-1 gap-1 text-[11px] text-gray-600 dark:text-dark-300 sm:grid-cols-2">
                  <div>
                    <span class="text-gray-400">{{ isZh ? '期望真值' : 'Expected' }}:</span>
                    <code class="ml-1 rounded bg-white px-1.5 py-0.5 font-mono text-gray-800 dark:bg-dark-800 dark:text-dark-100">
                      {{ chk.expected }}
                    </code>
                  </div>
                  <div>
                    <span class="text-gray-400">{{ isZh ? '实测提取' : 'Actual' }}:</span>
                    <code class="ml-1 rounded bg-white px-1.5 py-0.5 font-mono text-gray-800 dark:bg-dark-800 dark:text-dark-100">
                      {{ chk.actual || '-' }}
                    </code>
                  </div>
                </div>
                <p v-if="chk.reason" class="mt-1 text-[11px] text-gray-500 dark:text-dark-400">
                  {{ chk.reason }}
                </p>
                <p
                  v-if="chk.raw_snippet"
                  class="mt-1.5 line-clamp-2 rounded-lg bg-white/90 px-2 py-1 font-mono text-[10px] text-gray-500 dark:bg-dark-800 dark:text-dark-400"
                >
                  {{ chk.raw_snippet }}
                </p>
              </div>
            </div>
          </div>
        </article>
      </div>

      <div
        v-else
        class="rounded-3xl bg-white p-10 text-center text-sm text-gray-500 shadow-sm ring-1 ring-gray-900/5 dark:bg-dark-800 dark:text-dark-400 dark:ring-dark-700"
      >
        {{ isZh ? '当前未发现活跃的 OpenAI/GPT 分组。请先在分组管理中启用对应分组并绑定可用 OpenAI 账号。' : 'No active OpenAI/GPT groups found.' }}
      </div>
    </template>
  </section>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import Icon from '@/components/icons/Icon.vue'
import Toggle from '@/components/common/Toggle.vue'
import { useAppStore } from '@/stores/app'
import { extractApiErrorMessage } from '@/utils/apiError'
import {
  gptDegradeAPI,
  type GPTDegradeConfig,
  type GPTDegradeGroupRun,
  type GPTDegradeOverview,
  type GPTDegradeStatus,
} from '@/api/admin/gptDegrade'

const { locale } = useI18n()
const appStore = useAppStore()
const isZh = computed(() => String(locale.value || '').toLowerCase().startsWith('zh'))

const modelPresets = ['gpt-5.4', 'gpt-5.3-codex', 'gpt-5.2', 'gpt-5', 'o3']

const loading = ref(false)
const saving = ref(false)
const runningAll = ref(false)
const runningGroupId = ref<number | null>(null)
const showConfig = ref(false)
const overview = ref<GPTDegradeOverview | null>(null)
const draft = ref<GPTDegradeConfig | null>(null)
const expandedGroups = reactive(new Set<number>())

const alertTotal = computed(() => {
  const s = overview.value?.summary
  if (!s) return 0
  return s.degraded_groups + s.suspected_groups + s.error_groups
})

const hasAnyLatest = computed(() =>
  Boolean(overview.value?.groups.some((g) => Boolean(g.latest && g.latest.status !== 'error')))
)

function cloneConfig(cfg: GPTDegradeConfig): GPTDegradeConfig {
  return {
    ...cfg,
    group_ids: [...(cfg.group_ids || [])],
  }
}

async function fetchOverview() {
  loading.value = true
  try {
    const res = await gptDegradeAPI.getOverview()
    overview.value = res
    draft.value = cloneConfig(res.config)
  } catch (err: unknown) {
    appStore.showError(
      extractApiErrorMessage(err, isZh.value ? '加载 GPT 降智监控数据失败' : 'Failed to load GPT degradation status')
    )
  } finally {
    loading.value = false
  }
}

function resetDraft() {
  if (overview.value) {
    draft.value = cloneConfig(overview.value.config)
  }
}

function toggleGroupSelection(id: number) {
  if (!draft.value) return
  const idx = draft.value.group_ids.indexOf(id)
  if (idx >= 0) {
    draft.value.group_ids.splice(idx, 1)
  } else {
    draft.value.group_ids.push(id)
  }
}

async function handleQuickToggle(field: 'enabled' | 'show_in_ops', next: boolean) {
  if (!draft.value || saving.value) return
  const prev = draft.value[field]
  draft.value[field] = next
  saving.value = true
  try {
    const updated = await gptDegradeAPI.updateConfig(cloneConfig(draft.value))
    draft.value = cloneConfig(updated)
    if (overview.value) {
      overview.value = { ...overview.value, config: updated }
    }
    if (field === 'enabled') {
      appStore.showSuccess(
        next
          ? isZh.value
            ? '已开启后台自动降智巡检'
            : 'Background auto-probe enabled'
          : isZh.value
            ? '已关闭后台自动降智巡检（0 后台消耗）'
            : 'Background auto-probe paused'
      )
    } else {
      appStore.showSuccess(
        next
          ? isZh.value
            ? '已在 OPS 运维看板开启展示'
            : 'Visible in OPS Dashboard'
          : isZh.value
            ? '已在 OPS 运维看板收起'
            : 'Hidden in OPS Dashboard'
      )
    }
  } catch (err: unknown) {
    draft.value[field] = prev
    appStore.showError(extractApiErrorMessage(err, isZh.value ? '保存开关失败' : 'Failed to update setting'))
  } finally {
    saving.value = false
  }
}

async function saveConfig() {
  if (!draft.value || saving.value) return
  saving.value = true
  try {
    const updated = await gptDegradeAPI.updateConfig(cloneConfig(draft.value))
    draft.value = cloneConfig(updated)
    await fetchOverview()
    appStore.showSuccess(isZh.value ? 'GPT 降智监控配置已保存' : 'Configuration saved')
  } catch (err: unknown) {
    appStore.showError(extractApiErrorMessage(err, isZh.value ? '保存配置失败' : 'Failed to save config'))
  } finally {
    saving.value = false
  }
}

async function handleRunNow(groupId: number) {
  if (runningAll.value || runningGroupId.value !== null) return
  if (groupId > 0) {
    runningGroupId.value = groupId
  } else {
    runningAll.value = true
  }
  try {
    const res = await gptDegradeAPI.runNow(groupId > 0 ? groupId : undefined)
    if (res.overview) {
      overview.value = res.overview
      draft.value = cloneConfig(res.overview.config)
    } else {
      await fetchOverview()
    }
    appStore.showSuccess(
      groupId > 0
        ? isZh.value
          ? '单组动态降智检测完成'
          : 'Group probe completed'
        : isZh.value
          ? `已完成 ${res.runs?.length ?? 0} 个分组的动态降智检测`
          : `Probed ${res.runs?.length ?? 0} group(s)`
    )
  } catch (err: unknown) {
    appStore.showError(extractApiErrorMessage(err, isZh.value ? '执行动态降智检测失败' : 'Failed to run probe'))
  } finally {
    runningAll.value = false
    runningGroupId.value = null
  }
}

function toggleExpand(groupId: number) {
  if (expandedGroups.has(groupId)) {
    expandedGroups.delete(groupId)
  } else {
    expandedGroups.add(groupId)
  }
}

function recentHistory(list: GPTDegradeGroupRun[]): GPTDegradeGroupRun[] {
  return list.slice(-24)
}

function shortDimLabel(key: string): string {
  switch (key) {
    case 'logic':
      return isZh.value ? '逻辑' : 'Logic'
    case 'math':
      return isZh.value ? '算术' : 'Math'
    case 'code':
      return isZh.value ? '代码' : 'Code'
    case 'protocol':
      return isZh.value ? '协议' : 'JSON'
    default:
      return key
  }
}

function statusLabel(status?: GPTDegradeStatus): string {
  switch (status) {
    case 'healthy':
      return isZh.value ? '满血健康' : 'Healthy'
    case 'degraded':
      return isZh.value ? '轻度波动' : 'Degraded'
    case 'suspected_downgrade':
      return isZh.value ? '疑似降智' : 'Downgrade Alert'
    case 'error':
      return isZh.value ? '调用异常' : 'Error'
    default:
      return isZh.value ? '待检测' : 'Pending'
  }
}

function statusBadgeClass(status?: GPTDegradeStatus): string {
  switch (status) {
    case 'healthy':
      return 'bg-emerald-50 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-300'
    case 'degraded':
      return 'bg-amber-50 text-amber-700 dark:bg-amber-900/30 dark:text-amber-300'
    case 'suspected_downgrade':
    case 'error':
      return 'bg-red-50 text-red-700 dark:bg-red-900/30 dark:text-red-300'
    default:
      return 'bg-gray-100 text-gray-600 dark:bg-dark-700 dark:text-dark-300'
  }
}

function cardRingClass(status?: GPTDegradeStatus): string {
  switch (status) {
    case 'suspected_downgrade':
    case 'error':
      return 'ring-red-200 dark:ring-red-900/50'
    case 'degraded':
      return 'ring-amber-200 dark:ring-amber-900/50'
    default:
      return 'ring-gray-900/5 dark:ring-dark-700'
  }
}

function scoreTextClass(status?: GPTDegradeStatus): string {
  switch (status) {
    case 'healthy':
      return 'text-emerald-600 dark:text-emerald-400'
    case 'degraded':
      return 'text-amber-600 dark:text-amber-400'
    case 'suspected_downgrade':
    case 'error':
      return 'text-red-600 dark:text-red-400'
    default:
      return 'text-gray-900 dark:text-white'
  }
}

function barToneClass(status: GPTDegradeStatus): string {
  switch (status) {
    case 'healthy':
      return 'bg-emerald-400/90 dark:bg-emerald-500/80'
    case 'degraded':
      return 'bg-amber-400 dark:bg-amber-500'
    case 'suspected_downgrade':
    case 'error':
      return 'bg-red-400 dark:bg-red-500'
  }
}

function formatTime(iso?: string): string {
  if (!iso) return ''
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso
  return d.toLocaleString(undefined, {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  })
}

onMounted(() => {
  void fetchOverview()
})
</script>
