<template>
  <AppLayout>
    <PearlAccountPage :title="t('subsite.workspace.title')">
      <template #actions>
        <button class="btn btn-secondary" :disabled="loading" @click="loadOverview">
          <RefreshCw :size="15" :class="{ 'animate-spin': loading }" />
          <span>{{ t('subsite.common.refresh') }}</span>
        </button>
      </template>

      <div v-if="loading && !overview && !notOwner" class="flex justify-center py-14">
        <span class="h-7 w-7 animate-spin rounded-full border-2 border-[var(--accent)] border-t-transparent" />
      </div>

      <!-- Not Owner Empty State -->
      <section v-else-if="notOwner" class="pearl-account-surface mx-auto max-w-xl p-8 text-center">
        <div class="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--accent)]/10 text-[var(--accent)]">
          <Globe :size="24" />
        </div>
        <h2 class="text-lg font-semibold text-[var(--text)]">{{ t('subsite.workspace.notOwnerTitle') }}</h2>
        <p class="mt-2 text-sm text-[var(--muted)]">{{ t('subsite.workspace.notOwnerDesc') }}</p>
        <div v-if="!appStore.isSubsite && appStore.subsiteSelfApplyEnabled" class="mt-6">
          <RouterLink to="/subsite-apply" class="btn btn-primary">
            {{ t('subsite.workspace.goApply') }}
          </RouterLink>
        </div>
      </section>

      <template v-else-if="overview">
        <div
          v-if="overview.subsite.status !== 'active'"
          class="pearl-callout pearl-callout--warning mb-4 px-4 py-3 text-sm"
        >
          {{ t('subsite.workspace.overview.suspendedBanner') }}
        </div>

        <!-- KPI Strip -->
        <div class="pearl-workspace-kpis mb-5">
          <div class="pearl-wallet-card p-5">
            <p class="pearl-wallet-muted text-xs">{{ t('subsite.workspace.overview.availableWallet') }}</p>
            <p class="pearl-account-number mt-1">
              {{ formatCurrency(overview.wallet?.available_commission ?? 0) }}
            </p>
            <p class="pearl-wallet-muted mt-1 font-mono text-xs">
              {{ t('subsite.workspace.wallet.frozen') }}: {{ formatCurrency(overview.wallet?.frozen_commission ?? 0) }}
            </p>
          </div>
          <div class="pearl-account-surface p-5">
            <p class="text-xs text-[var(--muted)]">{{ t('subsite.workspace.overview.status') }}</p>
            <p class="mt-1.5 text-base font-semibold text-[var(--text)]">{{ subsiteStatusLabel(overview.subsite.status) }}</p>
            <p class="mt-1 font-mono text-xs text-[var(--muted)]">
              {{ t('subsite.workspace.overview.discountRate') }}: {{ (overview.subsite.discount_rate ?? 1).toFixed(2) }}x
            </p>
          </div>
          <div class="pearl-account-surface p-5">
            <p class="text-xs text-[var(--muted)]">{{ t('subsite.workspace.overview.activeDomains') }}</p>
            <p class="mt-1.5 font-mono text-base font-semibold text-[var(--text)]">
              {{ overview.active_domains }} / {{ overview.domains.length }}
            </p>
          </div>
          <div class="pearl-account-surface p-5">
            <p class="text-xs text-[var(--muted)]">{{ t('subsite.workspace.overview.usersCount') }}</p>
            <p class="mt-1.5 font-mono text-base font-semibold text-[var(--text)]">{{ overview.user_count }}</p>
          </div>
        </div>

        <!-- Tabs -->
        <div class="pearl-segment-switch mb-4" role="tablist">
          <button
            v-for="tab in tabs"
            :key="tab.id"
            type="button"
            :aria-pressed="activeTab === tab.id"
            @click="switchTab(tab.id)"
          >
            {{ tab.label }}
          </button>
        </div>

        <!-- Tab 1: Branding -->
        <section v-if="activeTab === 'brand'" class="pearl-account-surface p-6">
          <div class="grid max-w-2xl gap-4">
            <div class="grid gap-4 sm:grid-cols-2">
              <div>
                <label class="mb-1 block text-xs text-[var(--muted)]">{{ t('subsite.workspace.brand.siteName') }}</label>
                <input v-model="brandForm.site_name" type="text" class="input w-full" :disabled="isReadOnly" />
              </div>
              <div>
                <label class="mb-1 block text-xs text-[var(--muted)]">{{ t('subsite.workspace.brand.siteSubtitle') }}</label>
                <input v-model="brandForm.site_subtitle" type="text" class="input w-full" :disabled="isReadOnly" />
              </div>
            </div>
            <div class="grid gap-4 sm:grid-cols-2">
              <div>
                <label class="mb-1 block text-xs text-[var(--muted)]">{{ t('subsite.workspace.brand.logoUrl') }}</label>
                <input v-model="brandForm.logo_url" type="text" class="input w-full" placeholder="https://..." :disabled="isReadOnly" />
              </div>
              <div>
                <label class="mb-1 block text-xs text-[var(--muted)]">{{ t('subsite.workspace.brand.contactUrl') }}</label>
                <input v-model="brandForm.contact_url" type="text" class="input w-full" placeholder="https://t.me/..." :disabled="isReadOnly" />
              </div>
            </div>
            <div>
              <label class="mb-1 block text-xs text-[var(--muted)]">{{ t('subsite.workspace.brand.footerText') }}</label>
              <input v-model="brandForm.footer_text" type="text" class="input w-full" :disabled="isReadOnly" />
            </div>
            <div>
              <label class="mb-1 block text-xs text-[var(--muted)]">{{ t('subsite.workspace.brand.homeThemeLabel') }}</label>
              <select v-model="brandForm.home_theme" class="input w-full" :disabled="isReadOnly">
                <option value="flagship">{{ t('subsite.workspace.brand.homeThemeFlagship') }}</option>
                <option value="classic">{{ t('subsite.workspace.brand.homeThemeClassic') }}</option>
                <option value="custom">{{ t('subsite.workspace.brand.homeThemeCustom') }}</option>
              </select>
            </div>
            <div v-if="brandForm.home_theme === 'custom'">
              <label class="mb-1 block text-xs text-[var(--muted)]">{{ t('subsite.workspace.brand.homeCustomUrlLabel') }}</label>
              <input
                v-model="brandForm.home_custom_url"
                type="url"
                class="input w-full"
                :placeholder="t('subsite.workspace.brand.homeCustomUrlPlaceholder')"
                :disabled="isReadOnly"
              />
              <p class="mt-1 text-xs text-[var(--muted)]">{{ t('subsite.workspace.brand.homeCustomUrlHint') }}</p>
            </div>
            <div>
              <div class="grid gap-4 sm:grid-cols-2">
                <div>
                  <label class="mb-1 block text-xs text-[var(--muted)]">{{ t('subsite.workspace.brand.defaultThemePaletteLabel') }}</label>
                  <select v-model="brandForm.default_theme_palette" class="input w-full" :disabled="isReadOnly">
                    <option value="">{{ t('subsite.workspace.brand.defaultThemeFollowSystem') }}</option>
                    <option v-for="p in pearlPalettes" :key="p.id" :value="p.id">
                      {{ isZhLocale ? p.name : p.nameEn }}
                    </option>
                  </select>
                </div>
                <div>
                  <label class="mb-1 block text-xs text-[var(--muted)]">{{ t('subsite.workspace.brand.defaultThemeModeLabel') }}</label>
                  <select v-model="brandForm.default_theme_mode" class="input w-full" :disabled="isReadOnly">
                    <option value="">{{ t('subsite.workspace.brand.defaultThemeModeSystem') }}</option>
                    <option value="dark">{{ t('subsite.workspace.brand.defaultThemeModeDark') }}</option>
                    <option value="light">{{ t('subsite.workspace.brand.defaultThemeModeLight') }}</option>
                  </select>
                </div>
              </div>
              <p class="mt-1 text-xs text-[var(--muted)]">{{ t('subsite.workspace.brand.defaultThemeHint') }}</p>
            </div>
            <div>
              <label class="mb-1 block text-xs text-[var(--muted)]">{{ t('subsite.workspace.brand.modelPlazaDesc') }}</label>
              <textarea v-model="brandForm.model_plaza_description" rows="3" class="input w-full" :disabled="isReadOnly" />
            </div>
            <div>
              <label class="mb-1 block text-xs text-[var(--muted)]">{{ t('subsite.workspace.brand.ticketMinBalance') }}</label>
              <div class="relative max-w-xs">
                <span class="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-xs text-[var(--muted)]">$</span>
                <input
                  v-model.number="brandForm.ticket_min_balance"
                  type="number"
                  min="0"
                  max="1000000"
                  step="0.01"
                  class="input w-full pl-7"
                  :disabled="isReadOnly"
                />
              </div>
              <p class="mt-1 text-xs text-[var(--muted)]">{{ t('subsite.workspace.brand.ticketMinBalanceHint') }}</p>
            </div>
            <div class="flex items-center gap-2.5 text-sm">
              <Toggle
                v-model="brandForm.show_main_announcements"
                :disabled="isReadOnly"
                :class="{ 'pointer-events-none opacity-50': isReadOnly }"
              />
              <span>{{ t('subsite.workspace.brand.showMainAnnouncements') }}</span>
            </div>
            <div class="grid gap-3 rounded-lg border border-[var(--border)] bg-[var(--surface-soft)] p-3.5 sm:grid-cols-2">
              <div class="flex items-center justify-between gap-3">
                <div>
                  <span class="block text-sm font-medium text-[var(--text)]">{{ t('subsite.workspace.brand.studioEnabled') }}</span>
                  <span v-if="!overview?.subsite.allow_studio" class="text-xs text-[var(--muted)]">
                    {{ t('subsite.workspace.brand.studioNotAuthorized') }}
                  </span>
                </div>
                <Toggle
                  v-model="brandForm.studio_enabled"
                  :disabled="isReadOnly || !overview?.subsite.allow_studio"
                  :class="{ 'pointer-events-none opacity-50': isReadOnly || !overview?.subsite.allow_studio }"
                />
              </div>
              <div class="flex items-center justify-between gap-3">
                <div>
                  <span class="block text-sm font-medium text-[var(--text)]">{{ t('subsite.workspace.brand.gameEnabled') }}</span>
                  <span v-if="!overview?.subsite.allow_game" class="text-xs text-[var(--muted)]">
                    {{ t('subsite.workspace.brand.gameNotAuthorized') }}
                  </span>
                </div>
                <Toggle
                  v-model="brandForm.game_enabled"
                  :disabled="isReadOnly || !overview?.subsite.allow_game"
                  :class="{ 'pointer-events-none opacity-50': isReadOnly || !overview?.subsite.allow_game }"
                />
              </div>
            </div>
            <div>
              <label class="mb-1 block text-xs text-[var(--muted)]">{{ t('subsite.workspace.brand.loginMediaTitle') }}</label>
              <div class="rounded-lg border border-[var(--border)] bg-[var(--surface-soft)] p-3.5 space-y-3">
                <div class="flex flex-col gap-3 sm:flex-row sm:items-center">
                  <div class="relative h-28 w-44 shrink-0 overflow-hidden rounded-lg border border-[var(--border)] bg-black/20">
                    <video
                      v-if="resolvedLoginMediaType === 'video' && brandForm.login_media_url"
                      :src="brandForm.login_media_url"
                      muted
                      loop
                      autoplay
                      playsinline
                      class="h-full w-full object-cover"
                    />
                    <img
                      v-else
                      :src="brandForm.login_media_url || '/assets/theme/login-videos/subsite-default.webp'"
                      alt="Login media preview"
                      class="h-full w-full object-cover"
                    />
                  </div>
                  <div class="flex-1 space-y-2">
                    <div class="flex flex-wrap items-center gap-2">
                      <input
                        ref="loginMediaFileInput"
                        type="file"
                        accept="image/jpeg,image/png,image/webp,video/mp4,video/webm"
                        class="hidden"
                        @change="handleLoginMediaFileChange"
                      />
                      <button
                        type="button"
                        class="btn btn-secondary px-3 py-1.5 text-xs"
                        :disabled="uploadingLoginMedia || isReadOnly"
                        @click="triggerLoginMediaPicker"
                      >
                        <Upload :size="14" />
                        <span>{{ uploadingLoginMedia ? t('subsite.workspace.brand.loginMediaUploading') : t('subsite.workspace.brand.loginMediaUploadBtn') }}</span>
                      </button>
                      <button
                        v-if="brandForm.login_media_url || overview?.subsite.login_media_url"
                        type="button"
                        class="btn btn-secondary px-3 py-1.5 text-xs text-red-500"
                        :disabled="uploadingLoginMedia || isReadOnly"
                        @click="handleDeleteLoginMedia"
                      >
                        <Trash2 :size="14" />
                        <span>{{ t('subsite.workspace.brand.loginMediaResetBtn') }}</span>
                      </button>
                    </div>
                    <p class="text-xs leading-relaxed text-[var(--muted)]">{{ t('subsite.workspace.brand.loginMediaHint') }}</p>
                  </div>
                </div>
                <div class="grid gap-3 sm:grid-cols-3">
                  <div class="sm:col-span-2">
                    <label class="mb-1 block text-xs text-[var(--muted)]">{{ t('subsite.workspace.brand.loginMediaUrlLabel') }}</label>
                    <input
                      v-model="brandForm.login_media_url"
                      type="text"
                      class="input w-full"
                      :placeholder="t('subsite.workspace.brand.loginMediaUrlPlaceholder')"
                      :disabled="isReadOnly"
                    />
                  </div>
                  <div>
                    <label class="mb-1 block text-xs text-[var(--muted)]">{{ t('subsite.workspace.brand.loginMediaTypeLabel') }}</label>
                    <select v-model="brandForm.login_media_type" class="input w-full" :disabled="isReadOnly">
                      <option value="">{{ t('subsite.workspace.brand.loginMediaTypeAuto') }}</option>
                      <option value="image">{{ t('subsite.workspace.brand.loginMediaTypeImage') }}</option>
                      <option value="video">{{ t('subsite.workspace.brand.loginMediaTypeVideo') }}</option>
                    </select>
                  </div>
                </div>
              </div>
            </div>
            <div>
              <label class="mb-1 block text-xs text-[var(--muted)]">{{ t('subsite.workspace.brand.paymentModeTitle') }}</label>
              <div class="space-y-2 rounded-lg border border-[var(--border)] bg-[var(--surface-soft)] p-3.5">
                <label class="flex cursor-pointer items-start gap-2.5 text-sm">
                  <input
                    v-model="brandForm.payment_mode"
                    type="radio"
                    value="platform"
                    class="mt-0.5"
                    :disabled="isReadOnly"
                  />
                  <span>{{ t('subsite.workspace.brand.paymentModePlatform') }}</span>
                </label>
                <label class="flex cursor-pointer items-start gap-2.5 text-sm">
                  <input
                    v-model="brandForm.payment_mode"
                    type="radio"
                    value="redeem_only"
                    class="mt-0.5"
                    :disabled="isReadOnly"
                  />
                  <span>{{ t('subsite.workspace.brand.paymentModeRedeemOnly') }}</span>
                </label>
                <div v-if="brandForm.payment_mode === 'redeem_only'" class="pt-2">
                  <label class="mb-1 block text-xs text-[var(--muted)]">{{ t('subsite.workspace.brand.externalPurchaseUrlLabel') }}</label>
                  <input
                    v-model="brandForm.external_purchase_url"
                    type="url"
                    class="input w-full"
                    :placeholder="t('subsite.workspace.brand.externalPurchaseUrlPlaceholder')"
                    :disabled="isReadOnly"
                  />
                  <p class="mt-1 text-xs text-[var(--muted)]">{{ t('subsite.workspace.brand.externalPurchaseUrlHint') }}</p>
                </div>
              </div>
            </div>
            <div>
              <button class="btn btn-primary" :disabled="saving || isReadOnly" @click="saveBranding">
                {{ t('subsite.workspace.brand.saveBtn') }}
              </button>
            </div>
          </div>

          <div class="mt-8 max-w-2xl border-t border-[var(--border)] pt-6">
            <div class="mb-3 flex items-center gap-2">
              <Mail :size="16" class="text-[var(--accent)]" />
              <h3 class="text-sm font-semibold text-[var(--text)]">{{ t('subsite.workspace.brand.smtpCardTitle') }}</h3>
            </div>
            <p class="mb-4 text-xs leading-relaxed text-[var(--muted)]">{{ t('subsite.workspace.brand.smtpCardDesc') }}</p>
            <div class="grid gap-4 rounded-lg border border-[var(--border)] bg-[var(--surface-soft)] p-4">
              <div class="flex flex-wrap items-center justify-between gap-3">
                <div class="flex items-center gap-2.5 text-sm">
                  <Toggle
                    v-model="smtpForm.enabled"
                    :disabled="isReadOnly"
                    :class="{ 'pointer-events-none opacity-50': isReadOnly }"
                  />
                  <span class="font-medium text-[var(--text)]">{{ t('subsite.workspace.brand.smtpEnabledLabel') }}</span>
                </div>
                <div class="flex items-center gap-2.5 text-sm">
                  <Toggle
                    v-model="smtpForm.use_tls"
                    :disabled="isReadOnly"
                    :class="{ 'pointer-events-none opacity-50': isReadOnly }"
                  />
                  <span>{{ t('subsite.workspace.brand.smtpUseTlsLabel') }}</span>
                </div>
              </div>
              <div class="grid gap-3 sm:grid-cols-3">
                <div class="sm:col-span-2">
                  <label class="mb-1 block text-xs text-[var(--muted)]">{{ t('subsite.workspace.brand.smtpHostLabel') }}</label>
                  <input v-model="smtpForm.host" type="text" class="input w-full" placeholder="smtp.example.com" :disabled="isReadOnly" />
                </div>
                <div>
                  <label class="mb-1 block text-xs text-[var(--muted)]">{{ t('subsite.workspace.brand.smtpPortLabel') }}</label>
                  <input v-model.number="smtpForm.port" type="number" min="1" max="65535" class="input w-full" placeholder="465" :disabled="isReadOnly" />
                </div>
              </div>
              <div class="grid gap-3 sm:grid-cols-2">
                <div>
                  <label class="mb-1 block text-xs text-[var(--muted)]">{{ t('subsite.workspace.brand.smtpUsernameLabel') }}</label>
                  <input v-model="smtpForm.username" type="text" class="input w-full" placeholder="noreply@example.com" :disabled="isReadOnly" />
                </div>
                <div>
                  <label class="mb-1 block text-xs text-[var(--muted)]">{{ t('subsite.workspace.brand.smtpPasswordLabel') }}</label>
                  <input
                    v-model="smtpForm.password"
                    type="password"
                    autocomplete="new-password"
                    class="input w-full"
                    :placeholder="overview?.subsite.smtp_password_configured ? t('subsite.workspace.brand.smtpPasswordSavedPlaceholder') : t('subsite.workspace.brand.smtpPasswordPlaceholder')"
                    :disabled="isReadOnly || smtpForm.clear_password"
                  />
                  <label v-if="overview?.subsite.smtp_password_configured" class="mt-1.5 flex items-center gap-1.5 text-xs text-[var(--muted)]">
                    <input v-model="smtpForm.clear_password" type="checkbox" :disabled="isReadOnly" />
                    <span>{{ t('subsite.workspace.brand.smtpClearPasswordLabel') }}</span>
                  </label>
                </div>
              </div>
              <div class="grid gap-3 sm:grid-cols-2">
                <div>
                  <label class="mb-1 block text-xs text-[var(--muted)]">{{ t('subsite.workspace.brand.smtpFromEmailLabel') }}</label>
                  <input v-model="smtpForm.from_email" type="email" class="input w-full" placeholder="noreply@example.com" :disabled="isReadOnly" />
                </div>
                <div>
                  <label class="mb-1 block text-xs text-[var(--muted)]">{{ t('subsite.workspace.brand.smtpFromNameLabel') }}</label>
                  <input v-model="smtpForm.from_name" type="text" class="input w-full" :placeholder="brandForm.site_name || 'Subsite'" :disabled="isReadOnly" />
                </div>
              </div>
              <div class="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border)] pt-3">
                <div class="flex flex-wrap items-center gap-2">
                  <button type="button" class="btn btn-primary" :disabled="smtpSaving || isReadOnly" @click="saveSMTPConfig">
                    {{ t('subsite.workspace.brand.smtpSaveBtn') }}
                  </button>
                  <button type="button" class="btn btn-secondary" :disabled="smtpTesting || isReadOnly || !smtpForm.host" @click="handleTestSMTPConnection">
                    {{ t('subsite.workspace.brand.smtpTestConnBtn') }}
                  </button>
                </div>
                <div class="flex flex-1 flex-wrap items-center justify-end gap-2 sm:flex-initial">
                  <input
                    v-model="smtpTestEmail"
                    type="email"
                    class="input w-52"
                    :placeholder="t('subsite.workspace.brand.smtpTestEmailPlaceholder')"
                    :disabled="isReadOnly"
                  />
                  <button
                    type="button"
                    class="btn btn-secondary"
                    :disabled="smtpTesting || isReadOnly || !smtpForm.host || !smtpTestEmail.trim()"
                    @click="handleSendTestEmail"
                  >
                    <Send :size="14" />
                    <span>{{ t('subsite.workspace.brand.smtpSendTestBtn') }}</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        </section>

        <!-- Tab 2: Custom Domains -->
        <section v-else-if="activeTab === 'domains'" class="space-y-4">
          <div class="pearl-account-surface p-5">
            <h3 class="text-sm font-semibold text-[var(--text)]">{{ t('subsite.workspace.domains.cnameGuideTitle') }}</h3>
            <p class="mt-1 text-xs leading-relaxed text-[var(--muted)]">{{ t('subsite.workspace.domains.cnameGuideDesc') }}</p>
            <div class="mt-3 grid gap-2.5 sm:grid-cols-2">
              <div class="rounded-lg border border-[var(--border)] bg-[var(--surface-soft)] p-3">
                <p class="text-xs font-semibold text-[var(--text)]">{{ t('subsite.workspace.domains.step1Title') }}</p>
                <p class="mt-1 text-xs leading-relaxed text-[var(--muted)]">{{ t('subsite.workspace.domains.step1Desc') }}</p>
              </div>
              <div class="rounded-lg border border-[var(--border)] bg-[var(--surface-soft)] p-3">
                <p class="text-xs font-semibold text-[var(--text)]">{{ t('subsite.workspace.domains.step2Title') }}</p>
                <p class="mt-1 text-xs leading-relaxed text-[var(--muted)]">{{ t('subsite.workspace.domains.step2Desc') }}</p>
              </div>
            </div>
            <div v-if="overview.cname_target" class="mt-3 flex flex-wrap items-center gap-2">
              <span class="text-xs text-[var(--muted)]">{{ t('subsite.workspace.domains.cnameTargetLabel') }}:</span>
              <code class="rounded bg-[var(--surface-soft)] px-2.5 py-1 font-mono text-xs text-[var(--text)]">
                {{ overview.cname_target }}
              </code>
              <button class="btn btn-secondary px-2 py-1 text-xs" @click="copyTarget">
                <Copy :size="13" />
                <span>{{ t('subsite.common.copy') }}</span>
              </button>
            </div>
            <div class="mt-4 flex flex-wrap gap-2">
              <input
                v-model="newDomainInput"
                type="text"
                class="input w-72"
                :placeholder="t('subsite.workspace.domains.addPlaceholder')"
                :disabled="isReadOnly"
                @keyup.enter="handleAddDomain"
              />
              <button class="btn btn-primary" :disabled="saving || isReadOnly || !newDomainInput.trim()" @click="handleAddDomain">
                <Plus :size="15" />
                <span>{{ t('subsite.workspace.domains.addBtn') }}</span>
              </button>
            </div>
          </div>

          <div class="pearl-account-surface overflow-x-auto">
            <table class="min-w-full divide-y divide-[var(--border)] text-left text-sm">
              <thead class="bg-[var(--surface-soft)] text-xs uppercase text-[var(--muted)]">
                <tr>
                  <th class="px-4 py-3">{{ t('subsite.workspace.domains.domainCol') }}</th>
                  <th class="px-4 py-3">{{ t('subsite.workspace.domains.statusCol') }}</th>
                  <th class="px-4 py-3">{{ t('subsite.workspace.domains.certCol') }}</th>
                  <th class="px-4 py-3">{{ t('subsite.workspace.domains.primaryCol') }}</th>
                  <th class="px-4 py-3 text-right">{{ t('subsite.common.actions') }}</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-[var(--border)]">
                <tr v-if="!overview.domains.length">
                  <td colspan="5" class="px-4 py-8 text-center text-[var(--muted)]">{{ t('subsite.common.empty') }}</td>
                </tr>
                <tr v-for="dom in overview.domains" :key="dom.id">
                  <td class="px-4 py-3 align-top">
                    <div class="font-mono text-sm font-medium">{{ dom.domain }}</div>
                    <div
                      v-if="!dom.dns_verified_at && dom.verify_token && dom.status !== 'disabled' && dom.status !== 'revoked'"
                      class="mt-2 space-y-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface-soft)] p-2.5 text-xs"
                    >
                      <div class="flex flex-wrap items-center gap-1.5">
                        <span class="text-[var(--muted)]">{{ t('subsite.workspace.domains.txtHostLabel') }}:</span>
                        <code class="rounded bg-[var(--surface)] px-1.5 py-0.5 font-mono text-[11px] text-[var(--text)]">
                          _ohlao-verify.{{ dom.domain }}
                        </code>
                        <button
                          type="button"
                          class="btn btn-secondary px-1.5 py-0.5 text-[11px]"
                          data-testid="copy-txt-host"
                          @click="copyTextValue(`_ohlao-verify.${dom.domain}`)"
                        >
                          <Copy :size="11" />
                          <span>{{ t('subsite.common.copy') }}</span>
                        </button>
                      </div>
                      <div class="flex flex-wrap items-center gap-1.5">
                        <span class="text-[var(--muted)]">{{ t('subsite.workspace.domains.txtValueLabel') }}:</span>
                        <code class="rounded bg-[var(--surface)] px-1.5 py-0.5 font-mono text-[11px] text-[var(--text)]">
                          ohlao-verify={{ dom.verify_token }}
                        </code>
                        <button
                          type="button"
                          class="btn btn-secondary px-1.5 py-0.5 text-[11px]"
                          data-testid="copy-txt-value"
                          @click="copyTextValue(`ohlao-verify=${dom.verify_token}`)"
                        >
                          <Copy :size="11" />
                          <span>{{ t('subsite.common.copy') }}</span>
                        </button>
                      </div>
                      <p class="text-[11px] text-[var(--muted)]">{{ t('subsite.workspace.domains.txtPrefixTip') }}</p>
                    </div>
                  </td>
                  <td class="px-4 py-3 text-xs">{{ domainStatusLabel(dom.status) }}</td>
                  <td class="px-4 py-3 text-xs">{{ certStatusLabel(dom.cert_status) }}</td>
                  <td class="px-4 py-3 text-xs">{{ dom.is_primary ? t('subsite.workspace.domains.primaryBadge') : '—' }}</td>
                  <td class="px-4 py-3">
                    <div class="flex flex-wrap justify-end gap-1.5">
                      <button class="btn btn-primary px-2.5 py-1 text-xs" :disabled="busyDomainId === dom.id || isReadOnly" @click="verifyDNS(dom)">
                        {{ t('subsite.workspace.domains.verifyDns') }}
                      </button>
                      <button class="btn btn-secondary px-2.5 py-1 text-xs" :disabled="busyDomainId === dom.id" @click="checkCNAME(dom)">
                        {{ t('subsite.workspace.domains.checkCname') }}
                      </button>
                      <button class="btn btn-secondary px-2.5 py-1 text-xs" :disabled="busyDomainId === dom.id" @click="checkHTTPS(dom)">
                        {{ t('subsite.workspace.domains.checkHttps') }}
                      </button>
                      <button
                        v-if="!dom.is_primary && dom.status === 'active'"
                        class="btn btn-secondary px-2.5 py-1 text-xs"
                        :disabled="isReadOnly"
                        @click="setPrimary(dom)"
                      >
                        {{ t('subsite.workspace.domains.setPrimary') }}
                      </button>
                      <button
                        v-if="dom.status !== 'disabled' && dom.status !== 'revoked'"
                        class="btn btn-secondary px-2.5 py-1 text-xs" style="color: var(--danger);"
                        :disabled="isReadOnly"
                        @click="removeDomain(dom)"
                      >
                        {{ t('subsite.common.delete') }}
                      </button>
                    </div>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>

        <!-- Tab 3: Groups Pricing (L1) -->
        <section v-else-if="activeTab === 'groups'" class="space-y-4">
          <div class="pearl-account-surface flex flex-col gap-3 p-4">
            <div class="flex flex-wrap items-center justify-between gap-3">
              <div class="flex flex-wrap items-center gap-2">
                <input
                  v-model="ownerGroupSearch"
                  type="text"
                  class="input w-56 text-xs"
                  :placeholder="t('subsite.workspace.groups.searchPlaceholder')"
                />
                <span class="rounded-full bg-[var(--surface-soft)] px-2.5 py-0.5 font-mono text-xs text-[var(--muted)]">
                  {{
                    t('subsite.workspace.groups.enabledSummary', {
                      enabled: ownerGroups.filter(g => g.enabled).length,
                      total: ownerGroups.length,
                    })
                  }}
                </span>
              </div>
              <div class="flex flex-wrap items-center gap-2">
                <button
                  class="btn btn-secondary px-3 py-1.5 text-xs"
                  :disabled="saving || isReadOnly || !filteredOwnerGroups.length"
                  @click="batchToggleOwnerGroups(filteredOwnerGroups, true)"
                >
                  {{ t('subsite.workspace.groups.enableFiltered') }}
                </button>
                <button
                  class="btn btn-secondary px-3 py-1.5 text-xs"
                  :disabled="saving || isReadOnly || !filteredOwnerGroups.length"
                  @click="batchToggleOwnerGroups(filteredOwnerGroups, false)"
                >
                  {{ t('subsite.workspace.groups.disableFiltered') }}
                </button>
                <button
                  v-if="dirtyOwnerGroups.length > 0"
                  class="btn btn-primary px-3 py-1.5 text-xs"
                  :disabled="saving || isReadOnly"
                  @click="saveAllDirtyOwnerGroups"
                >
                  {{ t('subsite.workspace.groups.saveAllDirty', { count: dirtyOwnerGroups.length }) }}
                </button>
              </div>
            </div>
            <div v-if="ownerGroupPlatformStats.length" class="flex flex-wrap items-center gap-2">
              <button
                type="button"
                class="rounded-full border px-3 py-1 text-xs transition"
                :class="
                  ownerGroupPlatformFilter === 'all'
                    ? 'border-[var(--primary)] bg-[var(--surface-soft)] font-semibold text-[var(--text)]'
                    : 'border-[var(--border)] text-[var(--muted)] hover:text-[var(--text)]'
                "
                @click="ownerGroupPlatformFilter = 'all'"
              >
                {{ t('subsite.workspace.groups.allPlatforms') }} ({{ ownerGroups.length }})
              </button>
              <button
                v-for="stat in ownerGroupPlatformStats"
                :key="stat.platform"
                type="button"
                class="rounded-full border px-3 py-1 text-xs transition"
                :class="
                  ownerGroupPlatformFilter === stat.platform
                    ? 'border-[var(--primary)] bg-[var(--surface-soft)] font-semibold text-[var(--text)]'
                    : 'border-[var(--border)] text-[var(--muted)] hover:text-[var(--text)]'
                "
                @click="ownerGroupPlatformFilter = stat.platform"
              >
                {{ stat.label }} · {{ stat.enabled }}/{{ stat.total }}
              </button>
            </div>
          </div>

          <div v-if="!filteredOwnerGroups.length" class="pearl-account-surface p-8 text-center text-sm text-[var(--muted)]">
            {{ t('subsite.common.empty') }}
          </div>
          <div v-for="grp in filteredOwnerGroups" :key="grp.group_id" class="pearl-account-surface p-5">
            <div class="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] pb-3">
              <div>
                <h3 class="text-sm font-semibold text-[var(--text)]">{{ grp.group_name }}</h3>
                <p class="text-xs text-[var(--muted)]">
                  {{ grp.platform }} · {{ t('subsite.workspace.groups.floorLabel') }}: {{ grp.platform_base_rate }}x · {{ t('subsite.workspace.groups.capLabel') }}: {{ grp.max_allowed_rate }}x
                </p>
              </div>
              <div class="flex items-center gap-2.5 text-sm">
                <Toggle
                  v-model="grp.enabled"
                  :disabled="isReadOnly"
                  :class="{ 'pointer-events-none opacity-50': isReadOnly }"
                />
                <span>{{ t('subsite.workspace.groups.enabledLabel') }}</span>
              </div>
            </div>
            <div class="mt-4 grid gap-3 sm:grid-cols-3">
              <div>
                <label class="mb-1 block text-xs text-[var(--muted)]">{{ t('subsite.workspace.groups.displayName') }}</label>
                <input v-model="grp.display_name" type="text" class="input w-full" :disabled="isReadOnly" />
              </div>
              <div>
                <label class="mb-1 block text-xs text-[var(--muted)]">{{ t('subsite.workspace.groups.rateMultiplier') }}</label>
                <input
                  v-model.number="grp.rate_multiplier"
                  type="number"
                  :min="grp.platform_base_rate"
                  :max="grp.max_allowed_rate"
                  step="0.001"
                  class="input w-full"
                  :class="{ 'border-red-500 focus:border-red-500': isGroupRateInvalid(grp) }"
                  :disabled="isReadOnly"
                />
                <div v-if="isGroupRateInvalid(grp)" class="mt-1 flex items-center justify-between gap-2 text-xs text-red-500">
                  <span>{{ t('subsite.workspace.groups.rateOutOfRangeInline', { min: grp.platform_base_rate, max: grp.max_allowed_rate }) }}</span>
                  <button
                    type="button"
                    class="shrink-0 underline hover:opacity-80"
                    :disabled="isReadOnly"
                    @click="grp.rate_multiplier = grp.platform_base_rate"
                  >
                    {{ t('subsite.workspace.groups.resetToFloor') }}
                  </button>
                </div>
              </div>
              <div>
                <label class="mb-1 block text-xs text-[var(--muted)]">{{ t('subsite.workspace.groups.description') }}</label>
                <input v-model="grp.description" type="text" class="input w-full" :disabled="isReadOnly" />
              </div>
            </div>
            <div class="mt-3 flex justify-end">
              <button class="btn btn-primary px-3 py-1.5 text-xs" :disabled="saving || isReadOnly || isGroupRateInvalid(grp)" @click="saveOwnerGroup(grp)">
                {{ t('subsite.common.save') }}
              </button>
            </div>
          </div>
        </section>

        <!-- Tab 4: Downstream Users & L2 Rates -->
        <section v-else-if="activeTab === 'users'" class="space-y-4">
          <div class="pearl-account-surface flex flex-wrap items-center gap-2 p-4">
            <input
              v-model="userSearch"
              type="text"
              class="input w-64"
              :placeholder="t('subsite.workspace.users.searchPlaceholder')"
              @keyup.enter="loadOwnerUsers(1)"
            />
            <button class="btn btn-secondary" @click="loadOwnerUsers(1)">{{ t('subsite.common.refresh') }}</button>
          </div>
          <div class="pearl-account-surface overflow-x-auto">
            <table class="min-w-full divide-y divide-[var(--border)] text-left text-sm">
              <thead class="bg-[var(--surface-soft)] text-xs uppercase text-[var(--muted)]">
                <tr>
                  <th class="px-4 py-3">{{ t('subsite.workspace.users.userCol') }}</th>
                  <th class="px-4 py-3">{{ t('subsite.workspace.users.statusCol') }}</th>
                  <th class="px-4 py-3">{{ t('subsite.workspace.users.balanceCol') }}</th>
                  <th class="px-4 py-3">{{ t('subsite.workspace.users.overridesCol') }}</th>
                  <th class="px-4 py-3 text-right">{{ t('subsite.common.actions') }}</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-[var(--border)]">
                <tr v-if="!ownerUsers.length">
                  <td colspan="5" class="px-4 py-8 text-center text-[var(--muted)]">{{ t('subsite.common.empty') }}</td>
                </tr>
                <tr v-for="u in ownerUsers" :key="u.id">
                  <td class="px-4 py-3">
                    <div class="font-medium">#{{ u.id }} · {{ u.email }}</div>
                    <div v-if="u.username" class="text-xs text-[var(--muted)]">@{{ u.username }}</div>
                  </td>
                  <td class="px-4 py-3 text-xs">{{ userStatusLabel(u.status) }}</td>
                  <td class="px-4 py-3 font-mono text-xs">{{ formatCurrency(u.balance) }} / {{ formatCurrency(u.total_recharged) }}</td>
                  <td class="px-4 py-3 font-mono text-xs">{{ u.custom_rate_count }}</td>
                  <td class="px-4 py-3 text-right">
                    <div class="flex justify-end gap-1.5">
                      <button class="btn btn-secondary px-2.5 py-1 text-xs" @click="openUserRatesDialog(u)">
                        {{ t('subsite.workspace.users.customRates') }}
                      </button>
                      <button
                        class="btn btn-secondary px-2.5 py-1 text-xs"
                        :disabled="isReadOnly"
                        @click="openUserTransferDialog(u)"
                      >
                        {{ t('subsite.workspace.users.transferBtn') }}
                      </button>
                      <button
                        v-if="u.status === 'active'"
                        class="btn btn-secondary px-2.5 py-1 text-xs" style="color: var(--danger);"
                        :disabled="isReadOnly"
                        @click="toggleUserStatus(u, 'disabled')"
                      >
                        {{ t('subsite.workspace.users.disableUser') }}
                      </button>
                      <button
                        v-else
                        class="btn btn-primary px-2.5 py-1 text-xs"
                        :disabled="isReadOnly"
                        @click="toggleUserStatus(u, 'active')"
                      >
                        {{ t('subsite.workspace.users.enableUser') }}
                      </button>
                    </div>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>

        <!-- Tab 4b: Subsite Announcements -->
        <section v-else-if="activeTab === 'announcements'" class="space-y-4">
          <div class="pearl-account-surface flex flex-wrap items-center justify-between gap-3 p-4">
            <p class="text-xs text-[var(--muted)]">
              {{
                overview.subsite.show_main_announcements
                  ? t('subsite.workspace.announcements.mainSyncOn')
                  : t('subsite.workspace.announcements.mainSyncOff')
              }}
            </p>
            <div class="flex items-center gap-2">
              <button class="btn btn-secondary" @click="loadAnnouncements()">{{ t('subsite.common.refresh') }}</button>
              <button class="btn btn-primary" :disabled="isReadOnly" @click="openAnnouncementDialog()">
                <Plus class="h-4 w-4" />
                {{ t('subsite.workspace.announcements.createBtn') }}
              </button>
            </div>
          </div>

          <div class="pearl-account-surface overflow-x-auto">
            <table class="min-w-full divide-y divide-[var(--border)] text-left text-sm">
              <thead class="bg-[var(--surface-soft)] text-xs uppercase text-[var(--muted)]">
                <tr>
                  <th class="px-4 py-3">{{ t('subsite.workspace.announcements.titleLabel') }}</th>
                  <th class="px-4 py-3">{{ t('subsite.workspace.announcements.statusLabel') }}</th>
                  <th class="px-4 py-3">{{ t('subsite.workspace.announcements.notifyModeLabel') }}</th>
                  <th class="px-4 py-3">{{ t('subsite.common.time') }}</th>
                  <th class="px-4 py-3 text-right">{{ t('subsite.common.actions') }}</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-[var(--border)]">
                <tr v-if="!announcements.length">
                  <td colspan="5" class="px-4 py-8 text-center text-[var(--muted)]">{{ t('subsite.common.empty') }}</td>
                </tr>
                <tr v-for="ann in announcements" :key="ann.id">
                  <td class="px-4 py-3">
                    <div class="font-medium text-[var(--text)]">{{ ann.title }}</div>
                    <div class="line-clamp-1 max-w-md text-xs text-[var(--muted)]">{{ ann.content }}</div>
                  </td>
                  <td class="px-4 py-3 text-xs">{{ announcementStatusLabel(ann.status) }}</td>
                  <td class="px-4 py-3 text-xs">{{ announcementNotifyLabel(ann.notify_mode) }}</td>
                  <td class="px-4 py-3 text-xs text-[var(--muted)]">{{ formatDateTime(ann.created_at) }}</td>
                  <td class="px-4 py-3 text-right">
                    <div class="flex justify-end gap-1.5">
                      <button class="btn btn-secondary px-2.5 py-1 text-xs" :disabled="isReadOnly" @click="openAnnouncementDialog(ann)">
                        {{ t('subsite.workspace.announcements.editBtn') }}
                      </button>
                      <button class="btn btn-secondary px-2.5 py-1 text-xs" style="color: var(--danger);" :disabled="isReadOnly" @click="removeAnnouncement(ann)">
                        {{ t('subsite.common.delete') }}
                      </button>
                    </div>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>

        <!-- Tab 4c: Subsite Redeem Codes -->
        <section v-else-if="activeTab === 'redeemCodes'" class="space-y-4">
          <div class="grid gap-3 sm:grid-cols-4">
            <div class="pearl-account-surface p-4">
              <p class="text-xs text-[var(--muted)]">{{ t('subsite.workspace.redeem.totalCount') }}</p>
              <p class="mt-1 font-mono text-base font-semibold">{{ redeemSummary.total_count }}</p>
            </div>
            <div class="pearl-account-surface p-4">
              <p class="text-xs text-[var(--muted)]">{{ t('subsite.workspace.redeem.unusedCount') }}</p>
              <p class="mt-1 font-mono text-base font-semibold" style="color: var(--success);">{{ redeemSummary.unused_count }}</p>
            </div>
            <div class="pearl-account-surface p-4">
              <p class="text-xs text-[var(--muted)]">{{ t('subsite.workspace.redeem.usedCount') }}</p>
              <p class="mt-1 font-mono text-base font-semibold">{{ redeemSummary.used_count }}</p>
            </div>
            <div class="pearl-account-surface p-4">
              <p class="text-xs text-[var(--muted)]">{{ t('subsite.workspace.redeem.unusedAmount') }}</p>
              <p class="mt-1 font-mono text-base font-semibold">{{ formatCurrency(redeemSummary.unused_face_amount) }}</p>
            </div>
          </div>

          <div class="pearl-account-surface p-5">
            <h3 class="text-sm font-semibold text-[var(--text)]">{{ t('subsite.workspace.redeem.issueTitle') }}</h3>
            <div class="mt-3 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <div>
                <label class="mb-1 block text-xs text-[var(--muted)]">{{ t('subsite.workspace.redeem.countLabel') }}</label>
                <input v-model.number="redeemForm.count" type="number" min="1" max="100" class="input w-full" :disabled="isReadOnly" />
              </div>
              <div>
                <label class="mb-1 block text-xs text-[var(--muted)]">{{ t('subsite.workspace.redeem.valueLabel') }}</label>
                <input v-model.number="redeemForm.value" type="number" min="0.01" step="1" class="input w-full" :disabled="isReadOnly" />
              </div>
              <div>
                <label class="mb-1 block text-xs text-[var(--muted)]">{{ t('subsite.workspace.redeem.fundingLabel') }}</label>
                <select v-model="redeemForm.funding_source" class="input w-full" :disabled="isReadOnly">
                  <option value="wallet">{{ t('subsite.workspace.redeem.fundingWallet') }}</option>
                  <option value="balance">{{ t('subsite.workspace.redeem.fundingBalance') }}</option>
                </select>
              </div>
              <div>
                <label class="mb-1 block text-xs text-[var(--muted)]">{{ t('subsite.workspace.redeem.expiresDaysLabel') }}</label>
                <input v-model.number="redeemForm.expires_in_days" type="number" min="0" max="3650" class="input w-full" :disabled="isReadOnly" />
              </div>
              <div>
                <label class="mb-1 block text-xs text-[var(--muted)]">{{ t('subsite.workspace.redeem.notesLabel') }}</label>
                <input v-model="redeemForm.notes" type="text" class="input w-full" :disabled="isReadOnly" />
              </div>
            </div>
            <div class="mt-3 flex flex-wrap items-center gap-3">
              <button class="btn btn-primary" :disabled="saving || isReadOnly" @click="submitIssueRedeemCodes">
                {{ t('subsite.workspace.redeem.issueBtn') }}
              </button>
              <span class="font-mono text-xs text-[var(--muted)]">
                = {{ formatCurrency((redeemForm.count || 0) * (redeemForm.value || 0)) }}
              </span>
            </div>

            <div v-if="lastMintedCodes.length" class="pearl-callout pearl-callout--success mt-4 p-3">
              <div class="mb-2 flex items-center justify-between">
                <span class="text-xs font-semibold">
                  {{ t('subsite.workspace.redeem.mintedTitle') }} ({{ lastMintedCodes.length }})
                </span>
                <button class="btn btn-secondary px-2 py-1 text-xs" @click="copyAllMintedCodes">
                  {{ t('subsite.workspace.redeem.copyAll') }}
                </button>
              </div>
              <pre class="max-h-36 overflow-auto font-mono text-xs text-[var(--text)]">{{ lastMintedCodes.map(c => c.code).join('\n') }}</pre>
            </div>
          </div>

          <div class="pearl-account-surface flex flex-wrap items-center gap-2 p-4">
            <select v-model="redeemStatusFilter" class="input w-40" @change="loadRedeemCodes(1)">
              <option value="">{{ t('subsite.common.all') }}</option>
              <option value="unused">{{ t('subsite.workspace.redeem.statusUnused') }}</option>
              <option value="used">{{ t('subsite.workspace.redeem.statusUsed') }}</option>
              <option value="disabled">{{ t('subsite.workspace.redeem.statusDisabled') }}</option>
            </select>
            <input
              v-model="redeemSearch"
              type="text"
              class="input w-64"
              :placeholder="t('subsite.workspace.redeem.searchPlaceholder')"
              @keyup.enter="loadRedeemCodes(1)"
            />
            <button class="btn btn-secondary" @click="loadRedeemCodes(1)">{{ t('subsite.common.refresh') }}</button>
          </div>

          <div class="pearl-account-surface overflow-x-auto">
            <table class="min-w-full divide-y divide-[var(--border)] text-left text-sm">
              <thead class="bg-[var(--surface-soft)] text-xs uppercase text-[var(--muted)]">
                <tr>
                  <th class="px-4 py-3">{{ t('subsite.workspace.redeem.codeCol') }}</th>
                  <th class="px-4 py-3">{{ t('subsite.workspace.redeem.valueCol') }}</th>
                  <th class="px-4 py-3">{{ t('subsite.workspace.redeem.fundingCol') }}</th>
                  <th class="px-4 py-3">{{ t('subsite.workspace.redeem.statusCol') }}</th>
                  <th class="px-4 py-3">{{ t('subsite.workspace.redeem.usedByCol') }}</th>
                  <th class="px-4 py-3">{{ t('subsite.workspace.redeem.expiresCol') }}</th>
                  <th class="px-4 py-3 text-right">{{ t('subsite.common.actions') }}</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-[var(--border)]">
                <tr v-if="!redeemCodes.length">
                  <td colspan="7" class="px-4 py-8 text-center text-[var(--muted)]">{{ t('subsite.common.empty') }}</td>
                </tr>
                <tr v-for="rc in redeemCodes" :key="rc.id">
                  <td class="px-4 py-3 font-mono text-xs">
                    <div class="flex items-center gap-1.5">
                      <span>{{ rc.code }}</span>
                      <button class="btn btn-secondary px-1.5 py-0.5 text-[11px]" @click="copySingleCode(rc.code)">
                        {{ t('subsite.common.copy') }}
                      </button>
                    </div>
                  </td>
                  <td class="px-4 py-3 font-mono text-xs">{{ formatCurrency(rc.value) }}</td>
                  <td class="px-4 py-3 text-xs">
                    {{ rc.funding === 'balance' ? t('subsite.workspace.redeem.fundingBalance') : t('subsite.workspace.redeem.fundingWallet') }}
                  </td>
                  <td class="px-4 py-3 text-xs">{{ redeemStatusLabel(rc.status) }}</td>
                  <td class="px-4 py-3 text-xs">{{ rc.used_email || '—' }}</td>
                  <td class="px-4 py-3 text-xs text-[var(--muted)]">{{ rc.expires_at ? formatDateTime(rc.expires_at) : '—' }}</td>
                  <td class="px-4 py-3 text-right">
                    <button
                      v-if="rc.status === 'unused'"
                      class="btn btn-secondary px-2.5 py-1 text-xs" style="color: var(--danger);"
                      :disabled="saving || isReadOnly"
                      @click="handleRevokeCode(rc)"
                    >
                      {{ t('subsite.workspace.redeem.revokeBtn') }}
                    </button>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>

        <!-- Tab 4d: Subsite Recharge Orders -->
        <section v-else-if="activeTab === 'orders'" class="space-y-4">
          <div class="pearl-account-surface flex flex-wrap items-center gap-2 p-4">
            <select v-model="orderStatusFilter" class="input w-44" @change="loadOrders(1)">
              <option value="">{{ t('subsite.common.all') }}</option>
              <option value="COMPLETED">{{ t('subsite.workspace.orders.statusCompleted') }}</option>
              <option value="PENDING">{{ t('subsite.workspace.orders.statusPending') }}</option>
              <option value="REFUNDED">{{ t('subsite.workspace.orders.statusRefunded') }}</option>
              <option value="PARTIALLY_REFUNDED">{{ t('subsite.workspace.orders.statusPartiallyRefunded') }}</option>
            </select>
            <input
              v-model="orderSearch"
              type="text"
              class="input w-64"
              :placeholder="t('subsite.workspace.orders.searchPlaceholder')"
              @keyup.enter="loadOrders(1)"
            />
            <button class="btn btn-secondary" @click="loadOrders(1)">{{ t('subsite.common.refresh') }}</button>
          </div>
          <div class="pearl-account-surface overflow-x-auto">
            <table class="min-w-full divide-y divide-[var(--border)] text-left text-sm">
              <thead class="bg-[var(--surface-soft)] text-xs uppercase text-[var(--muted)]">
                <tr>
                  <th class="px-4 py-3">{{ t('subsite.workspace.orders.orderNoCol') }}</th>
                  <th class="px-4 py-3">{{ t('subsite.workspace.orders.userCol') }}</th>
                  <th class="px-4 py-3">{{ t('subsite.workspace.orders.typeCol') }}</th>
                  <th class="px-4 py-3">{{ t('subsite.workspace.orders.amountCol') }}</th>
                  <th class="px-4 py-3">{{ t('subsite.workspace.orders.statusCol') }}</th>
                  <th class="px-4 py-3">{{ t('subsite.workspace.orders.rebateCol') }}</th>
                  <th class="px-4 py-3">{{ t('subsite.workspace.orders.timeCol') }}</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-[var(--border)]">
                <tr v-if="!ownerOrders.length">
                  <td colspan="7" class="px-4 py-8 text-center text-[var(--muted)]">{{ t('subsite.common.empty') }}</td>
                </tr>
                <tr v-for="ord in ownerOrders" :key="ord.id">
                  <td class="px-4 py-3 font-mono text-xs">{{ ord.out_trade_no }}</td>
                  <td class="px-4 py-3 text-xs">{{ ord.user_email }}</td>
                  <td class="px-4 py-3 text-xs">{{ orderTypeLabel(ord.order_type) }} / {{ paymentTypeLabel(ord.payment_type) }}</td>
                  <td class="px-4 py-3 font-mono text-xs">{{ formatCurrency(ord.amount) }} / {{ formatCurrency(ord.pay_amount) }}</td>
                  <td class="px-4 py-3 text-xs">{{ orderStatusLabel(ord.status) }}</td>
                  <td class="px-4 py-3 font-mono text-xs">
                    <span v-if="ord.rebate_amount > 0" style="color: var(--success);">
                      +{{ formatCurrency(ord.rebate_amount) }} ({{ ledgerStatusLabel(ord.rebate_status || '') }})
                    </span>
                    <span v-else class="text-[var(--muted)]">—</span>
                  </td>
                  <td class="px-4 py-3 text-xs text-[var(--muted)]">{{ formatDateTime(ord.created_at) }}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>

        <!-- Tab 5: Wallet & Commission Ledger -->
        <section v-else-if="activeTab === 'wallet'" class="space-y-5">
          <div class="grid gap-4 lg:grid-cols-2">
            <div class="pearl-account-surface p-5">
              <div class="flex flex-wrap items-center justify-between gap-2">
                <h3 class="text-sm font-semibold text-[var(--text)]">{{ t('subsite.workspace.wallet.transferTitle') }}</h3>
                <button class="btn btn-secondary px-2.5 py-1 text-xs" :disabled="saving || isReadOnly" @click="thawWallet">
                  {{ t('subsite.workspace.wallet.thawBtn') }}
                </button>
              </div>
              <dl class="mt-3 grid grid-cols-2 gap-3 text-xs">
                <div class="rounded-lg bg-[var(--surface-soft)] p-3">
                  <dt class="text-[var(--muted)]">{{ t('subsite.workspace.wallet.available') }}</dt>
                  <dd class="mt-1 font-mono text-base font-semibold" style="color: var(--success);">
                    {{ formatCurrency(overview.wallet?.available_commission ?? 0) }}
                  </dd>
                </div>
                <div class="rounded-lg bg-[var(--surface-soft)] p-3">
                  <dt class="text-[var(--muted)]">{{ t('subsite.workspace.wallet.frozen') }}</dt>
                  <dd class="mt-1 font-mono text-base font-semibold">{{ formatCurrency(overview.wallet?.frozen_commission ?? 0) }}</dd>
                </div>
                <div class="rounded-lg bg-[var(--surface-soft)] p-3">
                  <dt class="text-[var(--muted)]">{{ t('subsite.workspace.wallet.totalEarned') }}</dt>
                  <dd class="mt-1 font-mono font-semibold">{{ formatCurrency(overview.wallet?.total_earned ?? 0) }}</dd>
                </div>
                <div class="rounded-lg bg-[var(--surface-soft)] p-3">
                  <dt class="text-[var(--muted)]">{{ t('subsite.workspace.wallet.totalWithdrawn') }}</dt>
                  <dd class="mt-1 font-mono font-semibold">{{ formatCurrency(overview.wallet?.total_withdrawn ?? 0) }}</dd>
                </div>
              </dl>
              <div
                v-if="(overview.wallet?.debt_balance ?? 0) > 0"
                class="pearl-callout pearl-callout--danger mt-3 p-2.5 text-xs"
              >
                {{ t('subsite.workspace.wallet.debtNotice', { debt: formatCurrency(overview.wallet?.debt_balance ?? 0) }) }}
              </div>
              <div class="mt-4 grid gap-3 sm:grid-cols-2">
                <div>
                  <label class="mb-1 block text-xs text-[var(--muted)]">{{ t('subsite.workspace.wallet.transferAmount') }}</label>
                  <input v-model.number="transferForm.amount" type="number" min="0.01" step="1" class="input w-full" :disabled="isReadOnly" />
                </div>
                <div>
                  <label class="mb-1 block text-xs text-[var(--muted)]">{{ t('subsite.workspace.wallet.transferNote') }}</label>
                  <input v-model="transferForm.note" type="text" class="input w-full" :disabled="isReadOnly" />
                </div>
              </div>
              <div class="mt-3">
                <button
                  class="btn btn-primary"
                  :disabled="saving || isReadOnly || transferForm.amount <= 0"
                  @click="submitTransfer"
                >
                  {{ t('subsite.workspace.wallet.transferBtn') }}
                </button>
              </div>
            </div>

            <div class="pearl-account-surface overflow-x-auto p-5">
              <h3 class="mb-3 text-sm font-semibold text-[var(--text)]">{{ t('subsite.workspace.wallet.dailyTitle') }}</h3>
              <table class="min-w-full divide-y divide-[var(--border)] text-left text-xs">
                <thead class="text-[var(--muted)]">
                  <tr>
                    <th class="py-2">{{ t('subsite.workspace.wallet.dateCol') }}</th>
                    <th class="py-2">{{ t('subsite.workspace.wallet.requestsCol') }}</th>
                    <th class="py-2">{{ t('subsite.workspace.wallet.billedCol') }}</th>
                    <th class="py-2">{{ t('subsite.workspace.wallet.spreadCol') }}</th>
                    <th class="py-2">{{ t('subsite.workspace.wallet.newUsersCol') }}</th>
                  </tr>
                </thead>
                <tbody class="divide-y divide-[var(--border)]">
                  <tr v-if="!usageDaily.length">
                    <td colspan="5" class="py-6 text-center text-[var(--muted)]">{{ t('subsite.common.empty') }}</td>
                  </tr>
                  <tr v-for="d in usageDaily" :key="d.bucket_date">
                    <td class="py-2 font-mono">{{ d.bucket_date }}</td>
                    <td class="py-2 font-mono">{{ d.requests }}</td>
                    <td class="py-2 font-mono">{{ formatCurrency(d.billed_amount) }}</td>
                    <td class="py-2 font-mono" style="color: var(--success);">{{ formatCurrency(d.spread_amount) }}</td>
                    <td class="py-2 font-mono">{{ d.new_users }}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>

          <div class="pearl-account-surface overflow-x-auto">
            <div class="border-b border-[var(--border)] px-4 py-3 text-sm font-semibold text-[var(--text)]">
              {{ t('subsite.workspace.wallet.ledgerTitle') }}
            </div>
            <table class="min-w-full divide-y divide-[var(--border)] text-left text-sm">
              <thead class="bg-[var(--surface-soft)] text-xs uppercase text-[var(--muted)]">
                <tr>
                  <th class="px-4 py-3">ID</th>
                  <th class="px-4 py-3">{{ t('subsite.workspace.wallet.sourceType') }}</th>
                  <th class="px-4 py-3">{{ t('subsite.workspace.wallet.billedCol') }}</th>
                  <th class="px-4 py-3">{{ t('subsite.workspace.wallet.costCol') }}</th>
                  <th class="px-4 py-3">{{ t('subsite.workspace.wallet.spreadCol') }}</th>
                  <th class="px-4 py-3">{{ t('subsite.workspace.wallet.statusCol') }}</th>
                  <th class="px-4 py-3">{{ t('subsite.common.time') }}</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-[var(--border)]">
                <tr v-if="!ledgerItems.length">
                  <td colspan="7" class="px-4 py-8 text-center text-[var(--muted)]">{{ t('subsite.common.empty') }}</td>
                </tr>
                <tr v-for="row in ledgerItems" :key="row.id">
                  <td class="px-4 py-3 font-mono text-xs">#{{ row.id }}</td>
                  <td class="px-4 py-3 text-xs">{{ ledgerSourceLabel(row.source_type) }}</td>
                  <td class="px-4 py-3 font-mono text-xs">{{ formatCurrency(row.billed_amount) }}</td>
                  <td class="px-4 py-3 font-mono text-xs">{{ formatCurrency(row.platform_cost) }}</td>
                  <td class="px-4 py-3 font-mono text-xs" :style="{ color: row.spread_amount >= 0 ? 'var(--success)' : 'var(--warning)' }">
                    {{ formatCurrency(row.spread_amount) }}
                  </td>
                  <td class="px-4 py-3 text-xs">{{ ledgerStatusLabel(row.status) }}</td>
                  <td class="px-4 py-3 text-xs text-[var(--muted)]">{{ formatDateTime(row.created_at) }}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>

        <!-- Tab 6: Audit Logs -->
        <section v-else-if="activeTab === 'audit'" class="pearl-account-surface overflow-x-auto">
          <table class="min-w-full divide-y divide-[var(--border)] text-left text-sm">
            <thead class="bg-[var(--surface-soft)] text-xs uppercase text-[var(--muted)]">
              <tr>
                <th class="px-4 py-3">{{ t('subsite.common.action') }}</th>
                <th class="px-4 py-3">{{ t('subsite.common.target') }}</th>
                <th class="px-4 py-3">IP</th>
                <th class="px-4 py-3">{{ t('subsite.common.time') }}</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-[var(--border)]">
              <tr v-if="!auditLogs.length">
                <td colspan="4" class="px-4 py-8 text-center text-[var(--muted)]">{{ t('subsite.common.empty') }}</td>
              </tr>
              <tr v-for="log in auditLogs" :key="log.id">
                <td class="px-4 py-3 font-mono text-xs">{{ log.action }}</td>
                <td class="px-4 py-3 text-xs">{{ log.target_type }}:{{ log.target_id }}</td>
                <td class="px-4 py-3 font-mono text-xs">{{ log.ip || '—' }}</td>
                <td class="px-4 py-3 text-xs text-[var(--muted)]">{{ formatDateTime(log.created_at) }}</td>
              </tr>
            </tbody>
          </table>
        </section>

        <!-- Tab 7: Subsite Tickets -->
        <section v-else class="space-y-4">
          <div class="pearl-account-surface flex flex-wrap items-center justify-between gap-3 p-4">
            <div>
              <h3 class="text-sm font-semibold text-[var(--text)]">{{ t('tickets.workspace.title') }}</h3>
              <p class="mt-0.5 text-xs text-[var(--muted)]">{{ t('tickets.workspace.subtitle') }}</p>
            </div>
            <div class="flex flex-wrap items-center gap-2">
              <input
                v-model="ticketFilters.search"
                type="text"
                class="input w-48"
                :placeholder="t('tickets.common.searchPlaceholder')"
                @keyup.enter="loadSubsiteTickets(1)"
              />
              <select v-model="ticketFilters.status" class="input w-36" @change="loadSubsiteTickets(1)">
                <option value="">{{ t('tickets.statuses.all') }}</option>
                <option value="open">{{ t('tickets.statuses.open') }}</option>
                <option value="in_progress">{{ t('tickets.statuses.in_progress') }}</option>
                <option value="waiting_user">{{ t('tickets.statuses.waiting_user') }}</option>
                <option value="resolved">{{ t('tickets.statuses.resolved') }}</option>
                <option value="closed">{{ t('tickets.statuses.closed') }}</option>
              </select>
              <button class="btn btn-secondary btn-sm" :disabled="ticketLoading" @click="loadSubsiteTickets(ticketPage)">
                <RefreshCw :size="14" :class="{ 'animate-spin': ticketLoading }" />
                <span>{{ t('tickets.common.refresh') }}</span>
              </button>
            </div>
          </div>

          <div class="pearl-split-desk">
            <div class="pearl-account-surface flex min-h-[440px] flex-col overflow-hidden">
              <div v-if="ticketLoading && subsiteTickets.length === 0" class="flex flex-1 items-center justify-center py-12">
                <span class="h-6 w-6 animate-spin rounded-full border-2 border-[var(--accent)] border-t-transparent" />
              </div>
              <div v-else-if="subsiteTickets.length === 0" class="flex flex-1 flex-col items-center justify-center p-6 text-center text-[var(--muted)]">
                <MessageSquare :size="30" class="mb-2 opacity-50" />
                <p class="text-sm">{{ t('tickets.user.empty') }}</p>
              </div>
              <div v-else class="divide-y divide-[var(--border)] overflow-y-auto">
                <button
                  v-for="item in subsiteTickets"
                  :key="item.id"
                  type="button"
                  class="w-full px-4 py-3 text-left transition hover:bg-black/[0.03] dark:hover:bg-white/[0.03]"
                  :style="activeSubsiteTicket?.id === item.id ? 'background: var(--accent-soft);' : undefined"
                  @click="selectSubsiteTicket(item.id)"
                >
                  <div class="flex items-center justify-between gap-2">
                    <span class="font-mono text-xs text-[var(--muted)]">{{ item.ticket_no }}</span>
                    <div class="flex items-center gap-1">
                      <span
                        v-if="item.handler_scope === 'admin'"
                        class="badge badge-purple px-2 py-0.5 text-[10px] font-medium"
                      >
                        {{ t('tickets.workspace.alreadyEscalated') }}
                      </span>
                      <span class="badge rounded-full px-2 py-0.5 text-[11px] font-medium" :class="ticketStatusClass(item.status)">
                        {{ t(`tickets.statuses.${item.status}`) }}
                      </span>
                    </div>
                  </div>
                  <div class="mt-1 flex items-center gap-1.5">
                    <span v-if="item.staff_unread" class="inline-block h-2 w-2 shrink-0 rounded-full" style="background: var(--danger);" />
                    <p class="truncate text-sm font-medium text-[var(--text)]">{{ item.subject }}</p>
                  </div>
                  <div class="mt-1 flex items-center justify-between text-xs text-[var(--muted)]">
                    <span class="truncate">{{ item.user_email || `#${item.user_id}` }}</span>
                    <span>{{ formatDateTime(item.updated_at) }}</span>
                  </div>
                </button>
              </div>
            </div>

            <div class="pearl-account-surface flex min-h-[440px] flex-col p-4">
              <div v-if="ticketDetailLoading" class="flex flex-1 items-center justify-center">
                <span class="h-6 w-6 animate-spin rounded-full border-2 border-[var(--accent)] border-t-transparent" />
              </div>
              <div v-else-if="!activeSubsiteTicket" class="flex flex-1 flex-col items-center justify-center text-center text-[var(--muted)]">
                <MessageSquare :size="34" class="mb-2 opacity-40" />
                <p class="text-sm">{{ t('tickets.user.selectTicket') }}</p>
              </div>
              <template v-else>
                <div class="flex flex-wrap items-start justify-between gap-3 border-b border-[var(--border)] pb-3">
                  <div class="min-w-0 flex-1">
                    <div class="flex flex-wrap items-center gap-2 text-xs">
                      <span class="font-mono text-[var(--muted)]">{{ activeSubsiteTicket.ticket_no }}</span>
                      <span v-if="activeSubsiteTicket.user_email" class="text-[var(--muted)]">
                        {{ t('tickets.fields.user') }}: {{ activeSubsiteTicket.user_email }}
                      </span>
                      <span
                        v-if="activeSubsiteTicket.handler_scope === 'admin'"
                        class="badge badge-purple px-2 py-0.5"
                      >
                        {{ t('tickets.workspace.alreadyEscalated') }}
                      </span>
                    </div>
                    <h4 class="mt-1 text-base font-semibold text-[var(--text)]">{{ activeSubsiteTicket.subject }}</h4>
                  </div>

                  <div v-if="activeSubsiteTicket.handler_scope === 'subsite_owner'" class="flex flex-wrap items-center gap-2">
                    <select
                      :value="activeSubsiteTicket.status"
                      class="input w-36"
                      :disabled="ticketSubmitting"
                      @change="changeSubsiteTicketStatus(($event.target as HTMLSelectElement).value as TicketStatus)"
                    >
                      <option value="open">{{ t('tickets.statuses.open') }}</option>
                      <option value="in_progress">{{ t('tickets.statuses.in_progress') }}</option>
                      <option value="waiting_user">{{ t('tickets.statuses.waiting_user') }}</option>
                      <option value="resolved">{{ t('tickets.statuses.resolved') }}</option>
                      <option value="closed">{{ t('tickets.statuses.closed') }}</option>
                    </select>
                    <button
                      class="btn btn-secondary btn-sm"
                      :disabled="ticketSubmitting"
                      @click="openEscalateDialog"
                    >
                      {{ t('tickets.workspace.escalateButton') }}
                    </button>
                  </div>
                </div>

                <div class="my-4 flex-1 space-y-3 overflow-y-auto pr-1" style="max-height: 400px;">
                  <div
                    v-for="msg in activeSubsiteTicket.messages || []"
                    :key="msg.id"
                    class="flex"
                    :class="
                      msg.sender_role === 'subsite_owner'
                        ? 'justify-end'
                        : msg.sender_role === 'system'
                          ? 'justify-center'
                          : 'justify-start'
                    "
                  >
                    <div
                      v-if="msg.sender_role === 'system'"
                      class="rounded-full bg-gray-100 px-3 py-1 text-xs text-gray-500 dark:bg-dark-700 dark:text-gray-400"
                    >
                      {{ msg.body }} · {{ formatDateTime(msg.created_at) }}
                    </div>
                    <div
                      v-else
                      class="max-w-[85%] rounded-2xl border px-4 py-3 text-sm text-[var(--text)]"
                      :style="
                        msg.is_internal_note
                          ? 'border-style: dashed; border-color: var(--warning-border); background: var(--warning-soft);'
                          : msg.sender_role === 'subsite_owner'
                            ? 'border-color: color-mix(in srgb, var(--accent) 30%, var(--border)); background: var(--accent-soft);'
                            : 'border-color: var(--border); background: var(--surface-inset);'
                      "
                    >
                      <div class="mb-1 flex flex-wrap items-center justify-between gap-3 text-xs text-[var(--muted)]">
                        <div class="flex items-center gap-2">
                          <span class="font-medium">{{ t(`tickets.roles.${msg.sender_role}`) }}</span>
                          <span
                            v-if="msg.is_internal_note"
                            class="badge badge-warning px-1.5 py-0.5 text-[10px] font-semibold"
                          >
                            {{ t('tickets.admin.internalNoteBadge') }}
                          </span>
                        </div>
                        <span>{{ formatDateTime(msg.created_at) }}</span>
                      </div>
                      <p class="whitespace-pre-wrap break-words leading-relaxed">{{ msg.body }}</p>
                      <div v-if="msg.attachments && msg.attachments.length > 0" class="mt-2.5 flex flex-wrap gap-2">
                        <TicketAttachmentImage
                          v-for="att in msg.attachments"
                          :key="att.id"
                          :attachment="att"
                          :ticket-id="activeSubsiteTicket.id"
                          scope="subsite"
                        />
                      </div>
                    </div>
                  </div>
                </div>

                <div
                  v-if="activeSubsiteTicket.handler_scope === 'subsite_owner' && activeSubsiteTicket.status !== 'closed'"
                  class="space-y-3 border-t border-[var(--border)] pt-3"
                >
                  <div class="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div class="flex items-center gap-2" style="color: var(--warning);">
                      <Toggle v-model="ticketReplyForm.is_internal_note" />
                      <span>{{ t('tickets.admin.internalNoteLabel') }}</span>
                    </div>
                    <select v-model="ticketReplyForm.next_status" class="input w-36">
                      <option value="">{{ t('tickets.admin.keepCurrentStatus') }}</option>
                      <option value="waiting_user">{{ t('tickets.statuses.waiting_user') }}</option>
                      <option value="in_progress">{{ t('tickets.statuses.in_progress') }}</option>
                      <option value="resolved">{{ t('tickets.statuses.resolved') }}</option>
                      <option value="closed">{{ t('tickets.statuses.closed') }}</option>
                    </select>
                  </div>
                  <textarea
                    v-model="ticketReplyForm.body"
                    rows="3"
                    class="input w-full"
                    :placeholder="t('tickets.user.replyPlaceholder')"
                    @paste="subsiteReplyUploaderRef?.handlePaste($event)"
                  />
                  <TicketScreenshotUploader ref="subsiteReplyUploaderRef" v-model="subsiteReplyAttachments" />
                  <div class="flex flex-wrap items-center justify-between gap-2">
                    <button
                      type="button"
                      class="btn btn-secondary text-red-600 dark:text-red-400"
                      :disabled="ticketSubmitting"
                      @click="changeSubsiteTicketStatus('closed')"
                    >
                      <X :size="14" />
                      <span>{{ t('tickets.admin.closeTicketNow') }}</span>
                    </button>
                    <button
                      class="btn btn-primary"
                      :disabled="ticketSubmitting || (!ticketReplyForm.body.trim() && subsiteReplyAttachments.length === 0)"
                      @click="submitSubsiteTicketReply"
                    >
                      <Send :size="14" />
                      <span>{{ t('tickets.user.sendReply') }}</span>
                    </button>
                  </div>
                </div>
                <div
                  v-else-if="activeSubsiteTicket.handler_scope === 'subsite_owner' && activeSubsiteTicket.status === 'closed'"
                  class="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border)] pt-3 text-xs text-[var(--muted)]"
                >
                  <span class="inline-flex items-center gap-1.5">
                    <LockKeyhole :size="14" />
                    <span>{{ t('tickets.admin.closedBanner') }}</span>
                  </span>
                  <button
                    type="button"
                    class="btn btn-secondary"
                    :disabled="ticketSubmitting"
                    @click="changeSubsiteTicketStatus('open')"
                  >
                    <RotateCcw :size="14" />
                    <span>{{ t('tickets.admin.reopenTicket') }}</span>
                  </button>
                </div>
              </template>
            </div>
          </div>
        </section>
      </template>
    </PearlAccountPage>

    <!-- User Custom Group Rates (L2) Dialog -->
    <BaseDialog
      :show="showUserRatesDialog"
      :title="`${t('subsite.workspace.users.customRatesTitle')} · ${activeTargetUser?.email || ''}`"
      width="wide"
      @close="showUserRatesDialog = false"
    >
      <div class="space-y-4">
        <div class="flex flex-wrap items-end gap-2">
          <div class="min-w-[180px] flex-1">
            <label class="mb-1 block text-xs text-[var(--muted)]">{{ t('subsite.workspace.users.selectGroup') }}</label>
            <select v-model.number="rateForm.group_id" class="input w-full">
              <option v-for="g in ownerGroups" :key="g.group_id" :value="g.group_id">
                {{ g.display_name || g.group_name }} ({{ g.platform_base_rate }}x - {{ g.max_allowed_rate }}x)
              </option>
            </select>
          </div>
          <div class="w-36">
            <label class="mb-1 block text-xs text-[var(--muted)]">{{ t('subsite.workspace.users.rateInput') }}</label>
            <input v-model.number="rateForm.rate_multiplier" type="number" min="0.001" step="0.001" class="input w-full" />
          </div>
          <button class="btn btn-primary" :disabled="saving || isReadOnly || !rateForm.group_id" @click="saveUserCustomRate">
            {{ t('subsite.workspace.users.setRate') }}
          </button>
        </div>

        <div v-if="!userRatesList.length" class="py-6 text-center text-sm text-[var(--muted)]">
          {{ t('subsite.common.empty') }}
        </div>
        <div v-else class="space-y-2">
          <div v-for="r in userRatesList" :key="r.group_id" class="flex items-center justify-between rounded-lg border border-[var(--border)] p-3 text-sm">
            <div>
              <div class="font-medium">{{ r.group_name }} ({{ r.platform }})</div>
              <div class="text-xs text-[var(--muted)]">
                {{ t('subsite.workspace.users.baseRateShort') }}: {{ r.platform_base_rate }}x · {{ t('subsite.workspace.users.subsiteRateShort') }}: {{ r.subsite_rate }}x · {{ t('subsite.workspace.users.customRateShort') }}: <strong>{{ r.rate_multiplier }}x</strong>
              </div>
            </div>
            <button class="btn btn-secondary px-2.5 py-1 text-xs" style="color: var(--danger);" :disabled="isReadOnly" @click="removeUserCustomRate(r.group_id)">
              {{ t('subsite.workspace.users.removeRate') }}
            </button>
          </div>
        </div>
      </div>
    </BaseDialog>

    <!-- Sub-User Direct Commission Balance Transfer Dialog -->
    <BaseDialog
      :show="showUserTransferDialog"
      :title="`${t('subsite.workspace.users.transferTitle')} · ${transferTargetUser?.email || ''}`"
      @close="showUserTransferDialog = false"
    >
      <div class="space-y-3">
        <div>
          <label class="mb-1 block text-xs text-[var(--muted)]">{{ t('subsite.workspace.users.transferAmount') }}</label>
          <input v-model.number="subUserTransferForm.amount" type="number" min="0.01" step="1" class="input w-full" />
        </div>
        <div>
          <label class="mb-1 block text-xs text-[var(--muted)]">{{ t('subsite.workspace.users.transferNote') }}</label>
          <input v-model="subUserTransferForm.note" type="text" class="input w-full" />
        </div>
      </div>
      <template #footer>
        <button class="btn btn-secondary" @click="showUserTransferDialog = false">{{ t('subsite.common.cancel') }}</button>
        <button class="btn btn-primary" :disabled="saving || subUserTransferForm.amount <= 0" @click="submitSubUserTransfer">
          {{ t('subsite.common.confirm') }}
        </button>
      </template>
    </BaseDialog>

    <!-- Subsite Announcement Create/Edit Dialog -->
    <BaseDialog
      :show="showAnnouncementDialog"
      :title="editingAnnouncementId ? t('subsite.workspace.announcements.editBtn') : t('subsite.workspace.announcements.createBtn')"
      width="wide"
      @close="showAnnouncementDialog = false"
    >
      <div class="space-y-3">
        <div>
          <label class="mb-1 block text-xs text-[var(--muted)]">{{ t('subsite.workspace.announcements.titleLabel') }}</label>
          <input v-model="announcementForm.title" type="text" class="input w-full" />
        </div>
        <div class="grid gap-3 sm:grid-cols-2">
          <div>
            <label class="mb-1 block text-xs text-[var(--muted)]">{{ t('subsite.workspace.announcements.statusLabel') }}</label>
            <select v-model="announcementForm.status" class="input w-full">
              <option value="draft">{{ t('subsite.workspace.announcements.statusDraft') }}</option>
              <option value="active">{{ t('subsite.workspace.announcements.statusActive') }}</option>
              <option value="archived">{{ t('subsite.workspace.announcements.statusArchived') }}</option>
            </select>
          </div>
          <div>
            <label class="mb-1 block text-xs text-[var(--muted)]">{{ t('subsite.workspace.announcements.notifyModeLabel') }}</label>
            <select v-model="announcementForm.notify_mode" class="input w-full">
              <option value="silent">{{ t('subsite.workspace.announcements.notifySilent') }}</option>
              <option value="popup">{{ t('subsite.workspace.announcements.notifyPopup') }}</option>
            </select>
          </div>
        </div>
        <div>
          <label class="mb-1 block text-xs text-[var(--muted)]">{{ t('subsite.workspace.announcements.contentLabel') }}</label>
          <textarea v-model="announcementForm.content" rows="6" class="input w-full"></textarea>
        </div>
      </div>
      <template #footer>
        <button class="btn btn-secondary" @click="showAnnouncementDialog = false">{{ t('subsite.common.cancel') }}</button>
        <button
          class="btn btn-primary"
          :disabled="saving || !announcementForm.title.trim() || !announcementForm.content.trim()"
          @click="submitAnnouncement"
        >
          {{ t('subsite.common.save') }}
        </button>
      </template>
    </BaseDialog>

    <!-- Escalate Subsite Ticket Dialog -->
    <BaseDialog
      :show="showEscalateDialog"
      :title="t('tickets.workspace.escalateModalTitle')"
      @close="showEscalateDialog = false"
    >
      <div class="space-y-3">
        <p class="text-xs text-[var(--muted)]">{{ t('tickets.workspace.escalateModalDesc') }}</p>
        <div>
          <label class="mb-1 block text-xs text-[var(--muted)]">{{ t('tickets.workspace.escalateNoteLabel') }}</label>
          <textarea
            v-model="escalateNoteInput"
            rows="3"
            class="input w-full"
            :placeholder="t('tickets.workspace.escalateNotePlaceholder')"
          />
        </div>
      </div>
      <template #footer>
        <button class="btn btn-secondary" @click="showEscalateDialog = false">{{ t('tickets.common.cancel') }}</button>
        <button class="btn btn-primary" :disabled="ticketSubmitting" @click="confirmEscalateTicket">
          {{ t('tickets.workspace.escalateButton') }}
        </button>
      </template>
    </BaseDialog>
  </AppLayout>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { Copy, Globe, LockKeyhole, Mail, MessageSquare, Plus, RefreshCw, RotateCcw, Send, Trash2, Upload, X } from '@lucide/vue'
