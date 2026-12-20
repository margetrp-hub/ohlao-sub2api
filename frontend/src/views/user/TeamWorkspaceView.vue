<template>
  <AppLayout>
    <PearlAccountPage :title="t('team.workspace.title')">
      <template #actions>
        <div class="flex flex-wrap items-center gap-2">
          <select
            v-if="myTeams.length > 1"
            v-model.number="selectedTeamId"
            class="input w-48"
            @change="loadWorkspace"
          >
            <option v-for="tm in myTeams" :key="tm.id" :value="tm.id">
              {{ tm.name }}
            </option>
          </select>
          <button
            v-if="workspace && workspace.my_member.role !== 'owner'"
            type="button"
            class="btn btn-secondary"
            style="color: var(--danger);"
            :disabled="submitting"
            data-testid="leave-team-btn"
            @click="showLeaveConfirm = true"
          >
            <LogOut :size="15" />
            <span>{{ t('team.workspace.leaveTeam') }}</span>
          </button>
          <button class="btn btn-secondary" :disabled="loading" @click="reloadAll">
            <RefreshCw :size="15" :class="{ 'animate-spin': loading }" />
            <span>{{ t('team.workspace.refresh') }}</span>
          </button>
        </div>
      </template>

      <div class="space-y-4">
        <!-- Pending Team Invitations Banner (visible regardless of existing team membership) -->
        <section
          v-if="pendingInvitations.length > 0"
          data-testid="pending-invitations-banner"
          class="pearl-callout pearl-callout--accent space-y-3 p-4"
        >
          <div>
            <h2 class="text-sm font-semibold text-[var(--text)]">
              {{ t('team.workspace.invitations.title') }}
            </h2>
            <p class="mt-0.5 text-xs text-[var(--muted)]">
              {{ t('team.workspace.invitations.subtitle') }}
            </p>
          </div>
          <div class="space-y-2">
            <div
              v-for="inv in pendingInvitations"
              :key="inv.team_id"
              class="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3.5"
            >
              <div class="min-w-0 space-y-1">
                <div class="flex flex-wrap items-center gap-2">
                  <strong class="text-sm font-semibold text-[var(--text)]">{{ inv.team_name }}</strong>
                  <span class="badge badge-primary rounded-full px-2 py-0.5 text-xs font-medium">
                    {{ t(`team.roles.${inv.role}`, inv.role) }}
                  </span>
                </div>
                <p class="text-xs text-[var(--muted)]">
                  {{ t('team.workspace.invitations.quotaLabel') }}:
                  <span class="font-mono text-[var(--text)]">
                    {{ inv.daily_quota > 0 ? `$${inv.daily_quota.toFixed(2)}` : t('team.workspace.members.unlimited') }}
                    /
                    {{ inv.monthly_quota > 0 ? `$${inv.monthly_quota.toFixed(2)}` : t('team.workspace.members.unlimited') }}
                  </span>
                  <span v-if="inv.note"> · {{ inv.note }}</span>
                </p>
              </div>
              <div class="flex shrink-0 items-center gap-2">
                <button
                  type="button"
                  class="btn btn-primary btn-sm"
                  :disabled="submitting"
                  :data-testid="`accept-invitation-${inv.team_id}`"
                  @click="handleAcceptInvitation(inv)"
                >
                  {{ t('team.workspace.invitations.acceptBtn') }}
                </button>
                <button
                  type="button"
                  class="btn btn-secondary btn-sm"
                  :disabled="submitting"
                  :data-testid="`decline-invitation-${inv.team_id}`"
                  @click="handleDeclineInvitation(inv)"
                >
                  {{ t('team.workspace.invitations.declineBtn') }}
                </button>
              </div>
            </div>
          </div>
        </section>

        <div v-if="loading && !workspace && myTeams.length === 0" class="pearl-account-surface flex items-center justify-center py-14">
          <span class="h-6 w-6 animate-spin rounded-full border-2 border-[var(--accent)] border-t-transparent" />
        </div>

        <!-- Onboarding: Join or Apply -->
        <div v-else-if="myTeams.length === 0" class="space-y-4">
          <div class="pearl-callout pearl-callout--accent flex flex-wrap items-center justify-between gap-2 p-4 text-sm">
            <span>{{ t('team.workspace.onboarding.banner') }}</span>
            <span class="text-xs opacity-80">{{ t('team.workspace.subtitle') }}</span>
          </div>

          <div class="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <!-- Card A: Join via Invite Code -->
            <div class="pearl-account-surface flex flex-col justify-between gap-5 p-6">
              <div class="space-y-4">
                <div>
                  <h3 class="text-base font-semibold text-[var(--text)]">{{ t('team.workspace.onboarding.joinTitle') }}</h3>
                  <p class="mt-1 text-xs leading-relaxed text-[var(--muted)]">{{ t('team.workspace.onboarding.joinDesc') }}</p>
                </div>
                <div class="flex gap-2">
                  <input
                    v-model="inviteCodeInput"
                    type="text"
                    class="input flex-1 uppercase font-mono"
                    :placeholder="t('team.workspace.onboarding.inviteCodePlaceholder')"
                    @keyup.enter="handleJoinByCode"
                  />
                  <button
                    class="btn btn-primary shrink-0"
                    :disabled="submitting || !inviteCodeInput.trim()"
                    @click="handleJoinByCode"
                  >
                    {{ t('team.workspace.onboarding.joinBtn') }}
                  </button>
                </div>
              </div>
              <div class="rounded-xl border border-[var(--border)] bg-[var(--surface-soft)] p-4 text-xs leading-relaxed text-[var(--muted)] space-y-1.5">
                <p class="font-medium text-[var(--text)]">加入企业团队后将自动获得</p>
                <ul class="list-disc space-y-1 pl-4">
                  <li>直接使用企业主余额池，个人余额不受团队调用影响</li>
                  <li>团队管理员可为您分配独立的日 / 月额度上限与可用分组</li>
                  <li>使用团队专属 API Key 发起请求，账单与用量透明可追溯</li>
                </ul>
              </div>
            </div>

            <!-- Card B: Apply to Open Enterprise Team -->
            <div class="pearl-account-surface space-y-4 p-6">
              <div>
                <h3 class="text-base font-semibold text-[var(--text)]">{{ t('team.workspace.onboarding.applyTitle') }}</h3>
                <p class="mt-1 text-xs leading-relaxed text-[var(--muted)]">{{ t('team.workspace.onboarding.applyDesc') }}</p>
              </div>

              <div v-if="qualification" class="space-y-2.5 text-xs">
                <div
                  v-if="qualification.is_subsite_account"
                  class="pearl-callout pearl-callout--danger p-3"
                >
                  {{ t('team.workspace.onboarding.subsiteBlockedHint') }}
                </div>

                <div
                  v-else-if="qualification.latest_application?.status === 'pending'"
                  class="pearl-callout pearl-callout--warning p-3"
                >
                  {{ t('team.workspace.onboarding.pendingBanner', { name: qualification.latest_application.team_name }) }}
                </div>

                <template v-else>
                  <div
                    v-if="qualification.latest_application?.status === 'rejected'"
                    class="pearl-callout pearl-callout--danger p-3"
                  >
                    <p>
                      {{
                        t('team.workspace.onboarding.rejectedBanner', {
                          name: qualification.latest_application.team_name,
                          note: qualification.latest_application.review_note || '-',
                        })
                      }}
                    </p>
                    <p v-if="qualification.latest_application.fee_refunded_at" class="mt-1 font-medium" style="color: var(--success);">
                      {{ t('team.workspace.onboarding.refundedTag') }}
                    </p>
                  </div>

                  <div
                    class="pearl-callout p-3"
                    :class="
                      qualification.meets_recharge
                        ? 'pearl-callout--success'
                        : qualification.meets_balance
                          ? 'pearl-callout--accent'
                          : 'pearl-callout--warning'
                    "
                  >
                    <span v-if="qualification.meets_recharge">
                      {{
                        t('team.workspace.onboarding.qualRechargeMet', {
                          total: qualification.total_recharged.toFixed(2),
                          min: qualification.min_total_recharged.toFixed(2),
                        })
                      }}
                    </span>
                    <span v-else-if="qualification.meets_balance">
                      {{
                        t('team.workspace.onboarding.qualFeeRequired', {
                          min: qualification.min_total_recharged.toFixed(2),
                          fee: qualification.required_fee.toFixed(2),
                        })
                      }}
                    </span>
                    <span v-else>
                      {{
                        t('team.workspace.onboarding.qualInsufficient', {
                          total: qualification.total_recharged.toFixed(2),
                          min: qualification.min_total_recharged.toFixed(2),
                          balance: qualification.current_balance.toFixed(2),
                          fee: qualification.required_fee.toFixed(2),
                        })
                      }}
                    </span>
                  </div>

                  <div class="space-y-3 pt-1">
                    <div>
                      <label class="mb-1 block text-xs text-[var(--muted)]">{{ t('team.workspace.onboarding.teamNameLabel') }} *</label>
                      <input
                        v-model="applyForm.team_name"
                        type="text"
                        class="input w-full"
                        :placeholder="t('team.workspace.onboarding.teamNamePlaceholder')"
                      />
                    </div>
                    <div>
                      <label class="mb-1 block text-xs text-[var(--muted)]">{{ t('team.workspace.onboarding.reasonLabel') }}</label>
                      <textarea
                        v-model="applyForm.apply_reason"
                        rows="2"
                        class="input w-full"
                        :placeholder="t('team.workspace.onboarding.reasonPlaceholder')"
                      />
                    </div>
                    <button
                      class="btn btn-primary"
                      :disabled="submitting || !qualification.can_submit || !applyForm.team_name.trim()"
                      @click="handleSubmitApplication"
                    >
                      {{ t('team.workspace.onboarding.submitApply') }}
                    </button>
                  </div>
                </template>
              </div>
            </div>
          </div>

          <!-- Enterprise Team Capabilities Overview (balances viewport cleanly during onboarding) -->
          <div class="grid grid-cols-1 gap-4 md:grid-cols-3">
            <section class="pearl-account-surface p-5 space-y-2">
              <span class="inline-flex items-center rounded-md border border-[var(--border)] bg-[var(--surface-soft)] px-2 py-0.5 font-mono text-[10.5px] font-semibold tracking-wider text-[var(--accent)]">01 · QUOTA &amp; POOL</span>
              <h4 class="text-sm font-semibold text-[var(--text)]">共享主余额池与配额管控</h4>
              <p class="text-xs leading-relaxed text-[var(--muted)]">团队统一共享主账号余额池，管理员可按成员配置日 / 月额度上限与模型分组权限，避免单个成员异常消耗击穿预算。</p>
            </section>
            <section class="pearl-account-surface p-5 space-y-2">
              <span class="inline-flex items-center rounded-md border border-[var(--border)] bg-[var(--surface-soft)] px-2 py-0.5 font-mono text-[10.5px] font-semibold tracking-wider text-[var(--accent)]">02 · ISOLATED KEYS</span>
              <h4 class="text-sm font-semibold text-[var(--text)]">团队专属 API Key · 独立结算</h4>
              <p class="text-xs leading-relaxed text-[var(--muted)]">每位成员可创建与个人 Key 严格隔离的团队专属密钥，享受企业统一折扣倍率，独立结算互不叠折，离职一键回收权限。</p>
            </section>
            <section class="pearl-account-surface p-5 space-y-2">
              <span class="inline-flex items-center rounded-md border border-[var(--border)] bg-[var(--surface-soft)] px-2 py-0.5 font-mono text-[10.5px] font-semibold tracking-wider text-[var(--accent)]">03 · AUDIT &amp; SECURITY</span>
              <h4 class="text-sm font-semibold text-[var(--text)]">实时消耗明细与灵活开通</h4>
              <p class="text-xs leading-relaxed text-[var(--muted)]">工作台实时统计团队今日 / 本月消耗与成员占比；满足累充门槛免费开通，未达门槛预扣保证金并在审批未通过时原路退回。</p>
            </section>
          </div>
        </div>

        <!-- Active Team Workspace -->
        <template v-else-if="workspace">
          <!-- Summary Banner Cards -->
          <div class="pearl-workspace-kpis">
            <div class="pearl-wallet-card p-5">
              <p class="pearl-wallet-muted text-xs">{{ t('team.workspace.ownerBalanceLabel') }}</p>
              <p class="pearl-account-number mt-1">
                ${{ workspace.team.owner_balance.toFixed(2) }}
              </p>
              <p class="pearl-wallet-muted mt-1.5 truncate text-xs">
                {{ workspace.team.name }} · {{ t(`team.roles.${workspace.my_member.role}`) }}
              </p>
            </div>

            <div class="pearl-account-surface p-5">
              <p class="text-xs text-[var(--muted)]">{{ t('team.workspace.discountRateLabel') }}</p>
              <p class="mt-1.5 font-mono text-2xl font-semibold" style="color: var(--accent);">
                {{
                  workspace.team.discount_rate < 1
                    ? t('team.workspace.discountPercentOff', {
                        rate: (workspace.team.discount_rate * 10).toFixed(1),
                        off: Math.round((1 - workspace.team.discount_rate) * 100),
                      })
                    : t('team.workspace.discountNoDiscount')
                }}
              </p>
              <p class="mt-1.5 text-xs text-[var(--muted)]">
                {{ workspace.members.length }} / {{ workspace.team.max_members }} {{ t('team.workspace.memberCountLabel') }}
              </p>
            </div>

            <div class="pearl-account-surface p-5">
              <p class="text-xs text-[var(--muted)]">{{ t('team.workspace.todayCostLabel') }} / {{ t('team.workspace.monthCostLabel') }}</p>
              <p class="mt-1.5 font-mono text-xl font-semibold text-[var(--text)]">
                ${{ workspace.team.today_cost.toFixed(4) }} / ${{ workspace.team.month_cost.toFixed(2) }}
              </p>
              <span
                class="badge mt-2 inline-block px-2 py-0.5 text-[11px] font-medium"
                :class="teamStatusClass(workspace.team.status)"
              >
                {{ t(`team.statuses.${workspace.team.status}`) }}
              </span>
            </div>

            <div v-if="canManage && workspace.team.invite_code" class="pearl-account-surface p-5">
              <p class="text-xs text-[var(--muted)]">{{ t('team.workspace.inviteCodeLabel') }}</p>
              <div class="mt-1.5 flex items-center gap-2">
                <code class="rounded-lg border border-[var(--border)] bg-[var(--surface-inset)] px-2.5 py-1 font-mono text-sm font-semibold text-[var(--text)]">
                  {{ workspace.team.invite_code }}
                </code>
                <button type="button" class="btn btn-secondary btn-sm" @click="copyInviteCode">
                  <Copy :size="13" />
                </button>
              </div>
              <button
                type="button"
                class="mt-2 text-xs hover:underline"
                style="color: var(--accent);"
                @click="handleRegenInviteCode"
              >
                {{ t('team.workspace.regenInviteCode') }}
              </button>
            </div>
          </div>

          <!-- New Secret Key Alert -->
          <div
            v-if="newlyIssuedSecret"
            class="pearl-callout pearl-callout--success flex flex-wrap items-center justify-between gap-3 p-4"
          >
            <div class="min-w-0 flex-1">
              <p class="text-xs font-semibold">
                {{ t('team.workspace.keys.secretAlertTitle') }}
              </p>
              <code class="mt-1 block break-all font-mono text-sm text-[var(--text)]">{{ newlyIssuedSecret }}</code>
            </div>
            <div class="flex items-center gap-2">
              <button class="btn btn-primary btn-sm" @click="copySecretKey">
                <Copy :size="14" />
                <span>{{ t('team.workspace.keys.copySecret') }}</span>
              </button>
              <button class="btn btn-secondary btn-sm" @click="newlyIssuedSecret = ''">
                ×
              </button>
            </div>
          </div>

          <!-- Workspace Tabs -->
          <div class="pearl-segment-switch max-w-full overflow-x-auto" role="tablist">
            <button
              v-for="tab in availableTabs"
              :key="tab.id"
              type="button"
              :aria-pressed="activeTab === tab.id"
              class="shrink-0"
              @click="activeTab = tab.id"
            >
              {{ tab.label }}
            </button>
          </div>

          <!-- Tab 1: Members & Quotas -->
          <section v-if="activeTab === 'overview'" class="space-y-4">
            <div v-if="canManage" class="pearl-account-surface p-4">
              <h3 class="mb-3 text-sm font-semibold text-[var(--text)]">{{ t('team.workspace.members.addTitle') }}</h3>
              <div class="grid grid-cols-1 gap-2 sm:grid-cols-6">
                <input
                  v-model="addMemberForm.email"
                  type="email"
                  class="input sm:col-span-2"
                  :placeholder="t('team.workspace.members.emailPlaceholder')"
                />
                <select v-model="addMemberForm.role" class="input">
                  <option value="member">{{ t('team.roles.member') }}</option>
                  <option value="admin">{{ t('team.roles.admin') }}</option>
                </select>
                <input
                  v-model.number="addMemberForm.daily_quota"
                  type="number"
                  min="0"
                  step="1"
                  class="input"
                  :placeholder="t('team.workspace.members.dailyQuotaLabel')"
                />
                <input
                  v-model.number="addMemberForm.monthly_quota"
                  type="number"
                  min="0"
                  step="1"
                  class="input"
                  :placeholder="t('team.workspace.members.monthlyQuotaLabel')"
                />
                <button
                  class="btn btn-primary"
                  :disabled="submitting || !addMemberForm.email.trim()"
                  @click="handleAddMember"
                >
                  <Plus :size="14" />
                  <span>{{ t('team.workspace.members.addBtn') }}</span>
                </button>
              </div>
            </div>

            <div class="pearl-account-surface overflow-x-auto">
              <table class="min-w-full divide-y divide-[var(--border)] text-sm">
                <thead class="bg-black/[0.02] text-left text-xs text-[var(--muted)] dark:bg-white/[0.02]">
                  <tr>
                    <th class="px-4 py-3">{{ t('team.workspace.members.colMember') }}</th>
                    <th class="px-4 py-3">{{ t('team.workspace.members.colRole') }}</th>
                    <th class="px-4 py-3">{{ t('team.workspace.members.colStatus') }}</th>
                    <th class="px-4 py-3">{{ t('team.workspace.members.colTodayUsed') }}</th>
                    <th class="px-4 py-3">{{ t('team.workspace.members.colMonthUsed') }}</th>
                    <th class="px-4 py-3">{{ t('team.workspace.members.colKeys') }}</th>
                    <th v-if="canManage" class="px-4 py-3 text-right">{{ t('team.workspace.members.colActions') }}</th>
                  </tr>
                </thead>
                <tbody class="divide-y divide-[var(--border)]">
                  <tr v-for="m in workspace.members" :key="m.id">
                    <td class="px-4 py-3">
                      <p class="font-medium text-[var(--text)]">{{ m.email }}</p>
                      <p class="text-xs text-[var(--muted)]">{{ m.username }}{{ m.note ? ` · ${m.note}` : '' }}</p>
                    </td>
                    <td class="px-4 py-3">
                      <span class="badge badge-primary rounded-full px-2 py-0.5 text-xs font-medium">
                        {{ t(`team.roles.${m.role}`) }}
                      </span>
                    </td>
                    <td class="px-4 py-3">
                      <span
                        class="badge rounded-full px-2 py-0.5 text-xs font-medium"
                        :class="
                          m.status === 'active'
                            ? 'badge-success'
                            : m.status === 'invited'
                              ? 'badge-warning'
                              : 'badge-danger'
                        "
                      >
                        {{ t(`team.statuses.${m.status}`) }}
                      </span>
                    </td>
                    <td class="px-4 py-3 font-mono text-xs">
                      ${{ m.today_used.toFixed(4) }} / {{ m.daily_quota > 0 ? `$${m.daily_quota.toFixed(2)}` : t('team.workspace.members.unlimited') }}
                    </td>
                    <td class="px-4 py-3 font-mono text-xs">
                      ${{ m.month_used.toFixed(4) }} / {{ m.monthly_quota > 0 ? `$${m.monthly_quota.toFixed(2)}` : t('team.workspace.members.unlimited') }}
                    </td>
                    <td class="px-4 py-3 font-mono text-xs">{{ m.key_count }}</td>
                    <td v-if="canManage" class="px-4 py-3 text-right">
                      <div class="inline-flex items-center gap-1.5">
                        <button class="btn btn-secondary btn-sm" @click="openEditMember(m)">
                          <Edit3 :size="13" />
                        </button>
                        <button
                          v-if="m.role !== 'owner'"
                          class="btn btn-secondary btn-sm"
                          style="color: var(--danger);"
                          @click="pendingRemoveMember = m"
                        >
                          <Trash2 :size="13" />
                        </button>
                      </div>
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </section>

          <!-- Tab 2: Team API Keys -->
          <section v-else-if="activeTab === 'keys'" class="space-y-4">
            <div class="pearl-account-surface p-4">
              <h3 class="mb-3 text-sm font-semibold text-[var(--text)]">{{ t('team.workspace.keys.issueTitle') }}</h3>
              <div class="grid grid-cols-1 gap-2 sm:grid-cols-4">
                <select v-if="canManage" v-model.number="createKeyForm.member_user_id" class="input">
                  <option v-for="m in activeMembers" :key="m.user_id" :value="m.user_id">
                    {{ m.email }} ({{ t(`team.roles.${m.role}`) }})
                  </option>
                </select>
                <input
                  v-model="createKeyForm.name"
                  type="text"
                  class="input"
                  :class="{ 'sm:col-span-2': !canManage }"
                  :placeholder="t('team.workspace.keys.keyNamePlaceholder')"
                />
                <button
                  class="btn btn-primary"
                  :disabled="submitting || !createKeyForm.name.trim()"
                  @click="handleCreateKey"
                >
                  <KeyRound :size="14" />
                  <span>{{ t('team.workspace.keys.issueBtn') }}</span>
                </button>
              </div>
            </div>

            <div class="pearl-account-surface overflow-x-auto">
              <div v-if="workspace.keys.length === 0" class="py-12 text-center text-sm text-[var(--muted)]">
                {{ t('team.workspace.keys.empty') }}
              </div>
              <table v-else class="min-w-full divide-y divide-[var(--border)] text-sm">
                <thead class="bg-black/[0.02] text-left text-xs text-[var(--muted)] dark:bg-white/[0.02]">
                  <tr>
                    <th class="px-4 py-3">{{ t('team.workspace.keys.colName') }}</th>
                    <th class="px-4 py-3">{{ t('team.workspace.keys.colOwner') }}</th>
                    <th class="px-4 py-3">{{ t('team.workspace.keys.colKey') }}</th>
                    <th class="px-4 py-3">{{ t('team.workspace.keys.colUsage') }}</th>
                    <th class="px-4 py-3">{{ t('team.workspace.keys.colStatus') }}</th>
                    <th class="px-4 py-3 text-right">{{ t('team.workspace.keys.colActions') }}</th>
                  </tr>
                </thead>
                <tbody class="divide-y divide-[var(--border)]">
                  <tr v-for="tk in workspace.keys" :key="tk.id">
                    <td class="px-4 py-3 font-medium text-[var(--text)]">{{ tk.key_name }}</td>
                    <td class="px-4 py-3 text-xs text-[var(--muted)]">{{ tk.member_email || tk.member_user_id }}</td>
                    <td class="px-4 py-3 font-mono text-xs">{{ tk.masked_key || '-' }}</td>
                    <td class="px-4 py-3 font-mono text-xs">
                      ${{ tk.quota_used.toFixed(4) }} / ${{ tk.usage_1d.toFixed(4) }}
                    </td>
                    <td class="px-4 py-3">
                      <span
                        class="badge rounded-full px-2 py-0.5 text-xs font-medium"
                        :class="tk.status === 'active' ? 'badge-success' : ''"
                      >
                        {{ t(`team.statuses.${tk.status}`, tk.status) }}
                      </span>
                    </td>
                    <td class="px-4 py-3 text-right">
                      <button
                        class="btn btn-secondary btn-sm"
                        style="color: var(--danger);"
                        @click="pendingRevokeKey = tk"
                      >
                        {{ t('team.workspace.keys.revokeBtn') }}
                      </button>
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </section>

          <!-- Tab 3: Usage Ranking & CSV Export -->
          <section v-else-if="activeTab === 'usage'" class="space-y-4">
            <div class="pearl-account-surface flex flex-wrap items-center justify-between gap-3 p-4">
              <div class="pearl-segment-switch max-w-full overflow-x-auto" role="tablist">
                <button
                  v-for="p in usagePeriods"
                  :key="p.id"
                  type="button"
                  :aria-pressed="usagePeriod === p.id"
                  class="shrink-0"
                  @click="changeUsagePeriod(p.id)"
                >
                  {{ p.label }}
                </button>
              </div>
              <button class="btn btn-secondary btn-sm" @click="handleExportCSV">
                <Download :size="14" />
                <span>{{ t('team.workspace.usage.exportCsv') }}</span>
              </button>
            </div>

            <div class="pearl-account-surface overflow-x-auto">
              <div v-if="workspace.usage_stats.length === 0" class="py-12 text-center text-sm text-[var(--muted)]">
                {{ t('team.workspace.usage.empty') }}
              </div>
              <table v-else class="min-w-full divide-y divide-[var(--border)] text-sm">
                <thead class="bg-black/[0.02] text-left text-xs text-[var(--muted)] dark:bg-white/[0.02]">
                  <tr>
                    <th class="px-4 py-3">{{ t('team.workspace.usage.colMember') }}</th>
                    <th class="px-4 py-3">{{ t('team.workspace.usage.colRole') }}</th>
                    <th class="px-4 py-3">{{ t('team.workspace.usage.colRequests') }}</th>
                    <th class="px-4 py-3">{{ t('team.workspace.usage.colTokens') }}</th>
                    <th class="px-4 py-3">{{ t('team.workspace.usage.colCost') }}</th>
                    <th class="px-4 py-3">{{ t('team.workspace.usage.colQuotas') }}</th>
                  </tr>
                </thead>
                <tbody class="divide-y divide-[var(--border)]">
                  <tr v-for="st in workspace.usage_stats" :key="st.user_id">
                    <td class="px-4 py-3">
                      <p class="font-medium text-[var(--text)]">{{ st.email }}</p>
                      <p class="text-xs text-[var(--muted)]">{{ st.username }}</p>
                    </td>
                    <td class="px-4 py-3 text-xs">{{ t(`team.roles.${st.role}`) }}</td>
                    <td class="px-4 py-3 font-mono text-xs">{{ st.requests.toLocaleString() }}</td>
                    <td class="px-4 py-3 font-mono text-xs">{{ st.total_tokens.toLocaleString() }}</td>
                    <td class="px-4 py-3 font-mono font-semibold" style="color: var(--accent);">
                      ${{ st.actual_cost.toFixed(4) }}
                    </td>
                    <td class="px-4 py-3 font-mono text-xs">
                      {{ st.daily_quota > 0 ? `$${st.daily_quota}` : '∞' }} / {{ st.monthly_quota > 0 ? `$${st.monthly_quota}` : '∞' }}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </section>

          <!-- Tab 4: Settings -->
          <section v-else-if="activeTab === 'settings' && canManage" class="pearl-account-surface p-6">
            <div class="max-w-xl space-y-4">
              <div>
                <label class="mb-1 block text-xs text-[var(--muted)]">{{ t('team.workspace.settings.nameLabel') }}</label>
                <input v-model="settingsForm.name" type="text" class="input w-full" />
              </div>
              <div>
                <label class="mb-1 block text-xs text-[var(--muted)]">{{ t('team.workspace.settings.descLabel') }}</label>
                <textarea v-model="settingsForm.description" rows="3" class="input w-full" />
              </div>
              <button class="btn btn-primary" :disabled="submitting" @click="handleSaveSettings">
                {{ t('team.workspace.settings.saveBtn') }}
              </button>
            </div>
          </section>
        </template>
      </div>
    </PearlAccountPage>

    <!-- Edit Member Modal -->
    <BaseDialog
      :show="Boolean(editingMember)"
      :title="t('team.workspace.members.editModalTitle')"
      @close="editingMember = null"
    >
      <div class="space-y-3">
        <div class="grid grid-cols-2 gap-3">
          <div>
            <label class="mb-1 block text-xs text-[var(--muted)]">{{ t('team.workspace.members.colRole') }}</label>
            <select v-model="editMemberForm.role" class="input w-full" :disabled="editingMember?.role === 'owner'">
              <option v-if="editingMember?.role === 'owner'" value="owner">{{ t('team.roles.owner') }}</option>
              <option value="admin">{{ t('team.roles.admin') }}</option>
              <option value="member">{{ t('team.roles.member') }}</option>
            </select>
          </div>
          <div>
            <label class="mb-1 block text-xs text-[var(--muted)]">{{ t('team.workspace.members.colStatus') }}</label>
            <select
              v-model="editMemberForm.status"
              class="input w-full"
              :disabled="editingMember?.role === 'owner' || editingMember?.status === 'invited'"
            >
              <option v-if="editingMember?.status === 'invited'" value="invited">
                {{ t('team.statuses.invited') }}
              </option>
              <option value="active">{{ t('team.statuses.active') }}</option>
              <option value="disabled">{{ t('team.statuses.disabled') }}</option>
            </select>
          </div>
        </div>
        <div class="grid grid-cols-2 gap-3">
          <div>
            <label class="mb-1 block text-xs text-[var(--muted)]">{{ t('team.workspace.members.dailyQuotaLabel') }}</label>
            <input v-model.number="editMemberForm.daily_quota" type="number" min="0" step="1" class="input w-full" />
          </div>
          <div>
            <label class="mb-1 block text-xs text-[var(--muted)]">{{ t('team.workspace.members.monthlyQuotaLabel') }}</label>
            <input v-model.number="editMemberForm.monthly_quota" type="number" min="0" step="1" class="input w-full" />
          </div>
        </div>
        <div>
          <label class="mb-1 block text-xs text-[var(--muted)]">{{ t('team.workspace.members.notePlaceholder') }}</label>
          <input v-model="editMemberForm.note" type="text" class="input w-full" />
        </div>
      </div>
      <template #footer>
        <button class="btn btn-secondary" @click="editingMember = null">{{ t('common.cancel') }}</button>
        <button class="btn btn-primary" :disabled="submitting" @click="handleSaveMember">{{ t('common.save') }}</button>
      </template>
    </BaseDialog>

    <!-- Remove Member Confirm -->
    <BaseDialog
      :show="Boolean(pendingRemoveMember)"
      :title="t('team.workspace.members.removeConfirmTitle')"
      @close="pendingRemoveMember = null"
    >
      <p class="text-sm text-[var(--muted)]">
        {{ t('team.workspace.members.removeConfirmDesc', { email: pendingRemoveMember?.email || '' }) }}
      </p>
      <template #footer>
        <button class="btn btn-secondary" @click="pendingRemoveMember = null">{{ t('common.cancel') }}</button>
        <button class="btn btn-danger" :disabled="submitting" @click="confirmRemoveMember">
          {{ t('common.delete') }}
        </button>
      </template>
    </BaseDialog>

    <!-- Revoke Key Confirm -->
    <BaseDialog
      :show="Boolean(pendingRevokeKey)"
      :title="t('team.workspace.keys.revokeConfirmTitle')"
      @close="pendingRevokeKey = null"
    >
      <p class="text-sm text-[var(--muted)]">
        {{ t('team.workspace.keys.revokeConfirmDesc', { name: pendingRevokeKey?.key_name || '' }) }}
      </p>
      <template #footer>
        <button class="btn btn-secondary" @click="pendingRevokeKey = null">{{ t('common.cancel') }}</button>
        <button class="btn btn-danger" :disabled="submitting" @click="confirmRevokeKey">
          {{ t('team.workspace.keys.revokeBtn') }}
        </button>
      </template>
    </BaseDialog>

    <!-- Voluntary Leave Team Confirm -->
    <ConfirmDialog
      :show="showLeaveConfirm"
      :title="t('team.workspace.leaveConfirmTitle')"
      :message="t('team.workspace.leaveConfirmDesc', { name: workspace?.team.name || '' })"
      :confirm-text="t('team.workspace.leaveTeam')"
      :cancel-text="t('common.cancel')"
      danger
      @confirm="confirmLeaveTeam"
      @cancel="showLeaveConfirm = false"
    />
  </AppLayout>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { Copy, Download, Edit3, KeyRound, LogOut, Plus, RefreshCw, Trash2 } from '@lucide/vue'
