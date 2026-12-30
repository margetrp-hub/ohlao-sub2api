/**
 * OAuth Callbacks — 1:1 handlers for:
 * - /auth/callback (/auth/oauth/callback)
 * - /auth/linuxdo/callback, /auth/wechat/callback, /auth/dingtalk/callback, /auth/oidc/callback
 * - /auth/wechat/payment/callback
 * - /auth/dingtalk/email-completion
 */
import { useEffect, useState, type FormEvent } from 'react'
import { useNavigate, useSearchParams } from 'react-router'
import { useToast } from '@ai-design-system/react/primitives'
import { useLocale } from '@/app/useLocale'
import { isTargetOnReactPlane } from '@/app/plane'
import { authDomain, type PendingOAuthResponse } from '@/api/domains/auth'
import { useAuthStore } from '@/stores/auth'
import { PearlAuthLayout } from './PearlAuthLayout'

function safeRedirect(raw: string | null | undefined, fallback = '/dashboard'): string {
  const val = (raw || '').trim()
  if (!val || !val.startsWith('/') || val.startsWith('//') || val.includes('://')) return fallback
  return val
}

function readFragment(): URLSearchParams {
  if (typeof window === 'undefined') return new URLSearchParams()
  const raw = window.location.hash.startsWith('#') ? window.location.hash.slice(1) : window.location.hash
  return new URLSearchParams(raw)
}