import AppLayout from '@/components/layout/AppLayout.vue'
import PearlAccountPage from '@/ui/pearl/components/account/PearlAccountPage.vue'
import BaseDialog from '@/components/common/BaseDialog.vue'
import Toggle from '@/components/common/Toggle.vue'
import TicketAttachmentImage from '@/components/tickets/TicketAttachmentImage.vue'
import TicketScreenshotUploader from '@/components/tickets/TicketScreenshotUploader.vue'
import type { SupportTicket, TicketAttachment, TicketStatus } from '@/api/tickets'
import subsiteAdminAPI, {
  type SubsiteAnnouncementItem,
  type SubsiteDownstreamUserItem,
  type SubsiteGroupConfigView,
  type SubsiteOrderItem,
  type SubsiteOwnerOverview,
  type SubsiteRedeemCodeItem,
  type SubsiteRedeemCodeSummary,
  type SubsiteUsageDailyItem,
  type SubsiteUserGroupRateItem,
} from '@/api/subsiteAdmin'
import type {
  SubsiteAuditLogItem,
  SubsiteCommissionLedgerItem,
  SubsiteDomain,
} from '@/api/admin/subsites'
import { useAppStore } from '@/stores/app'
import { useAuthStore } from '@/stores/auth'
import { pearlPalettes } from '@/ui/pearl/appearance'
import { useClipboard } from '@/composables/useClipboard'
import { extractApiErrorMessage } from '@/utils/apiError'
import { formatCurrency, formatDateTime } from '@/utils/format'