import AppLayout from '@/components/layout/AppLayout.vue'
import PearlAccountPage from '@/ui/pearl/components/account/PearlAccountPage.vue'
import BaseDialog from '@/components/common/BaseDialog.vue'
import ConfirmDialog from '@/components/common/ConfirmDialog.vue'
import teamsAPI, {
  type EnterpriseTeam,
  type EnterpriseTeamInvitation,
  type EnterpriseTeamKey,
  type EnterpriseTeamMember,
  type TeamQualificationStatus,
  type TeamUsagePeriod,
  type TeamWorkspaceView,
} from '@/api/teams'
import { useAppStore } from '@/stores/app'
import { extractApiErrorMessage } from '@/utils/apiError'

const { t } = useI18n()
const appStore = useAppStore()

const loading = ref(false)
const submitting = ref(false)
const myTeams = ref<EnterpriseTeam[]>([])
const pendingInvitations = ref<EnterpriseTeamInvitation[]>([])
const showLeaveConfirm = ref(false)
const selectedTeamId = ref<number>(0)
const qualification = ref<TeamQualificationStatus | null>(null)
const workspace = ref<TeamWorkspaceView | null>(null)
const activeTab = ref<'overview' | 'keys' | 'usage' | 'settings'>('overview')
const usagePeriod = ref<TeamUsagePeriod>('month')

