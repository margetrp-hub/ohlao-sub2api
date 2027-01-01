/**
 * /profile — 1:1 mirror of Vue ProfileView.vue (account summary + 6 tabbed security/setting panels).
 */
import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import QRCode from 'qrcode'
import { Bell, Key, KeyRound, Lock, Mail, MessageSquare, ShieldCheck, Trash2, X } from 'lucide-react'
import { UiBadge, UiDialog, UiPopconfirm, useToast } from '@ai-design-system/react/primitives'
import { PearlWorkspaceShell } from '@/app/PearlWorkspaceShell'
import { useLocale } from '@/app/useLocale'
import { CopyActionButton } from '@/components/CopyActionButton'
import { PearlAccountPage } from '@/components/PearlAccountPage'
import { PearlMembershipSummary } from '@/components/PearlMembershipSummary'
import {
  profileDomain,
  type PasskeyCredentialSummary,
  type TotpSetupResponse,
} from '@/api/domains/profile'
import type { UserAuthProvider } from '@/api/contracts/auth'
import { useAppStore } from '@/stores/app'
import { useAuthStore } from '@/stores/auth'
import { formatDateTime, formatUsd } from '@/lib/format'

type ProfileTab = 'password' | 'bindings' | 'totp' | 'passkey' | 'personal-keys' | 'notify'

function getErrMsg(err: unknown, fallback: string): string {
  if (err && typeof err === 'object' && 'message' in err && (err as { message: unknown }).message) {
    return String((err as { message: unknown }).message)
  }
  return fallback
}

