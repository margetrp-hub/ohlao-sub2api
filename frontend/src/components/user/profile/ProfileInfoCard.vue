<template>
  <div class="pearl-profile-composition">
    <PearlMembershipSummary :user-id="user?.id">
      <template #identity>
        <div class="pearl-member-identity">
          <div class="pearl-profile-avatar"><img v-if="avatarUrl" :src="avatarUrl" :alt="displayName" /><span v-else>{{ avatarInitial }}</span></div>
          <div><div class="pearl-profile-name"><h2>{{ displayName }}</h2><span>{{ user?.role === 'admin' ? t('profile.administrator') : t('profile.user') }}</span><span :data-active="user?.status === 'active'">{{ user?.status === 'active' ? t('common.active') : t('common.disabled') }}</span></div><p v-if="primaryEmailDisplay">{{ primaryEmailDisplay }}</p></div>
        </div>
      </template>
      <template #account-facts>
        <div data-testid="profile-overview-metric-balance"><span>{{ t('profile.accountBalance') }}</span><strong>{{ formatCurrency(user?.balance || 0) }}</strong></div>
        <div data-testid="profile-overview-metric-concurrency"><span>{{ t('profile.concurrencyLimit') }}</span><strong>{{ user?.concurrency || 0 }}</strong></div>
        <div data-testid="profile-overview-metric-member-since"><span>{{ t('profile.memberSince') }}</span><strong>{{ memberSinceLabel }}</strong></div>
      </template>
    </PearlMembershipSummary>
    <div class="pearl-profile-layout">
      <aside class="pearl-profile-main-identity">
    <div class="space-y-6">
      <div data-testid="profile-main-column" class="space-y-6">
        <section
          data-testid="profile-basics-panel"
          class="card border border-gray-100 bg-white/90 p-6 dark:border-dark-700 dark:bg-dark-900/50"
        >
          <div class="mb-5 flex items-start justify-between gap-4">
            <div>
              <h3 class="text-lg font-semibold text-gray-900 dark:text-white">
                {{ t('profile.basicsTitle') }}
              </h3>
              <p class="mt-1 text-sm text-gray-500 dark:text-gray-400">
                {{ t('profile.basicsDescription') }}
              </p>
            </div>
          </div>

          <div class="grid gap-6 sm:grid-cols-1 md:grid-cols-2">
            <div class="rounded-3xl border border-gray-100 bg-gray-50/80 p-5 dark:border-dark-700 dark:bg-dark-900/30">
              <ProfileAvatarCard
                :user="user"
                embedded
              />
            </div>

            <div class="rounded-3xl border border-gray-100 bg-gray-50/80 p-5 dark:border-dark-700 dark:bg-dark-900/30">
              <ProfileEditForm
                :initial-username="user?.username || ''"
                embedded
              />
            </div>
          </div>
        </section>

        <section
          v-if="!$slots.settings"
          data-testid="profile-auth-bindings-panel"
          class="card border border-gray-100 bg-white/90 p-6 dark:border-dark-700 dark:bg-dark-900/50"
        >
          <ProfileIdentityBindingsSection
            :user="user"
            :linuxdo-enabled="linuxdoEnabled"
            :dingtalk-enabled="dingtalkEnabled"
            :oidc-enabled="oidcEnabled"
            :oidc-provider-name="oidcProviderName"
            :wechat-enabled="wechatEnabled"
            :wechat-open-enabled="wechatOpenEnabled"
            :wechat-mp-enabled="wechatMpEnabled"
            embedded
            compact
          />
        </section>
      </div>

      <div data-testid="profile-side-column" class="space-y-6">
        <section
          v-if="sourceHints.length"
          class="card border border-gray-100 bg-white/90 p-5 dark:border-dark-700 dark:bg-dark-900/50"
        >
          <h3 class="text-sm font-semibold text-gray-900 dark:text-white">
            {{ t('profile.linkedProfileSources') }}
          </h3>
          <p class="mt-1 text-xs text-gray-500 dark:text-gray-400">
            {{ t('profile.linkedProfileSourcesDescription') }}
          </p>
          <div class="mt-3 grid gap-2">
            <div
              v-for="hint in sourceHints"
              :key="hint.key"
              class="flex items-start gap-2.5 rounded-xl border border-[var(--border)] bg-[var(--surface-soft)] px-3.5 py-2.5 text-xs text-[var(--muted)]"
            >
              <Icon name="link" size="sm" class="mt-0.5 text-[var(--muted)]" />
              <span>{{ hint.text }}</span>
            </div>
          </div>
        </section>
      </div>
    </div>
        <slot name="support" />
      </aside>
      <div v-if="$slots.settings" class="pearl-profile-settings">
        <slot name="settings" />
        <section
          data-testid="profile-auth-bindings-panel"
          class="pearl-profile-bindings-card card border border-gray-100 bg-white/90 p-6 dark:border-dark-700 dark:bg-dark-900/50"
        >
          <ProfileIdentityBindingsSection
            :user="user"
            :linuxdo-enabled="linuxdoEnabled"
            :dingtalk-enabled="dingtalkEnabled"
            :oidc-enabled="oidcEnabled"
            :oidc-provider-name="oidcProviderName"
            :wechat-enabled="wechatEnabled"
            :wechat-open-enabled="wechatOpenEnabled"
            :wechat-mp-enabled="wechatMpEnabled"
            embedded
            compact
          />
        </section>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import Icon from '@/components/icons/Icon.vue'