const { t, locale } = useI18n()
const isZhLocale = computed(() => !locale?.value || String(locale.value).startsWith('zh'))
const appStore = useAppStore()
const authStore = useAuthStore()
const { copyToClipboard } = useClipboard()

type WorkspaceTab =
  | 'brand'
  | 'domains'
  | 'groups'
  | 'users'
  | 'announcements'
  | 'redeemCodes'
  | 'orders'
  | 'wallet'
  | 'audit'
  | 'tickets'

const loading = ref(true)
const saving = ref(false)
const notOwner = ref(false)
const activeTab = ref<WorkspaceTab>('brand')
const overview = ref<SubsiteOwnerOverview | null>(null)
const auditLogs = ref<SubsiteAuditLogItem[]>([])
const ownerGroups = ref<SubsiteGroupConfigView[]>([])
const ownerGroupsSnapshot = ref<Record<number, { enabled: boolean; display_name: string; description: string; rate_multiplier: number; sort_order: number }>>({})
const ownerGroupPlatformFilter = ref<string>('all')
const ownerGroupSearch = ref('')

function ownerPlatformLabel(raw: string): string {
  const key = (raw || '').trim().toLowerCase()
  const labels: Record<string, string> = {
    openai: 'OpenAI',
    anthropic: 'Anthropic',
    gemini: 'Gemini',
    grok: 'Grok',
    deepseek: 'DeepSeek',
    kimi: 'Kimi',
    zhipu: 'Zhipu',
    minimax: 'MiniMax',
    antigravity: 'Antigravity',
  }
  return labels[key] || (key ? key.charAt(0).toUpperCase() + key.slice(1) : 'Other')
}