const inviteCodeInput = ref('')
const applyForm = reactive({ team_name: '', apply_reason: '' })

const addMemberForm = reactive({
  email: '',
  role: 'member',
  daily_quota: 0,
  monthly_quota: 0,
  note: '',
})

const editingMember = ref<EnterpriseTeamMember | null>(null)
const editMemberForm = reactive({
  role: 'member',
  status: 'active',
  daily_quota: 0,
  monthly_quota: 0,
  note: '',
})
const pendingRemoveMember = ref<EnterpriseTeamMember | null>(null)

const createKeyForm = reactive({
  member_user_id: 0,
  name: '',
})
const newlyIssuedSecret = ref('')
const pendingRevokeKey = ref<EnterpriseTeamKey | null>(null)

const settingsForm = reactive({
  name: '',
  description: '',
})

const canManage = computed(() => {
  const role = workspace.value?.my_member?.role
  return role === 'owner' || role === 'admin'
})

const activeMembers = computed(() =>
  (workspace.value?.members || []).filter((m) => m.status === 'active'),
)

const availableTabs = computed(() => {
  const base: Array<{ id: 'overview' | 'keys' | 'usage' | 'settings'; label: string }> = [
    { id: 'overview', label: t('team.workspace.tabs.overview') },
    { id: 'keys', label: t('team.workspace.tabs.keys') },
    { id: 'usage', label: t('team.workspace.tabs.usage') },
  ]
  if (canManage.value) {
    base.push({ id: 'settings', label: t('team.workspace.tabs.settings') })
  }
  return base
})

