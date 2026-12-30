/**
 * /profile — 1:1 mirror of Vue ProfileView.vue (account summary + 6 tabbed security/setting panels).
 */
import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Bell, Key, KeyRound, Lock, Mail, MessageSquare, ShieldCheck, Trash2 } from 'lucide-react'
import { UiBadge, UiDialog, useToast } from '@ai-design-system/react/primitives'
import { PearlWorkspaceShell } from '@/app/PearlWorkspaceShell'
import { useLocale } from '@/app/useLocale'
import { PearlAccountPage } from '@/components/PearlAccountPage'
import { PearlMembershipSummary } from '@/components/PearlMembershipSummary'
import { profileDomain, type TotpSetupResponse } from '@/api/domains/profile'
import type { UserAuthProvider } from '@/api/contracts/auth'
import { useAppStore } from '@/stores/app'
import { useAuthStore } from '@/stores/auth'
import { formatDateTime, formatUsd } from '@/lib/format'

type ProfileTab = 'password' | 'bindings' | 'totp' | 'passkey' | 'personal-keys' | 'notify'

function ProfileContent() {
  const { locale, t } = useLocale()
  const isZh = locale === 'zh'
  const toast = useToast()
  const queryClient = useQueryClient()
  const user = useAuthStore((s) => s.user)
  const refreshUser = useAuthStore((s) => s.refreshUser)
  const publicSettings = useAppStore((s) => s.publicSettings)
  const contactInfo = useAppStore((s) => s.contactInfo)

  const [tab, setTab] = useState<ProfileTab>(() => {
    if (typeof window === 'undefined') return 'password'
    const h = window.location.hash.replace(/^#profile-/, '') as ProfileTab
    return ['password', 'bindings', 'totp', 'passkey', 'personal-keys', 'notify'].includes(h)
      ? h
      : 'password'
  })

  // Profile username edit
  const [username, setUsername] = useState(user?.username || '')
  const [savingName, setSavingName] = useState(false)

  // Password form
  const [oldPwd, setOldPwd] = useState('')
  const [newPwd, setNewPwd] = useState('')
  const [confirmPwd, setConfirmPwd] = useState('')
  const [savingPwd, setSavingPwd] = useState(false)

  // Email binding
  const [bindEmail, setBindEmail] = useState('')
  const [bindCode, setBindCode] = useState('')
  const [bindPwd, setBindPwd] = useState('')
  const [bindingBusy, setBindingBusy] = useState(false)

  // TOTP
  const [totpVerifyInput, setTotpVerifyInput] = useState('')
  const [totpSetup, setTotpSetup] = useState<TotpSetupResponse | null>(null)
  const [totpCode, setTotpCode] = useState('')
  const [totpBusy, setTotpBusy] = useState(false)

  // Passkey
  const [pkName, setPkName] = useState('')
  const [pkPwd, setPkPwd] = useState('')
  const [pkBusy, setPkBusy] = useState(false)

  // Personal keys
  const [newPKeyOpen, setNewPKeyOpen] = useState(false)
  const [pKeyName, setPKeyName] = useState('')
  const [pKeyPwd, setPKeyPwd] = useState('')
  const [pKeyScopes, setPKeyScopes] = useState<string[]>([])
  const [createdPlainKey, setCreatedPlainKey] = useState('')

  // Balance notify
  const [notifyEnabled, setNotifyEnabled] = useState(Boolean(user?.balance_notify_enabled ?? true))
  const [notifyThreshold, setNotifyThreshold] = useState(
    user?.balance_notify_threshold != null ? String(user.balance_notify_threshold) : '',
  )
  const [extraEmail, setExtraEmail] = useState('')
  const [extraEmailCode, setExtraEmailCode] = useState('')

  useEffect(() => {
    void refreshUser().catch(() => null)
  }, [refreshUser])

  useEffect(() => {
    if (user?.username !== undefined) setUsername(user.username || '')
    setNotifyEnabled(Boolean(user?.balance_notify_enabled ?? true))
    if (user?.balance_notify_threshold != null) {
      setNotifyThreshold(String(user.balance_notify_threshold))
    }
  }, [user?.username, user?.balance_notify_enabled, user?.balance_notify_threshold])

  const totpStatusQuery = useQuery({
    queryKey: ['profile-totp-status'],
    enabled: tab === 'totp',
    queryFn: ({ signal }) => profileDomain.getTotpStatus(signal),
  })
  const totpMethodQuery = useQuery({
    queryKey: ['profile-totp-method'],
    enabled: tab === 'totp',
    queryFn: ({ signal }) => profileDomain.getTotpVerificationMethod(signal),
  })
  const passkeysQuery = useQuery({
    queryKey: ['profile-passkeys'],
    enabled: tab === 'passkey',
    queryFn: ({ signal }) => profileDomain.listPasskeys(signal),
  })
  const personalKeysQuery = useQuery({
    queryKey: ['profile-personal-keys'],
    enabled: tab === 'personal-keys',
    queryFn: ({ signal }) => profileDomain.listPersonalKeys(signal),
  })

  const notifyFeatureEnabled = Boolean(publicSettings?.balance_low_notify_enabled)
  const passkeyFeatureEnabled = publicSettings?.passkey_enabled === true

  const tabs = useMemo<Array<{ key: ProfileTab; label: string }>>(() => {
    const list: Array<{ key: ProfileTab; label: string }> = [
      { key: 'password', label: isZh ? '登录密码' : 'Password' },
      { key: 'bindings', label: isZh ? '登录方式' : 'Sign-in methods' },
      { key: 'totp', label: isZh ? '两步验证 (TOTP)' : '2FA (TOTP)' },
      { key: 'passkey', label: isZh ? '通行密钥' : 'Passkey' },
      { key: 'personal-keys', label: isZh ? '个人接口密钥' : 'Personal Keys' },
    ]
    if (notifyFeatureEnabled) {
      list.push({ key: 'notify', label: isZh ? '余额预警' : 'Balance Alert' })
    }
    return list
  }, [isZh, notifyFeatureEnabled])

  function selectTab(next: ProfileTab) {
    setTab(next)
    if (typeof window !== 'undefined' && window.history?.replaceState) {
      window.history.replaceState(window.history.state, '', `#profile-${next}`)
    }
  }

  async function saveUsername(e: FormEvent) {
    e.preventDefault()
    if (savingName) return
    setSavingName(true)
    try {
      await profileDomain.updateProfile({ username: username.trim() })
      await refreshUser()
      toast.notify({ title: isZh ? '资料已更新' : 'Profile updated', tone: 'success' })
    } catch {
      toast.notify({ title: isZh ? '更新失败' : 'Update failed', tone: 'danger' })
    } finally {
      setSavingName(false)
    }
  }

  async function handleChangePassword(e: FormEvent) {
    e.preventDefault()
    if (newPwd !== confirmPwd) {
      toast.notify({ title: isZh ? '两次输入的新密码不一致' : 'Passwords do not match', tone: 'warning' })
      return
    }
    setSavingPwd(true)
    try {
      await profileDomain.changePassword(oldPwd, newPwd)
      setOldPwd('')
      setNewPwd('')
      setConfirmPwd('')
      toast.notify({ title: isZh ? '密码已修改' : 'Password changed', tone: 'success' })
    } catch (err) {
      toast.notify({
        title: err && typeof err === 'object' && 'message' in err ? String((err as { message: unknown }).message) : 'Failed',
        tone: 'danger',
      })
    } finally {
      setSavingPwd(false)
    }
  }

  async function handleBindEmail(e: FormEvent) {
    e.preventDefault()
    setBindingBusy(true)
    try {
      await profileDomain.bindEmailIdentity({
        email: bindEmail.trim(),
        verify_code: bindCode.trim(),
        password: bindPwd,
      })
      await refreshUser()
      setBindEmail('')
      setBindCode('')
      setBindPwd('')
      toast.notify({ title: isZh ? '邮箱绑定成功' : 'Email bound', tone: 'success' })
    } catch (err) {
      toast.notify({
        title: err && typeof err === 'object' && 'message' in err ? String((err as { message: unknown }).message) : 'Bind failed',
        tone: 'danger',
      })
    } finally {
      setBindingBusy(false)
    }
  }

  async function handleUnbind(provider: Exclude<UserAuthProvider, 'email'>) {
    setBindingBusy(true)
    try {
      await profileDomain.unbindAuthIdentity(provider)
      await refreshUser()
      toast.notify({ title: isZh ? '已解绑' : 'Unbound', tone: 'success' })
    } catch (err) {
      toast.notify({
        title: err && typeof err === 'object' && 'message' in err ? String((err as { message: unknown }).message) : 'Failed',
        tone: 'danger',
      })
    } finally {
      setBindingBusy(false)
    }
  }

  async function handleStartTotp() {
    setTotpBusy(true)
    try {
      const method = totpMethodQuery.data?.method || 'password'
      const res = await profileDomain.initiateTotpSetup(
        method === 'email' ? { email_code: totpVerifyInput } : { password: totpVerifyInput },
      )
      setTotpSetup(res)
    } catch (err) {
      toast.notify({
        title: err && typeof err === 'object' && 'message' in err ? String((err as { message: unknown }).message) : 'TOTP setup failed',
        tone: 'danger',
      })
    } finally {
      setTotpBusy(false)
    }
  }

  async function handleEnableTotp(e: FormEvent) {
    e.preventDefault()
    if (!totpSetup) return
    setTotpBusy(true)
    try {
      await profileDomain.enableTotp({ totp_code: totpCode.trim(), setup_token: totpSetup.setup_token })
      setTotpSetup(null)
      setTotpCode('')
      setTotpVerifyInput('')
      await totpStatusQuery.refetch()
      toast.notify({ title: isZh ? '已启用两步验证' : '2FA enabled', tone: 'success' })
    } catch (err) {
      toast.notify({
        title: err && typeof err === 'object' && 'message' in err ? String((err as { message: unknown }).message) : 'Enable failed',
        tone: 'danger',
      })
    } finally {
      setTotpBusy(false)
    }
  }

  async function handleDisableTotp() {
    setTotpBusy(true)
    try {
      const method = totpMethodQuery.data?.method || 'password'
      await profileDomain.disableTotp(
        method === 'email' ? { email_code: totpVerifyInput } : { password: totpVerifyInput },
      )
      setTotpVerifyInput('')
      await totpStatusQuery.refetch()
      toast.notify({ title: isZh ? '已停用两步验证' : '2FA disabled', tone: 'success' })
    } catch (err) {
      toast.notify({
        title: err && typeof err === 'object' && 'message' in err ? String((err as { message: unknown }).message) : 'Disable failed',
        tone: 'danger',
      })
    } finally {
      setTotpBusy(false)
    }
  }

  async function handleRegisterPasskey(e: FormEvent) {
    e.preventDefault()
    if (!pkName.trim() || !pkPwd) return
    setPkBusy(true)
    try {
      await profileDomain.registerPasskey(pkName.trim(), pkPwd)
      setPkName('')
      setPkPwd('')
      await passkeysQuery.refetch()
      toast.notify({ title: isZh ? '通行密钥已创建' : 'Passkey added', tone: 'success' })
    } catch (err) {
      toast.notify({
        title: err instanceof Error ? err.message : 'Passkey failed',
        tone: 'danger',
      })
    } finally {
      setPkBusy(false)
    }
  }

  async function handleCreatePersonalKey(e: FormEvent) {
    e.preventDefault()
    try {
      const res = await profileDomain.createPersonalKey({
        name: pKeyName.trim(),
        scopes: pKeyScopes.length ? pKeyScopes : personalKeysQuery.data?.allowed_scopes ?? [],
        password: pKeyPwd,
      })
      setCreatedPlainKey(res.plaintext_key)
      setPKeyName('')
      setPKeyPwd('')
      setNewPKeyOpen(false)
      await queryClient.invalidateQueries({ queryKey: ['profile-personal-keys'] })
      toast.notify({ title: isZh ? '个人接口密钥已创建' : 'Personal key created', tone: 'success' })
    } catch (err) {
      toast.notify({
        title: err && typeof err === 'object' && 'message' in err ? String((err as { message: unknown }).message) : 'Create failed',
        tone: 'danger',
      })
    }
  }

  async function handleSaveNotify(e: FormEvent) {
    e.preventDefault()
    try {
      await profileDomain.updateProfile({
        balance_notify_enabled: notifyEnabled,
        balance_notify_threshold: notifyThreshold ? Number(notifyThreshold) : null,
      })
      await refreshUser()
      toast.notify({ title: isZh ? '预警配置已保存' : 'Notification settings saved', tone: 'success' })
    } catch {
      toast.notify({ title: isZh ? '保存失败' : 'Save failed', tone: 'danger' })
    }
  }

  const boundMap = useMemo(() => {
    const map = new Map<string, { bound: boolean; identifier?: string }>()
    for (const b of user?.auth_providers ?? []) {
      map.set(b.provider, { bound: b.bound, identifier: b.identifier })
    }
    return map
  }, [user?.auth_providers])

  const oauthProviders = useMemo(() => {
    const list: Array<{ id: Exclude<UserAuthProvider, 'email'>; label: string; enabled: boolean }> = [
      { id: 'linuxdo', label: 'LinuxDo', enabled: Boolean(publicSettings?.linuxdo_oauth_enabled) },
      { id: 'wechat', label: isZh ? '微信' : 'WeChat', enabled: Boolean(publicSettings?.wechat_oauth_enabled || publicSettings?.wechat_oauth_open_enabled || publicSettings?.wechat_oauth_mp_enabled) },
      { id: 'dingtalk', label: isZh ? '钉钉' : 'DingTalk', enabled: Boolean(publicSettings?.dingtalk_oauth_enabled) },
      { id: 'oidc', label: publicSettings?.oidc_oauth_provider_name || 'OIDC', enabled: Boolean(publicSettings?.oidc_oauth_enabled) },
    ]
    return list.filter((p) => p.enabled || boundMap.get(p.id)?.bound)
  }, [boundMap, isZh, publicSettings])

  return (
    <PearlAccountPage title={t('nav.profile')}>
      <div className="b3-stack" data-testid="profile-shell">
        {/* Membership Tier & Consumption Overview Hero */}
        <PearlMembershipSummary
          userId={user?.id}
          identity={(() => {
            const displayName = user?.username?.trim() || user?.email || '—'
            const showEmailMeta = Boolean(user?.email && user.email !== displayName)
            return (
              <div className="pmc-id-row">
                <span className="pmc-avatar" aria-hidden="true">
                  {displayName.slice(0, 1).toUpperCase()}
                </span>
                <div className="pmc-id-copy">
                  <div className="pmc-id-title-row">
                    <h2>{displayName}</h2>
                    <span className="pmc-id-tag">ID #{user?.id ?? '—'}</span>
                  </div>
                  {showEmailMeta ? <p className="pmc-id-sub">{user?.email}</p> : null}
                </div>
              </div>
            )
          })()}
          accountFacts={
            <>
              <div className="pmc-account-fact-item">
                <span>{t('dashboard.balance')}</span>
                <strong>{formatUsd(typeof user?.balance === 'number' ? user.balance : 0)}</strong>
              </div>
              <div className="pmc-account-fact-item">
                <span>{t('workbench.concurrency')}</span>
                <strong>
                  {user?.concurrency == null
                    ? '—'
                    : user.concurrency >= 999999
                      ? isZh
                        ? '不限'
                        : 'Unlimited'
                      : user.concurrency.toLocaleString()}
                </strong>
              </div>
            </>
          }
        />

        {/* Two-column desktop workspace: Left (Profile Basics + Support), Right (Security Tabs + Active Panel) */}
        <div className="pearl-profile-layout">
          <aside className="pearl-profile-main-identity">
            <section className="pearl-account-surface b3-pad b3-stack">
              <div>
                <h3 style={{ margin: 0, fontSize: 'var(--fs-title)' }}>
                  {isZh ? '基本资料' : 'Basic Profile'}
                </h3>
                <p style={{ margin: '4px 0 0', fontSize: 'var(--fs-sm)', color: 'var(--muted)' }}>
                  {isZh ? '自定义工作台显示昵称' : 'Customize your workspace display name'}
                </p>
              </div>
              <form onSubmit={(e) => void saveUsername(e)} className="b3-stack">
                <div className="b3-field">
                  <label>{isZh ? '昵称' : 'Username'}</label>
                  <input
                    type="text"
                    className="input"
                    placeholder={user?.email || (isZh ? '输入显示昵称' : 'Enter display name')}
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                  />
                </div>
                <div>
                  <button type="submit" className="btn btn-secondary" disabled={savingName}>
                    {savingName ? t('common.saving') : t('common.save')}
                  </button>
                </div>
              </form>
            </section>

            {contactInfo && (
              <div className="pearl-profile-support">
                <MessageSquare size={16} />
                <div>
                  <h3>{t('common.contactSupport')}</h3>
                  <p>{contactInfo}</p>
                </div>
              </div>
            )}
          </aside>

          <div className="pearl-profile-settings">
            <nav className="pearl-profile-quicknav b3-tabs" role="tablist">
              {tabs.map((item) => (
                <button
                  key={item.key}
                  type="button"
                  role="tab"
                  aria-selected={tab === item.key}
                  className={tab === item.key ? 'is-active' : ''}
                  onClick={() => selectTab(item.key)}
                >
                  {item.label}
                </button>
              ))}
            </nav>

            <div className="pearl-profile-cards">
              {/* Panel: Password */}
              {tab === 'password' && (
                <section className="pearl-account-surface b3-pad" role="tabpanel">
                  <h3 style={{ margin: '0 0 16px', display: 'flex', alignItems: 'center', gap: 8, fontSize: 'var(--fs-title)' }}>
                    <Lock size={16} />
                    {isZh ? '修改登录密码' : 'Change Password'}
                  </h3>
                  <form onSubmit={(e) => void handleChangePassword(e)} className="b3-stack">
                    <div className="b3-field">
                      <label>{isZh ? '当前密码' : 'Current password'}</label>
                      <input
                        type="password"
                        className="input"
                        required
                        value={oldPwd}
                        onChange={(e) => setOldPwd(e.target.value)}
                      />
                    </div>
                    <div className="b3-grid-2">
                      <div className="b3-field">
                        <label>{isZh ? '新密码' : 'New password'}</label>
                        <input
                          type="password"
                          className="input"
                          required
                          minLength={6}
                          value={newPwd}
                          onChange={(e) => setNewPwd(e.target.value)}
                        />
                      </div>
                      <div className="b3-field">
                        <label>{isZh ? '确认新密码' : 'Confirm new password'}</label>
                        <input
                          type="password"
                          className="input"
                          required
                          value={confirmPwd}
                          onChange={(e) => setConfirmPwd(e.target.value)}
                        />
                      </div>
                    </div>
                    <div>
                      <button type="submit" className="btn btn-primary" disabled={savingPwd}>
                        {savingPwd ? t('common.saving') : isZh ? '更新密码' : 'Update Password'}
                      </button>
                    </div>
                  </form>
                </section>
              )}

        {/* Panel: Sign-in Bindings */}
        {tab === 'bindings' && (
          <section className="pearl-account-surface b3-pad b3-stack" role="tabpanel" data-testid="profile-auth-bindings-panel">
            <h3 style={{ margin: 0, display: 'flex', alignItems: 'center', gap: 8, fontSize: 'var(--fs-title)' }}>
              <Mail size={16} />
              {isZh ? '登录方式与第三方绑定' : 'Sign-in Methods & Linked Accounts'}
            </h3>
            <div className="b3-grid-2">
              {oauthProviders.map((p) => {
                const state = boundMap.get(p.id)
                return (
                  <div key={p.id} className="b3-soft-box b3-between">
                    <div>
                      <strong>{p.label}</strong>
                      <p style={{ margin: '2px 0 0', fontSize: 'var(--fs-sm)', color: 'var(--muted)' }}>
                        {state?.bound ? state.identifier || (isZh ? '已绑定' : 'Linked') : isZh ? '未绑定' : 'Not linked'}
                      </p>
                    </div>
                    {state?.bound ? (
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        disabled={bindingBusy}
                        onClick={() => void handleUnbind(p.id)}
                      >
                        {isZh ? '解绑' : 'Unlink'}
                      </button>
                    ) : (
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        disabled={bindingBusy}
                        onClick={() => void profileDomain.startOAuthBinding(p.id)}
                      >
                        {isZh ? '立即绑定' : 'Link'}
                      </button>
                    )}
                  </div>
                )
              })}
            </div>

            {!user?.email && (
              <form onSubmit={(e) => void handleBindEmail(e)} className="b3-stack b3-soft-box" style={{ maxWidth: 460 }}>
                <strong>{isZh ? '绑定登录邮箱' : 'Bind Email'}</strong>
                <div className="b3-row">
                  <input
                    type="email"
                    className="input"
                    style={{ flex: 1 }}
                    required
                    placeholder="name@example.com"
                    value={bindEmail}
                    onChange={(e) => setBindEmail(e.target.value)}
                  />
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    disabled={!bindEmail.trim()}
                    onClick={() =>
                      void profileDomain
                        .sendEmailBindingCode(bindEmail.trim())
                        .then(() => toast.notify({ title: isZh ? '验证码已发送' : 'Code sent', tone: 'success' }))
                    }
                  >
                    {isZh ? '发验证码' : 'Send Code'}
                  </button>
                </div>
                <input
                  type="text"
                  className="input"
                  required
                  placeholder={isZh ? '邮箱验证码' : 'Verification code'}
                  value={bindCode}
                  onChange={(e) => setBindCode(e.target.value)}
                />
                <input
                  type="password"
                  className="input"
                  required
                  placeholder={isZh ? '设置登录密码' : 'Set login password'}
                  value={bindPwd}
                  onChange={(e) => setBindPwd(e.target.value)}
                />
                <button type="submit" className="btn btn-primary btn-sm" disabled={bindingBusy}>
                  {isZh ? '确认绑定' : 'Bind Email'}
                </button>
              </form>
            )}
          </section>
        )}

        {/* Panel: TOTP */}
        {tab === 'totp' && (
          <section className="pearl-account-surface b3-pad b3-stack" role="tabpanel">
            <div className="b3-between">
              <h3 style={{ margin: 0, display: 'flex', alignItems: 'center', gap: 8, fontSize: 'var(--fs-title)' }}>
                <ShieldCheck size={16} />
                {isZh ? '两步验证 (TOTP)' : 'Two-Factor Authentication (TOTP)'}
              </h3>
              <UiBadge variant="dot" tone={totpStatusQuery.data?.enabled ? 'success' : 'neutral'}>
                {totpStatusQuery.data?.enabled ? (isZh ? '已开启' : 'Enabled') : isZh ? '未开启' : 'Disabled'}
              </UiBadge>
            </div>
            {totpStatusQuery.data?.feature_enabled === false ? (
              <p style={{ fontSize: 'var(--fs-body)', color: 'var(--muted)' }}>
                {isZh ? '站点管理员暂未开启 TOTP 功能。' : 'TOTP is currently disabled by administrator.'}
              </p>
            ) : (
              <div className="b3-stack" style={{ maxWidth: 460 }}>
                <div className="b3-row">
                  <input
                    type={totpMethodQuery.data?.method === 'email' ? 'text' : 'password'}
                    className="input"
                    style={{ flex: 1 }}
                    placeholder={
                      totpMethodQuery.data?.method === 'email'
                        ? isZh
                          ? '输入邮箱验证码'
                          : 'Email verification code'
                        : isZh
                          ? '输入当前登录密码'
                          : 'Current password'
                    }
                    value={totpVerifyInput}
                    onChange={(e) => setTotpVerifyInput(e.target.value)}
                  />
                  {totpMethodQuery.data?.method === 'email' && (
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() =>
                        void profileDomain
                          .sendTotpCode()
                          .then(() => toast.notify({ title: isZh ? '验证码已发送' : 'Code sent', tone: 'success' }))
                      }
                    >
                      {isZh ? '发验证码' : 'Send Code'}
                    </button>
                  )}
                </div>

                {totpStatusQuery.data?.enabled ? (
                  <button
                    type="button"
                    className="btn btn-danger"
                    disabled={totpBusy || !totpVerifyInput}
                    onClick={() => void handleDisableTotp()}
                  >
                    {isZh ? '停用两步验证' : 'Disable 2FA'}
                  </button>
                ) : !totpSetup ? (
                  <button
                    type="button"
                    className="btn btn-primary"
                    disabled={totpBusy || !totpVerifyInput}
                    onClick={() => void handleStartTotp()}
                  >
                    {isZh ? '开始配置 TOTP' : 'Set up TOTP'}
                  </button>
                ) : (
                  <form onSubmit={(e) => void handleEnableTotp(e)} className="b3-stack b3-soft-box">
                    <p style={{ margin: 0, fontSize: 'var(--fs-sm)', color: 'var(--muted)' }}>
                      {isZh ? '密钥 Secret（添加到验证器 App）：' : 'Authenticator Secret:'}
                    </p>
                    <code className="font-mono" style={{ wordBreak: 'break-all' }}>
                      {totpSetup.secret}
                    </code>
                    <input
                      type="text"
                      className="input font-mono"
                      required
                      placeholder={isZh ? '输入 6 位动态验证码' : '6-digit code'}
                      value={totpCode}
                      onChange={(e) => setTotpCode(e.target.value)}
                    />
                    <button type="submit" className="btn btn-primary" disabled={totpBusy}>
                      {isZh ? '验证并启用' : 'Verify & Enable'}
                    </button>
                  </form>
                )}
              </div>
            )}
          </section>
        )}

        {/* Panel: Passkey */}
        {tab === 'passkey' && (
          <section className="pearl-account-surface b3-pad b3-stack" role="tabpanel">
            <h3 style={{ margin: 0, display: 'flex', alignItems: 'center', gap: 8, fontSize: 'var(--fs-title)' }}>
              <Key size={16} />
              {isZh ? '通行密钥 (Passkey)' : 'Passkeys'}
            </h3>
            {!passkeyFeatureEnabled ? (
              <p style={{ fontSize: 'var(--fs-body)', color: 'var(--muted)' }}>
                {isZh ? '当前站点未开启 Passkey 登录。' : 'Passkeys are not enabled on this site.'}
              </p>
            ) : (
              <>
                <form onSubmit={(e) => void handleRegisterPasskey(e)} className="b3-row">
                  <input
                    type="text"
                    className="input"
                    required
                    placeholder={isZh ? '设备名称（如 MacBook）' : 'Device name'}
                    value={pkName}
                    onChange={(e) => setPkName(e.target.value)}
                  />
                  <input
                    type="password"
                    className="input"
                    required
                    placeholder={isZh ? '当前密码确认' : 'Current password'}
                    value={pkPwd}
                    onChange={(e) => setPkPwd(e.target.value)}
                  />
                  <button type="submit" className="btn btn-primary" disabled={pkBusy}>
                    {isZh ? '添加通行密钥' : 'Add Passkey'}
                  </button>
                </form>
                {(passkeysQuery.data ?? []).length === 0 ? (
                  <p style={{ fontSize: 'var(--fs-body)', color: 'var(--muted)' }}>
                    {isZh ? '暂无已注册通行密钥' : 'No passkeys registered'}
                  </p>
                ) : (
                  <div className="b3-stack">
                    {(passkeysQuery.data ?? []).map((pk) => (
                      <div key={pk.id} className="b3-between b3-soft-box">
                        <div>
                          <strong>{pk.name}</strong>
                          <p style={{ margin: '2px 0 0', fontSize: 'var(--fs-sm)', color: 'var(--muted)' }}>
                            {formatDateTime(pk.created_at)}
                          </p>
                        </div>
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          style={{ color: 'var(--danger)' }}
                          onClick={() => {
                            const pwd = window.prompt(isZh ? '请输入登录密码以删除此通行密钥' : 'Enter password to remove')
                            if (pwd) {
                              void profileDomain
                                .removePasskey(pk.id, pwd)
                                .then(() => passkeysQuery.refetch())
                                .then(() => toast.notify({ title: isZh ? '已删除' : 'Removed', tone: 'success' }))
                            }
                          }}
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </>
            )}
          </section>
        )}

        {/* Panel: Personal API Keys */}
        {tab === 'personal-keys' && (
          <section className="pearl-account-surface b3-pad b3-stack" role="tabpanel">
            <div className="b3-between">
              <h3 style={{ margin: 0, display: 'flex', alignItems: 'center', gap: 8, fontSize: 'var(--fs-title)' }}>
                <KeyRound size={16} />
                {isZh ? '个人接口管理密钥' : 'Personal Access Keys'}
              </h3>
              <button type="button" className="btn btn-primary btn-sm" onClick={() => setNewPKeyOpen(true)}>
                {isZh ? '新建个人密钥' : 'Create Personal Key'}
              </button>
            </div>
            {createdPlainKey && (
              <div className="b3-soft-box" role="status">
                <strong>{isZh ? '仅展示一次，请立即保存：' : 'Copy now (shown once):'}</strong>
                <pre className="font-mono" style={{ margin: '6px 0 0', wordBreak: 'break-all' }}>
                  {createdPlainKey}
                </pre>
              </div>
            )}
            {(personalKeysQuery.data?.items ?? []).length === 0 ? (
              <p style={{ fontSize: 'var(--fs-body)', color: 'var(--muted)' }}>
                {isZh ? '暂无个人接口密钥' : 'No personal keys yet'}
              </p>
            ) : (
              <div className="b3-stack">
                {(personalKeysQuery.data?.items ?? []).map((item) => (
                  <div key={item.id} className="b3-between b3-soft-box">
                    <div>
                      <strong>{item.name}</strong>{' '}
                      <code className="font-mono" style={{ fontSize: 'var(--fs-sm)' }}>
                        {item.key_prefix}…
                      </code>
                      <p style={{ margin: '2px 0 0', fontSize: 'var(--fs-sm)', color: 'var(--muted)' }}>
                        {item.scopes.join(', ')} · {formatDateTime(item.created_at)}
                      </p>
                    </div>
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      style={{ color: 'var(--danger)' }}
                      onClick={() =>
                        void profileDomain
                          .revokePersonalKey(item.id)
                          .then(() => personalKeysQuery.refetch())
                          .then(() => toast.notify({ title: isZh ? '已撤销' : 'Revoked', tone: 'success' }))
                      }
                    >
                      {isZh ? '撤销' : 'Revoke'}
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>
        )}

        {/* Panel: Balance Notify */}
        {tab === 'notify' && notifyFeatureEnabled && (
          <section className="pearl-account-surface b3-pad b3-stack" role="tabpanel">
            <h3 style={{ margin: 0, display: 'flex', alignItems: 'center', gap: 8, fontSize: 'var(--fs-title)' }}>
              <Bell size={16} />
              {isZh ? '低余额邮件预警' : 'Low Balance Alert'}
            </h3>
            <form onSubmit={(e) => void handleSaveNotify(e)} className="b3-stack" style={{ maxWidth: 460 }}>
              <label className="b3-row">
                <input
                  type="checkbox"
                  checked={notifyEnabled}
                  onChange={(e) => setNotifyEnabled(e.target.checked)}
                />
                <span>{isZh ? '开启余额不足邮件提醒' : 'Enable low balance notifications'}</span>
              </label>
              <div className="b3-field">
                <label>{isZh ? '自定义预警阈值 (USD)' : 'Threshold (USD)'}</label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  className="input"
                  value={notifyThreshold}
                  onChange={(e) => setNotifyThreshold(e.target.value)}
                />
              </div>
              <div>
                <button type="submit" className="btn btn-primary">
                  {t('common.save')}
                </button>
              </div>
            </form>
            <div className="b3-soft-box b3-stack" style={{ maxWidth: 460 }}>
              <strong style={{ fontSize: 'var(--fs-body)' }}>{isZh ? '额外抄送邮箱' : 'Extra Alert Emails'}</strong>
              <div className="b3-row">
                <input
                  type="email"
                  className="input"
                  style={{ flex: 1 }}
                  placeholder="alerts@example.com"
                  value={extraEmail}
                  onChange={(e) => setExtraEmail(e.target.value)}
                />
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  disabled={!extraEmail.trim()}
                  onClick={() =>
                    void profileDomain
                      .sendNotifyEmailCode(extraEmail.trim())
                      .then(() => toast.notify({ title: isZh ? '验证码已发送' : 'Code sent', tone: 'success' }))
                  }
                >
                  {isZh ? '发验证码' : 'Send Code'}
                </button>
              </div>
              <div className="b3-row">
                <input
                  type="text"
                  className="input"
                  style={{ flex: 1 }}
                  placeholder={isZh ? '输入验证码' : 'Code'}
                  value={extraEmailCode}
                  onChange={(e) => setExtraEmailCode(e.target.value)}
                />
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  disabled={!extraEmail.trim() || !extraEmailCode.trim()}
                  onClick={() =>
                    void profileDomain
                      .verifyNotifyEmail(extraEmail.trim(), extraEmailCode.trim())
                      .then(() => refreshUser())
                      .then(() => {
                        setExtraEmail('')
                        setExtraEmailCode('')
                        toast.notify({ title: isZh ? '已添加' : 'Added', tone: 'success' })
                      })
                  }
                >
                  {isZh ? '验证并添加' : 'Verify & Add'}
                </button>
              </div>
            </div>
          </section>
        )}
            </div>
          </div>
        </div>
      </div>

      <UiDialog
        open={newPKeyOpen}
        onOpenChange={setNewPKeyOpen}
        title={isZh ? '新建个人接口密钥' : 'Create Personal Key'}
      >
        <form onSubmit={(e) => void handleCreatePersonalKey(e)} className="b3-stack">
          <div className="b3-field">
            <label>{isZh ? '名称' : 'Name'} *</label>
            <input
              type="text"
              className="input"
              required
              value={pKeyName}
              onChange={(e) => setPKeyName(e.target.value)}
            />
          </div>
          <div className="b3-field">
            <label>{isZh ? '当前登录密码' : 'Current Password'} *</label>
            <input
              type="password"
              className="input"
              required
              value={pKeyPwd}
              onChange={(e) => setPKeyPwd(e.target.value)}
            />
          </div>
          {(personalKeysQuery.data?.allowed_scopes ?? []).length > 0 && (
            <div className="b3-field">
              <label>{isZh ? '权限范围' : 'Scopes'}</label>
              <div className="b3-row">
                {(personalKeysQuery.data?.allowed_scopes ?? []).map((sc) => (
                  <label key={sc} className="b3-row" style={{ gap: 4, fontSize: 'var(--fs-sm)' }}>
                    <input
                      type="checkbox"
                      checked={pKeyScopes.includes(sc)}
                      onChange={(e) =>
                        setPKeyScopes((prev) =>
                          e.target.checked ? [...prev, sc] : prev.filter((x) => x !== sc),
                        )
                      }
                    />
                    {sc}
                  </label>
                ))}
              </div>
            </div>
          )}
          <div className="b3-row" style={{ justifyContent: 'flex-end' }}>
            <button type="button" className="btn btn-secondary" onClick={() => setNewPKeyOpen(false)}>
              {t('common.cancel')}
            </button>
            <button type="submit" className="btn btn-primary">
              {t('common.create')}
            </button>
          </div>
        </form>
      </UiDialog>
    </PearlAccountPage>
  )
}

export function ProfilePage() {
  return (
    <PearlWorkspaceShell>
      <ProfileContent />
    </PearlWorkspaceShell>
  )
}
