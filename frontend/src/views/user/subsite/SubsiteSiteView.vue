<template>
  <SubsiteWorkspaceLayout :page-title="t('nav.subsiteSite')" @refresh="loadAndSync">
    <div v-if="overview" class="space-y-5">
      <!-- 拆分为 3 个独立子面板：品牌外观 / 自定义域名 / 独立 SMTP，彻底消除超长竖排滚屏 -->
      <nav class="pearl-profile-quicknav" role="tablist" :aria-label="t('nav.subsiteSite')">
        <button type="button" role="tab" :aria-selected="siteTab === 'brand'" @click="selectSiteTab('brand')">
          {{ t('subsite.workspace.tabs.brand') }}
          <span
            v-if="brandDirty"
            class="ml-1.5 inline-block h-1.5 w-1.5 rounded-full bg-amber-500"
            :title="t('subsite.workspace.brand.unsavedBadge')"
            aria-hidden="true"
          />
        </button>
        <button type="button" role="tab" :aria-selected="siteTab === 'domains'" @click="selectSiteTab('domains')">
          {{ t('subsite.workspace.domains.cnameGuideTitle') }}
          <span v-if="overview.domains?.length" class="ml-1.5 rounded-full bg-[var(--accent-soft)] px-1.5 py-0.5 font-mono text-[10.5px] text-[var(--accent)]">
            {{ overview.domains.length }}
          </span>
        </button>
        <button type="button" role="tab" :aria-selected="siteTab === 'smtp'" @click="selectSiteTab('smtp')">
          {{ t('subsite.workspace.brand.smtpCardTitle') }}
          <span
            v-if="smtpDirty"
            class="ml-1.5 inline-block h-1.5 w-1.5 rounded-full bg-amber-500"
            :title="t('subsite.workspace.brand.unsavedBadge')"
            aria-hidden="true"
          />
          <span v-else-if="smtpForm.enabled" class="ml-1.5 inline-block h-1.5 w-1.5 rounded-full bg-emerald-500" aria-hidden="true" />
        </button>
      </nav>

      <!-- Branding Configuration -->
      <section v-show="siteTab === 'brand'" class="pearl-account-surface p-6">
        <div class="mb-4 border-b border-[var(--border)] pb-3">
          <h2 class="text-base font-semibold text-[var(--text)]">{{ t('subsite.workspace.tabs.brand') }}</h2>
        </div>

        <div class="grid max-w-4xl gap-5">
          <div class="grid gap-4 sm:grid-cols-2">
            <div>
              <label for="subsite-brand-site-name" class="mb-1 block text-xs text-[var(--muted)]">
                {{ t('subsite.workspace.brand.siteName') }}
              </label>
              <input
                id="subsite-brand-site-name"
                v-model="brandForm.site_name"
                type="text"
                class="input w-full"
                :disabled="isReadOnly"
              />
            </div>
            <div>
              <label for="subsite-brand-site-subtitle" class="mb-1 block text-xs text-[var(--muted)]">
                {{ t('subsite.workspace.brand.siteSubtitle') }}
              </label>
              <input
                id="subsite-brand-site-subtitle"
                v-model="brandForm.site_subtitle"
                type="text"
                class="input w-full"
                :disabled="isReadOnly"
              />
            </div>
          </div>

          <!-- Brand Logo Upload + URL -->
          <div class="rounded-xl border border-[var(--border)] bg-[var(--surface-soft)] p-4">
            <div class="flex flex-wrap items-start justify-between gap-4">
              <div class="flex items-center gap-3">
                <div
                  class="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--surface)]"
                >
                  <img
                    v-if="hasValidLogoPreview"
                    :src="brandForm.logo_url"
                    alt="Subsite Logo"
                    class="h-full w-full object-contain"
                    data-testid="logo-preview-img"
                  />
                  <ImageIcon v-else :size="20" class="text-[var(--muted)]" />
                </div>
                <div>
                  <label for="subsite-brand-logo-url" class="block text-xs font-medium text-[var(--text)]">
                    {{ t('subsite.workspace.brand.logoUrl') }}
                  </label>
                  <p class="mt-0.5 text-[11px] text-[var(--muted)]">
                    {{ t('subsite.workspace.brand.logoUploadHint') }}
                  </p>
                </div>
              </div>

              <div class="flex flex-wrap items-center gap-2">
                <input
                  ref="logoFileInputRef"
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/gif"
                  class="hidden"
                  data-testid="logo-file-input"
                  :disabled="isReadOnly"
                  @change="handleLogoFileChange"
                />
                <button
                  type="button"
                  class="btn btn-secondary px-3 py-1.5 text-xs"
                  data-testid="upload-logo-btn"
                  :disabled="isReadOnly || saving"
                  @click="triggerLogoFilePicker"
                >
                  <Upload :size="14" />
                  <span>{{ t('subsite.workspace.brand.uploadLogoBtn') }}</span>
                </button>
                <button
                  v-if="brandForm.logo_url"
                  type="button"
                  class="btn btn-secondary px-3 py-1.5 text-xs"
                  style="color: var(--danger);"
                  data-testid="clear-logo-btn"
                  :disabled="isReadOnly || saving"
                  @click="clearLogo"
                >
                  <Trash2 :size="14" />
                  <span>{{ t('subsite.workspace.brand.clearLogoBtn') }}</span>
                </button>
              </div>
            </div>

            <div class="mt-3">
              <input
                id="subsite-brand-logo-url"
                v-model="brandForm.logo_url"
                type="text"
                class="input w-full font-mono text-xs"
                data-testid="logo-url-input"
                placeholder="https://... 或 /logo.png"
                :disabled="isReadOnly"
              />
            </div>
          </div>

          <div>
            <label for="subsite-brand-contact-url" class="mb-1 block text-xs text-[var(--muted)]">
              {{ t('subsite.workspace.brand.contactUrl') }}
            </label>
            <input
              id="subsite-brand-contact-url"
              v-model="brandForm.contact_url"
              type="text"
              class="input w-full"
              placeholder="https://t.me/..."
              :disabled="isReadOnly"
            />
          </div>

          <div>
            <label for="subsite-brand-footer-text" class="mb-1 block text-xs text-[var(--muted)]">
              {{ t('subsite.workspace.brand.footerText') }}
            </label>
            <input
              id="subsite-brand-footer-text"
              v-model="brandForm.footer_text"
              type="text"
              class="input w-full"
              :disabled="isReadOnly"
            />
          </div>

          <!-- Visual Theme Studio: Homepage Template + 18-Palette Swatch Picker + Default Mode -->
          <div class="space-y-5 rounded-2xl border border-[var(--border)] bg-[var(--surface-soft)] p-4 sm:p-5">
            <div class="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] pb-3">
              <div>
                <h3 class="text-sm font-semibold text-[var(--text)]">
                  {{ t('subsite.workspace.brand.defaultThemeSectionTitle') }}
                </h3>
                <p class="mt-0.5 text-xs text-[var(--muted)]">
                  {{ t('subsite.workspace.brand.homeThemeDesc') }}
                </p>
              </div>
              <div v-if="primaryActiveDomainUrl" class="flex flex-wrap items-center gap-2">
                <span
                  v-if="brandDirty"
                  data-testid="brand-unsaved-preview-cue"
                  class="rounded-md bg-amber-50 px-2 py-1 text-xs font-medium text-amber-700 dark:bg-amber-900/20 dark:text-amber-300"
                >
                  {{ t('subsite.workspace.brand.unsavedPreviewHint') }}
                </span>
                <a
                  :href="primaryActiveDomainUrl"
                  target="_blank"
                  rel="noopener noreferrer"
                  class="btn btn-secondary px-3 py-1.5 text-xs"
                >
                  <ExternalLink :size="13" />
                  <span>{{ t('subsite.workspace.brand.homePreviewBtn') }}</span>
                </a>
              </div>
            </div>

            <!-- 1. Homepage Template Visual Cards -->
            <div>
              <label class="mb-2 block text-xs font-medium text-[var(--text)]">
                {{ t('subsite.workspace.brand.homeThemeLabel') }}
              </label>
              <div
                role="radiogroup"
                :aria-label="t('subsite.workspace.brand.homeThemeLabel')"
                class="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3"
              >
                <button
                  v-for="tpl in homeThemeOptions"
                  :key="tpl.id"
                  type="button"
                  role="radio"
                  :aria-checked="brandForm.home_theme === tpl.id"
                  :data-testid="`home-theme-card-${tpl.id}`"
                  :disabled="isReadOnly"
                  class="group relative flex flex-col gap-2 rounded-xl border p-3 text-left transition"
                  :class="
                    brandForm.home_theme === tpl.id
                      ? 'border-[var(--accent)] bg-[var(--surface)] ring-2 ring-[color:var(--accent)]/20'
                      : 'border-[var(--border)] bg-[var(--surface)]/75 hover:border-[var(--accent)]/45'
                  "
                  @click="brandForm.home_theme = tpl.id"
                >
                  <!-- Mini wireframe preview -->
                  <div
                    class="relative h-14 w-full overflow-hidden rounded-lg border border-[var(--border)] p-2"
                    :class="tpl.previewBg"
                  >
                    <div class="flex items-center justify-between">
                      <span class="h-1.5 w-8 rounded-full opacity-70" :style="{ background: activePreviewSwatchAccent }" />
                      <span class="h-1.5 w-4 rounded-full bg-current opacity-25" />
                    </div>
                    <div v-if="tpl.id === 'classic'" class="mt-2.5 flex flex-col items-center gap-1">
                      <span class="h-2 w-16 rounded-full bg-current opacity-75" />
                      <span class="h-1.5 w-20 rounded-full bg-current opacity-30" />
                    </div>
                    <div v-else-if="tpl.id === 'custom'" class="mt-2.5 flex items-center justify-center gap-1.5 opacity-60">
                      <ExternalLink :size="14" />
                      <span class="font-mono text-[9px]">https://...</span>
                    </div>
                    <div v-else class="mt-2 grid grid-cols-2 gap-1.5">
                      <div class="space-y-1">
                        <span class="block h-2 w-10 rounded-sm bg-current opacity-75" />
                        <span class="block h-1.5 w-12 rounded-sm bg-current opacity-30" />
                      </div>
                      <div class="h-6 rounded border border-current/20 bg-current/5" />
                    </div>
                  </div>
                  <div class="flex items-start justify-between gap-2">
                    <div class="min-w-0">
                      <p class="text-xs font-semibold text-[var(--text)]">{{ tpl.title }}</p>
                      <p class="mt-0.5 text-[11px] leading-snug text-[var(--muted)]">{{ tpl.desc }}</p>
                    </div>
                    <span
                      v-if="brandForm.home_theme === tpl.id"
                      class="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-[var(--accent)] text-white"
                    >
                      <Check :size="11" />
                    </span>
                  </div>
                </button>
              </div>
            </div>

            <div v-if="brandForm.home_theme === 'custom'">
              <label for="subsite-brand-home-custom-url" class="mb-1 block text-xs text-[var(--muted)]">
                {{ t('subsite.workspace.brand.homeCustomUrlLabel') }}
              </label>
              <input
                id="subsite-brand-home-custom-url"
                v-model="brandForm.home_custom_url"
                type="url"
                class="input w-full"
                :placeholder="t('subsite.workspace.brand.homeCustomUrlPlaceholder')"
                :disabled="isReadOnly"
              />
              <p class="mt-1 text-xs text-[var(--muted)]">{{ t('subsite.workspace.brand.homeCustomUrlHint') }}</p>
            </div>

            <!-- 2. Site Default Palette Swatches (All 18 AI-Design-System v1.21.0 Palettes) -->
            <div>
              <label class="mb-2 block text-xs font-medium text-[var(--text)]">
                {{ t('subsite.workspace.brand.defaultThemePaletteLabel') }}
              </label>
              <div class="grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-4">
                <button
                  type="button"
                  :disabled="isReadOnly"
                  class="flex items-center gap-2 rounded-xl border px-2.5 py-2 text-left text-xs transition"
                  :class="
                    brandForm.default_theme_palette === ''
                      ? 'border-[var(--accent)] bg-[var(--surface)] font-semibold text-[var(--text)] ring-2 ring-[color:var(--accent)]/20'
                      : 'border-[var(--border)] bg-[var(--surface)]/70 text-[var(--muted)] hover:border-[var(--accent)]/45 hover:text-[var(--text)]'
                  "
                  @click="brandForm.default_theme_palette = ''"
                >
                  <span
                    class="h-5 w-5 shrink-0 rounded-full border border-[var(--border)]"
                    style="background: linear-gradient(135deg, #e8f3ff 0%, #7dd3fc 50%, #0b66e4 100%);"
                  />
                  <span class="min-w-0 flex-1 truncate">{{ t('subsite.workspace.brand.defaultThemeFollowSystem') }}</span>
                  <Check v-if="brandForm.default_theme_palette === ''" :size="13" class="shrink-0 text-[var(--accent)]" />
                </button>
                <button
                  v-for="p in pearlPalettes"
                  :key="p.id"
                  type="button"
                  :disabled="isReadOnly"
                  :data-testid="`subsite-palette-${p.id}`"
                  class="flex items-center gap-2 rounded-xl border px-2.5 py-2 text-left text-xs transition"
                  :class="
                    brandForm.default_theme_palette === p.id
                      ? 'border-[var(--accent)] bg-[var(--surface)] font-semibold text-[var(--text)] ring-2 ring-[color:var(--accent)]/20'
                      : 'border-[var(--border)] bg-[var(--surface)]/70 text-[var(--muted)] hover:border-[var(--accent)]/45 hover:text-[var(--text)]'
                  "
                  @click="brandForm.default_theme_palette = p.id"
                >
                  <span
                    class="h-5 w-5 shrink-0 rounded-full border border-black/15"
                    :style="{ background: p.swatch }"
                  />
                  <span class="min-w-0 flex-1 truncate">{{ isZhLocale ? p.name : p.nameEn }}</span>
                  <Check v-if="brandForm.default_theme_palette === p.id" :size="13" class="shrink-0 text-[var(--accent)]" />
                </button>
              </div>
            </div>

            <!-- 3. Default Light / Dark / System Mode Segmented Switch -->
            <div>
              <label class="mb-2 block text-xs font-medium text-[var(--text)]">
                {{ t('subsite.workspace.brand.defaultThemeModeLabel') }}
              </label>
              <div class="inline-flex flex-wrap gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-1">
                <button
                  v-for="modeOpt in defaultModeOptions"
                  :key="modeOpt.value || 'system'"
                  type="button"
                  :disabled="isReadOnly"
                  class="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition"
                  :class="
                    brandForm.default_theme_mode === modeOpt.value
                      ? 'bg-[var(--accent)] text-white shadow-sm'
                      : 'text-[var(--muted)] hover:bg-[var(--surface-soft)] hover:text-[var(--text)]'
                  "
                  @click="brandForm.default_theme_mode = modeOpt.value"
                >
                  <component :is="modeOpt.icon" :size="13" />
                  <span>{{ modeOpt.label }}</span>
                </button>
              </div>
              <p class="mt-2 text-xs leading-relaxed text-[var(--muted)]">{{ t('subsite.workspace.brand.defaultThemeHint') }}</p>
            </div>
          </div>

          <div>
            <label for="subsite-brand-plaza-desc" class="mb-1 block text-xs text-[var(--muted)]">
              {{ t('subsite.workspace.brand.modelPlazaDesc') }}
            </label>
            <textarea
              id="subsite-brand-plaza-desc"
              v-model="brandForm.model_plaza_description"
              rows="3"
              class="input w-full"
              :disabled="isReadOnly"
            />
          </div>

          <div>
            <label for="subsite-brand-ticket-min" class="mb-1 block text-xs text-[var(--muted)]">
              {{ t('subsite.workspace.brand.ticketMinBalance') }}
            </label>
            <div class="relative max-w-xs">
              <span class="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-xs text-[var(--muted)]">$</span>
              <input
                id="subsite-brand-ticket-min"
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
                <span v-if="!overview.subsite.allow_studio" class="text-xs text-[var(--muted)]">
                  {{ t('subsite.workspace.brand.studioNotAuthorized') }}
                </span>
              </div>
              <Toggle
                v-model="brandForm.studio_enabled"
                :disabled="isReadOnly || !overview.subsite.allow_studio"
                :class="{ 'pointer-events-none opacity-50': isReadOnly || !overview.subsite.allow_studio }"
              />
            </div>
            <div class="flex items-center justify-between gap-3">
              <div>
                <span class="block text-sm font-medium text-[var(--text)]">{{ t('subsite.workspace.brand.gameEnabled') }}</span>
                <span v-if="!overview.subsite.allow_game" class="text-xs text-[var(--muted)]">
                  {{ t('subsite.workspace.brand.gameNotAuthorized') }}
                </span>
              </div>
              <Toggle
                v-model="brandForm.game_enabled"
                :disabled="isReadOnly || !overview.subsite.allow_game"
                :class="{ 'pointer-events-none opacity-50': isReadOnly || !overview.subsite.allow_game }"
              />
            </div>
          </div>

          <div>
            <label class="mb-1 block text-xs text-[var(--muted)]">{{ t('subsite.workspace.brand.loginMediaTitle') }}</label>
            <div class="space-y-3 rounded-lg border border-[var(--border)] bg-[var(--surface-soft)] p-3.5">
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
                      class="btn btn-secondary px-3 py-1.5 text-xs"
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
            <button type="button" class="btn btn-primary" :disabled="saving || isReadOnly" @click="saveBranding">
              {{ t('subsite.workspace.brand.saveBtn') }}
            </button>
          </div>
        </div>
      </section>

      <!-- Independent SMTP -->
      <section v-show="siteTab === 'smtp'" class="pearl-account-surface p-6">
        <div class="max-w-2xl">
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

      <!-- Custom Domains -->
      <section v-show="siteTab === 'domains'" class="space-y-4">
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
            <button type="button" class="btn btn-secondary px-2 py-1 text-xs" @click="copyTarget">
              <Copy :size="13" />
              <span>{{ t('subsite.common.copy') }}</span>
            </button>
          </div>
          <div class="mt-4 flex flex-wrap gap-2">
            <label for="subsite-new-domain" class="sr-only">{{ t('subsite.workspace.domains.addPlaceholder') }}</label>
            <input
              id="subsite-new-domain"
              v-model="newDomainInput"
              type="text"
              class="input w-72"
              :placeholder="t('subsite.workspace.domains.addPlaceholder')"
              :disabled="isReadOnly"
              @keyup.enter="handleAddDomain"
            />
            <button
              type="button"
              class="btn btn-primary"
              :disabled="saving || isReadOnly || !newDomainInput.trim()"
              @click="handleAddDomain"
            >
              <Plus :size="15" />
              <span>{{ t('subsite.workspace.domains.addBtn') }}</span>
            </button>
          </div>
        </div>

        <div
          tabindex="0"
          role="region"
          :aria-label="t('subsite.workspace.tabs.domains')"
          class="pearl-account-surface overflow-x-auto"
        >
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
                  <div
                    v-if="domainDiagnostics[dom.id] || dom.cert_last_error"
                    data-testid="domain-diagnostic-strip"
                    class="mt-2 space-y-1 rounded-lg border border-[var(--border)] bg-[var(--surface-soft)] px-2.5 py-2 text-xs"
                  >
                    <div
                      v-if="domainDiagnostics[dom.id]"
                      class="flex flex-wrap items-start gap-1.5"
                      :class="
                        domainDiagnostics[dom.id].ok
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : 'text-amber-700 dark:text-amber-300'
                      "
                    >
                      <span class="rounded bg-black/5 px-1.5 py-0.5 font-mono text-[10px] uppercase dark:bg-white/10">
                        {{ domainDiagnostics[dom.id].kind }}
                      </span>
                      <span class="min-w-0 flex-1 break-words">{{ domainDiagnostics[dom.id].message }}</span>
                      <span class="shrink-0 font-mono text-[10px] opacity-75">
                        {{ t('subsite.workspace.domains.diagCheckLabel') }} {{ domainDiagnostics[dom.id].checkedAt }}
                      </span>
                    </div>
                    <div
                      v-if="dom.cert_last_error"
                      class="break-words text-red-600 dark:text-red-400"
                    >
                      <span class="font-medium">{{ t('subsite.workspace.domains.diagCertErrorLabel') }}:</span>
                      <span class="ml-1 font-mono text-[11px]">{{ dom.cert_last_error }}</span>
                    </div>
                  </div>
                </td>
                <td class="px-4 py-3 text-xs">{{ domainStatusLabel(dom.status) }}</td>
                <td class="px-4 py-3 text-xs">{{ certStatusLabel(dom.cert_status) }}</td>
                <td class="px-4 py-3 text-xs">{{ dom.is_primary ? t('subsite.workspace.domains.primaryBadge') : '—' }}</td>
                <td class="px-4 py-3">
                  <div class="flex flex-wrap justify-end gap-1.5">
                    <button
                      type="button"
                      :class="dom.dns_verified_at ? 'btn btn-secondary px-2.5 py-1 text-xs' : 'btn btn-primary px-2.5 py-1 text-xs'"
                      :disabled="busyDomainId === dom.id || isReadOnly"
                      @click="verifyDNS(dom)"
                    >
                      {{ t('subsite.workspace.domains.verifyDns') }}
                    </button>
                    <button
                      type="button"
                      class="btn btn-secondary px-2.5 py-1 text-xs"
                      :disabled="busyDomainId === dom.id"
                      @click="checkCNAME(dom)"
                    >
                      {{ t('subsite.workspace.domains.checkCname') }}
                    </button>
                    <button
                      type="button"
                      class="btn btn-secondary px-2.5 py-1 text-xs"
                      :disabled="busyDomainId === dom.id"
                      @click="checkHTTPS(dom)"
                    >
                      {{ t('subsite.workspace.domains.checkHttps') }}
                    </button>
                    <button
                      v-if="!dom.is_primary && dom.status === 'active'"
                      type="button"
                      class="btn btn-secondary px-2.5 py-1 text-xs"
                      :disabled="isReadOnly"
                      @click="setPrimary(dom)"
                    >
                      {{ t('subsite.workspace.domains.setPrimary') }}
                    </button>
                    <button
                      v-if="dom.status !== 'disabled' && dom.status !== 'revoked'"
                      type="button"
                      class="btn btn-secondary px-2.5 py-1 text-xs"
                      style="color: var(--danger);"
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
    </div>

    <ConfirmDialog
      :show="Boolean(pendingDeleteDomain)"
      :title="t('subsite.common.delete')"
      :message="pendingDeleteDomain ? t('subsite.workspace.domains.deleteConfirm', { domain: pendingDeleteDomain.domain }) : ''"
      :confirm-text="t('subsite.common.delete')"
      :cancel-text="t('subsite.common.cancel')"
      :danger="true"
      @confirm="confirmRemoveDomain"
      @cancel="pendingDeleteDomain = null"
    />
  </SubsiteWorkspaceLayout>