const usagePeriods = computed(() => [
  { id: 'today' as const, label: t('team.workspace.usage.periodToday') },
  { id: 'month' as const, label: t('team.workspace.usage.periodMonth') },
  { id: '30d' as const, label: t('team.workspace.usage.period30d') },
])

function teamStatusClass(status: string): string {
  if (status === 'active') return 'badge-success'
  if (status === 'suspended') return 'badge-warning'
  return 'badge-danger'
}

async function reloadAll(): Promise<void> {
  loading.value = true
  try {
    const invitationsReq =
      typeof teamsAPI.listMyInvitations === 'function'
        ? teamsAPI.listMyInvitations().catch(() => [] as EnterpriseTeamInvitation[])
        : Promise.resolve([] as EnterpriseTeamInvitation[])
    const [teams, invitations] = await Promise.all([teamsAPI.listMyTeams(), invitationsReq])
    myTeams.value = teams
    pendingInvitations.value = invitations
    if (teams.length === 0) {
      workspace.value = null
      selectedTeamId.value = 0
      qualification.value = await teamsAPI.getApplyQualification()
      return
    }
    if (!selectedTeamId.value || !teams.some((item) => item.id === selectedTeamId.value)) {
      selectedTeamId.value = teams[0].id
    }
    await loadWorkspace()
  } catch (err) {
    appStore.showError(extractApiErrorMessage(err, 'Failed to load team data'))
  } finally {
    loading.value = false
  }
}