function useCooldown(initial = 0): [number, (sec?: number) => void] {
  const [seconds, setSeconds] = useState(initial)
  useEffect(() => {
    if (seconds <= 0) return
    const timer = window.setInterval(() => {
      setSeconds((prev) => (prev <= 1 ? 0 : prev - 1))
    }, 1000)
    return () => window.clearInterval(timer)
  }, [seconds])
  const start = useCallback((sec = 60) => {
    setSeconds(sec)
  }, [])
  return [seconds, start]
}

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
  const [emailBindSending, setEmailBindSending] = useState(false)
  const [emailBindCooldown, startEmailBindCooldown] = useCooldown()

  // TOTP
  const [totpVerifyInput, setTotpVerifyInput] = useState('')
  const [totpSetup, setTotpSetup] = useState<TotpSetupResponse | null>(null)
  const [totpQrDataUrl, setTotpQrDataUrl] = useState('')
  const [totpCode, setTotpCode] = useState('')
  const [totpBusy, setTotpBusy] = useState(false)
  const [totpCodeSending, setTotpCodeSending] = useState(false)
  const [totpCodeCooldown, startTotpCodeCooldown] = useCooldown()

  // Passkey
  const [pkName, setPkName] = useState('')
  const [pkPwd, setPkPwd] = useState('')
  const [pkBusy, setPkBusy] = useState(false)
  const [deletePasskeyTarget, setDeletePasskeyTarget] = useState<PasskeyCredentialSummary | null>(null)
  const [deletePasskeyPwd, setDeletePasskeyPwd] = useState('')
  const [deletePasskeyBusy, setDeletePasskeyBusy] = useState(false)

  // Personal keys
  const [newPKeyOpen, setNewPKeyOpen] = useState(false)
  const [pKeyName, setPKeyName] = useState('')
  const [pKeyPwd, setPKeyPwd] = useState('')
  const [pKeyScopes, setPKeyScopes] = useState<string[]>([])
  const [creatingPKey, setCreatingPKey] = useState(false)
  const [revokingKeyId, setRevokingKeyId] = useState('')
  const [createdPlainKey, setCreatedPlainKey] = useState('')

  // Balance notify
  const [notifyEnabled, setNotifyEnabled] = useState(Boolean(user?.balance_notify_enabled ?? true))
  const [notifyThreshold, setNotifyThreshold] = useState(
    user?.balance_notify_threshold != null ? String(user.balance_notify_threshold) : '',
  )
  const [savingNotify, setSavingNotify] = useState(false)
  const [extraEmail, setExtraEmail] = useState('')
  const [extraEmailCode, setExtraEmailCode] = useState('')
  const [notifyCodeSending, setNotifyCodeSending] = useState(false)
  const [notifyCodeCooldown, startNotifyCodeCooldown] = useCooldown()
  const [notifyVerifying, setNotifyVerifying] = useState(false)
  const [togglingNotifyEmail, setTogglingNotifyEmail] = useState('')
  const [removingNotifyEmail, setRemovingNotifyEmail] = useState('')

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

  useEffect(() => {
    const raw = totpSetup?.qr_code_url?.trim() || ''
    if (!raw) {
      setTotpQrDataUrl('')
      return
    }
    if (raw.startsWith('data:image/') || /\.(png|jpe?g|webp|gif|svg)(\?|$)/i.test(raw)) {
      setTotpQrDataUrl(raw)
      return
    }
    let cancelled = false
    void QRCode.toDataURL(raw, { width: 200, margin: 2, errorCorrectionLevel: 'M' })
      .then((url) => {
        if (!cancelled) setTotpQrDataUrl(url)
      })
      .catch(() => {
        if (!cancelled) setTotpQrDataUrl('')
      })
    return () => {
      cancelled = true
    }
  }, [totpSetup?.qr_code_url])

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
    } catch (err) {
      toast.notify({ title: getErrMsg(err, isZh ? '更新失败' : 'Update failed'), tone: 'danger' })
    } finally {
      setSavingName(false)
    }
  }

  async function handleChangePassword(e: FormEvent) {
    e.preventDefault()
    if (savingPwd) return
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
      toast.notify({ title: getErrMsg(err, isZh ? '修改密码失败' : 'Failed'), tone: 'danger' })
    } finally {
      setSavingPwd(false)
    }
  }

  async function handleSendEmailBindCode() {
    const email = bindEmail.trim()
    if (!email || emailBindSending || emailBindCooldown > 0) return
    setEmailBindSending(true)
    try {
      await profileDomain.sendEmailBindingCode(email)
      startEmailBindCooldown(60)
      toast.notify({ title: isZh ? '验证码已发送' : 'Code sent', tone: 'success' })
    } catch (err) {
      toast.notify({ title: getErrMsg(err, isZh ? '发送验证码失败' : 'Failed to send code'), tone: 'danger' })
    } finally {
      setEmailBindSending(false)
    }
  }

  async function handleBindEmail(e: FormEvent) {
    e.preventDefault()
    if (bindingBusy) return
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
      toast.notify({ title: getErrMsg(err, isZh ? '绑定失败' : 'Bind failed'), tone: 'danger' })
    } finally {
      setBindingBusy(false)
    }
  }

  async function handleUnbind(provider: Exclude<UserAuthProvider, 'email'>) {
    if (bindingBusy) return
    setBindingBusy(true)
    try {
      await profileDomain.unbindAuthIdentity(provider)
      await refreshUser()
      toast.notify({ title: isZh ? '已解绑' : 'Unbound', tone: 'success' })
    } catch (err) {
      toast.notify({ title: getErrMsg(err, isZh ? '解绑失败' : 'Unlink failed'), tone: 'danger' })
    } finally {
      setBindingBusy(false)
    }
  }

  async function handleSendTotpCode() {
    if (totpCodeSending || totpCodeCooldown > 0) return
    setTotpCodeSending(true)
    try {
      await profileDomain.sendTotpCode()
      startTotpCodeCooldown(60)
      toast.notify({ title: isZh ? '验证码已发送' : 'Code sent', tone: 'success' })
    } catch (err) {
      toast.notify({ title: getErrMsg(err, isZh ? '发送验证码失败' : 'Failed to send code'), tone: 'danger' })
    } finally {
      setTotpCodeSending(false)
    }
  }

  async function handleStartTotp() {
    if (totpBusy) return
    setTotpBusy(true)
    try {
      const method = totpMethodQuery.data?.method || 'password'
      const res = await profileDomain.initiateTotpSetup(
        method === 'email' ? { email_code: totpVerifyInput } : { password: totpVerifyInput },
      )
      setTotpSetup(res)
    } catch (err) {
      toast.notify({ title: getErrMsg(err, isZh ? '初始化 TOTP 失败' : 'TOTP setup failed'), tone: 'danger' })
    } finally {
      setTotpBusy(false)
    }
  }

  async function handleEnableTotp(e: FormEvent) {
    e.preventDefault()
    if (!totpSetup || totpBusy) return
    setTotpBusy(true)
    try {
      await profileDomain.enableTotp({ totp_code: totpCode.trim(), setup_token: totpSetup.setup_token })
      setTotpSetup(null)
      setTotpCode('')
      setTotpVerifyInput('')
      await totpStatusQuery.refetch()
      toast.notify({ title: isZh ? '已启用两步验证' : '2FA enabled', tone: 'success' })
    } catch (err) {
      toast.notify({ title: getErrMsg(err, isZh ? '启用失败' : 'Enable failed'), tone: 'danger' })
    } finally {
      setTotpBusy(false)
    }
  }

  async function handleDisableTotp() {
    if (totpBusy) return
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
      toast.notify({ title: getErrMsg(err, isZh ? '停用失败' : 'Disable failed'), tone: 'danger' })
    } finally {
      setTotpBusy(false)
    }
  }

  async function handleRegisterPasskey(e: FormEvent) {
    e.preventDefault()
    if (!pkName.trim() || !pkPwd || pkBusy) return
    setPkBusy(true)
    try {
      await profileDomain.registerPasskey(pkName.trim(), pkPwd)
      setPkName('')
      setPkPwd('')
      await passkeysQuery.refetch()
      toast.notify({ title: isZh ? '通行密钥已创建' : 'Passkey added', tone: 'success' })
    } catch (err) {
      toast.notify({
        title: err instanceof Error ? err.message : isZh ? '添加通行密钥失败' : 'Passkey failed',
        tone: 'danger',
      })
    } finally {
      setPkBusy(false)
    }
  }

  async function handleConfirmDeletePasskey(e: FormEvent) {
    e.preventDefault()
    if (!deletePasskeyTarget || !deletePasskeyPwd || deletePasskeyBusy) return
    setDeletePasskeyBusy(true)
    try {
      await profileDomain.removePasskey(deletePasskeyTarget.id, deletePasskeyPwd)
      setDeletePasskeyTarget(null)
      setDeletePasskeyPwd('')
      await passkeysQuery.refetch()
      toast.notify({ title: isZh ? '通行密钥已删除' : 'Passkey removed', tone: 'success' })
    } catch (err) {
      toast.notify({ title: getErrMsg(err, isZh ? '删除失败，请检查登录密码' : 'Remove failed'), tone: 'danger' })
    } finally {
      setDeletePasskeyBusy(false)
    }
  }

  async function handleCreatePersonalKey(e: FormEvent) {
    e.preventDefault()
    if (creatingPKey || !pKeyName.trim() || !pKeyPwd) return
    setCreatingPKey(true)
    try {
      const res = await profileDomain.createPersonalKey({
        name: pKeyName.trim(),
        scopes: pKeyScopes.length ? pKeyScopes : personalKeysQuery.data?.allowed_scopes ?? [],
        password: pKeyPwd,
      })
      setCreatedPlainKey(res.plaintext_key)
      setPKeyName('')
      setPKeyPwd('')
      setPKeyScopes([])
      setNewPKeyOpen(false)
      await queryClient.invalidateQueries({ queryKey: ['profile-personal-keys'] })
      toast.notify({ title: isZh ? '个人接口密钥已创建' : 'Personal key created', tone: 'success' })
    } catch (err) {
      toast.notify({ title: getErrMsg(err, isZh ? '创建失败' : 'Create failed'), tone: 'danger' })
    } finally {
      setCreatingPKey(false)
    }
  }

  async function handleRevokePersonalKey(id: string) {
    if (revokingKeyId) return
    setRevokingKeyId(id)
    try {
      await profileDomain.revokePersonalKey(id)
      await personalKeysQuery.refetch()
      toast.notify({ title: isZh ? '密钥已撤销' : 'Key revoked', tone: 'success' })
    } catch (err) {
      toast.notify({ title: getErrMsg(err, isZh ? '撤销失败' : 'Revoke failed'), tone: 'danger' })
    } finally {
      setRevokingKeyId('')
    }
  }

  async function handleSaveNotify(e: FormEvent) {
    e.preventDefault()
    if (savingNotify) return
    setSavingNotify(true)
    try {
      await profileDomain.updateProfile({
        balance_notify_enabled: notifyEnabled,
        balance_notify_threshold: notifyThreshold ? Number(notifyThreshold) : null,
      })
      await refreshUser()
      toast.notify({ title: isZh ? '预警配置已保存' : 'Notification settings saved', tone: 'success' })
    } catch (err) {
      toast.notify({ title: getErrMsg(err, isZh ? '保存失败' : 'Save failed'), tone: 'danger' })
    } finally {
      setSavingNotify(false)
    }
  }

  async function handleSendNotifyCode() {
    const email = extraEmail.trim()
    if (!email || notifyCodeSending || notifyCodeCooldown > 0) return
    setNotifyCodeSending(true)
    try {
      await profileDomain.sendNotifyEmailCode(email)
      startNotifyCodeCooldown(60)
      toast.notify({ title: isZh ? '验证码已发送' : 'Code sent', tone: 'success' })
    } catch (err) {
      toast.notify({ title: getErrMsg(err, isZh ? '发送验证码失败' : 'Failed to send code'), tone: 'danger' })
    } finally {
      setNotifyCodeSending(false)
    }
  }

  async function handleVerifyNotifyEmail() {
    const email = extraEmail.trim()
    const code = extraEmailCode.trim()
    if (!email || !code || notifyVerifying) return
    setNotifyVerifying(true)
    try {
      await profileDomain.verifyNotifyEmail(email, code)
      await refreshUser()
      setExtraEmail('')
      setExtraEmailCode('')
      toast.notify({ title: isZh ? '抄送邮箱已添加' : 'Alert email added', tone: 'success' })
    } catch (err) {
      toast.notify({ title: getErrMsg(err, isZh ? '验证失败' : 'Verification failed'), tone: 'danger' })
    } finally {
      setNotifyVerifying(false)
    }
  }

  async function handleToggleExtraEmail(email: string, nextDisabled: boolean) {
    if (togglingNotifyEmail) return
    setTogglingNotifyEmail(email)
    try {
      await profileDomain.toggleNotifyEmail(email, nextDisabled)
      await refreshUser()
      toast.notify({
        title: nextDisabled
          ? isZh
            ? '已暂停该邮箱提醒'
            : 'Alert email paused'
          : isZh
            ? '已恢复该邮箱提醒'
            : 'Alert email enabled',
        tone: 'success',
      })
    } catch (err) {
      toast.notify({ title: getErrMsg(err, isZh ? '切换状态失败' : 'Toggle failed'), tone: 'danger' })
    } finally {
      setTogglingNotifyEmail('')
    }
  }

  async function handleRemoveExtraEmail(email: string) {
    if (removingNotifyEmail) return
    setRemovingNotifyEmail(email)
    try {
      await profileDomain.removeNotifyEmail(email)
      await refreshUser()
      toast.notify({ title: isZh ? '抄送邮箱已移除' : 'Alert email removed', tone: 'success' })
    } catch (err) {
      toast.notify({ title: getErrMsg(err, isZh ? '移除失败' : 'Remove failed'), tone: 'danger' })
    } finally {
      setRemovingNotifyEmail('')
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

  const extraNotifyEmails = user?.balance_notify_extra_emails ?? []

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
            <nav className="pearl-profile-quicknav" role="tablist">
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
                  <form onSubmit={(e) => void handleChangePassword(e)} className="b3-stack" style={{ maxWidth: 460 }}>
                    <div className="b3-field">
                      <label>{isZh ? '当前密码' : 'Current password'}</label>
                      <input
                        type="password"
                        className="input"
                        autoComplete="current-password"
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
                          autoComplete="new-password"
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
                          autoComplete="new-password"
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
                            bindingBusy ? (
                              <button type="button" className="btn btn-secondary btn-sm" disabled>
                                {isZh ? '解绑' : 'Unlink'}
                              </button>
                            ) : (
                              <UiPopconfirm
                                tone="danger"
                                title={isZh ? `解除 ${p.label} 绑定？` : `Unlink ${p.label}?`}
                                description={
                                  isZh
                                    ? '解绑后将无法继续通过该第三方账号快捷登录。'
                                    : 'You will no longer be able to sign in with this provider.'
                                }
                                confirmLabel={isZh ? '确认解绑' : 'Unlink'}
                                cancelLabel={t('common.cancel')}
                                loading={bindingBusy}
                                disabled={bindingBusy}
                                onConfirm={() => void handleUnbind(p.id)}
                                trigger={
                                  <button type="button" className="btn btn-secondary btn-sm">
                                    {isZh ? '解绑' : 'Unlink'}
                                  </button>
                                }
                              />
                            )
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
                          disabled={!bindEmail.trim() || emailBindSending || emailBindCooldown > 0}
                          onClick={() => void handleSendEmailBindCode()}
                        >
                          {emailBindSending
                            ? isZh
                              ? '发送中…'
                              : 'Sending…'
                            : emailBindCooldown > 0
                              ? `${emailBindCooldown}s`
                              : isZh
                                ? '发验证码'
                                : 'Send Code'}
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
                        {bindingBusy ? t('common.saving') : isZh ? '确认绑定' : 'Bind Email'}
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
                            disabled={totpCodeSending || totpCodeCooldown > 0}
                            onClick={() => void handleSendTotpCode()}
                          >
                            {totpCodeSending
                              ? isZh
                                ? '发送中…'
                                : 'Sending…'
                              : totpCodeCooldown > 0
                                ? `${totpCodeCooldown}s`
                                : isZh
                                  ? '发验证码'
                                  : 'Send Code'}
                          </button>
                        )}
                      </div>

                      {totpStatusQuery.data?.enabled ? (
                        totpBusy || !totpVerifyInput ? (
                          <button type="button" className="btn btn-danger" disabled>
                            {isZh ? '停用两步验证' : 'Disable 2FA'}
                          </button>
                        ) : (
                          <UiPopconfirm
                            tone="danger"
                            title={isZh ? '确认停用两步验证？' : 'Disable two-factor authentication?'}
                            description={
                              isZh
                                ? '停用后登录将不再要求 6 位动态验证码，账户安全等级会降低。'
                                : 'Signing in will no longer require a 6-digit authenticator code.'
                            }
                            confirmLabel={isZh ? '确认停用' : 'Disable 2FA'}
                            cancelLabel={t('common.cancel')}
                            loading={totpBusy}
                            disabled={totpBusy}
                            onConfirm={() => void handleDisableTotp()}
                            trigger={
                              <button type="button" className="btn btn-danger">
                                {isZh ? '停用两步验证' : 'Disable 2FA'}
                              </button>
                            }
                          />
                        )
                      ) : !totpSetup ? (
                        <button
                          type="button"
                          className="btn btn-primary"
                          disabled={totpBusy || !totpVerifyInput}
                          onClick={() => void handleStartTotp()}
                        >
                          {totpBusy ? t('common.loading') : isZh ? '开始配置 TOTP' : 'Set up TOTP'}
                        </button>
                      ) : (
                        <form onSubmit={(e) => void handleEnableTotp(e)} className="b3-stack b3-soft-box">
                          <p style={{ margin: 0, fontSize: 'var(--fs-sm)', color: 'var(--muted)' }}>
                            {isZh
                              ? '使用验证器 App 扫描二维码，或手动复制密钥添加：'
                              : 'Scan the QR code with your authenticator app, or copy the secret below:'}
                          </p>
                          {totpQrDataUrl ? (
                            <div className="pearl-totp-qr-frame">
                              <img
                                src={totpQrDataUrl}
                                alt={isZh ? '两步验证二维码' : 'TOTP QR code'}
                                width={184}
                                height={184}
                              />
                            </div>
                          ) : null}
                          <div className="b3-row" style={{ alignItems: 'center' }}>
                            <code className="font-mono" style={{ flex: 1, minWidth: 0, wordBreak: 'break-all' }}>
                              {totpSetup.secret}
                            </code>
                            <CopyActionButton
                              text={totpSetup.secret}
                              label={isZh ? '复制密钥' : 'Copy Secret'}
                              toastMessage={isZh ? '密钥已复制' : 'Secret copied'}
                            />
                          </div>
                          <div className="b3-field">
                            <label>{isZh ? '6 位动态验证码' : '6-digit verification code'}</label>
                            <input
                              type="text"
                              inputMode="numeric"
                              maxLength={6}
                              autoComplete="one-time-code"
                              className="input font-mono"
                              required
                              placeholder={isZh ? '输入 6 位动态验证码' : '6-digit code'}
                              value={totpCode}
                              onChange={(e) => setTotpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                            />
                          </div>
                          <button type="submit" className="btn btn-primary" disabled={totpBusy || totpCode.trim().length < 6}>
                            {totpBusy ? t('common.saving') : isZh ? '验证并启用' : 'Verify & Enable'}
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
                      <form onSubmit={(e) => void handleRegisterPasskey(e)} className="b3-stack" style={{ maxWidth: 520 }}>
                        <div className="b3-grid-2">
                          <div className="b3-field">
                            <label>{isZh ? '设备名称' : 'Device Name'} *</label>
                            <input
                              type="text"
                              className="input"
                              required
                              placeholder={isZh ? '例如 MacBook / iPhone' : 'e.g. MacBook / iPhone'}
                              value={pkName}
                              onChange={(e) => setPkName(e.target.value)}
                            />
                          </div>
                          <div className="b3-field">
                            <label>{isZh ? '当前密码确认' : 'Current Password'} *</label>
                            <input
                              type="password"
                              className="input"
                              autoComplete="current-password"
                              required
                              placeholder={isZh ? '输入登录密码' : 'Enter password'}
                              value={pkPwd}
                              onChange={(e) => setPkPwd(e.target.value)}
                            />
                          </div>
                        </div>
                        <div>
                          <button type="submit" className="btn btn-primary" disabled={pkBusy || !pkName.trim() || !pkPwd}>
                            {pkBusy ? t('common.saving') : isZh ? '添加通行密钥' : 'Add Passkey'}
                          </button>
                        </div>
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
                                aria-label={isZh ? `删除通行密钥 ${pk.name}` : `Remove passkey ${pk.name}`}
                                title={isZh ? '删除通行密钥' : 'Remove passkey'}
                                onClick={() => {
                                  setDeletePasskeyPwd('')
                                  setDeletePasskeyTarget(pk)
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
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      onClick={() => {
                        setPKeyName('')
                        setPKeyPwd('')
                        setPKeyScopes([])
                        setNewPKeyOpen(true)
                      }}
                    >
                      {isZh ? '新建个人密钥' : 'Create Personal Key'}
                    </button>
                  </div>
                  {createdPlainKey && (
                    <div className="b3-soft-box b3-stack" style={{ gap: 8 }} role="status">
                      <div className="b3-between">
                        <strong>{isZh ? '仅展示一次，请立即保存：' : 'Copy now (shown once):'}</strong>
                        <div className="b3-row" style={{ gap: 6 }}>
                          <CopyActionButton
                            text={createdPlainKey}
                            label={isZh ? '复制密钥' : 'Copy Key'}
                            toastMessage={isZh ? '个人密钥已复制' : 'Personal key copied'}
                          />
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            aria-label={isZh ? '关闭提示' : 'Dismiss'}
                            title={isZh ? '关闭提示' : 'Dismiss'}
                            onClick={() => setCreatedPlainKey('')}
                          >
                            <X size={14} />
                          </button>
                        </div>
                      </div>
                      <pre className="font-mono" style={{ margin: 0, wordBreak: 'break-all', whiteSpace: 'pre-wrap' }}>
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
                          {revokingKeyId === item.id ? (
                            <button type="button" className="btn btn-ghost btn-sm" style={{ color: 'var(--danger)' }} disabled>
                              {isZh ? '撤销中…' : 'Revoking…'}
                            </button>
                          ) : (
                            <UiPopconfirm
                              tone="danger"
                              title={isZh ? `撤销密钥「${item.name}」？` : `Revoke key "${item.name}"?`}
                              description={
                                isZh
                                  ? '撤销后立即失效且不可恢复，使用该密钥的自动化脚本将无法继续访问。'
                                  : 'This key will stop working immediately and cannot be restored.'
                              }
                              confirmLabel={isZh ? '确认撤销' : 'Revoke'}
                              cancelLabel={t('common.cancel')}
                              loading={revokingKeyId === item.id}
                              disabled={Boolean(revokingKeyId)}
                              onConfirm={() => void handleRevokePersonalKey(item.id)}
                              trigger={
                                <button
                                  type="button"
                                  className="btn btn-ghost btn-sm"
                                  style={{ color: 'var(--danger)' }}
                                >
                                  {isZh ? '撤销' : 'Revoke'}
                                </button>
                              }
                            />
                          )}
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
                      <button type="submit" className="btn btn-primary" disabled={savingNotify}>
                        {savingNotify ? t('common.saving') : t('common.save')}
                      </button>
                    </div>
                  </form>
                  <div className="b3-soft-box b3-stack" style={{ maxWidth: 460 }}>
                    <strong style={{ fontSize: 'var(--fs-body)' }}>{isZh ? '额外抄送邮箱' : 'Extra Alert Emails'}</strong>
                    {extraNotifyEmails.length > 0 && (
                      <div className="b3-stack" style={{ gap: 8 }}>
                        {extraNotifyEmails.map((entry) => {
                          const isDisabled = Boolean(entry.disabled)
                          return (
                            <div
                              key={entry.email}
                              className="b3-between"
                              style={{
                                padding: '8px 10px',
                                borderRadius: 9,
                                border: '1px solid var(--border)',
                                background: 'var(--surface)',
                              }}
                            >
                              <div className="b3-row" style={{ gap: 8, minWidth: 0 }}>
                                <span style={{ fontSize: 'var(--fs-sm)', overflowWrap: 'anywhere' }}>
                                  {entry.email}
                                </span>
                                <UiBadge variant="dot" tone={isDisabled ? 'neutral' : 'success'}>
                                  {isDisabled
                                    ? isZh
                                      ? '已暂停'
                                      : 'Paused'
                                    : isZh
                                      ? '已启用'
                                      : 'Active'}
                                </UiBadge>
                              </div>
                              <div className="b3-row" style={{ gap: 6 }}>
                                <button
                                  type="button"
                                  className="btn btn-secondary btn-sm"
                                  disabled={togglingNotifyEmail === entry.email || Boolean(removingNotifyEmail)}
                                  onClick={() => void handleToggleExtraEmail(entry.email, !isDisabled)}
                                >
                                  {isDisabled
                                    ? isZh
                                      ? '启用'
                                      : 'Enable'
                                    : isZh
                                      ? '暂停'
                                      : 'Pause'}
                                </button>
                                <UiPopconfirm
                                  tone="danger"
                                  title={isZh ? '移除此抄送邮箱？' : 'Remove alert email?'}
                                  description={entry.email}
                                  confirmLabel={isZh ? '移除' : 'Remove'}
                                  cancelLabel={t('common.cancel')}
                                  loading={removingNotifyEmail === entry.email}
                                  disabled={Boolean(removingNotifyEmail)}
                                  onConfirm={() => void handleRemoveExtraEmail(entry.email)}
                                  trigger={
                                    <button
                                      type="button"
                                      className="btn btn-ghost btn-sm"
                                      style={{ color: 'var(--danger)' }}
                                      aria-label={isZh ? `移除 ${entry.email}` : `Remove ${entry.email}`}
                                      title={isZh ? '移除' : 'Remove'}
                                    >
                                      <Trash2 size={13} />
                                    </button>
                                  }
                                />
                              </div>
                            </div>
                          )
                        })}
                      </div>
                    )}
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
                        disabled={!extraEmail.trim() || notifyCodeSending || notifyCodeCooldown > 0}
                        onClick={() => void handleSendNotifyCode()}
                      >
                        {notifyCodeSending
                          ? isZh
                            ? '发送中…'
                            : 'Sending…'
                          : notifyCodeCooldown > 0
                            ? `${notifyCodeCooldown}s`
                            : isZh
                              ? '发验证码'
                              : 'Send Code'}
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
                        disabled={!extraEmail.trim() || !extraEmailCode.trim() || notifyVerifying}
                        onClick={() => void handleVerifyNotifyEmail()}
                      >
                        {notifyVerifying ? t('common.saving') : isZh ? '验证并添加' : 'Verify & Add'}
                      </button>
                    </div>
                  </div>
                </section>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Create Personal Key Dialog */}
      <UiDialog
        open={newPKeyOpen}
        onOpenChange={(next) => {
          if (!next && creatingPKey) return
          setNewPKeyOpen(next)
          if (!next) {
            setPKeyName('')
            setPKeyPwd('')
            setPKeyScopes([])
          }
        }}
        title={isZh ? '新建个人接口密钥' : 'Create Personal Key'}
        className="pearl-dialog-top"
        preventClose={creatingPKey}
        footer={
          <div className="b3-row" style={{ justifyContent: 'flex-end', width: '100%' }}>
            <button
              type="button"
              className="btn btn-secondary"
              disabled={creatingPKey}
              onClick={() => setNewPKeyOpen(false)}
            >
              {t('common.cancel')}
            </button>
            <button
              type="submit"
              form="create-personal-key-form"
              className="btn btn-primary"
              disabled={creatingPKey || !pKeyName.trim() || !pKeyPwd}
            >
              {creatingPKey ? t('common.saving') : t('common.create')}
            </button>
          </div>
        }
      >
        <form id="create-personal-key-form" onSubmit={(e) => void handleCreatePersonalKey(e)} className="b3-stack">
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
              autoComplete="current-password"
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
        </form>
      </UiDialog>

      {/* Delete Passkey Password Verification Dialog */}
      <UiDialog
        open={Boolean(deletePasskeyTarget)}
        onOpenChange={(next) => {
          if (!next && deletePasskeyBusy) return
          if (!next) {
            setDeletePasskeyTarget(null)
            setDeletePasskeyPwd('')
          }
        }}
        title={isZh ? '删除通行密钥' : 'Remove Passkey'}
        description={
          deletePasskeyTarget
            ? isZh
              ? `请输入当前登录密码以确认删除「${deletePasskeyTarget.name}」。`
              : `Enter your current password to remove "${deletePasskeyTarget.name}".`
            : undefined
        }
        className="pearl-dialog-top"
        preventClose={deletePasskeyBusy}
        footer={
          <div className="b3-row" style={{ justifyContent: 'flex-end', width: '100%' }}>
            <button
              type="button"
              className="btn btn-secondary"
              disabled={deletePasskeyBusy}
              onClick={() => {
                setDeletePasskeyTarget(null)
                setDeletePasskeyPwd('')
              }}
            >
              {t('common.cancel')}
            </button>
            <button
              type="submit"
              form="delete-passkey-form"
              className="btn btn-danger"
              disabled={deletePasskeyBusy || !deletePasskeyPwd}
            >
              {deletePasskeyBusy ? t('common.saving') : isZh ? '确认删除' : 'Remove'}
            </button>
          </div>
        }
      >
        <form id="delete-passkey-form" onSubmit={(e) => void handleConfirmDeletePasskey(e)} className="b3-stack">
          <div className="b3-field">
            <label>{isZh ? '登录密码' : 'Current Password'} *</label>
            <input
              type="password"
              className="input"
              autoComplete="current-password"
              autoFocus
              required
              placeholder={isZh ? '输入当前登录密码' : 'Enter current password'}
              value={deletePasskeyPwd}
              onChange={(e) => setDeletePasskeyPwd(e.target.value)}
            />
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