function setOwnerGroupsList(list: SubsiteGroupConfigView[]): void {
  ownerGroups.value = list
  const snap: Record<number, { enabled: boolean; display_name: string; description: string; rate_multiplier: number; sort_order: number }> = {}
  for (const g of list) {
    snap[g.group_id] = {
      enabled: g.enabled,
      display_name: g.display_name,
      description: g.description,
      rate_multiplier: g.rate_multiplier,
      sort_order: g.sort_order,
    }
  }
  ownerGroupsSnapshot.value = snap
}

const ownerGroupPlatformStats = computed(() => {
  const map = new Map<string, { platform: string; label: string; total: number; enabled: number }>()
  for (const g of ownerGroups.value) {
    const key = (g.platform || '').trim().toLowerCase() || 'other'
    let entry = map.get(key)
    if (!entry) {
      entry = { platform: key, label: ownerPlatformLabel(key), total: 0, enabled: 0 }
      map.set(key, entry)
    }
    entry.total++
    if (g.enabled) entry.enabled++
  }
  return Array.from(map.values()).sort((a, b) => a.platform.localeCompare(b.platform))
})

const filteredOwnerGroups = computed(() => {
  const q = ownerGroupSearch.value.trim().toLowerCase()
  return ownerGroups.value.filter(g => {
    const p = (g.platform || '').trim().toLowerCase() || 'other'
    if (ownerGroupPlatformFilter.value !== 'all' && p !== ownerGroupPlatformFilter.value) return false
    if (!q) return true
    return g.group_name.toLowerCase().includes(q) || g.display_name.toLowerCase().includes(q) || p.includes(q)
  })
})