async function loadWorkspace(): Promise<void> {
  if (!selectedTeamId.value) return
  loading.value = true
  try {
    const view = await teamsAPI.getTeamWorkspace(selectedTeamId.value, usagePeriod.value)
    workspace.value = view
    settingsForm.name = view.team.name
    settingsForm.description = view.team.description || ''
    const activeList = (view.members || []).filter((m) => m.status === 'active')
    if (!activeList.some((m) => m.user_id === createKeyForm.member_user_id)) {
      if (view.my_member && view.my_member.status === 'active') {
        createKeyForm.member_user_id = view.my_member.user_id
      } else {
        createKeyForm.member_user_id = activeList[0]?.user_id || 0
      }
    }
  } catch (err) {
    appStore.showError(extractApiErrorMessage(err, 'Failed to load team workspace'))
  } finally {
    loading.value = false
  }
}

async function handleAcceptInvitation(inv: EnterpriseTeamInvitation): Promise<void> {
  submitting.value = true
  try {
    const joined = await teamsAPI.acceptInvitation(inv.team_id)
    selectedTeamId.value = joined.id
    appStore.showSuccess(t('team.workspace.invitations.acceptSuccess'))
    await reloadAll()
  } catch (err) {
    appStore.showError(extractApiErrorMessage(err, 'Failed to accept invitation'))
  } finally {
    submitting.value = false
  }
}