export function ProviderOAuthCallbackPage({
  provider,
}: {
  provider: 'generic' | 'linuxdo' | 'wechat' | 'dingtalk' | 'oidc'
}) {
  const { locale, t } = useLocale()
  const isZh = locale === 'zh'
  const toast = useToast()
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const setToken = useAuthStore((s) => s.setToken)

  const [processing, setProcessing] = useState(true)
  const [errorMessage, setErrorMessage] = useState('')
  const [mode, setMode] = useState<'none' | 'invitation' | 'chooser' | 'bind' | 'create' | '2fa'>('none')
  const [redirectTo, setRedirectTo] = useState('/dashboard')

  // Forms
  const [invitationCode, setInvitationCode] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [totpTempToken, setTotpTempToken] = useState('')
  const [totpCode, setTotpCode] = useState('')
  const [submitting, setSubmitting] = useState(false)

  const providerLabel =
    provider === 'linuxdo'
      ? 'LinuxDo'
      : provider === 'wechat'
        ? isZh
          ? '微信'
          : 'WeChat'
        : provider === 'dingtalk'
          ? isZh
            ? '钉钉'
            : 'DingTalk'
          : provider === 'oidc'
            ? 'OIDC'
            : 'OAuth'

  async function applyCompletion(res: PendingOAuthResponse, fallbackRedirect: string) {
    const dest = safeRedirect(res.redirect, fallbackRedirect)
    setRedirectTo(dest)
    if (res.access_token) {
      authDomain.persistAuthBundle(res)
      await setToken(res.access_token)
      toast.notify({ title: t('auth.loginSuccess'), tone: 'success' })
      if (!isTargetOnReactPlane(dest)) {
        window.location.assign(dest)
      } else {
        void navigate(dest, { replace: true })
      }
      return
    }
    if (res.auth_result === 'bound') {
      toast.notify({ title: isZh ? '账号绑定成功' : 'Account linked', tone: 'success' })
      void navigate(safeRedirect(res.redirect, '/profile'), { replace: true })
      return
    }
    if (res.requires_2fa && res.temp_token) {
      setTotpTempToken(res.temp_token)
      setMode('2fa')
      return
    }
    if (res.error === 'invitation_required' || res.invitation_required) {
      setMode('invitation')
      return
    }
    if (res.step === 'choose_account_action_required' || res.existing_account_bindable) {
      if (res.email || res.resolved_email) setEmail(res.email || res.resolved_email || '')
      setMode('chooser')
      return
    }
    if (res.error) {
      setErrorMessage(res.error)
    }
  }

  useEffect(() => {
    let active = true
    async function run() {
      const frag = readFragment()
      const read = (k: string) => frag.get(k) || searchParams.get(k) || ''
      const err = read('error') || read('error_description')
      const dest = safeRedirect(read('redirect'), '/dashboard')
      setRedirectTo(dest)

      if (read('bind') === '1') {
        setEmail(read('email'))
        setMode('bind')
        setProcessing(false)
        return
      }
      if (err && err !== 'invitation_required') {
        setErrorMessage(read('error_description') || err)
        setProcessing(false)
        return
      }
      if (err === 'invitation_required') {
        setMode('invitation')
        setProcessing(false)
        return
      }
      const token = read('access_token') || read('token')
      if (token) {
        authDomain.persistAuthBundle({
          access_token: token,
          refresh_token: read('refresh_token') || undefined,
          expires_in: Number(read('expires_in')) || undefined,
        })
        await setToken(token)
        if (active) {
          if (!isTargetOnReactPlane(dest)) {
            window.location.assign(dest)
          } else {
            void navigate(dest, { replace: true })
          }
        }
        return
      }

      try {
        const exchanged = await authDomain.exchangePendingOAuth()
        if (!active) return
        await applyCompletion(exchanged, dest)
      } catch (e) {
        if (!active) return
        setErrorMessage(
          e && typeof e === 'object' && 'message' in e
            ? String((e as { message: unknown }).message)
            : t('auth.oauth.invalidCallbackTitle'),
        )
      } finally {
        if (active) setProcessing(false)
      }
    }
    void run()
    return () => {
      active = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [provider])

  async function handleInvitation(e: FormEvent) {
    e.preventDefault()
    if (!invitationCode.trim() || submitting) return
    setSubmitting(true)
    setErrorMessage('')
    try {
      const targetProvider = provider === 'generic' ? 'oidc' : provider
      const res = await authDomain.completeProviderOAuthRegistration(targetProvider, {
        invitation_code: invitationCode.trim(),
      })
      await applyCompletion(res, redirectTo)
    } catch (err) {
      setErrorMessage(
        err && typeof err === 'object' && 'message' in err
          ? String((err as { message: unknown }).message)
          : t('auth.loginFailed'),
      )
    } finally {
      setSubmitting(false)
    }
  }

  async function handleBindLogin(e: FormEvent) {
    e.preventDefault()
    if (!email.trim() || !password || submitting) return
    setSubmitting(true)
    setErrorMessage('')
    try {
      const res = await authDomain.bindExistingPendingOAuth({ email: email.trim(), password })
      await applyCompletion(res, redirectTo)
    } catch (err) {
      setErrorMessage(
        err && typeof err === 'object' && 'message' in err
          ? String((err as { message: unknown }).message)
          : t('auth.loginFailed'),
      )
    } finally {
      setSubmitting(false)
    }
  }

  async function handleCreateAccount(e: FormEvent) {
    e.preventDefault()
    if (!email.trim() || !password || submitting) return
    setSubmitting(true)
    setErrorMessage('')
    try {
      const res = await authDomain.createPendingOAuthAccountWithEmail({
        email: email.trim(),
        password,
        invitation_code: invitationCode.trim() || undefined,
      })
      await applyCompletion(res, redirectTo)
    } catch (err) {
      setErrorMessage(
        err && typeof err === 'object' && 'message' in err
          ? String((err as { message: unknown }).message)
          : t('auth.registrationFailed'),
      )
    } finally {
      setSubmitting(false)
    }
  }

  async function handle2FA(e: FormEvent) {
    e.preventDefault()
    if (!totpTempToken || !totpCode.trim() || submitting) return
    setSubmitting(true)
    try {
      const res = await authDomain.login2FA({ temp_token: totpTempToken, totp_code: totpCode.trim() })
      await setToken(res.access_token)
      if (!isTargetOnReactPlane(redirectTo)) {
        window.location.assign(redirectTo)
      } else {
        void navigate(redirectTo, { replace: true })
      }
    } catch (err) {
      setErrorMessage(
        err && typeof err === 'object' && 'message' in err
          ? String((err as { message: unknown }).message)
          : t('auth.loginFailed'),
      )
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <PearlAuthLayout title={`${providerLabel} ${t('auth.signIn')}`}>
      <div className="pearl-auth-stack">
        <div className="pearl-auth-heading">
          <h2>{providerLabel}</h2>
          <p>{processing ? t('common.loading') : t('auth.oauth.callbackHint')}</p>
        </div>

        {errorMessage && (
          <div className="pearl-auth-notice" role="alert">
            <div>{errorMessage}</div>
          </div>
        )}

        {processing ? (
          <p style={{ color: 'var(--muted)', fontSize: 'var(--fs-body)' }} role="status">
            {t('common.loading')}
          </p>
        ) : mode === 'invitation' ? (
          <form onSubmit={(e) => void handleInvitation(e)} className="pearl-auth-form">
            <input
              type="text"
              required
              className="pearl-auth-input"
              placeholder={t('auth.invitationCodePlaceholder')}
              value={invitationCode}
              onChange={(e) => setInvitationCode(e.target.value)}
            />
            <button type="submit" className="pearl-auth-button" disabled={submitting}>
              {t('auth.continue')}
            </button>
          </form>
        ) : mode === 'chooser' ? (
          <div className="b3-stack">
            <button
              type="button"
              className="pearl-auth-button"
              onClick={() => setMode('create')}
            >
              {t('auth.oauthFlow.createNewAccount')}
            </button>
            <button
              type="button"
              className="pearl-auth-button"
              data-variant="secondary"
              onClick={() => setMode('bind')}
            >
              {t('auth.oauthFlow.bindExistingAccount')}
            </button>
          </div>
        ) : mode === 'bind' ? (
          <form onSubmit={(e) => void handleBindLogin(e)} className="pearl-auth-form">
            <input
              type="email"
              required
              className="pearl-auth-input"
              placeholder={t('auth.emailPlaceholder')}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
            <input
              type="password"
              required
              className="pearl-auth-input"
              placeholder={t('auth.passwordPlaceholder')}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
            <button type="submit" className="pearl-auth-button" disabled={submitting}>
              {t('auth.oauthFlow.bindExistingAccount')}
            </button>
          </form>
        ) : mode === 'create' ? (
          <form onSubmit={(e) => void handleCreateAccount(e)} className="pearl-auth-form">
            <input
              type="email"
              required
              className="pearl-auth-input"
              placeholder={t('auth.emailPlaceholder')}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
            <input
              type="password"
              required
              minLength={6}
              className="pearl-auth-input"
              placeholder={t('auth.createPasswordPlaceholder')}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
            <button type="submit" className="pearl-auth-button" disabled={submitting}>
              {t('auth.oauthFlow.createNewAccount')}
            </button>
          </form>
        ) : mode === '2fa' ? (
          <form onSubmit={(e) => void handle2FA(e)} className="pearl-auth-form">
            <input
              type="text"
              inputMode="numeric"
              maxLength={6}
              required
              className="pearl-auth-input font-mono"
              placeholder="000000"
              value={totpCode}
              onChange={(e) => setTotpCode(e.target.value)}
            />
            <button type="submit" className="pearl-auth-button" disabled={submitting}>
              {t('auth.signIn')}
            </button>
          </form>
        ) : (
          <button
            type="button"
            className="pearl-auth-button"
            data-variant="secondary"
            onClick={() => void navigate('/login', { replace: true })}
          >
            {t('auth.backToLogin')}
          </button>
        )}
      </div>
    </PearlAuthLayout>
  )
}

export function WechatPaymentCallbackPage() {
  const { t } = useLocale()
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const [errorMessage, setErrorMessage] = useState('')

  useEffect(() => {
    const frag = readFragment()
    const read = (k: string) => frag.get(k) || searchParams.get(k) || ''
    const err = read('error') || read('err_msg') || read('errmsg')
    if (err) {
      setErrorMessage(read('error_description') || read('message') || err)
      return
    }
    const resumeToken = read('wechat_resume_token')
    const openid = read('openid')
    if (!resumeToken && !openid) {
      setErrorMessage(t('auth.wechatPayment.callbackMissingResumeToken'))
      return
    }
    const dest = safeRedirect(read('redirect'), '/purchase')
    const url = new URL(dest === '/payment' ? '/purchase' : dest, window.location.origin)
    url.searchParams.set('wechat_resume', '1')
    if (resumeToken) url.searchParams.set('wechat_resume_token', resumeToken)
    else url.searchParams.set('openid', openid)
    for (const k of ['state', 'scope', 'payment_type', 'amount', 'order_type', 'plan_id']) {
      const v = read(k)
      if (v) url.searchParams.set(k, v)
    }
    void navigate(`${url.pathname}${url.search}`, { replace: true })
  }, [navigate, searchParams, t])

  return (
    <PearlAuthLayout title={t('auth.wechatPayment.callbackTitle')}>
      <div className="pearl-auth-stack">
        <div className="pearl-auth-heading">
          <h2>{t('auth.wechatPayment.callbackTitle')}</h2>
          <p>{errorMessage || t('auth.wechatPayment.callbackProcessing')}</p>
        </div>
        {errorMessage && (
          <button
            type="button"
            className="pearl-auth-button"
            onClick={() => void navigate('/purchase', { replace: true })}
          >
            {t('auth.wechatPayment.backToPayment')}
          </button>
        )}
      </div>
    </PearlAuthLayout>
  )
}

export function DingTalkEmailCompletionPage() {
  const { t } = useLocale()
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const setToken = useAuthStore((s) => s.setToken)

  const [email, setEmail] = useState(() => searchParams.get('email') || '')
  const [password, setPassword] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [errorMessage, setErrorMessage] = useState('')

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    if (!email.trim() || !password || submitting) return
    setSubmitting(true)
    setErrorMessage('')
    try {
      const res = await authDomain.createPendingOAuthAccountWithEmail({
        email: email.trim(),
        password,
      })
      if (res.access_token) {
        authDomain.persistAuthBundle(res)
        await setToken(res.access_token)
        const dest = safeRedirect(res.redirect || searchParams.get('redirect'), '/dashboard')
        if (!isTargetOnReactPlane(dest)) {
          window.location.assign(dest)
        } else {
          void navigate(dest, { replace: true })
        }
        return
      }
      if (res.step === 'choose_account_action_required' || res.existing_account_bindable) {
        void navigate(`/auth/dingtalk/callback?bind=1&email=${encodeURIComponent(email.trim())}`, {
          replace: true,
        })
        return
      }
      setErrorMessage(t('auth.loginFailed'))
    } catch (err) {
      setErrorMessage(
        err && typeof err === 'object' && 'message' in err
          ? String((err as { message: unknown }).message)
          : t('auth.loginFailed'),
      )
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <PearlAuthLayout title={t('auth.dingtalk.createAccountTitle')}>
      <div className="pearl-auth-stack">
        <div className="pearl-auth-heading">
          <h2>{t('auth.dingtalk.createAccountTitle')}</h2>
          <p>{t('auth.oauthFlow.createAccountHint')}</p>
        </div>
        {errorMessage && (
          <div className="pearl-auth-notice" role="alert">
            <div>{errorMessage}</div>
          </div>
        )}
        <form onSubmit={(e) => void handleSubmit(e)} className="pearl-auth-form">
          <input
            type="email"
            required
            className="pearl-auth-input"
            placeholder={t('auth.emailPlaceholder')}
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
          <input
            type="password"
            required
            minLength={6}
            className="pearl-auth-input"
            placeholder={t('auth.createPasswordPlaceholder')}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
          <button type="submit" className="pearl-auth-button" disabled={submitting}>
            {t('auth.createAccount')}
          </button>
          <button
            type="button"
            className="pearl-auth-button"
            data-variant="secondary"
            onClick={() =>
              void navigate(
                `/auth/dingtalk/callback?bind=1&email=${encodeURIComponent(email.trim())}`,
                { replace: true },
              )
            }
          >
            {t('auth.oauthFlow.bindExistingAccount')}
          </button>
        </form>
      </div>
    </PearlAuthLayout>
  )
}
