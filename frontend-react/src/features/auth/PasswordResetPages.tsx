/**
 * /forgot-password & /reset-password — 1:1 mirror of Vue ForgotPasswordView & ResetPasswordView.
 */
import { useState, type FormEvent } from 'react'
import { useSearchParams } from 'react-router'
import { ArrowRight, Eye, EyeOff, LockKeyhole, Mail } from 'lucide-react'
import { useToast } from '@ai-design-system/react/primitives'
import { PlaneLink } from '@/app/PlaneLink'
import { useLocale } from '@/app/useLocale'
import { authDomain } from '@/api/domains/auth'
import { PearlAuthLayout } from './PearlAuthLayout'

export function ForgotPasswordPage() {
  const { t } = useLocale()
  const toast = useToast()
  const [email, setEmail] = useState('')
  const [loading, setLoading] = useState(false)
  const [submitted, setSubmitted] = useState(false)
  const [errorMessage, setErrorMessage] = useState('')

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    if (!email.trim() || loading) return
    setLoading(true)
    setErrorMessage('')
    try {
      await authDomain.forgotPassword({ email: email.trim() })
      setSubmitted(true)
      toast.notify({ title: t('auth.resetEmailSent'), tone: 'success' })
    } catch (err) {
      setErrorMessage(
        err && typeof err === 'object' && 'message' in err
          ? String((err as { message: unknown }).message)
          : t('auth.sendResetLinkFailed'),
      )
    } finally {
      setLoading(false)
    }
  }

  return (
    <PearlAuthLayout
      title={t('auth.forgotPasswordTitle')}
      footer={
        <p>
          {t('auth.rememberedPassword')}
          <PlaneLink to="/login">{t('auth.signIn')}</PlaneLink>
        </p>
      }
    >
      <div className="pearl-auth-stack">
        <div className="pearl-auth-heading">
          <h2>{t('auth.forgotPasswordTitle')}</h2>
          <p>{t('auth.forgotPasswordHint')}</p>
        </div>

        {submitted ? (
          <div className="pearl-auth-success">
            <div className="pearl-auth-notice" data-tone="success">
              <div>
                <strong>{t('auth.resetEmailSent')}</strong>
                <p>{t('auth.resetEmailSentHint')}</p>
                <span className="pearl-auth-success-email">{email}</span>
              </div>
            </div>
            <PlaneLink to="/login" className="pearl-auth-button" data-variant="secondary">
              {t('auth.backToLogin')}
            </PlaneLink>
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
                <label htmlFor="forgot-email">{t('auth.emailLabel')}</label>
              </div>
              <div className="pearl-auth-input-wrap">
                <span className="pearl-auth-field-icon">
                  <Mail size={17} />
                </span>
                <input
                  id="forgot-email"
                  type="email"
                  required
                  autoFocus
                  className="pearl-auth-input pearl-auth-input-with-icon"
                  placeholder={t('auth.emailPlaceholder')}
                  value={email}
                  disabled={loading}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </div>
            </div>
            <button type="submit" className="pearl-auth-button" data-variant="primary" disabled={loading}>
              <span>{loading ? t('auth.sendingResetLink') : t('auth.sendResetLink')}</span>
              <ArrowRight size={16} aria-hidden="true" />
            </button>
          </form>
        )}
      </div>
    </PearlAuthLayout>
  )
}