const dirtyOwnerGroups = computed(() =>
  ownerGroups.value.filter(g => {
    const orig = ownerGroupsSnapshot.value[g.group_id]
    if (!orig) return false
    return (
      g.enabled !== orig.enabled ||
      g.display_name !== orig.display_name ||
      g.description !== orig.description ||
      g.rate_multiplier !== orig.rate_multiplier ||
      g.sort_order !== orig.sort_order
    )
  }),
)
const ownerUsers = ref<SubsiteDownstreamUserItem[]>([])
const userSearch = ref('')
const ledgerItems = ref<SubsiteCommissionLedgerItem[]>([])
const usageDaily = ref<SubsiteUsageDailyItem[]>([])
const transferForm = reactive({ amount: 10, note: '' })

const announcements = ref<SubsiteAnnouncementItem[]>([])
const showAnnouncementDialog = ref(false)
const editingAnnouncementId = ref<number | null>(null)
const announcementForm = reactive({
  title: '',
  content: '',
  status: 'active',
  notify_mode: 'silent',
})

const redeemCodes = ref<SubsiteRedeemCodeItem[]>([])
const redeemSummary = ref<SubsiteRedeemCodeSummary>({
  total_count: 0,
  unused_count: 0,
  used_count: 0,
  unused_face_amount: 0,
})
const redeemStatusFilter = ref('')
const redeemSearch = ref('')
const lastMintedCodes = ref<SubsiteRedeemCodeItem[]>([])
const redeemForm = reactive({
  count: 5,
  value: 10,
  funding_source: 'wallet' as 'wallet' | 'balance',
  expires_in_days: 30,
  notes: '',
})

