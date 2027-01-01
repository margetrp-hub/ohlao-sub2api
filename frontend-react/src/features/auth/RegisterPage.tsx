/**
 * /register — 1:1 mirror of Vue RegisterView.vue.
 */
import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { useNavigate, useSearchParams } from 'react-router'
import { ArrowRight, Eye, EyeOff, Gift, LockKeyhole, Mail, Ticket } from 'lucide-react'
import { useToast } from '@ai-design-system/react/primitives'
import { PlaneLink } from '@/app/PlaneLink'
import { useLocale } from '@/app/useLocale'
import { authDomain, type OAuthLoginProvider } from '@/api/domains/auth'
import { useAppStore } from '@/stores/app'
import { useAuthStore } from '@/stores/auth'
import { PearlAuthLayout } from './PearlAuthLayout'

export function RegisterPage() {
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
  const [confirmPassword, setConfirmPassword] = useState('')
  const [invitationCode, setInvitationCode] = useState(() => searchParams.get('invite') || '')
  const [affCode, setAffCode] = useState(() => searchParams.get('aff') || '')
  const [promoCode, setPromoCode] = useState(() => searchParams.get('promo') || '')
  const [showPwd, setShowPwd] = useState(false)
  const [agreementAccepted, setAgreementAccepted] = useState(false)
  const [loading, setLoading] = useState(false)
  const [errorMessage, setErrorMessage] = useState('')

  useEffect(() => {
    void fetchPublicSettings()
  }, [fetchPublicSettings])

  const registrationEnabled = publicSettings?.registration_enabled !== false
  const emailVerifyEnabled = Boolean(publicSettings?.email_verify_enabled)
  const invitationEnabled = Boolean(publicSettings?.invitation_code_enabled)
  const promoEnabled = Boolean(publicSettings?.promo_code_enabled)
  const affiliateEnabled = Boolean(publicSettings?.affiliate_enabled)
  const agreementDocs = useMemo(
    () => (publicSettings?.login_agreement_documents ?? []).filter((d) => d.title?.trim()),
    [publicSettings?.login_agreement_documents],
  )
  const agreementEnabled = Boolean(publicSettings?.login_agreement_enabled && agreementDocs.length > 0)
  const agreementBlocked = agreementEnabled && !agreementAccepted

  const oauthButtons = useMemo(() => {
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
      list.push({ id: 'oidc', label: String(publicSettings.oidc_oauth_provider_name || 'OIDC') })
    }
    return list
  }, [isZh, publicSettings])

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    if (loading || agreementBlocked) return
    setErrorMessage('')
    if (password.length < 6) {
      setErrorMessage(t('auth.passwordMinLength'))
      return
    }
    if (password !== confirmPassword) {
      setErrorMessage(t('auth.passwordsDoNotMatch'))
      return
    }
    setLoading(true)
    try {
      if (emailVerifyEnabled) {
        sessionStorage.setItem(
          'register_data',
          JSON.stringify({
            email: email.trim(),
            password,
            invitation_code: invitationCode.trim() || undefined,
            promo_code: promoCode.trim() || undefined,
            aff_code: affCode.trim() || undefined,
          }),
        )
        await authDomain.sendVerifyCode({ email: email.trim() })
        void navigate('/email-verify')
        return
      }
      await authDomain.register({
        email: email.trim(),
        password,
        invitation_code: invitationCode.trim() || undefined,
        promo_code: promoCode.trim() || undefined,
        aff_code: affCode.trim() || undefined,
      })
      refreshFromStorage()
      toast.notify({ title: t('auth.accountCreatedSuccess', { siteName: '' }), tone: 'success' })
      void navigate('/dashboard', { replace: true })
    } catch (err) {
      setErrorMessage(
        err && typeof err === 'object' && 'message' in err
          ? String((err as { message: unknown }).message)
          : t('auth.registrationFailed'),
      )
    } finally {
      setLoading(false)
    }
  }

  return (
    <PearlAuthLayout
      title={t('auth.createAccount')}
      footerStep={9}
      footer={
        <p>
          {t('auth.alreadyHaveAccount')}
          <PlaneLink to="/login">{t('auth.signIn')}</PlaneLink>
        </p>
      }
    >
      <div className="pearl-auth-stack">
        <div className="pearl-auth-heading" data-auth-entrance-step="0">
          <h2>{t('auth.createAccount')}</h2>
        </div>

        {!registrationEnabled ? (
          <div className="pearl-auth-notice" data-tone="info">
            <div>{t('auth.registrationDisabled')}</div>
          </div>
        ) : (
          <form onSubmit={(e) => void handleSubmit(e)} className="pearl-auth-form">
            {errorMessage && (
              <div className="pearl-auth-notice" role="alert">
                <div>{errorMessage}</div>
              </div>
            )}

            <div className="pearl-auth-field">
              <div className="pearl-auth-label-row">
                <label htmlFor="reg-email">{t('auth.emailLabel')}</label>
              </div>
              <div className="pearl-auth-input-wrap">
                <span className="pearl-auth-field-icon">
                  <Mail size={17} />
                </span>
                <input
                  id="reg-email"
                  type="email"
                  required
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
                <label htmlFor="reg-password">{t('auth.passwordLabel')}</label>
              </div>
              <div className="pearl-auth-input-wrap">
                <span className="pearl-auth-field-icon">
                  <LockKeyhole size={17} />
                </span>
                <input
                  id="reg-password"
                  type={showPwd ? 'text' : 'password'}
                  required
                  minLength={6}
                  autoComplete="new-password"
                  className="pearl-auth-input pearl-auth-input-with-icon pearl-auth-input-with-trailing"
                  placeholder={t('auth.createPasswordPlaceholder')}
                  value={password}
                  disabled={loading}
                  onChange={(e) => setPassword(e.target.value)}
                />
                <button
                  type="button"
                  className="pearl-auth-visibility"
                  aria-label={
                    showPwd
                      ? isZh
                        ? '隐藏密码'
                        : 'Hide password'
                      : isZh
                        ? '显示密码'
                        : 'Show password'
                  }
                  onClick={() => setShowPwd((v) => !v)}
                >
                  {showPwd ? <EyeOff size={16} aria-hidden="true" /> : <Eye size={16} aria-hidden="true" />}
                </button>
              </div>
            </div>

            <div className="pearl-auth-field">
              <div className="pearl-auth-label-row">
                <label htmlFor="reg-confirm">{t('auth.confirmPassword')}</label>
              </div>
              <div className="pearl-auth-input-wrap">
                <span className="pearl-auth-field-icon">
                  <LockKeyhole size={17} />
                </span>
                <input
                  id="reg-confirm"
                  type={showPwd ? 'text' : 'password'}
                  required
                  autoComplete="new-password"
                  className="pearl-auth-input pearl-auth-input-with-icon"
                  placeholder={t('auth.confirmPasswordPlaceholder')}
                  value={confirmPassword}
                  disabled={loading}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                />
              </div>
            </div>

            {invitationEnabled ? (
              <div className="pearl-auth-field">
                <div className="pearl-auth-label-row">
                  <label htmlFor="reg-invite">{t('auth.invitationCodeLabel')}</label>
                </div>
                <div className="pearl-auth-input-wrap">
                  <span className="pearl-auth-field-icon">
                    <Ticket size={17} />
                  </span>
                  <input
                    id="reg-invite"
                    type="text"
                    required
                    className="pearl-auth-input pearl-auth-input-with-icon"
                    placeholder={t('auth.invitationCodePlaceholder')}
                    value={invitationCode}
                    onChange={(e) => setInvitationCode(e.target.value)}
                  />
                </div>
              </div>
            ) : affiliateEnabled ? (
              <div className="pearl-auth-field">
                <div className="pearl-auth-label-row">
                  <label htmlFor="reg-aff">
                    {t('auth.invitationCodeLabel')}
                    <span className="pearl-auth-optional">({isZh ? '选填' : 'Optional'})</span>
                  </label>
                </div>
                <div className="pearl-auth-input-wrap">
                  <span className="pearl-auth-field-icon">
                    <Ticket size={17} />
                  </span>
                  <input
                    id="reg-aff"
                    type="text"
                    className="pearl-auth-input pearl-auth-input-with-icon"
                    placeholder={t('auth.invitationCodePlaceholder')}
                    value={affCode}
                    onChange={(e) => setAffCode(e.target.value)}
                  />
                </div>
              </div>
            ) : null}

            {promoEnabled && (
              <div className="pearl-auth-field">
                <div className="pearl-auth-label-row">
                  <label htmlFor="reg-promo">
                    {t('auth.promoCodeLabel')}
                    <span className="pearl-auth-optional">({isZh ? '选填' : 'Optional'})</span>
                  </label>
                </div>
                <div className="pearl-auth-input-wrap">
                  <span className="pearl-auth-field-icon">
                    <Gift size={17} />
                  </span>
                  <input
                    id="reg-promo"
                    type="text"
                    className="pearl-auth-input pearl-auth-input-with-icon"
                    placeholder={t('auth.promoCodePlaceholder')}
                    value={promoCode}
                    onChange={(e) => setPromoCode(e.target.value)}
                  />
                </div>
              </div>
            )}

            {agreementEnabled && (
              <div className="pearl-auth-agreement" data-auth-entrance-step="6">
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
              data-auth-entrance-step="7"
              disabled={loading || agreementBlocked}
            >
              <span>
                {loading
                  ? t('auth.processing')
                  : emailVerifyEnabled
                    ? t('auth.continue')
                    : t('auth.createAccount')}
              </span>
              <ArrowRight size={16} />
            </button>
          </form>
        )}

        {oauthButtons.length > 0 && registrationEnabled && (
          <div className="pearl-auth-alternatives">
            <div className="pearl-auth-divider" data-auth-entrance-step="8">{t('auth.oauthOrContinue')}</div>
            <div className="pearl-auth-providers" data-auth-entrance-step="8">
              {oauthButtons.map((btn) => (
                <button
                  key={btn.id}
                  type="button"
                  className="pearl-auth-button"
                  data-variant="secondary"
                  disabled={agreementBlocked}
                  onClick={() => {
                    const params: Record<string, string> = {}
                    if (affCode.trim()) params.aff_code = affCode.trim()
                    if (promoCode.trim()) params.promo_code = promoCode.trim()
                    if (btn.id === 'wechat') {
                      params.mode =
                        typeof navigator !== 'undefined' && /MicroMessenger/i.test(navigator.userAgent)
                          ? 'mp'
                          : 'open'
                    }
                    window.location.href = authDomain.buildOAuthLoginStartURL(btn.id, params)
                  }}
                >
                  {btn.label}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </PearlAuthLayout>
  )
}