export function ResetPasswordPage() {
  const { locale, t } = useLocale()
  const isZh = locale === 'zh'
  const toast = useToast()
  const [searchParams] = useSearchParams()
  const email = searchParams.get('email') || ''
  const token = searchParams.get('token') || ''

  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [showPwd, setShowPwd] = useState(false)
  const [loading, setLoading] = useState(false)
  const [success, setSuccess] = useState(false)
  const [errorMessage, setErrorMessage] = useState('')

  const invalidLink = !email || !token

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    if (loading || invalidLink) return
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
      await authDomain.resetPassword({ email, token, new_password: password })
      setSuccess(true)
      toast.notify({ title: t('auth.passwordResetSuccess'), tone: 'success' })
    } catch (err) {
      setErrorMessage(
        err && typeof err === 'object' && 'message' in err
          ? String((err as { message: unknown }).message)
          : t('auth.resetPasswordFailed'),
      )
    } finally {
      setLoading(false)
    }
  }

  return (
    <PearlAuthLayout
      title={t('auth.resetPasswordTitle')}
      footer={
        <p>
          {t('auth.rememberedPassword')}
          <PlaneLink to="/login">{t('auth.signIn')}</PlaneLink>
        </p>
      }
    >
      <div className="pearl-auth-stack">
        <div className="pearl-auth-heading">
          <h2>{t('auth.resetPasswordTitle')}</h2>
          <p>{t('auth.resetPasswordHint')}</p>
        </div>

        {invalidLink ? (
          <div className="pearl-auth-success">
            <div className="pearl-auth-notice" role="alert">
              <div>
                <strong>{t('auth.invalidResetLink')}</strong>
                <p>{t('auth.invalidResetLinkHint')}</p>
              </div>
            </div>
            <PlaneLink to="/forgot-password" className="pearl-auth-button" data-variant="secondary">
              {t('auth.requestNewResetLink')}
            </PlaneLink>
          </div>
        ) : success ? (
          <div className="pearl-auth-success">
            <div className="pearl-auth-notice" data-tone="success">
              <div>
                <strong>{t('auth.passwordResetSuccess')}</strong>
                <p>{t('auth.passwordResetSuccessHint')}</p>
              </div>
            </div>
            <PlaneLink to="/login" className="pearl-auth-button" data-variant="primary">
              {t('auth.signIn')}
            </PlaneLink>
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
                <label htmlFor="reset-email">{t('auth.emailLabel')}</label>
              </div>
              <div className="pearl-auth-input-wrap">
                <span className="pearl-auth-field-icon">
                  <Mail size={17} aria-hidden="true" />
                </span>
                <input
                  id="reset-email"
                  type="email"
                  className="pearl-auth-input pearl-auth-input-with-icon"
                  value={email}
                  readOnly
                  disabled
                />
              </div>
            </div>
            <div className="pearl-auth-field">
              <div className="pearl-auth-label-row">
                <label htmlFor="reset-pwd">{t('auth.newPassword')}</label>
              </div>
              <div className="pearl-auth-input-wrap">
                <span className="pearl-auth-field-icon">
                  <LockKeyhole size={17} aria-hidden="true" />
                </span>
                <input
                  id="reset-pwd"
                  type={showPwd ? 'text' : 'password'}
                  required
                  minLength={6}
                  autoComplete="new-password"
                  className="pearl-auth-input pearl-auth-input-with-icon pearl-auth-input-with-trailing"
                  placeholder={t('auth.newPasswordPlaceholder')}
                  value={password}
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
                <label htmlFor="reset-confirm">{t('auth.confirmPassword')}</label>
              </div>
              <div className="pearl-auth-input-wrap">
                <span className="pearl-auth-field-icon">
                  <LockKeyhole size={17} aria-hidden="true" />
                </span>
                <input
                  id="reset-confirm"
                  type={showPwd ? 'text' : 'password'}
                  required
                  autoComplete="new-password"
                  className="pearl-auth-input pearl-auth-input-with-icon"
                  placeholder={t('auth.confirmPasswordPlaceholder')}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                />
              </div>
            </div>
            <button type="submit" className="pearl-auth-button" data-variant="primary" disabled={loading}>
              <span>{loading ? t('auth.resettingPassword') : t('auth.resetPassword')}</span>
              <ArrowRight size={16} aria-hidden="true" />
            </button>
          </form>
        )}
      </div>
    </PearlAuthLayout>
  )
}