import PearlMembershipSummary from '@/ui/pearl/components/account/PearlMembershipSummary.vue'
import ProfileAvatarCard from '@/components/user/profile/ProfileAvatarCard.vue'
import ProfileEditForm from '@/components/user/profile/ProfileEditForm.vue'
import ProfileIdentityBindingsSection from '@/components/user/profile/ProfileIdentityBindingsSection.vue'
import type { User, UserAuthBindingStatus, UserAuthProvider, UserProfileSourceContext } from '@/types'

const props = withDefaults(defineProps<{
  user: User | null
  linuxdoEnabled?: boolean
  dingtalkEnabled?: boolean
  oidcEnabled?: boolean
  oidcProviderName?: string
  wechatEnabled?: boolean
  wechatOpenEnabled?: boolean
  wechatMpEnabled?: boolean
}>(), {
  linuxdoEnabled: false,
  dingtalkEnabled: false,
  oidcEnabled: false,
  oidcProviderName: 'OIDC',
  wechatEnabled: false,
  wechatOpenEnabled: undefined,
  wechatMpEnabled: undefined,
})

const { t } = useI18n()

function normalizeBindingStatus(binding: boolean | UserAuthBindingStatus | undefined): boolean | null {
  if (typeof binding === 'boolean') {
    return binding
  }
  if (!binding) {
    return null
  }
  if (typeof binding.bound === 'boolean') {
    return binding.bound
  }
  return Boolean(binding.provider_subject || binding.issuer || binding.provider_key)
}

function isEmailBound(user: User | null | undefined): boolean {
  if (typeof user?.email_bound === 'boolean') {
    return user.email_bound
  }

  const nested = user?.auth_bindings?.email ?? user?.identity_bindings?.email
  const normalized = normalizeBindingStatus(nested)
  return normalized ?? false
}

const avatarUrl = computed(() => props.user?.avatar_url?.trim() || '')
const displayName = computed(() => props.user?.username?.trim() || props.user?.email?.trim() || t('profile.user'))
const primaryEmailDisplay = computed(() => {
  const email = props.user?.email?.trim() || ''
  if (!email) {
    return ''
  }
  if (email.endsWith('.invalid') && !isEmailBound(props.user)) {
    return ''
  }
  return email
})
const avatarInitial = computed(() => displayName.value.charAt(0).toUpperCase() || 'U')
const memberSinceLabel = computed(() => {
  const raw = props.user?.created_at?.trim()
  if (!raw) {
    return '-'
  }

  const date = new Date(raw)
  if (Number.isNaN(date.getTime())) {
    return '-'
  }

  return new Intl.DateTimeFormat(undefined, {
    year: 'numeric',
    month: 'short',
  }).format(date)
})

const providerLabels = computed<Record<UserAuthProvider, string>>(() => ({
  email: t('profile.authBindings.providers.email'),
  linuxdo: t('profile.authBindings.providers.linuxdo'),
  dingtalk: t('profile.authBindings.providers.dingtalk'),
  oidc: t('profile.authBindings.providers.oidc', { providerName: props.oidcProviderName }),
  wechat: t('profile.authBindings.providers.wechat'),
  github: 'GitHub',
  google: 'Google'
}))

function formatCurrency(value: number): string {
  return `$${value.toFixed(2)}`
}