async function handleDeclineInvitation(inv: EnterpriseTeamInvitation): Promise<void> {
  submitting.value = true
  try {
    await teamsAPI.declineInvitation(inv.team_id)
    appStore.showSuccess(t('team.workspace.invitations.declineSuccess'))
    await reloadAll()
  } catch (err) {
    appStore.showError(extractApiErrorMessage(err, 'Failed to decline invitation'))
  } finally {
    submitting.value = false
  }
}

async function confirmLeaveTeam(): Promise<void> {
  if (!workspace.value || workspace.value.my_member.role === 'owner') return
  submitting.value = true
  try {
    await teamsAPI.removeMember(workspace.value.team.id, workspace.value.my_member.user_id)
    showLeaveConfirm.value = false
    workspace.value = null
    selectedTeamId.value = 0
    appStore.showSuccess(t('team.workspace.leaveSuccess'))
    await reloadAll()
  } catch (err) {
    appStore.showError(extractApiErrorMessage(err, 'Failed to leave team'))
  } finally {
    submitting.value = false
  }
}

async function handleJoinByCode(): Promise<void> {
  if (!inviteCodeInput.value.trim()) return
  submitting.value = true
  try {
    const joined = await teamsAPI.joinByInviteCode(inviteCodeInput.value.trim())
    inviteCodeInput.value = ''
    selectedTeamId.value = joined.id
    appStore.showSuccess(t('team.workspace.onboarding.joinSuccess'))
    await reloadAll()
  } catch (err) {
    appStore.showError(extractApiErrorMessage(err, 'Failed to join team'))
  } finally {
    submitting.value = false
  }
}

