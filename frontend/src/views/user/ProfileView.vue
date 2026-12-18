<template>
  <AppLayout>
    <PearlAccountPage :title="t('nav.profile')" data-testid="profile-shell">
      <ProfileInfoCard
        :user="user"
        :linuxdo-enabled="linuxdoOAuthEnabled"
        :dingtalk-enabled="dingtalkOAuthEnabled"
        :oidc-enabled="oidcOAuthEnabled"
        :oidc-provider-name="oidcOAuthProviderName"
        :wechat-enabled="wechatOAuthEnabled"
        :wechat-open-enabled="wechatOAuthOpenEnabled"
        :wechat-mp-enabled="wechatOAuthMPEnabled"
      >
        <template #support>
          <div v-if="contactInfo" class="pearl-profile-support">
            <Icon name="chat" size="md" />
            <div><h3>{{ t('common.contactSupport') }}</h3><p>{{ contactInfo }}</p></div>
          </div>
        </template>
        <template #settings>
          <nav
            class="pearl-profile-quicknav"
            role="tablist"
            :aria-label="isZh ? '安全与权益导航' : 'Profile sections'"
          >
            <button
              v-for="tab in profileTabs"
              :id="`profile-tab-${tab.key}`"
              :key="tab.key"
              type="button"
              role="tab"
              :aria-selected="activeSection === tab.key"
              :aria-controls="`profile-${tab.key}`"
              :tabindex="activeSection === tab.key ? 0 : -1"
              @click="selectSection(tab.key)"
              @keydown="handleProfileTabKeydown($event, tab.key)"
            >
              {{ tab.label }}
            </button>
          </nav>
          <div class="pearl-profile-cards">
            <section v-show="activeSection === 'password'" id="profile-password" role="tabpanel" aria-labelledby="profile-tab-password" class="pearl-profile-security-card">
              <ProfilePasswordForm />
            </section>
            <section
              v-show="activeSection === 'bindings'"
              id="profile-bindings"
              role="tabpanel"
              aria-labelledby="profile-tab-bindings"
              data-testid="profile-auth-bindings-panel"
              class="pearl-profile-security-card pearl-profile-bindings-card"
            >
              <ProfileIdentityBindingsSection
                :user="user"
                :linuxdo-enabled="linuxdoOAuthEnabled"
                :dingtalk-enabled="dingtalkOAuthEnabled"
                :oidc-enabled="oidcOAuthEnabled"
                :oidc-provider-name="oidcOAuthProviderName"
                :wechat-enabled="wechatOAuthEnabled"
                :wechat-open-enabled="wechatOAuthOpenEnabled"
                :wechat-mp-enabled="wechatOAuthMPEnabled"
                embedded
                compact
              />
            </section>
            <section v-show="activeSection === 'totp'" id="profile-totp" role="tabpanel" aria-labelledby="profile-tab-totp" class="pearl-profile-security-card pearl-profile-totp">
              <ProfileTotpCard />
            </section>
            <section v-show="activeSection === 'passkey'" id="profile-passkey" role="tabpanel" aria-labelledby="profile-tab-passkey" class="pearl-profile-security-card pearl-profile-passkey">
              <ProfilePasskeyCard :enabled="passkeyEnabled" />
            </section>
            <section v-show="activeSection === 'personal-keys'" id="profile-personal-keys" role="tabpanel" aria-labelledby="profile-tab-personal-keys" class="pearl-profile-security-card">
              <ProfilePersonalKeysCard />
            </section>
            <section
              v-if="user && balanceLowNotifyEnabled"
              v-show="activeSection === 'notify'"
              id="profile-notify"
              role="tabpanel"
              aria-labelledby="profile-tab-notify"
              class="pearl-profile-security-card pearl-profile-notify"
            >
              <ProfileBalanceNotifyCard
                :enabled="user.balance_notify_enabled ?? true"
                :threshold="user.balance_notify_threshold"
                :extra-emails="user.balance_notify_extra_emails ?? []"
                :system-default-threshold="systemDefaultThreshold"
                :user-email="user.email"
              />
            </section>
          </div>
        </template>
      </ProfileInfoCard>
    </PearlAccountPage>
  </AppLayout>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { Icon } from '@/components/icons'
import AppLayout from '@/components/layout/AppLayout.vue'
import PearlAccountPage from '@/ui/pearl/components/account/PearlAccountPage.vue'
import ProfileBalanceNotifyCard from '@/components/user/profile/ProfileBalanceNotifyCard.vue'
import ProfileIdentityBindingsSection from '@/components/user/profile/ProfileIdentityBindingsSection.vue'
import ProfileInfoCard from '@/components/user/profile/ProfileInfoCard.vue'
import ProfilePasswordForm from '@/components/user/profile/ProfilePasswordForm.vue'
import ProfileTotpCard from '@/components/user/profile/ProfileTotpCard.vue'
import ProfilePasskeyCard from '@/components/user/profile/ProfilePasskeyCard.vue'
import ProfilePersonalKeysCard from '@/components/user/profile/ProfilePersonalKeysCard.vue'
import { isWeChatWebOAuthEnabled } from '@/api/auth'
import { useAppStore } from '@/stores/app'
import { useAuthStore } from '@/stores/auth'