function normalizeProvider(value: string): UserAuthProvider | null {
  const normalized = value.trim().toLowerCase()
  if (
    normalized === 'email' ||
    normalized === 'linuxdo' ||
    normalized === 'dingtalk' ||
    normalized === 'wechat' ||
    normalized === 'github' ||
    normalized === 'google'
  ) {
    return normalized
  }
  if (normalized === 'oidc' || normalized.startsWith('oidc:') || normalized.startsWith('oidc/')) {
    return 'oidc'
  }
  return null
}

function readObjectString(source: Record<string, unknown>, ...keys: string[]): string {
  for (const key of keys) {
    const value = source[key]
    if (typeof value === 'string' && value.trim()) {
      return value.trim()
    }
  }
  return ''
}

function resolveThirdPartySource(
  rawSource: string | UserProfileSourceContext | null | undefined
): { provider: UserAuthProvider; label: string } | null {
  if (!rawSource) {
    return null
  }

  if (typeof rawSource === 'string') {
    const provider = normalizeProvider(rawSource)
    if (!provider || provider === 'email') {
      return null
    }
    return {
      provider,
      label: providerLabels.value[provider]
    }
  }

  const sourceRecord = rawSource as Record<string, unknown>
  const provider = normalizeProvider(
    readObjectString(sourceRecord, 'provider', 'source', 'provider_type', 'auth_provider')
  )
  if (!provider || provider === 'email') {
    return null
  }

  const explicitLabel = readObjectString(
    sourceRecord,
    'provider_label',
    'label',
    'provider_name',
    'providerName'
  )

  return {
    provider,
    label: explicitLabel || providerLabels.value[provider]
  }
}

const sourceHints = computed(() => {
  const currentUser = props.user
  if (!currentUser) {
    return []
  }

  const hints: Array<{ key: string; text: string }> = []
  const avatarSource = resolveThirdPartySource(
    currentUser.profile_sources?.avatar ?? currentUser.avatar_source
  )
  const usernameSource = resolveThirdPartySource(
    currentUser.profile_sources?.username ??
      currentUser.profile_sources?.display_name ??
      currentUser.profile_sources?.nickname ??
      currentUser.display_name_source ??
      currentUser.username_source ??
      currentUser.nickname_source
  )

  if (avatarSource) {
    hints.push({
      key: 'avatar',
      text: t('profile.authBindings.source.avatar', { providerName: avatarSource.label })
    })
  }

  if (usernameSource) {
    hints.push({
      key: 'username',
      text: t('profile.authBindings.source.username', { providerName: usernameSource.label })
    })
  }

  return hints
})
</script>


<style scoped>
.pearl-profile-composition{display:grid;gap:22px;min-width:0}
.pearl-member-identity{display:flex;align-items:center;gap:16px;min-width:0}.pearl-member-identity>div:last-child{min-width:0}.pearl-profile-avatar{display:grid;place-items:center;flex:none;width:54px;height:54px;border-radius:18px;background:var(--wallet-button-bg);color:var(--wallet-button-text);font-size:24px;font-weight:500;overflow:hidden}.pearl-profile-avatar img{width:100%;height:100%;object-fit:cover}
.pearl-profile-name{display:flex;flex-wrap:wrap;align-items:center;gap:8px}.pearl-profile-name h2{font-size:1.12rem;font-weight:550;overflow-wrap:anywhere;color:var(--wallet-text);margin:0}.pearl-profile-name>span{font-size:.7rem;color:var(--wallet-muted)}.pearl-profile-name [data-active=true]::before{content:'';display:inline-block;width:5px;height:5px;background:var(--success,#82bfa5);border-radius:50%;margin-right:5px}.pearl-member-identity p{font-size:.78rem;color:var(--wallet-muted);overflow-wrap:anywhere;margin:6px 0 0}.pearl-profile-sources{display:flex;flex-wrap:wrap;gap:7px;margin-top:6px;font-size:.7rem;color:var(--wallet-muted)}.pearl-profile-sources>span{display:flex;align-items:center;gap:4px}
[data-testid^=profile-overview-metric-]{min-width:0}[data-testid^=profile-overview-metric-]>span{display:block;font-size:.72rem;color:var(--wallet-muted);margin-bottom:10px}[data-testid^=profile-overview-metric-]>strong{font-size:.95rem;font-weight:500;color:var(--wallet-text);font-variant-numeric:tabular-nums;overflow-wrap:anywhere}
@media(max-width:600px){.pearl-profile-avatar{width:46px;height:46px;border-radius:15px}.pearl-member-identity{gap:12px}[data-testid^=profile-overview-metric-]>strong{font-size:.8rem}}
</style>