const ownerOrders = ref<SubsiteOrderItem[]>([])
const orderStatusFilter = ref('')
const orderSearch = ref('')

const showUserTransferDialog = ref(false)
const transferTargetUser = ref<SubsiteDownstreamUserItem | null>(null)
const subUserTransferForm = reactive({ amount: 10, note: '' })

const showUserRatesDialog = ref(false)
const activeTargetUser = ref<SubsiteDownstreamUserItem | null>(null)
const userRatesList = ref<SubsiteUserGroupRateItem[]>([])
const rateForm = reactive({ group_id: 0, rate_multiplier: 1.5 })
const newDomainInput = ref('')
const busyDomainId = ref<number | null>(null)

const brandForm = reactive({
  site_name: '',
  site_subtitle: '',
  logo_url: '',
  contact_url: '',
  footer_text: '',
  home_theme: 'flagship' as 'flagship' | 'classic' | 'custom',
  home_custom_url: '',
  default_theme_palette: '',
  default_theme_mode: '' as '' | 'dark' | 'light',
  ticket_min_balance: 0,
  model_plaza_description: '',
  show_main_announcements: false,
  studio_enabled: false,
  game_enabled: false,
  login_media_url: '',
  login_media_type: '' as '' | 'image' | 'video',
  payment_mode: 'platform' as 'platform' | 'redeem_only',
  external_purchase_url: '',
})

const loginMediaFileInput = ref<HTMLInputElement | null>(null)
const uploadingLoginMedia = ref(false)
const resolvedLoginMediaType = computed<'image' | 'video'>(() => {
  if (brandForm.login_media_type === 'video') return 'video'
  if (brandForm.login_media_type === 'image') return 'image'
  const lower = (brandForm.login_media_url || '').toLowerCase().split('?')[0]
  if (lower.endsWith('.mp4') || lower.endsWith('.webm')) return 'video'
  return 'image'
})

const smtpSaving = ref(false)
const smtpTesting = ref(false)
const smtpTestEmail = ref('')
const smtpForm = reactive({
  enabled: false,
  host: '',
  port: 465,
  username: '',
  password: '',
  clear_password: false,
  from_email: '',
  from_name: '',
  use_tls: true,
})

function isGroupRateInvalid(grp: SubsiteGroupConfigView): boolean {
  const val = Number(grp.rate_multiplier)
  const min = Number(grp.platform_base_rate)
  const max = Number(grp.max_allowed_rate)
  if (!Number.isFinite(val) || val <= 0) return true
  if (val + 1e-9 < min) return true
  if (max > 0 && val - 1e-9 > max) return true
  return false
}

const tabs = computed(() => [
  { id: 'brand' as const, label: t('subsite.workspace.tabs.brand') },
  { id: 'domains' as const, label: t('subsite.workspace.tabs.domains') },
  { id: 'groups' as const, label: t('subsite.workspace.tabs.groups') },
  { id: 'users' as const, label: t('subsite.workspace.tabs.users') },
  { id: 'announcements' as const, label: t('subsite.workspace.tabs.announcements') },
  { id: 'redeemCodes' as const, label: t('subsite.workspace.tabs.redeemCodes') },
  { id: 'orders' as const, label: t('subsite.workspace.tabs.orders') },
  { id: 'wallet' as const, label: t('subsite.workspace.tabs.wallet') },
  { id: 'tickets' as const, label: t('tickets.workspace.tabLabel') },
  { id: 'audit' as const, label: t('subsite.workspace.tabs.audit') },
])

const isReadOnly = computed(() => overview.value?.subsite.status !== 'active')

async function loadOverview(): Promise<void> {
  loading.value = true
  notOwner.value = false
  try {
    const data = await subsiteAdminAPI.getOverview()
    overview.value = data
    brandForm.site_name = data.subsite.site_name || ''
    brandForm.site_subtitle = data.subsite.site_subtitle || ''
    brandForm.logo_url = data.subsite.logo_url || ''
    brandForm.contact_url = data.subsite.contact_url || ''
    brandForm.footer_text = data.subsite.footer_text || ''
    brandForm.home_theme =
      data.subsite.home_theme === 'classic' || data.subsite.home_theme === 'custom'
        ? data.subsite.home_theme
        : 'flagship'
    brandForm.home_custom_url = data.subsite.home_custom_url || ''
    brandForm.default_theme_palette = data.subsite.default_theme_palette || ''
    brandForm.default_theme_mode =
      data.subsite.default_theme_mode === 'dark' || data.subsite.default_theme_mode === 'light'
        ? data.subsite.default_theme_mode
        : ''
    brandForm.ticket_min_balance = Math.max(0, Number(data.subsite.ticket_min_balance ?? 0) || 0)
    brandForm.model_plaza_description = data.subsite.model_plaza_description || ''
    brandForm.show_main_announcements = Boolean(data.subsite.show_main_announcements)
    brandForm.studio_enabled = Boolean(data.subsite.studio_enabled)
    brandForm.game_enabled = Boolean(data.subsite.game_enabled)
    brandForm.login_media_url = data.subsite.login_media_url || ''
    brandForm.login_media_type =
      data.subsite.login_media_type === 'image' || data.subsite.login_media_type === 'video'
        ? data.subsite.login_media_type
        : ''
    brandForm.payment_mode = data.subsite.payment_mode === 'redeem_only' ? 'redeem_only' : 'platform'
    brandForm.external_purchase_url = data.subsite.external_purchase_url || ''

    smtpForm.enabled = Boolean(data.subsite.smtp_enabled)
    smtpForm.host = data.subsite.smtp_host || ''
    smtpForm.port = Number(data.subsite.smtp_port) > 0 ? Number(data.subsite.smtp_port) : 465
    smtpForm.username = data.subsite.smtp_username || ''
    smtpForm.password = ''
    smtpForm.clear_password = false
    smtpForm.from_email = data.subsite.smtp_from_email || ''
    smtpForm.from_name = data.subsite.smtp_from_name || ''
    smtpForm.use_tls = data.subsite.smtp_use_tls ?? true
    if (!smtpTestEmail.value && authStore.user?.email) {
      smtpTestEmail.value = authStore.user.email
    }
  } catch (err: unknown) {
    const resp = (err as { response?: { status?: number; data?: { code?: string } } })?.response
    if (resp?.status === 403 || resp?.data?.code === 'SUBSITE_OWNER_REQUIRED') {
      notOwner.value = true
    } else {
      appStore.showError(extractApiErrorMessage(err, 'Failed to load subsite overview'))
    }
  } finally {
    loading.value = false
  }
}