type ProfileSectionKey = 'password' | 'bindings' | 'totp' | 'passkey' | 'personal-keys' | 'notify'

const { t, locale } = useI18n()
const isZh = computed(() => !locale?.value || String(locale.value).startsWith('zh'))
const appStore = useAppStore()
const authStore = useAuthStore()
const user = computed(() => authStore.user)

const contactInfo = ref('')
const balanceLowNotifyEnabled = ref(false)
const systemDefaultThreshold = ref(0)
const linuxdoOAuthEnabled = ref(false)
const dingtalkOAuthEnabled = ref(false)
const wechatOAuthEnabled = ref(false)
const wechatOAuthOpenEnabled = ref<boolean | undefined>(undefined)
const wechatOAuthMPEnabled = ref<boolean | undefined>(undefined)
const oidcOAuthEnabled = ref(false)
const oidcOAuthProviderName = ref('OIDC')
const passkeyEnabled = ref(false)

const profileTabs = computed<Array<{ key: ProfileSectionKey; label: string }>>(() => {
  const tabs: Array<{ key: ProfileSectionKey; label: string }> = [
    { key: 'password', label: isZh.value ? '登录密码' : 'Password' },
    { key: 'bindings', label: isZh.value ? '登录方式' : 'Sign-in methods' },
    { key: 'totp', label: isZh.value ? '两步验证 (TOTP)' : '2FA (TOTP)' },
    { key: 'passkey', label: isZh.value ? '通行密钥' : 'Passkey' },
    { key: 'personal-keys', label: isZh.value ? '个人接口密钥' : 'Personal Keys' },
  ]
  if (user.value && balanceLowNotifyEnabled.value) {
    tabs.push({ key: 'notify', label: isZh.value ? '余额预警' : 'Balance Alert' })
  }
  return tabs
})

function resolveHashSection(): ProfileSectionKey {
  if (typeof window === 'undefined') return 'password'
  const hash = window.location.hash.replace(/^#profile-/, '') as ProfileSectionKey
  const valid: ProfileSectionKey[] = ['password', 'bindings', 'totp', 'passkey', 'personal-keys', 'notify']
  return valid.includes(hash) ? hash : 'password'
}

const activeSection = ref<ProfileSectionKey>(resolveHashSection())

function selectSection(key: ProfileSectionKey) {
  activeSection.value = key
  if (typeof window !== 'undefined' && window.history?.replaceState) {
    window.history.replaceState(window.history.state, '', `#profile-${key}`)
  }
}

function handleProfileTabKeydown(event: KeyboardEvent, current: ProfileSectionKey) {
  const list = profileTabs.value
  const idx = list.findIndex((item) => item.key === current)
  if (idx < 0) return
  let nextIdx = idx
  if (event.key === 'ArrowRight' || event.key === 'ArrowDown') {
    nextIdx = (idx + 1) % list.length
  } else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') {
    nextIdx = (idx - 1 + list.length) % list.length
  } else if (event.key === 'Home') {
    nextIdx = 0
  } else if (event.key === 'End') {
    nextIdx = list.length - 1
  } else {
    return
  }
  event.preventDefault()
  const target = list[nextIdx]
  if (!target) return
  selectSection(target.key)
  window.requestAnimationFrame(() => {
    document.getElementById(`profile-tab-${target.key}`)?.focus()
  })
}

onMounted(async () => {
  const profileRefresh = authStore.refreshUser().catch((error) => {
    console.error('Failed to refresh profile:', error)
  })

  const settingsLoad = appStore.fetchPublicSettings()
    .then((settings) => {
      if (!settings) {
        return
      }
      contactInfo.value = settings.contact_info || ''
      balanceLowNotifyEnabled.value = settings.balance_low_notify_enabled ?? false
      systemDefaultThreshold.value = settings.balance_low_notify_threshold ?? 0
      linuxdoOAuthEnabled.value = settings.linuxdo_oauth_enabled ?? false
      dingtalkOAuthEnabled.value = settings.dingtalk_oauth_enabled ?? false
      wechatOAuthEnabled.value = isWeChatWebOAuthEnabled(settings)
      wechatOAuthOpenEnabled.value = typeof settings.wechat_oauth_open_enabled === 'boolean'
        ? settings.wechat_oauth_open_enabled
        : undefined
      wechatOAuthMPEnabled.value = typeof settings.wechat_oauth_mp_enabled === 'boolean'
        ? settings.wechat_oauth_mp_enabled
        : undefined
      oidcOAuthEnabled.value = settings.oidc_oauth_enabled ?? false
      oidcOAuthProviderName.value = settings.oidc_oauth_provider_name || 'OIDC'
      passkeyEnabled.value = settings.passkey_enabled === true
    })
    .catch((error) => {
      console.error('Failed to load settings:', error)
    })

  await Promise.all([profileRefresh, settingsLoad])
})
</script>

<style scoped>
.pearl-profile-quicknav { flex-wrap: wrap; }
.pearl-profile-quicknav button { flex: 1 0 auto; }
.pearl-profile-bindings-card :deep(.space-y-4 > .space-y-4 > :nth-child(2)) { grid-column: 1 / -1; }
@container pearl-profile-security (max-width: 640px) {
  .pearl-profile-bindings-card :deep(.space-y-4 > .space-y-4) { grid-template-columns: minmax(0, 1fr); }
}
</style>