</template>

<script setup lang="ts">
import { computed, getCurrentInstance, onMounted, reactive, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { Check, Copy, ExternalLink, Image as ImageIcon, Mail, Monitor, Moon, Plus, Send, Sun, Trash2, Upload } from '@lucide/vue'
import SubsiteWorkspaceLayout from '@/components/subsite/SubsiteWorkspaceLayout.vue'
import ConfirmDialog from '@/components/common/ConfirmDialog.vue'
import Toggle from '@/components/common/Toggle.vue'
import { useSubsiteWorkspace } from '@/composables/useSubsiteWorkspace'
import subsiteAdminAPI from '@/api/subsiteAdmin'
import type { SubsiteDomain } from '@/api/admin/subsites'
import { useAppStore } from '@/stores/app'
import { useAuthStore } from '@/stores/auth'
import { pearlPalettes } from '@/ui/pearl/appearance'
import { useClipboard } from '@/composables/useClipboard'
import { extractApiErrorMessage } from '@/utils/apiError'
import {
  isValidSubsiteLogoURL,
  readFileAsDataURL,
  validateSubsiteLogoFile,
} from '@/utils/subsiteLogo'

const { t, locale } = useI18n()
const isZhLocale = computed(() => !locale?.value || String(locale.value).startsWith('zh'))
const appStore = useAppStore()
const authStore = useAuthStore()
const { copyToClipboard } = useClipboard()
const { overview, isReadOnly, loadOverview, domainStatusLabel, certStatusLabel } = useSubsiteWorkspace()

const appInstance = getCurrentInstance()
function resolveInitialSiteTab(): 'brand' | 'domains' | 'smtp' {
  const raw =
    (appInstance?.appContext.config.globalProperties.$route as { query?: Record<string, unknown> } | undefined)?.query?.tab ??
    (typeof window !== 'undefined' ? new URLSearchParams(window.location.search).get('tab') : null)
  if (raw === 'brand' || raw === 'domains' || raw === 'smtp') return raw
  return 'brand'
}
const saving = ref(false)
const siteTab = ref<'brand' | 'domains' | 'smtp'>(resolveInitialSiteTab())
const pendingDeleteDomain = ref<SubsiteDomain | null>(null)

function selectSiteTab(tab: 'brand' | 'domains' | 'smtp'): void {
  siteTab.value = tab
  const globalRouter = appInstance?.appContext.config.globalProperties.$router as
    | { replace?: (loc: { query: Record<string, string | undefined> }) => Promise<unknown> }
    | undefined
  const globalRoute = appInstance?.appContext.config.globalProperties.$route as
    | { query?: Record<string, unknown> }
    | undefined
  if (typeof globalRouter?.replace === 'function') {
    void globalRouter
      .replace({ query: { ...((globalRoute?.query as Record<string, string | undefined>) || {}), tab } })
      .catch(() => undefined)
  }
}
const newDomainInput = ref('')
const busyDomainId = ref<number | null>(null)
const logoFileInputRef = ref<HTMLInputElement | null>(null)
const loginMediaFileInput = ref<HTMLInputElement | null>(null)
const uploadingLoginMedia = ref(false)
const smtpSaving = ref(false)
const smtpTesting = ref(false)
const smtpTestEmail = ref('')
const formsInitialized = ref(false)
const brandBaseline = ref('')
const smtpBaseline = ref('')
const domainDiagnostics = reactive<
  Record<number, { kind: 'txt' | 'cname' | 'https'; ok: boolean; message: string; checkedAt: string }>
>({})

function recordDomainDiagnostic(domainId: number, kind: 'txt' | 'cname' | 'https', ok: boolean, message: string): void {
  const now = new Date()
  const hh = String(now.getHours()).padStart(2, '0')
  const mm = String(now.getMinutes()).padStart(2, '0')
  const ss = String(now.getSeconds()).padStart(2, '0')
  domainDiagnostics[domainId] = { kind, ok, message, checkedAt: `${hh}:${mm}:${ss}` }
}

const brandForm = reactive({
  site_name: '',
  site_subtitle: '',
  logo_url: '',
  contact_url: '',
  footer_text: '',
  home_theme: 'flagship' as 'flagship' | 'classic' | 'terminal' | 'editorial' | 'custom',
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

const resolvedLoginMediaType = computed<'image' | 'video'>(() => {
  if (brandForm.login_media_type === 'video') return 'video'
  if (brandForm.login_media_type === 'image') return 'image'
  const lower = (brandForm.login_media_url || '').toLowerCase().split('?')[0]
  if (lower.endsWith('.mp4') || lower.endsWith('.webm')) return 'video'
  return 'image'
})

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

const homeThemeOptions = computed(() => [
  {
    id: 'flagship' as const,
    title: t('subsite.workspace.brand.homeThemeCardFlagshipTitle'),
    desc: t('subsite.workspace.brand.homeThemeCardFlagshipDesc'),
    previewBg: 'bg-gradient-to-br from-sky-500/10 via-[var(--surface)] to-blue-500/10 text-[var(--text)]',
  },
  {
    id: 'classic' as const,
    title: t('subsite.workspace.brand.homeThemeCardClassicTitle'),
    desc: t('subsite.workspace.brand.homeThemeCardClassicDesc'),
    previewBg: 'bg-[var(--surface)] text-[var(--text)]',
  },
  {
    id: 'terminal' as const,
    title: t('subsite.workspace.brand.homeThemeCardTerminalTitle'),
    desc: t('subsite.workspace.brand.homeThemeCardTerminalDesc'),
    previewBg: 'bg-zinc-900 text-zinc-100',
  },
  {
    id: 'editorial' as const,
    title: t('subsite.workspace.brand.homeThemeCardEditorialTitle'),
    desc: t('subsite.workspace.brand.homeThemeCardEditorialDesc'),
    previewBg: 'bg-[#f4f1ea] text-[#1a1c19]',
  },
  {
    id: 'custom' as const,
    title: t('subsite.workspace.brand.homeThemeCardCustomTitle'),
    desc: t('subsite.workspace.brand.homeThemeCardCustomDesc'),
    previewBg: 'bg-[var(--surface-soft)] text-[var(--muted)]',
  },
])

const defaultModeOptions = computed(() => [
  { value: '' as const, label: t('subsite.workspace.brand.defaultThemeModeSystem'), icon: Monitor },
  { value: 'light' as const, label: t('subsite.workspace.brand.defaultThemeModeLight'), icon: Sun },
  { value: 'dark' as const, label: t('subsite.workspace.brand.defaultThemeModeDark'), icon: Moon },
])

const activePreviewSwatchAccent = computed(() => {
  const matched = pearlPalettes.find((p) => p.id === brandForm.default_theme_palette)
  return matched?.swatch || 'linear-gradient(135deg,#e8f3ff 0%,#0b66e4 100%)'
})

const primaryActiveDomainUrl = computed(() => {
  const list = overview.value?.domains || []
  const primary = list.find((d) => d.is_primary && d.status === 'active') || list.find((d) => d.status === 'active')
  return primary?.domain ? `https://${primary.domain}` : ''
})

const hasValidLogoPreview = computed(
  () => Boolean(brandForm.logo_url.trim()) && isValidSubsiteLogoURL(brandForm.logo_url),
)

function serializeBrandForm(): string {
  return JSON.stringify({
    site_name: brandForm.site_name,
    site_subtitle: brandForm.site_subtitle,
    logo_url: brandForm.logo_url,
    contact_url: brandForm.contact_url,
    footer_text: brandForm.footer_text,
    home_theme: brandForm.home_theme,
    home_custom_url: brandForm.home_custom_url,
    default_theme_palette: brandForm.default_theme_palette,
    default_theme_mode: brandForm.default_theme_mode,
    ticket_min_balance: Number(brandForm.ticket_min_balance ?? 0) || 0,
    model_plaza_description: brandForm.model_plaza_description,
    show_main_announcements: Boolean(brandForm.show_main_announcements),
    studio_enabled: Boolean(brandForm.studio_enabled),
    game_enabled: Boolean(brandForm.game_enabled),
    login_media_url: brandForm.login_media_url,
    login_media_type: brandForm.login_media_type,
    payment_mode: brandForm.payment_mode,
    external_purchase_url: brandForm.external_purchase_url,
  })
}

function serializeSmtpForm(): string {
  return JSON.stringify({
    enabled: Boolean(smtpForm.enabled),
    host: smtpForm.host,
    port: Number(smtpForm.port) || 465,
    username: smtpForm.username,
    password: smtpForm.password,
    clear_password: Boolean(smtpForm.clear_password),
    from_email: smtpForm.from_email,
    from_name: smtpForm.from_name,
    use_tls: Boolean(smtpForm.use_tls),
  })
}

const brandDirty = computed(() => formsInitialized.value && brandBaseline.value !== '' && serializeBrandForm() !== brandBaseline.value)
const smtpDirty = computed(() => formsInitialized.value && smtpBaseline.value !== '' && serializeSmtpForm() !== smtpBaseline.value)

function syncBrandOnly(): void {
  const data = overview.value
  if (!data) return
  brandForm.site_name = data.subsite.site_name || ''
  brandForm.site_subtitle = data.subsite.site_subtitle || ''
  brandForm.logo_url = data.subsite.logo_url || ''
  brandForm.contact_url = data.subsite.contact_url || ''
  brandForm.footer_text = data.subsite.footer_text || ''
  brandForm.home_theme =
    data.subsite.home_theme === 'classic' ||
    data.subsite.home_theme === 'terminal' ||
    data.subsite.home_theme === 'editorial' ||
    data.subsite.home_theme === 'custom'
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
  brandBaseline.value = serializeBrandForm()
}

function syncSmtpOnly(): void {
  const data = overview.value
  if (!data) return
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
  smtpBaseline.value = serializeSmtpForm()
}

function syncBrandForm(): void {
  if (!overview.value) return
  syncBrandOnly()
  syncSmtpOnly()
  formsInitialized.value = true
}

function patchBrandBaselineFields(patch: Partial<{ login_media_url: string; login_media_type: '' | 'image' | 'video' }>): void {
  if (!brandBaseline.value) return
  try {
    const parsed = JSON.parse(brandBaseline.value) as Record<string, unknown>
    Object.assign(parsed, patch)
    brandBaseline.value = JSON.stringify(parsed)
  } catch {
    // ignore malformed baseline
  }
}

watch(overview, (next) => {
  if (next && !formsInitialized.value) {
    syncBrandForm()
  }
})

async function loadAndSync(): Promise<void> {
  await loadOverview()
  if (!formsInitialized.value) {
    syncBrandForm()
  } else {
    if (!brandDirty.value) syncBrandOnly()
    if (!smtpDirty.value) syncSmtpOnly()
  }
}

function triggerLogoFilePicker(): void {
  logoFileInputRef.value?.click()
}

function clearLogo(): void {
  brandForm.logo_url = ''
  if (logoFileInputRef.value) {
    logoFileInputRef.value.value = ''
  }
}

async function handleLogoFileChange(event: Event): Promise<void> {
  const input = event.target as HTMLInputElement | null
  const file = input?.files?.[0]
  if (!file) return

  const check = validateSubsiteLogoFile(file)
  if (!check.ok) {
    if (check.reason === 'svg_forbidden') {
      appStore.showError(t('subsite.workspace.brand.logoSvgForbidden'))
    } else if (check.reason === 'too_large') {
      appStore.showError(t('subsite.workspace.brand.logoTooLarge'))
    } else {
      appStore.showError(t('subsite.workspace.brand.logoUnsupportedType'))
    }
    if (input) input.value = ''
    return
  }

  try {
    const dataUrl = await readFileAsDataURL(file)
    if (!isValidSubsiteLogoURL(dataUrl)) {
      appStore.showError(t('subsite.workspace.brand.logoUnsupportedType'))
      return
    }
    brandForm.logo_url = dataUrl
  } catch (err) {
    appStore.showError(extractApiErrorMessage(err, t('subsite.workspace.brand.logoReadFailed')))
  } finally {
    if (input) input.value = ''
  }
}

async function saveBranding(): Promise<void> {
  const trimmedLogo = brandForm.logo_url.trim()
  if (trimmedLogo && !isValidSubsiteLogoURL(trimmedLogo)) {
    appStore.showError(t('subsite.workspace.brand.logoInvalidUrl'))
    return
  }
  saving.value = true
  try {
    await subsiteAdminAPI.updateBrand({
      ...brandForm,
      logo_url: trimmedLogo,
      ticket_min_balance: Math.max(0, Math.round((Number(brandForm.ticket_min_balance) || 0) * 100) / 100),
    })
    appStore.showSuccess(t('subsite.workspace.brand.saveSuccess'))
    await loadOverview(false)
    syncBrandOnly()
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
    const nextUrl = updated.login_media_url || ''
    const nextType: '' | 'image' | 'video' =
      updated.login_media_type === 'image' || updated.login_media_type === 'video'
        ? updated.login_media_type
        : ''
    brandForm.login_media_url = nextUrl
    brandForm.login_media_type = nextType
    if (overview.value) {
      overview.value.subsite.login_media_url = nextUrl
      overview.value.subsite.login_media_type = nextType
    }
    patchBrandBaselineFields({ login_media_url: nextUrl, login_media_type: nextType })
    appStore.showSuccess(t('subsite.workspace.brand.loginMediaUploaded'))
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
    if (overview.value) {
      overview.value.subsite.login_media_url = ''
      overview.value.subsite.login_media_type = ''
    }
    patchBrandBaselineFields({ login_media_url: '', login_media_type: '' })
    appStore.showSuccess(t('subsite.workspace.brand.loginMediaDeleted'))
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
    await loadOverview(false)
    syncSmtpOnly()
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
    await loadOverview(false)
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
      const msg = t('subsite.workspace.domains.verifiedOk', { method: res.method || 'txt+cname' })
      recordDomainDiagnostic(dom.id, 'txt', true, msg)
      appStore.showSuccess(msg)
      await loadOverview(false)
    } else if (res.txt_verified === false || (res.txt_verified == null && Boolean(dom.verify_token))) {
      const msg = t('subsite.workspace.domains.verifiedMissingTxt', {
        host: res.txt_host || `_ohlao-verify.${dom.domain}`,
        value: res.txt_value || `ohlao-verify=${dom.verify_token || ''}`,
      })
      recordDomainDiagnostic(dom.id, 'txt', false, msg)
      appStore.showWarning(msg)
    } else if (res.txt_verified === true) {
      const msg = t('subsite.workspace.domains.verifiedRoutingPending', {
        target: res.cname_target || overview.value?.cname_target || 'CNAME',
        resolved: res.resolved_target || '-',
      })
      recordDomainDiagnostic(dom.id, 'txt', false, msg)
      appStore.showWarning(msg)
    } else {
      const msg = t('subsite.workspace.domains.verifiedPending', { target: overview.value?.cname_target || 'CNAME' })
      recordDomainDiagnostic(dom.id, 'txt', false, msg)
      appStore.showWarning(msg)
    }
  } catch (err) {
    const msg = extractApiErrorMessage(err, 'DNS verification failed')
    recordDomainDiagnostic(dom.id, 'txt', false, msg)
    appStore.showError(msg)
  } finally {
    busyDomainId.value = null
  }
}

async function checkCNAME(dom: SubsiteDomain): Promise<void> {
  busyDomainId.value = dom.id
  try {
    const res = await subsiteAdminAPI.checkDomainCNAME(dom.id)
    if (res.matched) {
      const msg = t('subsite.workspace.domains.cnameMatched', { method: res.match_method || 'cname', resolved: res.resolved_target || res.cname_target })
      recordDomainDiagnostic(dom.id, 'cname', true, msg)
      appStore.showSuccess(msg)
    } else {
      const msg = t('subsite.workspace.domains.cnameNotMatched', { target: res.cname_target || '-', resolved: res.resolved_target || res.detail || '-' })
      recordDomainDiagnostic(dom.id, 'cname', false, msg)
      appStore.showWarning(msg)
    }
  } catch (err) {
    const msg = extractApiErrorMessage(err, 'CNAME check failed')
    recordDomainDiagnostic(dom.id, 'cname', false, msg)
    appStore.showError(msg)
  } finally {
    busyDomainId.value = null
  }
}

async function checkHTTPS(dom: SubsiteDomain): Promise<void> {
  busyDomainId.value = dom.id
  try {
    const res = await subsiteAdminAPI.checkDomainHTTPS(dom.id)
    if (res.reachable) {
      const msg = t('subsite.workspace.domains.httpsReachable', { code: res.status_code ?? 200 })
      recordDomainDiagnostic(dom.id, 'https', true, msg)
      appStore.showSuccess(msg)
    } else {
      const msg = t('subsite.workspace.domains.httpsNotReady', { detail: res.detail || res.error_code || 'error' })
      recordDomainDiagnostic(dom.id, 'https', false, msg)
      appStore.showWarning(msg)
    }
    await loadOverview(false)
  } catch (err) {
    const msg = extractApiErrorMessage(err, 'HTTPS probe failed')
    recordDomainDiagnostic(dom.id, 'https', false, msg)
    appStore.showError(msg)
  } finally {
    busyDomainId.value = null
  }
}

async function setPrimary(dom: SubsiteDomain): Promise<void> {
  try {
    await subsiteAdminAPI.setPrimaryDomain(dom.id)
    appStore.showSuccess(t('subsite.workspace.domains.setPrimarySuccess'))
    await loadOverview(false)
  } catch (err) {
    appStore.showError(extractApiErrorMessage(err, 'Failed to set primary domain'))
  }
}

function removeDomain(dom: SubsiteDomain): void {
  pendingDeleteDomain.value = dom
}

async function confirmRemoveDomain(): Promise<void> {
  const dom = pendingDeleteDomain.value
  if (!dom) return
  pendingDeleteDomain.value = null
  try {
    await subsiteAdminAPI.deleteDomain(dom.id)
    delete domainDiagnostics[dom.id]
    appStore.showSuccess(t('subsite.workspace.domains.deletedSuccess'))
    await loadOverview(false)
  } catch (err) {
    appStore.showError(extractApiErrorMessage(err, 'Failed to delete domain'))
  }
}

onMounted(() => {
  void loadAndSync()
})
</script>
