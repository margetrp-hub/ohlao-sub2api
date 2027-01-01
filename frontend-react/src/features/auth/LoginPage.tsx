/**
 * /login — 1:1 mirror of Vue LoginView.vue (split PearlAuthLayout, email/password, agreement gate, Passkey, OAuth, 2FA).
 */
import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { useNavigate, useSearchParams } from 'react-router'
import { Eye, EyeOff, Fingerprint, LockKeyhole, Mail } from 'lucide-react'
import { UiDialog, useToast } from '@ai-design-system/react/primitives'
import { PlaneLink } from '@/app/PlaneLink'
import { isTargetOnReactPlane } from '@/app/plane'
import { useLocale } from '@/app/useLocale'
import { authDomain, isTotp2FARequired, type OAuthLoginProvider } from '@/api/domains/auth'
import { resolveSafeInternalRedirect } from '@/lib/url'
import { useAppStore } from '@/stores/app'
import { useAuthStore } from '@/stores/auth'
import { PearlAuthLayout } from './PearlAuthLayout'

const resolveSafeRedirect = resolveSafeInternalRedirect

export function LoginPage() {
  const { locale, t } = useLocale()
  const isZh = locale === 'zh'
  const toast = useToast()
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()

  const publicSettings = useAppStore((s) => s.publicSettings)
  const fetchPublicSettings = useAppStore((s) => s.fetchPublicSettings)
  const refreshFromStorage = useAuthStore((s) => s.refreshFromStorage)

  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [loading, setLoading] = useState(false)
  const [passkeyLoading, setPasskeyLoading] = useState(false)
  const [errorMessage, setErrorMessage] = useState('')
  const [agreementAccepted, setAgreementAccepted] = useState(false)

  // 2FA dialog
  const [totpTempToken, setTotpTempToken] = useState('')
  const [totpEmailMasked, setTotpEmailMasked] = useState('')
  const [totpCode, setTotpCode] = useState('')
  const [totpBusy, setTotpBusy] = useState(false)

  useEffect(() => {
    void fetchPublicSettings()
    if (typeof sessionStorage !== 'undefined' && sessionStorage.getItem('auth_expired')) {
      sessionStorage.removeItem('auth_expired')
      setErrorMessage(t('auth.sessionExpired'))
    }
  }, [fetchPublicSettings, t])

  const safeRedirect = resolveSafeRedirect(searchParams.get('redirect'))
  const agreementDocs = useMemo(
    () => (publicSettings?.login_agreement_documents ?? []).filter((d) => d.title?.trim()),
    [publicSettings?.login_agreement_documents],
  )
  const agreementEnabled = Boolean(publicSettings?.login_agreement_enabled && agreementDocs.length > 0)
  const agreementBlocked = agreementEnabled && !agreementAccepted

  const registrationEnabled = publicSettings?.registration_enabled !== false
  const passwordResetEnabled = publicSettings?.password_reset_enabled !== false
  const backendMode = Boolean(publicSettings?.backend_mode_enabled)
  const passkeyEnabled =
    publicSettings?.passkey_enabled === true &&
    typeof window !== 'undefined' &&
    Boolean(window.PublicKeyCredential)

  const oauthButtons = useMemo(() => {
    if (backendMode) return []
    const list: Array<{ id: OAuthLoginProvider; label: string }> = []
    if (publicSettings?.github_oauth_enabled) list.push({ id: 'github', label: 'GitHub' })
    if (publicSettings?.google_oauth_enabled) list.push({ id: 'google', label: 'Google' })
    if (publicSettings?.linuxdo_oauth_enabled) list.push({ id: 'linuxdo', label: 'LinuxDo' })
    if (publicSettings?.dingtalk_oauth_enabled)
      list.push({ id: 'dingtalk', label: isZh ? '钉钉' : 'DingTalk' })
    if (
      publicSettings?.wechat_oauth_enabled ||
      publicSettings?.wechat_oauth_open_enabled ||
      publicSettings?.wechat_oauth_mp_enabled
    ) {
      list.push({ id: 'wechat', label: isZh ? '微信' : 'WeChat' })
    }
    if (publicSettings?.oidc_oauth_enabled) {
      list.push({
        id: 'oidc',
        label: String(publicSettings.oidc_oauth_provider_name || 'OIDC'),
      })
    }
    return list
  }, [backendMode, isZh, publicSettings])

  function finishSignIn() {
    refreshFromStorage()
    toast.notify({ title: t('auth.loginSuccess'), tone: 'success' })
    if (!isTargetOnReactPlane(safeRedirect)) {
      window.location.assign(safeRedirect)
    } else {
      void navigate(safeRedirect, { replace: true })
    }
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    if (loading || agreementBlocked) return
    setErrorMessage('')
    setLoading(true)
    try {
      const res = await authDomain.login({ email: email.trim(), password })
      if (isTotp2FARequired(res)) {
        setTotpTempToken(res.temp_token)
        setTotpEmailMasked(res.user_email_masked || email)
        return
      }
      finishSignIn()
    } catch (err) {
      setErrorMessage(
        err && typeof err === 'object' && 'message' in err
          ? String((err as { message: unknown }).message)
          : t('auth.loginFailed'),
      )
    } finally {
      setLoading(false)
    }
  }

  async function handle2FASubmit(e: FormEvent) {
    e.preventDefault()
    if (!totpTempToken || totpCode.trim().length < 6 || totpBusy) return
    setTotpBusy(true)
    try {
      await authDomain.login2FA({ temp_token: totpTempToken, totp_code: totpCode.trim() })
      setTotpTempToken('')
      setTotpCode('')
      finishSignIn()
    } catch (err) {
      toast.notify({
        title:
          err && typeof err === 'object' && 'message' in err
            ? String((err as { message: unknown }).message)
            : t('auth.loginFailed'),
        tone: 'danger',
      })
    } finally {
      setTotpBusy(false)
    }
  }

  async function handlePasskey() {
    if (passkeyLoading || agreementBlocked) return
    setPasskeyLoading(true)
    setErrorMessage('')
    try {
      await authDomain.passkeyLogin()
      finishSignIn()
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : t('auth.loginFailed'))
    } finally {
      setPasskeyLoading(false)
    }
  }

  function handleOAuth(provider: OAuthLoginProvider) {
    if (agreementBlocked) return
    const params: Record<string, string> = { redirect: safeRedirect }
    if (provider === 'wechat') {
      params.mode =
        typeof navigator !== 'undefined' && /MicroMessenger/i.test(navigator.userAgent)
          ? 'mp'
          : 'open'
    }
    window.location.href = authDomain.buildOAuthLoginStartURL(provider, params)
  }

  return (
    <PearlAuthLayout
      title={t('auth.signIn')}
      footerStep={7}
      footer={
        !backendMode && registrationEnabled ? (
          <p>
            {t('auth.dontHaveAccount')}
            <PlaneLink
              to={
                safeRedirect !== '/dashboard'
                  ? `/register?redirect=${encodeURIComponent(safeRedirect)}`
                  : '/register'
              }
            >
              {t('auth.signUp')}
            </PlaneLink>
          </p>
        ) : undefined
      }
    >
      <div className="pearl-auth-stack">
        <div className="pearl-auth-heading" data-auth-entrance-step="0">
          <h2>{t('auth.signIn')}</h2>
        </div>

        {errorMessage && (
          <div className="pearl-auth-notice" role="alert">
            <div>{errorMessage}</div>
          </div>
        )}

        <form onSubmit={(e) => void handleSubmit(e)} className="pearl-auth-form">
          <div className="pearl-auth-field">
            <div className="pearl-auth-label-row">
              <label htmlFor="login-email">{t('auth.emailLabel')}</label>
            </div>
            <div className="pearl-auth-input-wrap">
              <span className="pearl-auth-field-icon">
                <Mail size={17} />
              </span>
              <input
                id="login-email"
                type="email"
                required
                autoFocus
                autoComplete="email"
                className="pearl-auth-input pearl-auth-input-with-icon"
                placeholder={t('auth.emailPlaceholder')}
                value={email}
                disabled={loading}
                onChange={(e) => setEmail(e.target.value)}
              />
            </div>
          </div>

          <div className="pearl-auth-field">
            <div className="pearl-auth-label-row">
              <label htmlFor="login-password">{t('auth.passwordLabel')}</label>
              {passwordResetEnabled && !backendMode && (
                <PlaneLink to="/forgot-password">{t('auth.forgotPassword')}</PlaneLink>
              )}
            </div>
            <div className="pearl-auth-input-wrap">
              <span className="pearl-auth-field-icon">
                <LockKeyhole size={17} />
              </span>
              <input
                id="login-password"
                type={showPassword ? 'text' : 'password'}
                required
                autoComplete="current-password"
                className="pearl-auth-input pearl-auth-input-with-icon pearl-auth-input-with-trailing"
                placeholder={t('auth.passwordPlaceholder')}
                value={password}
                disabled={loading}
                onChange={(e) => setPassword(e.target.value)}
              />
              <button
                type="button"
                className="pearl-auth-visibility"
                aria-label={
                  showPassword
                    ? isZh
                      ? '隐藏密码'
                      : 'Hide password'
                    : isZh
                      ? '显示密码'
                      : 'Show password'
                }
                onClick={() => setShowPassword((v) => !v)}
              >
                {showPassword ? <EyeOff size={16} aria-hidden="true" /> : <Eye size={16} aria-hidden="true" />}
              </button>
            </div>
          </div>

          {agreementEnabled && (
            <div className="pearl-auth-agreement" data-auth-entrance-step="3">
              <label className="pearl-auth-agreement-row">
                <input
                  type="checkbox"
                  checked={agreementAccepted}
                  onChange={(e) => setAgreementAccepted(e.target.checked)}
                />
                <span>
                  {t('legal.loginAgreementPrompt.checkboxPrefix')}{' '}
                  {agreementDocs.map((doc, idx) => (
                    <span key={doc.id || doc.title}>
                      <PlaneLink to={`/legal/${encodeURIComponent(doc.id || doc.title)}`} target="_blank">
                        {doc.title}
                      </PlaneLink>
                      {idx < agreementDocs.length - 1 ? '、' : ''}
                    </span>
                  ))}
                </span>
              </label>
            </div>
          )}

          <button
            type="submit"
            className="pearl-auth-button"
            data-variant="primary"
            data-auth-entrance-step="4"
            disabled={loading || agreementBlocked}
          >
            {loading ? t('auth.signingIn') : t('auth.signIn')}
          </button>
        </form>

        {(passkeyEnabled || oauthButtons.length > 0) && (
          <div className="pearl-auth-alternatives">
            <div className="pearl-auth-divider" data-auth-entrance-step="5">{t('auth.oauthOrContinue')}</div>
            {passkeyEnabled && (
              <button
                type="button"
                className="pearl-auth-button"
                data-variant="secondary"
                data-testid="passkey-login"
                data-auth-entrance-step="6"
                disabled={passkeyLoading || agreementBlocked}
                onClick={() => void handlePasskey()}
              >
                <Fingerprint size={18} />
                <span>{passkeyLoading ? t('auth.passkeySigningIn') : t('auth.passkeySignIn')}</span>
              </button>
            )}
            {oauthButtons.length > 0 && (
              <div className="pearl-auth-providers" data-auth-entrance-step="6">
                {oauthButtons.map((btn) => (
                  <button
                    key={btn.id}
                    type="button"
                    className="pearl-auth-button"
                    data-variant="secondary"
                    disabled={agreementBlocked}
                    onClick={() => handleOAuth(btn.id)}
                  >
                    {btn.label}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      <UiDialog
        open={Boolean(totpTempToken)}
        onOpenChange={(o) => {
          if (!o) {
            setTotpTempToken('')
            setTotpCode('')
          }
        }}
        title={isZh ? '两步验证 (2FA)' : 'Two-Factor Authentication'}
        className="pearl-dialog-top"
        footer={
          <div className="b3-row" style={{ justifyContent: 'flex-end', width: '100%' }}>
            <button
              type="button"
              className="btn btn-secondary"
              disabled={totpBusy}
              onClick={() => {
                setTotpTempToken('')
                setTotpCode('')
              }}
            >
              {t('common.cancel')}
            </button>
            <button
              type="submit"
              form="login-2fa-form"
              className="pearl-auth-button"
              data-variant="primary"
              style={{ width: 'auto', minWidth: 112 }}
              disabled={totpBusy || totpCode.trim().length < 6}
            >
              {totpBusy ? t('common.processing') : t('auth.signIn')}
            </button>
          </div>
        }
      >
        <form id="login-2fa-form" onSubmit={(e) => void handle2FASubmit(e)} className="b3-stack">
          <p style={{ margin: 0, fontSize: 'var(--fs-body)', color: 'var(--muted)' }}>
            {isZh
              ? `请输入 ${totpEmailMasked} 绑定的 6 位动态验证码`
              : `Enter the 6-digit code for ${totpEmailMasked}`}
          </p>
          <input
            type="text"
            inputMode="numeric"
            autoComplete="one-time-code"
            autoFocus
            maxLength={6}
            required
            aria-label={isZh ? '6 位动态验证码' : '6-digit verification code'}
            className="pearl-auth-input font-mono"
            placeholder="000000"
            value={totpCode}
            onChange={(e) => setTotpCode(e.target.value)}
          />
        </form>
      </UiDialog>
    </PearlAuthLayout>
  )
}