async function handleSubmitApplication(): Promise<void> {
  if (!applyForm.team_name.trim()) return
  submitting.value = true
  try {
    const res = await teamsAPI.submitApplication({
      team_name: applyForm.team_name.trim(),
      apply_reason: applyForm.apply_reason.trim(),
    })
    appStore.showSuccess(
      res.team ? t('team.workspace.onboarding.applySuccessApproved') : t('team.workspace.onboarding.applySuccessPending'),
    )
    applyForm.team_name = ''
    applyForm.apply_reason = ''
    await reloadAll()
  } catch (err) {
    appStore.showError(extractApiErrorMessage(err, 'Failed to submit application'))
  } finally {
    submitting.value = false
  }
}

async function copyInviteCode(): Promise<void> {
  if (!workspace.value?.team.invite_code) return
  await navigator.clipboard.writeText(workspace.value.team.invite_code)
  appStore.showSuccess(t('team.workspace.inviteCodeCopied'))
}

async function handleRegenInviteCode(): Promise<void> {
  if (!workspace.value) return
  submitting.value = true
  try {
    const code = await teamsAPI.regenerateInviteCode(workspace.value.team.id)
    workspace.value.team.invite_code = code
    appStore.showSuccess(t('team.workspace.regenSuccess'))
  } catch (err) {
    appStore.showError(extractApiErrorMessage(err, 'Failed to regenerate invite code'))
  } finally {
    submitting.value = false
  }
}