async function switchTab(tab: WorkspaceTab): Promise<void> {
  activeTab.value = tab
  if (tab === 'groups') {
    setOwnerGroupsList(await subsiteAdminAPI.listGroups())
  } else if (tab === 'users') {
    await Promise.all([loadOwnerUsers(1), ownerGroups.value.length ? Promise.resolve() : subsiteAdminAPI.listGroups().then(g => setOwnerGroupsList(g))])
  } else if (tab === 'announcements') {
    await loadAnnouncements()
  } else if (tab === 'redeemCodes') {
    await loadRedeemCodes(1)
  } else if (tab === 'orders') {
    await loadOrders(1)
  } else if (tab === 'wallet') {
    await Promise.all([loadOverview(), loadWalletData()])
  } else if (tab === 'tickets') {
    await loadSubsiteTickets(1)
  } else if (tab === 'audit') {
    const res = await subsiteAdminAPI.listAuditLogs({ page: 1, page_size: 30 })
    auditLogs.value = res.items || []
  }
}

function ledgerSourceLabel(sourceType: string): string {
  const key = `subsite.workspace.wallet.sourceLabels.${sourceType}`
  const translated = t(key)
  return translated === key ? sourceType : translated
}

function redeemStatusLabel(status: string): string {
  if (status === 'unused') return t('subsite.workspace.redeem.statusUnused')
  if (status === 'used') return t('subsite.workspace.redeem.statusUsed')
  if (status === 'disabled') return t('subsite.workspace.redeem.statusDisabled')
  return status
}

function ledgerStatusLabel(status: string): string {
  if (!status) return ''
  const key = `subsite.workspace.wallet.ledgerStatuses.${status}`
  const translated = t(key)
  return translated === key ? status : translated
}

function orderStatusLabel(status: string): string {
  const s = (status || '').toUpperCase()
  if (s === 'COMPLETED') return t('subsite.workspace.orders.statusCompleted')
  if (s === 'PENDING') return t('subsite.workspace.orders.statusPending')
  if (s === 'REFUNDED') return t('subsite.workspace.orders.statusRefunded')
  if (s === 'PARTIALLY_REFUNDED') return t('subsite.workspace.orders.statusPartiallyRefunded')
  return status
}

function domainStatusLabel(status: string): string {
  if (status === 'active') return t('subsite.common.active')
  if (status === 'pending_dns') return t('subsite.common.pendingDns')
  if (status === 'dns_verified') return t('subsite.common.dnsVerified')
  if (status === 'disabled') return t('subsite.common.disabled')
  if (status === 'revoked') return t('subsite.common.revoked')
  return status
}

function certStatusLabel(status: string): string {
  if (status === 'active') return t('subsite.common.active')
  if (status === 'pending_dns') return t('subsite.common.pendingDns')
  if (status === 'pending_cert') return t('subsite.workspace.domains.certPending')
  if (status === 'error') return t('subsite.workspace.domains.certError')
  return status
}

function userStatusLabel(status: string): string {
  if (status === 'active') return t('subsite.common.active')
  if (status === 'disabled') return t('subsite.common.disabled')
  return status
}

function announcementStatusLabel(status: string): string {
  if (status === 'draft') return t('subsite.workspace.announcements.statusDraft')
  if (status === 'active') return t('subsite.workspace.announcements.statusActive')
  if (status === 'archived') return t('subsite.workspace.announcements.statusArchived')
  return status
}

function subsiteStatusLabel(status: string): string {
  if (status === 'active') return t('subsite.common.active')
  if (status === 'pending') return t('subsite.common.pending')
  if (status === 'suspended') return t('subsite.common.suspended')
  if (status === 'closed') return t('subsite.common.closed')
  return status
}

function orderTypeLabel(orderType: string): string {
  if (orderType === 'balance') return t('subsite.workspace.orders.typeBalance')
  if (orderType === 'subscription') return t('subsite.workspace.orders.typeSubscription')
  return orderType
}

function paymentTypeLabel(paymentType: string): string {
  const p = (paymentType || '').toLowerCase()
  if (p === 'alipay') return t('subsite.workspace.orders.payAlipay')
  if (p === 'wxpay' || p === 'wechat') return t('subsite.workspace.orders.payWxpay')
  if (p === 'stripe') return t('subsite.workspace.orders.payStripe')
  if (p === 'easypay') return t('subsite.workspace.orders.payEasypay')
  return paymentType
}

function announcementNotifyLabel(mode: string): string {
  if (mode === 'silent') return t('subsite.workspace.announcements.notifySilent')
  if (mode === 'popup') return t('subsite.workspace.announcements.notifyPopup')
  return mode
}

function openUserTransferDialog(u: SubsiteDownstreamUserItem): void {
  transferTargetUser.value = u
  subUserTransferForm.amount = 10
  subUserTransferForm.note = ''
  showUserTransferDialog.value = true
}

async function submitSubUserTransfer(): Promise<void> {
  if (!transferTargetUser.value || subUserTransferForm.amount <= 0) return
  saving.value = true
  try {
    const res = await subsiteAdminAPI.transferBalanceToUser(
      transferTargetUser.value.id,
      subUserTransferForm.amount,
      subUserTransferForm.note,
    )
    appStore.showSuccess(t('subsite.workspace.users.transferSuccess', { balance: formatCurrency(res.new_target_balance) }))
    showUserTransferDialog.value = false
    await Promise.all([loadOverview(), loadOwnerUsers(1)])
  } catch (err) {
    appStore.showError(extractApiErrorMessage(err, 'Failed to transfer balance'))
  } finally {
    saving.value = false
  }
}

async function loadAnnouncements(page = 1): Promise<void> {
  const res = await subsiteAdminAPI.listAnnouncements({ page, page_size: 30 })
  announcements.value = res.items || []
}

function openAnnouncementDialog(ann?: SubsiteAnnouncementItem): void {
  if (ann) {
    editingAnnouncementId.value = ann.id
    announcementForm.title = ann.title
    announcementForm.content = ann.content
    announcementForm.status = ann.status
    announcementForm.notify_mode = ann.notify_mode
  } else {
    editingAnnouncementId.value = null
    announcementForm.title = ''
    announcementForm.content = ''
    announcementForm.status = 'active'
    announcementForm.notify_mode = 'silent'
  }
  showAnnouncementDialog.value = true
}

async function submitAnnouncement(): Promise<void> {
  saving.value = true
  try {
    const payload = {
      title: announcementForm.title.trim(),
      content: announcementForm.content.trim(),
      status: announcementForm.status,
      notify_mode: announcementForm.notify_mode,
    }
    if (editingAnnouncementId.value) {
      await subsiteAdminAPI.updateAnnouncement(editingAnnouncementId.value, payload)
    } else {
      await subsiteAdminAPI.createAnnouncement(payload)
    }
    appStore.showSuccess(t('subsite.workspace.announcements.saved'))
    showAnnouncementDialog.value = false
    await loadAnnouncements()
  } catch (err) {
    appStore.showError(extractApiErrorMessage(err, 'Failed to save announcement'))
  } finally {
    saving.value = false
  }
}

async function removeAnnouncement(ann: SubsiteAnnouncementItem): Promise<void> {
  if (!window.confirm(t('subsite.workspace.announcements.deleteConfirm', { title: ann.title }))) return
  try {
    await subsiteAdminAPI.deleteAnnouncement(ann.id)
    appStore.showSuccess(t('subsite.workspace.announcements.deleted'))
    await loadAnnouncements()
  } catch (err) {
    appStore.showError(extractApiErrorMessage(err, 'Failed to delete announcement'))
  }
}

async function loadRedeemCodes(page = 1): Promise<void> {
  const res = await subsiteAdminAPI.listRedeemCodes({
    page,
    page_size: 20,
    status: redeemStatusFilter.value,
    search: redeemSearch.value.trim(),
  })
  redeemCodes.value = res.items || []
  if (res.summary) {
    redeemSummary.value = res.summary
  }
}

async function submitIssueRedeemCodes(): Promise<void> {
  saving.value = true
  try {
    const res = await subsiteAdminAPI.issueRedeemCodes({
      count: redeemForm.count,
      value: redeemForm.value,
      funding_source: redeemForm.funding_source,
      expires_in_days: redeemForm.expires_in_days,
      notes: redeemForm.notes.trim(),
    })
    lastMintedCodes.value = res.codes || []
    appStore.showSuccess(t('subsite.workspace.redeem.issueSuccess', { count: lastMintedCodes.value.length }))
    await Promise.all([loadOverview(), loadRedeemCodes(1), authStore.refreshUser().catch(() => undefined)])
  } catch (err) {
    appStore.showError(extractApiErrorMessage(err, 'Failed to issue redeem codes'))
  } finally {
    saving.value = false
  }
}

async function copyAllMintedCodes(): Promise<void> {
  if (!lastMintedCodes.value.length) return
  await copyToClipboard(lastMintedCodes.value.map(c => c.code).join('\n'), t('subsite.common.copied'))
}

async function copySingleCode(code: string): Promise<void> {
  await copyToClipboard(code, t('subsite.common.copied'))
}

async function handleRevokeCode(rc: SubsiteRedeemCodeItem): Promise<void> {
  if (!window.confirm(t('subsite.workspace.redeem.revokeConfirm', { code: rc.code }))) return
  saving.value = true
  try {
    await subsiteAdminAPI.revokeRedeemCode(rc.id)
    appStore.showSuccess(t('subsite.workspace.redeem.revokedSuccess'))
    await Promise.all([loadOverview(), loadRedeemCodes(1), authStore.refreshUser().catch(() => undefined)])
  } catch (err) {
    appStore.showError(extractApiErrorMessage(err, 'Failed to revoke code'))
  } finally {
    saving.value = false
  }
}

async function loadOrders(page = 1): Promise<void> {
  const res = await subsiteAdminAPI.listOrders({
    page,
    page_size: 20,
    status: orderStatusFilter.value,
    search: orderSearch.value.trim(),
  })
  ownerOrders.value = res.items || []
}

async function saveOwnerGroup(grp: SubsiteGroupConfigView): Promise<void> {
  if (isGroupRateInvalid(grp)) {
    appStore.showError(
      t('subsite.workspace.groups.rateOutOfRangeNamed', {
        name: grp.display_name || grp.group_name,
        min: grp.platform_base_rate,
        max: grp.max_allowed_rate,
      }),
    )
    return
  }
  saving.value = true
  try {
    await subsiteAdminAPI.upsertGroup(grp.group_id, {
      enabled: grp.enabled,
      display_name: grp.display_name,
      description: grp.description,
      rate_multiplier: grp.rate_multiplier,
      sort_order: grp.sort_order,
    })
    appStore.showSuccess(t('subsite.workspace.groups.saveSuccess'))
    setOwnerGroupsList(await subsiteAdminAPI.listGroups())
  } catch (err) {
    appStore.showError(extractApiErrorMessage(err, 'Failed to save group pricing'))
  } finally {
    saving.value = false
  }
}

async function batchToggleOwnerGroups(targets: SubsiteGroupConfigView[], enabled: boolean): Promise<void> {
  if (!targets.length || isReadOnly.value) return
  const invalid = targets.find(isGroupRateInvalid)
  if (invalid) {
    appStore.showError(
      t('subsite.workspace.groups.rateOutOfRangeNamed', {
        name: invalid.display_name || invalid.group_name,
        min: invalid.platform_base_rate,
        max: invalid.max_allowed_rate,
      }),
    )
    return
  }
  saving.value = true
  try {
    const updated = await subsiteAdminAPI.batchUpsertGroups(
      targets.map(grp => ({
        group_id: grp.group_id,
        enabled,
        display_name: grp.display_name,
        description: grp.description,
        rate_multiplier: grp.rate_multiplier,
        sort_order: grp.sort_order,
      })),
    )
    setOwnerGroupsList(updated)
    appStore.showSuccess(t('subsite.workspace.groups.batchSaved', { count: targets.length }))
  } catch (err) {
    appStore.showError(extractApiErrorMessage(err, 'Failed to batch update group pricing'))
  } finally {
    saving.value = false
  }
}

async function saveAllDirtyOwnerGroups(): Promise<void> {
  const targets = dirtyOwnerGroups.value
  if (!targets.length || isReadOnly.value) return
  const invalid = targets.find(isGroupRateInvalid)
  if (invalid) {
    appStore.showError(
      t('subsite.workspace.groups.rateOutOfRangeNamed', {
        name: invalid.display_name || invalid.group_name,
        min: invalid.platform_base_rate,
        max: invalid.max_allowed_rate,
      }),
    )
    return
  }
  saving.value = true
  try {
    const updated = await subsiteAdminAPI.batchUpsertGroups(
      targets.map(grp => ({
        group_id: grp.group_id,
        enabled: grp.enabled,
        display_name: grp.display_name,
        description: grp.description,
        rate_multiplier: grp.rate_multiplier,
        sort_order: grp.sort_order,
      })),
    )
    setOwnerGroupsList(updated)
    appStore.showSuccess(t('subsite.workspace.groups.batchSaved', { count: targets.length }))
  } catch (err) {
    appStore.showError(extractApiErrorMessage(err, 'Failed to save modified group pricing'))
  } finally {
    saving.value = false
  }
}

async function loadOwnerUsers(page = 1): Promise<void> {
  const res = await subsiteAdminAPI.listUsers({ page, page_size: 20, search: userSearch.value.trim() })
  ownerUsers.value = res.items || []
}

async function toggleUserStatus(u: SubsiteDownstreamUserItem, status: 'active' | 'disabled'): Promise<void> {
  try {
    await subsiteAdminAPI.updateUserStatus(u.id, status)
    appStore.showSuccess(t('subsite.workspace.users.statusUpdated'))
    await loadOwnerUsers(1)
  } catch (err) {
    appStore.showError(extractApiErrorMessage(err, 'Failed to update user status'))
  }
}

async function openUserRatesDialog(u: SubsiteDownstreamUserItem): Promise<void> {
  activeTargetUser.value = u
  showUserRatesDialog.value = true
  if (!ownerGroups.value.length) {
    ownerGroups.value = await subsiteAdminAPI.listGroups()
  }
  if (ownerGroups.value.length && !rateForm.group_id) {
    rateForm.group_id = ownerGroups.value[0].group_id
    rateForm.rate_multiplier = ownerGroups.value[0].rate_multiplier
  }
  userRatesList.value = await subsiteAdminAPI.listUserGroupRates(u.id)
}

async function saveUserCustomRate(): Promise<void> {
  if (!activeTargetUser.value || !rateForm.group_id) return
  saving.value = true
  try {
    await subsiteAdminAPI.setUserGroupRate(activeTargetUser.value.id, rateForm.group_id, rateForm.rate_multiplier)
    appStore.showSuccess(t('subsite.workspace.users.rateUpdated'))
    userRatesList.value = await subsiteAdminAPI.listUserGroupRates(activeTargetUser.value.id)
    await loadOwnerUsers(1)
  } catch (err) {
    appStore.showError(extractApiErrorMessage(err, 'Failed to set custom rate'))
  } finally {
    saving.value = false
  }
}

async function removeUserCustomRate(groupId: number): Promise<void> {
  if (!activeTargetUser.value) return
  try {
    await subsiteAdminAPI.deleteUserGroupRate(activeTargetUser.value.id, groupId)
    appStore.showSuccess(t('subsite.workspace.users.rateRemoved'))
    userRatesList.value = await subsiteAdminAPI.listUserGroupRates(activeTargetUser.value.id)
    await loadOwnerUsers(1)
  } catch (err) {
    appStore.showError(extractApiErrorMessage(err, 'Failed to delete custom rate'))
  }
}

async function loadWalletData(): Promise<void> {
  const [ledgerRes, dailyRes] = await Promise.all([
    subsiteAdminAPI.listCommissionLedger({ page: 1, page_size: 30 }),
    subsiteAdminAPI.getUsageSummary(14),
  ])
  ledgerItems.value = ledgerRes.items || []
  usageDaily.value = dailyRes || []
}

async function thawWallet(): Promise<void> {
  saving.value = true
  try {
    const res = await subsiteAdminAPI.thawDueCommissions()
    appStore.showSuccess(t('subsite.workspace.wallet.thawDone', { count: res.thawed_count, amount: formatCurrency(res.thawed_amount) }))
    await Promise.all([loadOverview(), loadWalletData()])
  } catch (err) {
    appStore.showError(extractApiErrorMessage(err, 'Failed to thaw commissions'))
  } finally {
    saving.value = false
  }
}

async function submitTransfer(): Promise<void> {
  if (transferForm.amount <= 0) return
  saving.value = true
  try {
    const res = await subsiteAdminAPI.transferCommissionToBalance(transferForm.amount, transferForm.note)
    appStore.showSuccess(t('subsite.workspace.wallet.transferSuccess', { balance: formatCurrency(res.new_user_balance) }))
    transferForm.note = ''
    await Promise.all([loadOverview(), loadWalletData(), authStore.refreshUser().catch(() => undefined)])
  } catch (err) {
    appStore.showError(extractApiErrorMessage(err, 'Transfer failed'))
  } finally {
    saving.value = false
  }
}

async function saveBranding(): Promise<void> {
  saving.value = true
  try {
    await subsiteAdminAPI.updateBrand({
      ...brandForm,
      ticket_min_balance: Math.max(0, Math.round((Number(brandForm.ticket_min_balance) || 0) * 100) / 100),
    })
    appStore.showSuccess(t('subsite.workspace.brand.saveSuccess'))
    await loadOverview()
  } catch (err) {
    appStore.showError(extractApiErrorMessage(err, 'Failed to save branding'))
  } finally {
    saving.value = false
  }
}

function triggerLoginMediaPicker(): void {
  loginMediaFileInput.value?.click()
}

async function handleLoginMediaFileChange(ev: Event): Promise<void> {
  const input = ev.target as HTMLInputElement | null
  const file = input?.files?.[0]
  if (!file) return
  uploadingLoginMedia.value = true
  try {
    const updated = await subsiteAdminAPI.uploadLoginMedia(file)
    brandForm.login_media_url = updated.login_media_url || ''
    brandForm.login_media_type =
      updated.login_media_type === 'image' || updated.login_media_type === 'video'
        ? updated.login_media_type
        : ''
    appStore.showSuccess(t('subsite.workspace.brand.loginMediaUploaded'))
    await loadOverview()
  } catch (err) {
    appStore.showError(extractApiErrorMessage(err, 'Failed to upload login media'))
  } finally {
    uploadingLoginMedia.value = false
    if (input) input.value = ''
  }
}

async function handleDeleteLoginMedia(): Promise<void> {
  uploadingLoginMedia.value = true
  try {
    await subsiteAdminAPI.deleteLoginMedia()
    brandForm.login_media_url = ''
    brandForm.login_media_type = ''
    appStore.showSuccess(t('subsite.workspace.brand.loginMediaDeleted'))
    await loadOverview()
  } catch (err) {
    appStore.showError(extractApiErrorMessage(err, 'Failed to delete login media'))
  } finally {
    uploadingLoginMedia.value = false
  }
}

async function saveSMTPConfig(): Promise<void> {
  smtpSaving.value = true
  try {
    await subsiteAdminAPI.updateSMTP({
      enabled: smtpForm.enabled,
      host: smtpForm.host.trim(),
      port: Number(smtpForm.port) || 465,
      username: smtpForm.username.trim(),
      password: smtpForm.password || undefined,
      clear_password: smtpForm.clear_password,
      from_email: smtpForm.from_email.trim(),
      from_name: smtpForm.from_name.trim(),
      use_tls: smtpForm.use_tls,
    })
    appStore.showSuccess(t('subsite.workspace.brand.smtpSaved'))
    await loadOverview()
  } catch (err) {
    appStore.showError(extractApiErrorMessage(err, 'Failed to save SMTP config'))
  } finally {
    smtpSaving.value = false
  }
}

async function handleTestSMTPConnection(): Promise<void> {
  smtpTesting.value = true
  try {
    const res = await subsiteAdminAPI.testSMTPConnection({
      host: smtpForm.host.trim(),
      port: Number(smtpForm.port) || 465,
      username: smtpForm.username.trim(),
      password: smtpForm.password || undefined,
      from_email: smtpForm.from_email.trim(),
      from_name: smtpForm.from_name.trim(),
      use_tls: smtpForm.use_tls,
    })
    appStore.showSuccess(res.message || t('subsite.workspace.brand.smtpConnSuccess'))
  } catch (err) {
    appStore.showError(extractApiErrorMessage(err, 'SMTP connection failed'))
  } finally {
    smtpTesting.value = false
  }
}

async function handleSendTestEmail(): Promise<void> {
  if (!smtpTestEmail.value.trim()) return
  smtpTesting.value = true
  try {
    const res = await subsiteAdminAPI.sendTestEmail({
      host: smtpForm.host.trim(),
      port: Number(smtpForm.port) || 465,
      username: smtpForm.username.trim(),
      password: smtpForm.password || undefined,
      from_email: smtpForm.from_email.trim(),
      from_name: smtpForm.from_name.trim(),
      use_tls: smtpForm.use_tls,
      email: smtpTestEmail.value.trim(),
    })
    appStore.showSuccess(res.message || t('subsite.workspace.brand.smtpSendSuccess'))
  } catch (err) {
    appStore.showError(extractApiErrorMessage(err, 'Failed to send test email'))
  } finally {
    smtpTesting.value = false
  }
}

async function copyTarget(): Promise<void> {
  if (!overview.value?.cname_target) return
  await copyToClipboard(overview.value.cname_target, t('subsite.common.copied'))
}

async function copyTextValue(value?: string): Promise<void> {
  if (!value) return
  await copyToClipboard(value, t('subsite.common.copied'))
}

async function handleAddDomain(): Promise<void> {
  const domain = newDomainInput.value.trim()
  if (!domain) return
  saving.value = true
  try {
    await subsiteAdminAPI.addDomain(domain)
    newDomainInput.value = ''
    appStore.showSuccess(t('subsite.workspace.domains.addedSuccess'))
    await loadOverview()
  } catch (err) {
    appStore.showError(extractApiErrorMessage(err, 'Failed to add domain'))
  } finally {
    saving.value = false
  }
}

async function verifyDNS(dom: SubsiteDomain): Promise<void> {
  busyDomainId.value = dom.id
  try {
    const res = await subsiteAdminAPI.verifyDomainDNS(dom.id)
    if (res.verified) {
      appStore.showSuccess(t('subsite.workspace.domains.verifiedOk', { method: res.method || 'txt+cname' }))
      await loadOverview()
    } else if (res.txt_verified === false || (res.txt_verified == null && Boolean(dom.verify_token))) {
      appStore.showWarning(
        t('subsite.workspace.domains.verifiedMissingTxt', {
          host: res.txt_host || `_ohlao-verify.${dom.domain}`,
          value: res.txt_value || `ohlao-verify=${dom.verify_token || ''}`,
        }),
      )
    } else if (res.txt_verified === true) {
      appStore.showWarning(
        t('subsite.workspace.domains.verifiedRoutingPending', {
          target: res.cname_target || overview.value?.cname_target || 'CNAME',
          resolved: res.resolved_target || '-',
        }),
      )
    } else {
      appStore.showWarning(t('subsite.workspace.domains.verifiedPending', { target: overview.value?.cname_target || 'CNAME' }))
    }
  } catch (err) {
    appStore.showError(extractApiErrorMessage(err, 'DNS verification failed'))
  } finally {
    busyDomainId.value = null
  }
}

async function checkCNAME(dom: SubsiteDomain): Promise<void> {
  busyDomainId.value = dom.id
  try {
    const res = await subsiteAdminAPI.checkDomainCNAME(dom.id)
    if (res.matched) {
      appStore.showSuccess(t('subsite.workspace.domains.cnameMatched', { method: res.match_method || 'cname', resolved: res.resolved_target || res.cname_target }))
    } else {
      appStore.showWarning(t('subsite.workspace.domains.cnameNotMatched', { target: res.cname_target || '-', resolved: res.resolved_target || res.detail || '-' }))
    }
  } catch (err) {
    appStore.showError(extractApiErrorMessage(err, 'CNAME check failed'))
  } finally {
    busyDomainId.value = null
  }
}

async function checkHTTPS(dom: SubsiteDomain): Promise<void> {
  busyDomainId.value = dom.id
  try {
    const res = await subsiteAdminAPI.checkDomainHTTPS(dom.id)
    if (res.reachable) {
      appStore.showSuccess(t('subsite.workspace.domains.httpsReachable', { code: res.status_code ?? 200 }))
    } else {
      appStore.showWarning(t('subsite.workspace.domains.httpsNotReady', { detail: res.detail || res.error_code || 'error' }))
    }
    await loadOverview()
  } catch (err) {
    appStore.showError(extractApiErrorMessage(err, 'HTTPS probe failed'))
  } finally {
    busyDomainId.value = null
  }
}

async function setPrimary(dom: SubsiteDomain): Promise<void> {
  try {
    await subsiteAdminAPI.setPrimaryDomain(dom.id)
    appStore.showSuccess(t('subsite.workspace.domains.setPrimarySuccess'))
    await loadOverview()
  } catch (err) {
    appStore.showError(extractApiErrorMessage(err, 'Failed to set primary domain'))
  }
}

async function removeDomain(dom: SubsiteDomain): Promise<void> {
  if (!window.confirm(t('subsite.workspace.domains.deleteConfirm', { domain: dom.domain }))) return
  try {
    await subsiteAdminAPI.deleteDomain(dom.id)
    appStore.showSuccess(t('subsite.workspace.domains.deletedSuccess'))
    await loadOverview()
  } catch (err) {
    appStore.showError(extractApiErrorMessage(err, 'Failed to delete domain'))
  }
}

const ticketLoading = ref(false)
const ticketDetailLoading = ref(false)
const ticketSubmitting = ref(false)
const ticketPage = ref(1)
const subsiteTickets = ref<SupportTicket[]>([])
const activeSubsiteTicket = ref<SupportTicket | null>(null)
const ticketFilters = reactive({ search: '', status: '' })
const ticketReplyForm = reactive({
  body: '',
  is_internal_note: false,
  next_status: 'waiting_user' as TicketStatus | '',
})
watch(
  () => ticketReplyForm.is_internal_note,
  (isInternal) => {
    ticketReplyForm.next_status = isInternal ? '' : 'waiting_user'
  }
)
const subsiteReplyAttachments = ref<TicketAttachment[]>([])
const subsiteReplyUploaderRef = ref<InstanceType<typeof TicketScreenshotUploader> | null>(null)
const showEscalateDialog = ref(false)
const escalateNoteInput = ref('')

function ticketStatusClass(status: TicketStatus): string {
  switch (status) {
    case 'open':
      return 'badge-warning'
    case 'in_progress':
      return 'badge-primary'
    case 'waiting_user':
      return 'badge-purple'
    case 'resolved':
      return 'badge-success'
    default:
      return 'badge-gray'
  }
}

async function loadSubsiteTickets(page = 1): Promise<void> {
  ticketLoading.value = true
  ticketPage.value = page
  try {
    const res = await subsiteAdminAPI.listTickets({
      page,
      page_size: 20,
      status: ticketFilters.status || undefined,
      search: ticketFilters.search.trim() || undefined,
    })
    subsiteTickets.value = res.items || []
    if (!activeSubsiteTicket.value && subsiteTickets.value.length > 0) {
      await selectSubsiteTicket(subsiteTickets.value[0].id)
    }
  } catch (err) {
    appStore.showError(extractApiErrorMessage(err, 'Failed to load subsite tickets'))
  } finally {
    ticketLoading.value = false
  }
}

async function selectSubsiteTicket(id: number): Promise<void> {
  ticketDetailLoading.value = true
  try {
    activeSubsiteTicket.value = await subsiteAdminAPI.getTicket(id)
    ticketReplyForm.body = ''
    ticketReplyForm.is_internal_note = false
    ticketReplyForm.next_status = 'waiting_user'
    subsiteReplyAttachments.value = []
    const row = subsiteTickets.value.find((item) => item.id === id)
    if (row) {
      row.staff_unread = false
    }
  } catch (err) {
    appStore.showError(extractApiErrorMessage(err, 'Failed to load ticket detail'))
  } finally {
    ticketDetailLoading.value = false
  }
}

async function changeSubsiteTicketStatus(status: TicketStatus): Promise<void> {
  if (!activeSubsiteTicket.value) return
  ticketSubmitting.value = true
  try {
    await subsiteAdminAPI.updateTicketStatus(activeSubsiteTicket.value.id, status)
    appStore.showSuccess(t('tickets.admin.updateSuccess'))
    await Promise.all([selectSubsiteTicket(activeSubsiteTicket.value.id), loadSubsiteTickets(ticketPage.value)])
  } catch (err) {
    appStore.showError(extractApiErrorMessage(err, 'Failed to update ticket status'))
  } finally {
    ticketSubmitting.value = false
  }
}

async function submitSubsiteTicketReply(): Promise<void> {
  if (!activeSubsiteTicket.value) return
  if (!ticketReplyForm.body.trim() && subsiteReplyAttachments.value.length === 0) return
  ticketSubmitting.value = true
  try {
    await subsiteAdminAPI.replyTicket(activeSubsiteTicket.value.id, {
      body: ticketReplyForm.body.trim(),
      is_internal_note: ticketReplyForm.is_internal_note,
      attachment_ids: subsiteReplyAttachments.value.map((a) => a.id),
      next_status: ticketReplyForm.next_status || undefined,
    })
    ticketReplyForm.body = ''
    ticketReplyForm.is_internal_note = false
    ticketReplyForm.next_status = 'waiting_user'
    subsiteReplyAttachments.value = []
    appStore.showSuccess(t('tickets.user.replySuccess'))
    await Promise.all([selectSubsiteTicket(activeSubsiteTicket.value.id), loadSubsiteTickets(ticketPage.value)])
  } catch (err) {
    appStore.showError(extractApiErrorMessage(err, 'Failed to send reply'))
  } finally {
    ticketSubmitting.value = false
  }
}

function openEscalateDialog(): void {
  escalateNoteInput.value = ''
  showEscalateDialog.value = true
}

async function confirmEscalateTicket(): Promise<void> {
  if (!activeSubsiteTicket.value) return
  ticketSubmitting.value = true
  try {
    await subsiteAdminAPI.escalateTicket(activeSubsiteTicket.value.id, escalateNoteInput.value.trim())
    showEscalateDialog.value = false
    appStore.showSuccess(t('tickets.workspace.escalateSuccess'))
    await Promise.all([selectSubsiteTicket(activeSubsiteTicket.value.id), loadSubsiteTickets(ticketPage.value)])
  } catch (err) {
    appStore.showError(extractApiErrorMessage(err, 'Failed to escalate ticket'))
  } finally {
    ticketSubmitting.value = false
  }
}

onMounted(() => {
  void loadOverview()
})
</script>