async function handleAddMember(): Promise<void> {
  if (!workspace.value || !addMemberForm.email.trim()) return
  submitting.value = true
  try {
    await teamsAPI.addMember(workspace.value.team.id, {
      email: addMemberForm.email.trim(),
      role: addMemberForm.role,
      daily_quota: Number(addMemberForm.daily_quota) || 0,
      monthly_quota: Number(addMemberForm.monthly_quota) || 0,
      note: addMemberForm.note.trim(),
    })
    addMemberForm.email = ''
    addMemberForm.note = ''
    appStore.showSuccess(t('team.workspace.members.addSuccess'))
    await loadWorkspace()
  } catch (err) {
    appStore.showError(extractApiErrorMessage(err, 'Failed to add member'))
  } finally {
    submitting.value = false
  }
}

function openEditMember(member: EnterpriseTeamMember): void {
  editingMember.value = member
  editMemberForm.role = member.role
  editMemberForm.status = member.status
  editMemberForm.daily_quota = member.daily_quota
  editMemberForm.monthly_quota = member.monthly_quota
  editMemberForm.note = member.note || ''
}

async function handleSaveMember(): Promise<void> {
  if (!workspace.value || !editingMember.value) return
  submitting.value = true
  try {
    await teamsAPI.updateMember(workspace.value.team.id, editingMember.value.user_id, {
      role: editingMember.value.role === 'owner' ? undefined : editMemberForm.role,
      status:
        editingMember.value.role === 'owner' || editingMember.value.status === 'invited'
          ? undefined
          : editMemberForm.status,
      daily_quota: Number(editMemberForm.daily_quota) || 0,
      monthly_quota: Number(editMemberForm.monthly_quota) || 0,
      note: editMemberForm.note.trim(),
    })
    editingMember.value = null
    appStore.showSuccess(t('team.workspace.members.updateSuccess'))
    await loadWorkspace()
  } catch (err) {
    appStore.showError(extractApiErrorMessage(err, 'Failed to update member'))
  } finally {
    submitting.value = false
  }
}

async function confirmRemoveMember(): Promise<void> {
  if (!workspace.value || !pendingRemoveMember.value) return
  submitting.value = true
  try {
    await teamsAPI.removeMember(workspace.value.team.id, pendingRemoveMember.value.user_id)
    pendingRemoveMember.value = null
    appStore.showSuccess(t('team.workspace.members.removeSuccess'))
    await loadWorkspace()
  } catch (err) {
    appStore.showError(extractApiErrorMessage(err, 'Failed to remove member'))
  } finally {
    submitting.value = false
  }
}

async function handleCreateKey(): Promise<void> {
  if (!workspace.value || !createKeyForm.name.trim()) return
  submitting.value = true
  try {
    const res = await teamsAPI.createTeamKey(workspace.value.team.id, {
      member_user_id: canManage.value ? createKeyForm.member_user_id : undefined,
      name: createKeyForm.name.trim(),
    })
    newlyIssuedSecret.value = res.api_key
    createKeyForm.name = ''
    appStore.showSuccess(t('team.workspace.keys.issueSuccess'))
    await loadWorkspace()
  } catch (err) {
    appStore.showError(extractApiErrorMessage(err, 'Failed to issue team API key'))
  } finally {
    submitting.value = false
  }
}

async function copySecretKey(): Promise<void> {
  if (!newlyIssuedSecret.value) return
  await navigator.clipboard.writeText(newlyIssuedSecret.value)
  appStore.showSuccess(t('team.workspace.keys.secretCopied'))
}

async function confirmRevokeKey(): Promise<void> {
  if (!workspace.value || !pendingRevokeKey.value) return
  submitting.value = true
  try {
    await teamsAPI.deleteTeamKey(workspace.value.team.id, pendingRevokeKey.value.id)
    pendingRevokeKey.value = null
    appStore.showSuccess(t('team.workspace.keys.revokeSuccess'))
    await loadWorkspace()
  } catch (err) {
    appStore.showError(extractApiErrorMessage(err, 'Failed to revoke key'))
  } finally {
    submitting.value = false
  }
}

async function changeUsagePeriod(period: TeamUsagePeriod): Promise<void> {
  usagePeriod.value = period
  await loadWorkspace()
}

async function handleExportCSV(): Promise<void> {
  if (!workspace.value) return
  try {
    const blob = await teamsAPI.exportUsageCSV(workspace.value.team.id, usagePeriod.value)
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `team-${workspace.value.team.id}-usage-${usagePeriod.value}.csv`
    a.click()
    URL.revokeObjectURL(url)
  } catch (err) {
    appStore.showError(extractApiErrorMessage(err, 'Failed to export CSV'))
  }
}

async function handleSaveSettings(): Promise<void> {
  if (!workspace.value) return
  submitting.value = true
  try {
    await teamsAPI.updateTeamSettings(workspace.value.team.id, {
      name: settingsForm.name.trim(),
      description: settingsForm.description.trim(),
    })
    appStore.showSuccess(t('team.workspace.settings.saveSuccess'))
    await reloadAll()
  } catch (err) {
    appStore.showError(extractApiErrorMessage(err, 'Failed to save team settings'))
  } finally {
    submitting.value = false
  }
}

onMounted(() => {
  void reloadAll()
})
</script>
